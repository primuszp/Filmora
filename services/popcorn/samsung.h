/* Optional LAN renderer control. The address and label come from the operator,
 * never from HTTP input. Supported Samsung TVs expose /dmr on TCP 9197. */
#define AVT "urn:schemas-upnp-org:service:AVTransport:1"
#define DMR_PATH "/upnp/control/AVTransport1"
#ifndef FILMORA_TEST
#define DMR_PORT 9197
#else
#define DMR_PORT 19197
#endif
typedef struct {Device at; char name[96];} Screen;

static int load_screens(Screen *tv,int limit){
 int f=open(APP "/samsung.conf",O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
 if(f<0)return 0;
 struct stat st;
 if(fstat(f,&st)||!S_ISREG(st.st_mode)||st.st_size>2048){close(f);return 0;}
 FILE *in=fdopen(f,"r");if(!in){close(f);return 0;}
 int n=0;char line[256],host[18],label[96];
 while(n<limit&&fgets(line,sizeof(line),in)){
  if(sscanf(line,"%17[0-9A-Fa-f:.] %95[^\r\n]",host,label)!=2||!parse_device(host,&tv[n].at))continue;
  strcpy(tv[n++].name,label);
 }
 fclose(in);return n;
}
static int tv_request(const Screen *tv,const char *op,const char *args,char *replybuf,size_t cap){
 struct sockaddr_in addr={0};
 addr.sin_family=AF_INET;addr.sin_port=htons(DMR_PORT);addr.sin_addr=tv->at.ip;
 int s=socket(AF_INET,SOCK_STREAM,0);if(s<0)return 0;
 struct timeval timeout={2,0};
 setsockopt(s,SOL_SOCKET,SO_SNDTIMEO,&timeout,sizeof(timeout));
 int ok=0;
 if(connect(s,(struct sockaddr*)&addr,sizeof(addr)))goto end;
 char req[4096],body[3072],host[16];int n;
 if(!inet_ntop(AF_INET,&addr.sin_addr,host,sizeof(host)))goto end;
 if(!op)n=snprintf(req,sizeof(req),"GET /dmr HTTP/1.1\r\nHost: %s:%d\r\nConnection: close\r\n\r\n",host,DMR_PORT);
 else {
  int len=snprintf(body,sizeof(body),"<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:%s xmlns:u=\"" AVT "\"><InstanceID>0</InstanceID>%s</u:%s></s:Body></s:Envelope>",op,args,op);
  if(len<0||len>=(int)sizeof(body))goto end;
  n=snprintf(req,sizeof(req),"POST " DMR_PATH " HTTP/1.1\r\nHost: %s:%d\r\nContent-Type: text/xml; charset=\"utf-8\"\r\nSOAPACTION: \"" AVT "#%s\"\r\nContent-Length: %d\r\nConnection: close\r\n\r\n%s",host,DMR_PORT,op,len,body);
 }
 if(n<0||n>=(int)sizeof(req)||out(s,req,n))goto end;
 timeout.tv_sec=op?5:2;
 setsockopt(s,SOL_SOCKET,SO_RCVTIMEO,&timeout,sizeof(timeout));
 size_t used=0;
 while(used<cap-1){
  ssize_t k=recv(s,replybuf+used,cap-used-1,0);if(k<=0)break;
  used+=k;replybuf[used]=0;
  if(strstr(replybuf,op?"</s:Envelope>":"</root>"))break;
 }
 if(used<12||strncmp(replybuf,"HTTP/1.",7)||strncmp(replybuf+8," 200",4))goto end;
 if(!op)ok=strstr(replybuf,"<manufacturer>Samsung")&&strstr(replybuf,":device:MediaRenderer:")&&strstr(replybuf,"<controlURL>" DMR_PATH "</controlURL>");
 else {
  char expected[80];snprintf(expected,sizeof(expected),":%sResponse",op);
  ok=strstr(replybuf,expected)!=NULL;
 }
 end:close(s);return ok;
}
/* Settles the address of the screen. Only a Samsung renderer counts as found. */
static int tv_online(Screen *tv,char *buf,size_t cap){
 if(tv->at.ip.s_addr)return tv_request(tv,NULL,NULL,buf,cap);
 /* A TV on Wi-Fi may need a few seconds to answer the sweep. */
 for(time_t end=0;;usleep(250000)){
  for(int i=0;find_address(&tv->at.mac,i,&tv->at.ip);i++)
   if(tv_request(tv,NULL,NULL,buf,cap))return 1;
  if(!end){if(!sweep_lan())return 0;end=time(NULL)+4;}
  else if(time(NULL)>=end)return 0;
 }
}
static int tv_element(const char *data,const char *tag,char *dst,size_t cap){
 char start[64],end[64];snprintf(start,sizeof(start),"<%s>",tag);snprintf(end,sizeof(end),"</%s>",tag);
 const char *p=strstr(data,start);if(!p)return 0;
 p+=strlen(start);const char *q=strstr(p,end);
 if(!q||(size_t)(q-p)>=cap)return 0;
 memcpy(dst,p,q-p);dst[q-p]=0;return 1;
}
static void tv_reply(int fd,const char *state){
 char result[96];snprintf(result,sizeof(result),"{\"state\":\"%s\"}",state);
 reply(fd,200,"OK","application/json",result,0);
}
static void tv_action(int fd,const char *path,int post){
 Screen screens[4];int count=load_screens(screens,4);
 if(!strcmp(path,"/api/tv")&&!post){
  sqlite3_str *o=sqlite3_str_new(NULL);sqlite3_str_appendall(o,"[");
  for(int i=0;i<count;i++){
   sqlite3_str_appendf(o,"%s{\"id\":%d,",i?",":"",i+1);
   jkey(o,"name",screens[i].name);sqlite3_str_appendchar(o,1,'}');
  }
  sqlite3_str_appendall(o,"]");send_json(fd,o,0);return;
 }
 if(!starts(path,"/api/tv/")||path[8]<'1'||path[8]>'0'+count||path[9]!='/'){
  fail(fd,404,"TV unavailable",0);return;
 }
 Screen *tv=&screens[path[8]-'1'];const char *action=path+10;
 int id=id_path(action,"play/"),start=id>0,pause=0,stop=0,status=0;
 if(!start){id=id_path(action,"pause/");pause=id>0;}
 if(id<0){id=id_path(action,"stop/");stop=id>0;}
 if(id<0){id=id_path(action,"status/");status=id>0;}
 if(id<1||status==post){fail(fd,405,"Invalid TV command",0);return;}
 const char *type=NULL;
 if(start){
  sqlite3 *db=database(1);sqlite3_stmt *s=NULL;
  if(db&&prepare(db,&s,video_query,id)&&sqlite3_step(s)==SQLITE_ROW){
   const char *p=txt(s,0);
   if(strlen(p)==(size_t)sqlite3_column_bytes(s,0)&&playable(p))type=mime(p,0);
  }
  if(s)sqlite3_finalize(s);if(db)sqlite3_close(db);
  if(!type){fail(fd,404,"Video unavailable",0);return;}
 }
 alarm(17);
 char buf[16384],state[48],current[512],uri[128];
 snprintf(uri,sizeof(uri),"%svideo/%d",origin,id);
 if(!tv_online(tv,buf,sizeof(buf)) ||
    !tv_request(tv,"GetTransportInfo","",buf,sizeof(buf)) ||
    !tv_element(buf,"CurrentTransportState",state,sizeof(state))){
  tv_reply(fd,"offline");return;
 }
 int idle=!strcmp(state,"NO_MEDIA_PRESENT")||!strcmp(state,"STOPPED");
 int playing=!strcmp(state,"PLAYING"),paused=!strcmp(state,"PAUSED_PLAYBACK");
 if(!idle){
  if(!tv_request(tv,"GetMediaInfo","",buf,sizeof(buf))||
     !tv_element(buf,"CurrentURI",current,sizeof(current))||strcmp(current,uri)){
   tv_reply(fd,"busy");return;
  }
 }
 if(status){tv_reply(fd,idle?"stopped":playing?"playing":paused?"paused":"loading");return;}
 if(!start&&idle){tv_reply(fd,"stopped");return;}
 if(start&&idle){
  char args[2048];
  int n=snprintf(args,sizeof(args),
   "<CurrentURI>%s</CurrentURI><CurrentURIMetaData>"
   "&lt;DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\"&gt;"
   "&lt;item id=\"%d\" parentID=\"0\" restricted=\"1\"&gt;&lt;dc:title&gt;Filmora %d&lt;/dc:title&gt;"
   "&lt;upnp:class&gt;object.item.videoItem.movie&lt;/upnp:class&gt;"
   "&lt;res protocolInfo=\"http-get:*:%s:*\"&gt;%s&lt;/res&gt;&lt;/item&gt;&lt;/DIDL-Lite&gt;</CurrentURIMetaData>",
   uri,id,id,type,uri);
  if(n<0||n>=(int)sizeof(args)||!tv_request(tv,"SetAVTransportURI",args,buf,sizeof(buf))){
   tv_reply(fd,"rejected");return;
  }
 }else if(start&&!paused){tv_reply(fd,playing?"playing":"loading");return;}
 const char *op=stop?"Stop":pause?"Pause":"Play";
 int ok=tv_request(tv,op,start?"<Speed>1</Speed>":"",buf,sizeof(buf));
 tv_reply(fd,!ok?"rejected":stop?"stopped":pause?"paused":"loading");
}
