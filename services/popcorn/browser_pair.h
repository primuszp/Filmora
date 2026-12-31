/* Optional device pairing. Only the media worker touches this private store.
 * A display number is not a credential. It only identifies a request to the
 * administrator. The random browser secret is never returned in JSON. */
#define PAIRS 12
#define REQUESTS 8
#define DEVICE_COOKIE "filmora_device="
#define DEVICE_DIR APP "/paired"
typedef struct { char secret[33],code[9],kind[16]; time_t expires; } Browser;
static Browser approved[PAIRS],waiting[REQUESTS];
static int pair_dir=-1;
static int pair_kind(const char *s){
 return !strcmp(s,"iPhone")||!strcmp(s,"iPad")||!strcmp(s,"Android")||
  !strcmp(s,"Windows")||!strcmp(s,"Mac")||!strcmp(s,"Browser");
}
static int valid_code(const char *s){return strlen(s)==8&&strspn(s,"0123456789")==8;}
static int valid_secret(const char *s){return strlen(s)==32&&strspn(s,"0123456789abcdef")==32;}
static int by_secret(const Browser *devices,int n,const char *secret){
 if(!valid_secret(secret))return -1;
 for(int i=0;i<n;i++)if(!memcmp(devices[i].secret,secret,32))return i;
 return -1;
}
static int by_code(const Browser *devices,int n,const char *code){
 for(int i=0;i<n;i++)if(devices[i].secret[0]&&!strcmp(devices[i].code,code))return i;
 return -1;
}
static int vacant(const Browser *devices,int n){
 for(int i=0;i<n;i++)if(!devices[i].secret[0])return i;
 return -1;
}
static int load_devices(void){
 struct stat st;
 int d=open(DEVICE_DIR,O_DIRECTORY|O_RDONLY|O_NOFOLLOW);
 if(d<0)return -1;
 if(fstat(d,&st)||st.st_uid!=geteuid()||(st.st_mode&077)){close(d);return -1;}
 int file=openat(d,"devices",O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
 if(file<0&&errno==ENOENT)return d;
 if(file<0||fstat(file,&st)||!S_ISREG(st.st_mode)||st.st_nlink!=1||
    st.st_size>2048||st.st_uid!=geteuid()||(st.st_mode&077)){
  if(file>=0)close(file);
  close(d);return -1;
 }
 FILE *in=fdopen(file,"r");
 if(!in){close(file);close(d);return -1;}
 int i=0;char line[96],extra;Browser b={0};
 while(fgets(line,sizeof(line),in)){
  if(i>=PAIRS||sscanf(line,"%32s %8s %15s %c",b.secret,b.code,b.kind,&extra)!=3||
     !valid_secret(b.secret)||!valid_code(b.code)||!pair_kind(b.kind)||
     by_code(approved,i,b.code)>=0||by_secret(approved,i,b.secret)>=0)break;
  approved[i++]=b;
 }
 int ok=feof(in)&&!ferror(in);
 fclose(in);
 if(!ok){close(d);return -1;}
 return d;
}
static int save_devices(void){
 char tmp[33];
 if(!random_token(tmp))return 0;
 int file=openat(pair_dir,tmp,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW,0600);
 if(file<0)return 0;
 FILE *f=fdopen(file,"w");
 if(!f){close(file);unlinkat(pair_dir,tmp,0);return 0;}
 int ok=1;
 for(int i=0;i<PAIRS;i++)if(approved[i].secret[0]&&
    fprintf(f,"%s %s %s\n",approved[i].secret,approved[i].code,approved[i].kind)<0)ok=0;
 if(fflush(f)||fsync(file))ok=0;
 if(fclose(f))ok=0;
 if(!ok||renameat(pair_dir,tmp,pair_dir,"devices")){
  unlinkat(pair_dir,tmp,0);return 0;
 }
 fsync(pair_dir);return 1;
}
static void pair_cookie(int fd,const char *secret){
 char replybuf[512];
 const char *body=*secret?"{\"state\":\"requested\"}":"{\"state\":\"removed\"}";
 int n=snprintf(replybuf,sizeof(replybuf),
  "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nCache-Control: no-store\r\n"
  "Set-Cookie: " DEVICE_COOKIE "%s; Max-Age=%d; Path=/api/remove/; HttpOnly; SameSite=Strict\r\n"
  "Content-Length: %zu\r\nConnection: close\r\n\r\n%s",secret,*secret?31536000:0,strlen(body),body);
 if(n>0&&n<(int)sizeof(replybuf))out(fd,replybuf,n);
}
static void device_rows(sqlite3_str *o,Browser *rows,int n){
 int count=0;
 for(int i=0;i<n;i++)if(rows[i].secret[0])
  sqlite3_str_appendf(o,"%s{\"code\":\"%s\",\"kind\":\"%s\"}",count++?",":"",rows[i].code,rows[i].kind);
}
static void pair_request(int fd,int owner,const Removal *r,Ticket *tickets){
 const char *op=r->pair;
 if(pair_dir<0){tv_reply(fd,"disabled");return;}
 time_t now=time(NULL);
 for(int i=0;i<REQUESTS;i++)if(waiting[i].expires<=now)memset(&waiting[i],0,sizeof(Browser));
 int active=by_secret(approved,PAIRS,r->device),pending=by_secret(waiting,REQUESTS,r->device);
 if(!strcmp(op,"status")){
  sqlite3_str *o=sqlite3_str_new(NULL);
  if(owner==0){
   sqlite3_str_appendall(o,"{\"state\":\"admin\",\"pending\":[");
   device_rows(o,waiting,REQUESTS);
   sqlite3_str_appendall(o,"],\"devices\":[");
   device_rows(o,approved,PAIRS);
   sqlite3_str_appendall(o,"]}");
  }else if(owner>=0)sqlite3_str_appendall(o,"{\"state\":\"fixed\"}");
  else if(active>=0)sqlite3_str_appendf(o,"{\"state\":\"paired\",\"code\":\"%s\"}",approved[active].code);
  else if(pending>=0)sqlite3_str_appendf(o,"{\"state\":\"waiting\",\"code\":\"%s\"}",waiting[pending].code);
  else sqlite3_str_appendall(o,"{\"state\":\"unpaired\"}");
  send_json(fd,o,0);return;
 }
 if(starts(op,"request-")&&pair_kind(op+8)&&owner<0&&active<0){
  if(pending>=0){tv_reply(fd,"requested");return;}
  int slot=vacant(waiting,REQUESTS);
  Browser b={0};char entropy[33];
  if(slot<0||vacant(approved,PAIRS)<0){tv_reply(fd,"full");return;}
  if(!random_token(b.secret)||!random_token(entropy)){tv_reply(fd,"error");return;}
  entropy[8]=0;
  snprintf(b.code,sizeof(b.code),"%08lu",strtoul(entropy,NULL,16)%100000000UL);
  if(by_code(approved,PAIRS,b.code)>=0||by_code(waiting,REQUESTS,b.code)>=0){
   tv_reply(fd,"error");return;
  }
  strcpy(b.kind,op+8);b.expires=now+300;
  waiting[slot]=b;
  pair_cookie(fd,b.secret);return;
 }
 if(!strcmp(op,"cancel")&&pending>=0){
  memset(&waiting[pending],0,sizeof(Browser));pair_cookie(fd,"");return;
 }
 const char *dash=strchr(op,'-'),*code=dash?dash+1:"";
 if(owner==0&&valid_code(code)){
  int idx=by_code(waiting,REQUESTS,code);
  if(idx>=0&&(!strncmp(op,"approve-",8)||!strncmp(op,"deny-",5))){
   if(starts(op,"approve-")){
    int slot=vacant(approved,PAIRS);
    if(slot<0){tv_reply(fd,"full");return;}
    approved[slot]=waiting[idx];
    if(!save_devices()){memset(&approved[slot],0,sizeof(Browser));tv_reply(fd,"error");return;}
   }
   memset(&waiting[idx],0,sizeof(Browser));tv_reply(fd,"updated");return;
  }
 }
 if((owner==0&&starts(op,"revoke-")&&valid_code(code))||(!strcmp(op,"forget")&&active>=0)){
  int i=!strcmp(op,"forget")?active:by_code(approved,PAIRS,code);
  if(i>=0){
   Browser old=approved[i];memset(&approved[i],0,sizeof(Browser));
   if(!save_devices()){approved[i]=old;tv_reply(fd,"error");return;}
   Ticket *ticket=&tickets[MAX_CLIENTS+i];forget(ticket->plan);memset(ticket,0,sizeof(*ticket));
   if(!strcmp(op,"forget"))pair_cookie(fd,"");else tv_reply(fd,"updated");
   return;
  }
 }
 fail(fd,403,"Unavailable",0);
}
