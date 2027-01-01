/* Optional film removal. Only the small serial worker runs as the media owner.
 * Clients supply an ID and a one-use preview token, never a filesystem path. */
#include <time.h>
#define MAX_ITEMS 512
#define MAX_CLIENTS 12
typedef struct { char *path; struct stat st; } Item;
typedef struct { int n, media, shared; Item items[MAX_ITEMS]; char title[1024]; struct stat db; } Plan;
typedef struct { int id; char token[33]; time_t expires; Plan *plan; } Ticket;
typedef struct { int id; char token[33],device[33],pair[32]; } Removal;
static int removal_channel=-1;
static Device owners[MAX_CLIENTS];
static int owner_count=0;
static int owner_index(int fd){
 struct sockaddr_in a;socklen_t n=sizeof(a);
 if(getpeername(fd,(struct sockaddr*)&a,&n)||a.sin_family!=AF_INET)return -1;
 for(int i=0;i<owner_count;i++)if(is_device(&owners[i],a.sin_addr))return i;
 return -1;
}
static void forget(Plan *p){
 if(p){for(int i=0;i<p->n;i++)free(p->items[i].path);free(p);}
}
static int same_file(const struct stat *a,const struct stat *b){
 return a->st_dev==b->st_dev&&a->st_ino==b->st_ino&&a->st_mode==b->st_mode&&
  a->st_size==b->st_size&&a->st_mtime==b->st_mtime&&a->st_ctime==b->st_ctime&&
  a->st_mtim.tv_nsec==b->st_mtim.tv_nsec&&a->st_ctim.tv_nsec==b->st_ctim.tv_nsec;
}
static int same_plan(const Plan *a,const Plan *b){
 if(!a||!b||strcmp(a->title,b->title)||!same_file(&a->db,&b->db)||a->n!=b->n)return 0;
 for(int i=0;i<a->n;i++)
  if(strcmp(a->items[i].path,b->items[i].path)||!same_file(&a->items[i].st,&b->items[i].st))return 0;
 return 1;
}
static int component_ok(const char *s){
 if(!*s||!strcmp(s,".")||!strcmp(s,"..")||strchr(s,'\\'))return 0;
 for(;*s;s++)if((unsigned char)*s<32)return 0;
 return 1;
}
static int open_parent(const char *path,char *leaf){
 char work[PATH_MAX];
 if(!*path||strlen(path)>=sizeof(work))return -1;
 strcpy(work,path);
 int d=dup(rootfd);
 char *p=work,*next;
 while(d>=0){
  next=strchr(p,'/');if(next)*next=0;
  if(!component_ok(p)||strlen(p)>NAME_MAX){close(d);return -1;}
  if(!next){strcpy(leaf,p);return d;}
  int k=openat(d,p,O_DIRECTORY|O_RDONLY|O_NOFOLLOW);
  close(d);d=k;p=next+1;
 }
 return -1;
}
static int remember(Plan *p,const char *path,struct stat *st){
 for(int i=0;i<p->n;i++)if(!strcmp(p->items[i].path,path))return 1;
 if(p->n==MAX_ITEMS||st->st_dev!=p->db.st_dev||(!S_ISDIR(st->st_mode)&&
    (!S_ISREG(st->st_mode)||st->st_nlink!=1)))return 0;
 Item *it=&p->items[p->n];
 it->path=strdup(path);if(!it->path)return 0;
 it->st=*st;p->n++;return 1;
}
static int run_sql(sqlite3 *db,const char *s){
 return sqlite3_exec(db,s,NULL,NULL,NULL)==SQLITE_OK;
}
static int scalar(sqlite3 *db,const char *sql,int id){
 sqlite3_stmt *s=NULL;int result=-1;
 if(prepare(db,&s,sql,id)&&sqlite3_step(s)==SQLITE_ROW)result=sqlite3_column_int(s,0);
 sqlite3_finalize(s);return result;
}
static int valid_text(sqlite3_stmt *s,int i){
 return (int)strlen(txt(s,i))==sqlite3_column_bytes(s,i);
}
static int protected_path(sqlite3 *db,const char *path){
 sqlite3_stmt *s=NULL;
 int known=1;
 if(prepare(db,&s,"SELECT 1 FROM keep_path WHERE path=?1",-1)&&
    sqlite3_bind_text(s,1,path,-1,SQLITE_TRANSIENT)==SQLITE_OK)
    known=sqlite3_step(s)!=SQLITE_DONE;
 sqlite3_finalize(s);return known;
}
static int auxiliary(const char *name){
 static const char *types[]={"srt","sub","idx","ass","ssa","smi","vtt","sup","nfo","txt","xml",
  "jpg","jpeg","png","webp","bmp","tbn","sfv","md5","srr","ac3","dts","mka","aac","flac","m4a",NULL};
 for(int i=0;types[i];i++)if(!strcasecmp(extension(name),types[i]))return 1;
 return 0;
}
/* In a shared folder "Rocky.II.srt" belongs to "Rocky.II.mkv", not to "Rocky.mkv". */
static int longer_match(int dir,const char *movie,const char *name){
 int copy=openat(dir,".",O_RDONLY|O_DIRECTORY);DIR *d=copy<0?NULL:fdopendir(copy);
 if(!d){if(copy>=0)close(copy);return 1;}
 size_t stem=strrchr(movie,'.')-movie;int found=0;struct dirent *e;
 while(!found&&(e=readdir(d))){
  if(!mime(e->d_name,0))continue;
  size_t n=strrchr(e->d_name,'.')-e->d_name;
  found=n>stem&&!strncmp(e->d_name,name,n)&&name[n]=='.';
 }
 closedir(d);return found;
}
/* Scan post-order. Any unrelated video, shared path or unknown item makes
 * the directory shared. Never recursively unlink a directory. */
static int collect(sqlite3 *db,Plan *p,int dir,const char *path,const char *movie,int depth,int shared){
 if(depth>10){close(dir);return 0;}
 DIR *d=fdopendir(dir);
 if(!d){close(dir);return 0;}
 int ok=1;
 size_t stem=strrchr(movie,'.')-movie;
 for(;;){
  errno=0;struct dirent *e=readdir(d);
  if(!e){if(errno)ok=0;break;}
  char *name=e->d_name;
  if(!strcmp(name,".")||!strcmp(name,".."))continue;
  if(shared&&(strncmp(movie,name,stem)||name[stem]!='.'||!auxiliary(name)||longer_match(dirfd(d),movie,name)))continue;
  char full[PATH_MAX];struct stat st;
  if(!component_ok(name)||snprintf(full,sizeof(full),"%s/%s",path,name)>=(int)sizeof(full)||
     fstatat(dir,name,&st,AT_SYMLINK_NOFOLLOW)||st.st_dev!=p->db.st_dev||
     (!S_ISDIR(st.st_mode)&&!S_ISREG(st.st_mode))){ok=0;break;}
  if(S_ISDIR(st.st_mode)){
   if(shared)continue;
   int sub=openat(dir,name,O_DIRECTORY|O_RDONLY|O_NOFOLLOW);
   if(sub<0||!collect(db,p,sub,full,movie,depth+1,0)||!remember(p,full,&st)){ok=0;break;}
  }else if(depth||strcmp(name,movie)){
   if(!auxiliary(name)||protected_path(db,full)){
    if(!shared)p->shared=1;
   }else if(!remember(p,full,&st)){ok=0;break;}
  }
 }
 closedir(d);return ok;
}
static int movie_files(sqlite3 *db,Plan *p,const char *path){
 if(!starts(path,video_prefix)||!mime(path,0)||strlen(path)>=PATH_MAX)return 0;
 char leaf[NAME_MAX+1],parent[PATH_MAX];struct stat st,folder;
 int d=open_parent(path,leaf);
 if(d<0)return errno==ENOENT;
 if(fstatat(d,leaf,&st,AT_SYMLINK_NOFOLLOW)){
  int missing=errno==ENOENT;close(d);return missing;
 }
 if(!S_ISREG(st.st_mode)||protected_path(db,path)||!remember(p,path,&st)||fstat(d,&folder)){
  close(d);return 0;
 }
 p->media++;
 strcpy(parent,path);*strrchr(parent,'/')=0;
 int old=p->n;
 int shared=strlen(parent)<=strlen(video_prefix)||!strchr(parent+strlen(video_prefix),'/');
 int previous=p->shared;p->shared=shared;
 if(!shared){
  int copy=openat(d,".",O_RDONLY|O_DIRECTORY);
  if(copy<0||!collect(db,p,copy,parent,leaf,0,0)){close(d);return 0;}
 }
 if(p->shared){
  while(p->n>old)free(p->items[--p->n].path);
  return collect(db,p,d,parent,leaf,0,1);
 }
 close(d);p->shared=previous;
 return remember(p,parent,&folder);
}
static int add_art(sqlite3 *db,Plan *p,const char *path){
 if(!*path||protected_path(db,path))return 1;
 if(!mime(path,1)||!(starts(path,"nmj_database/media/video/thumbnail/")||
    starts(path,"nmj_database/media/video/poster/")||starts(path,"nmj_database/media/video/wallpaper/")))return 1;
 char name[NAME_MAX+1];int d=open_parent(path,name);struct stat st;
 if(d<0)return errno==ENOENT;
 int ok=fstatat(d,name,&st,AT_SYMLINK_NOFOLLOW)?errno==ENOENT:
      S_ISREG(st.st_mode)&&remember(p,path,&st);
 close(d);return ok;
}
static int plan_query(sqlite3 *db,Plan *p,const char *query,int id,int art){
 sqlite3_stmt *s=NULL;
 if(!prepare(db,&s,query,id))return 0;
 int rc;
 while((rc=sqlite3_step(s))==SQLITE_ROW){
  if(!valid_text(s,0)||!(art?add_art(db,p,txt(s,0)):movie_files(db,p,txt(s,0))))break;
 }
 sqlite3_finalize(s);return rc==SQLITE_DONE;
}
static Plan *build_plan(sqlite3 *db,int id){
 Plan *p=calloc(1,sizeof(Plan));sqlite3_stmt *s=NULL;
 if(!p)return NULL;
 if(lstat(db_path,&p->db)||!S_ISREG(p->db.st_mode)||p->db.st_nlink!=1||
    !prepare(db,&s,"SELECT TITLE FROM listing WHERE ID=?1 AND TITLE_TYPE='1'",id)||
    sqlite3_step(s)!=SQLITE_ROW||!valid_text(s,0)||!*txt(s,0)||strlen(txt(s,0))>=sizeof(p->title))goto bad;
 strcpy(p->title,txt(s,0));
 if(sqlite3_step(s)!=SQLITE_DONE)goto bad;
 sqlite3_finalize(s);s=NULL;
 if(scalar(db,"SELECT count(*) FROM listing WHERE ID=?1",id)!=1||
    scalar(db,"SELECT count(*) FROM EPISODES WHERE SERIES_ID=?1 OR EPISODE_ID=?1 OR SEASON_ID=?1",id)!=0||
    scalar(db,"SELECT count(*) FROM sqlite_master WHERE type IN ('trigger','view') OR sql LIKE 'CREATE VIRTUAL%'",-1)!=0||
    scalar(db,"SELECT count(*) FROM DB_VERSION WHERE VERSION='2.0.0'",-1)!=1)return forget(p),NULL;
 char *sql=sqlite3_mprintf(
  "CREATE TEMP TABLE chosen(id INTEGER PRIMARY KEY);"
  "INSERT INTO chosen SELECT VIDEOS_ID FROM SHOWS_VIDEOS WHERE SHOWS_ID=%d;"
  "CREATE TEMP TABLE keep_path(path TEXT PRIMARY KEY);"
  "INSERT OR IGNORE INTO keep_path SELECT path FROM files WHERE sid!=%d;"
  "INSERT OR IGNORE INTO keep_path SELECT PATH FROM VIDEOS WHERE ID NOT IN chosen;"
  "INSERT OR IGNORE INTO keep_path SELECT PATH FROM PHOTOS;"
  "INSERT OR IGNORE INTO keep_path SELECT PATH FROM SONGS;"
  "INSERT OR IGNORE INTO keep_path SELECT THUMBNAIL FROM VIDEO_BOOKMARKS WHERE VIDEOS_ID NOT IN chosen;"
  "INSERT OR IGNORE INTO keep_path SELECT FILE_NAME FROM VIDEO_SUBTITLES WHERE VIDEOS_ID NOT IN chosen;"
  "INSERT OR IGNORE INTO keep_path SELECT LANGUAGE FROM VIDEO_SUBTITLES WHERE VIDEOS_ID NOT IN chosen;"
  "INSERT OR IGNORE INTO keep_path SELECT POSTER FROM VIDEO_POSTERS WHERE ID!=%d;"
  "INSERT OR IGNORE INTO keep_path SELECT THUMBNAIL FROM VIDEO_POSTERS WHERE ID!=%d;"
  "INSERT OR IGNORE INTO keep_path SELECT WALLPAPER FROM VIDEO_POSTERS WHERE ID!=%d;",id,id,id,id,id);
 int ok=sql&&run_sql(db,sql);sqlite3_free(sql);
 if(!ok||scalar(db,"SELECT count(*) FROM SHOWS_VIDEOS WHERE VIDEOS_ID IN chosen AND SHOWS_ID!=?1",id)!=0||
    scalar(db,"SELECT count(*) FROM SHOWS WHERE POSTERS_ID=?1 AND ID!=?1",id)!=0||
    scalar(db,"SELECT count(*) FROM FAVOURITES WHERE MEDIA_ID=?1 OR MEDIA_ID IN chosen",id)!=0||
    !plan_query(db,p,"SELECT path FROM files WHERE sid=?1 ORDER BY path",id,0)||!p->media||
    !plan_query(db,p,"SELECT POSTER FROM VIDEO_POSTERS WHERE ID=?1 UNION SELECT THUMBNAIL FROM VIDEO_POSTERS WHERE ID=?1 UNION SELECT WALLPAPER FROM VIDEO_POSTERS WHERE ID=?1 UNION SELECT THUMBNAIL FROM VIDEO_BOOKMARKS WHERE VIDEOS_ID IN chosen",id,1))goto bad;
 return p;
bad:
 sqlite3_finalize(s);forget(p);return NULL;
}
static int unlink_records(sqlite3 *db,int id){
 const char *statements[]={
  "DELETE FROM VIDEO_BOOKMARKS WHERE VIDEOS_ID IN chosen",
  "DELETE FROM VIDEO_SUBTITLES WHERE VIDEOS_ID IN chosen",
  "DELETE FROM MOVIE_LAST_OPEN WHERE VIDEOS_ID IN chosen",
  "DELETE FROM TV_LAST_OPEN WHERE VIDEOS_ID IN chosen",
  "DELETE FROM VIDEO_PROPERTIES WHERE ID IN chosen",
  "DELETE FROM SHOWS_VIDEOS WHERE SHOWS_ID=?1",
  "DELETE FROM VIDEOS WHERE ID IN chosen",
  "DELETE FROM SHOWS_GENRES WHERE SHOWS_ID=?1",
  "DELETE FROM SHOWS_PERSONS WHERE SHOWS_ID=?1",
  "DELETE FROM SHOWS_KEYWORDS WHERE SHOWS_ID=?1",
  "DELETE FROM SHOW_GROUPS_SHOWS WHERE SHOWS_ID=?1",
  "DELETE FROM SYNOPSISES WHERE ID=?1",
  "DELETE FROM VIDEO_POSTERS WHERE ID=?1",
  "DELETE FROM SHOWS WHERE ID=?1 AND TITLE_TYPE='1'",NULL};
 for(int i=0;statements[i];i++){
  sqlite3_stmt *s=NULL;
  if(!prepare(db,&s,statements[i],id))return 0;
  int rc=sqlite3_step(s);sqlite3_finalize(s);if(rc!=SQLITE_DONE)return 0;
 }
 return scalar(db,"SELECT count(*) FROM SHOWS WHERE ID=?1",id)==0;
}
static int random_token(char *out){
 unsigned char b[16];
 int f=open("/dev/urandom",O_RDONLY);
 if(f<0)return 0;
 int ok=read(f,b,sizeof(b))==sizeof(b);close(f);
 if(ok)for(size_t i=0;i<sizeof(b);i++)sprintf(out+i*2,"%02x",b[i]);
 return ok;
}
static int checked_parent(Item *it,int dir,char *leaf){
 int d=open_parent(it->path,leaf);struct stat st;
 if(d<0)return -1;
 if(fstatat(d,leaf,&st,AT_SYMLINK_NOFOLLOW)||st.st_ino!=it->st.st_ino||st.st_dev!=it->st.st_dev||
   (dir?!S_ISDIR(st.st_mode):(!same_file(&it->st,&st)||st.st_nlink!=1))){close(d);return -1;}
 return d;
}
/* Files stay recoverable until SQLite commits. The manifest also identifies
 * unfinished moves after power loss. Never replace a newly created file. */
static const char *apply_plan(sqlite3 *db,Plan *p,int id){
 char nonce[33],stage[80],name[24],leaf[NAME_MAX+1];
 if(!random_token(nonce))return "blocked";
 snprintf(stage,sizeof(stage),".filmora-pending-%s",nonce);
 if(mkdirat(rootfd,stage,0700))return "blocked";
 int bucket=openat(rootfd,stage,O_DIRECTORY|O_NOFOLLOW|O_RDONLY);
 if(bucket<0)return "recovery";
 int ok=1,committed=0,moved=0;
 int manifest=openat(bucket,"manifest",O_CREAT|O_EXCL|O_WRONLY|O_NOFOLLOW,0600);
 FILE *fp=manifest<0?NULL:fdopen(manifest,"w");
 if(!fp){if(manifest>=0)close(manifest);close(bucket);return "recovery";}
 if(fprintf(fp,"Filmora %d\n",id)<0)ok=0;
 for(int i=0;i<p->n;i++)if(fprintf(fp,"%d %s\n",i,p->items[i].path)<0)ok=0;
 if(fflush(fp)||fsync(manifest))ok=0;
 if(fclose(fp))ok=0;
 for(int i=0;ok&&i<p->n;i++){
  Item *it=&p->items[i];
  if(S_ISDIR(it->st.st_mode))continue;
  snprintf(name,sizeof(name),"%d",i);
  int d=checked_parent(it,0,leaf);
  if(d<0){ok=0;break;}
  if(renameat(d,leaf,bucket,name))ok=0;
  else{
   moved=i+1;struct stat st;
   if(fstatat(bucket,name,&st,AT_SYMLINK_NOFOLLOW)||st.st_ino!=it->st.st_ino||
      st.st_dev!=it->st.st_dev||!S_ISREG(st.st_mode)||st.st_nlink!=1||fsync(d))ok=0;
  }
  close(d);
 }
 if(ok&&!fsync(bucket)&&unlink_records(db,id)&&run_sql(db,"COMMIT"))committed=1;
 if(!committed)run_sql(db,"ROLLBACK");
 /* The optional queue holds no paths or credentials. A failed notification
  * must never turn a committed removal into a failed client response. */
 else if(mkdir(APP "/readymedia/pending",0700)&&errno!=EEXIST&&errno!=ENOENT)
  perror("ReadyMedia queue");
 int clean=1;
 for(int i=moved-1;i>=0;i--){
  Item *it=&p->items[i];if(S_ISDIR(it->st.st_mode))continue;
  snprintf(name,sizeof(name),"%d",i);
  if(committed){if(unlinkat(bucket,name,0))clean=0;}
  else{
   int d=open_parent(it->path,leaf);
   if(d<0||linkat(bucket,name,d,leaf,0)||unlinkat(bucket,name,0))clean=0;
   if(d>=0)close(d);
  }
 }
 if(committed)for(int i=0;i<p->n;i++){
  Item *it=&p->items[i];if(!S_ISDIR(it->st.st_mode))continue;
  int d=checked_parent(it,1,leaf);
  if(d<0||unlinkat(d,leaf,AT_REMOVEDIR))clean=0;
  if(d>=0)close(d);
 }
 if(clean&&unlinkat(bucket,"manifest",0))clean=0;
 close(bucket);if(clean&&unlinkat(rootfd,stage,AT_REMOVEDIR))clean=0;
 if(!clean)return committed?"cleanup":"recovery";
 return committed?"deleted":"blocked";
}
static void preview_json(int fd,int id,Ticket *ticket){
 Plan *p=ticket->plan;sqlite3_str *o=sqlite3_str_new(NULL);long long bytes=0;
 sqlite3_str_appendf(o,"{\"id\":%d,\"state\":\"preview\",",id);
 jkey(o,"title",p->title);sqlite3_str_appendall(o,",");jkey(o,"token",ticket->token);
 sqlite3_str_appendall(o,",\"paths\":[");
 for(int i=0;i<p->n;i++){
  if(i)sqlite3_str_appendall(o,",");
  js(o,p->items[i].path);
  if(!S_ISDIR(p->items[i].st.st_mode))bytes+=p->items[i].st.st_size;
 }
 sqlite3_str_appendf(o,"],\"bytes\":%lld,\"shared\":%s}",bytes,p->shared?"true":"false");
 send_json(fd,o,0);
}
static void removal_action(int fd,Removal *request,Ticket *ticket){
 int id=request->id,confirm=request->token[0]!=0;
 if(id<1||(confirm&&(ticket->id!=id||!ticket->plan||time(NULL)>=ticket->expires||
     memcmp(request->token,ticket->token,sizeof(ticket->token))))){
  tv_reply(fd,"expired");return;
 }
 Plan *before=ticket->plan;memset(ticket,0,sizeof(*ticket));
 sqlite3 *db=NULL;Plan *p=NULL;
 const char *result="blocked";
 struct stat st;
 if(fstatat(rootfd,"nmj_database",&st,AT_SYMLINK_NOFOLLOW)||!S_ISDIR(st.st_mode)||
    lstat(db_path,&st)||!S_ISREG(st.st_mode)||st.st_nlink!=1)goto finish;
 int flags=confirm?SQLITE_OPEN_READWRITE:SQLITE_OPEN_READONLY;
 if(sqlite3_open_v2(db_path,&db,flags|SQLITE_OPEN_NOFOLLOW,NULL)!=SQLITE_OK)goto finish;
 sqlite3_busy_timeout(db,1200);sqlite3_db_config(db,SQLITE_DBCONFIG_DEFENSIVE,1,NULL);
 if(!run_sql(db,"PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA synchronous=FULL;")||
    !run_sql(db,confirm?"BEGIN IMMEDIATE":"BEGIN")||!run_sql(db,FILMORA_CATALOG)||
    !run_sql(db,"PRAGMA query_only=OFF;"))goto finish;
 p=build_plan(db,id);
 if(!p)goto finish;
 if(confirm){
  result=same_plan(before,p)?apply_plan(db,p,id):"changed";
 }else if(random_token(ticket->token)){
  ticket->id=id;ticket->expires=time(NULL)+120;ticket->plan=p;p=NULL;
  preview_json(fd,id,ticket);result=NULL;
 }
finish:
 if(db)sqlite3_close(db);
 forget(before);forget(p);
 if(result)tv_reply(fd,result);
}
#include "browser_pair.h"
/* Only this process keeps root. It accepts two fixed one-byte commands from the
 * media worker, so a client never supplies a path, an argument or a program. */
static int power_channel=-1;
static int power_command(const char *op){return !strcmp(op,"reboot")||!strcmp(op,"poweroff");}
/* tools/sync_library.py --watch on the management computer does the work and owns this folder. */
#define SYNC_DIR ".filmora-sync"
static int sync_command(const char *op){return !strcmp(op,"scan")||!strcmp(op,"add");}
static void sync_action(int fd,const char *op){
 char id[33],line[48],reply_text[80];int ok=0;
 int dir=openat(rootfd,SYNC_DIR,O_RDONLY|O_DIRECTORY|O_NOFOLLOW);
 if(dir<0){tv_reply(fd,"unavailable");return;}
 int f=random_token(id)?openat(dir,"request.new",O_WRONLY|O_CREAT|O_TRUNC|O_NOFOLLOW,0644):-1;
 if(f>=0){
  int n=snprintf(line,sizeof(line),"%s %s\n",op,id);
  ok=write(f,line,n)==n;
  if(close(f))ok=0;
  if(ok&&renameat(dir,"request.new",dir,"request"))ok=0;
 }
 close(dir);
 if(!ok){tv_reply(fd,"error");return;}
 snprintf(reply_text,sizeof(reply_text),"{\"state\":\"accepted\",\"id\":\"%s\"}",id);
 reply(fd,200,"OK","application/json",reply_text,0);
}
static void power_worker(int in){
 char op;ssize_t n;
 while((n=read(in,&op,1))==1||(n<0&&errno==EINTR)){
  if(n!=1||(op!='r'&&op!='p'))continue;
#ifdef FILMORA_TEST
  int f=open(APP "/power.test",O_WRONLY|O_CREAT|O_APPEND,0600);
  if(f>=0){if(write(f,&op,1)!=1)perror("power");close(f);}
#else
  sleep(1);sync(); /* Let the reply reach the client first. */
  const char *cmd=op=='r'?"/sbin/reboot":"/sbin/poweroff";
  execl(cmd,cmd,(char*)NULL);perror("power");
#endif
 }
}
static void removal_worker(int sock){
 pair_dir=load_devices();
 Ticket tickets[MAX_CLIENTS+PAIRS]={0};
 for(;;){
  union { struct cmsghdr align; char data[CMSG_SPACE(sizeof(int))]; } c;
  Removal r={0};struct iovec io={&r,sizeof(r)};
  struct msghdr m={0};m.msg_iov=&io;m.msg_iovlen=1;m.msg_control=c.data;m.msg_controllen=sizeof(c);
  ssize_t n=recvmsg(sock,&m,0);
  if(n<0&&errno==EINTR)continue;
  if(n<=0)break;
  struct cmsghdr *h=CMSG_FIRSTHDR(&m);
  if(!h||h->cmsg_level!=SOL_SOCKET||h->cmsg_type!=SCM_RIGHTS||h->cmsg_len!=CMSG_LEN(sizeof(int)))continue;
  int fd;memcpy(&fd,CMSG_DATA(h),sizeof(fd));
  int slot=owner_index(fd);
  if(n==sizeof(r)){
   if(power_command(r.pair)||sync_command(r.pair)){
    if(slot<0&&(pair_dir<0||by_secret(approved,PAIRS,r.device)<0))fail(fd,403,"Unavailable",0);
    else if(sync_command(r.pair))sync_action(fd,r.pair);
    else tv_reply(fd,write(power_channel,r.pair,1)==1?"accepted":"error");
   }else if(r.pair[0])pair_request(fd,slot,&r,tickets);
   else{
    if(slot<0&&pair_dir>=0){
     int i=by_secret(approved,PAIRS,r.device);
     if(i>=0)slot=MAX_CLIENTS+i;
    }
    if(slot>=0)removal_action(fd,&r,&tickets[slot]);
    else fail(fd,403,"Unavailable",0);
   }
  }
  close(fd);
 }
}
static void start_removal(int srv,int web){
 int file=open(APP "/delete.allow",O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
 if(file<0)return;
 struct stat st;
 if(fstat(file,&st)||!S_ISREG(st.st_mode)||(st.st_mode&022)||st.st_size>1024
#ifndef FILMORA_TEST
    ||st.st_uid!=0
#endif
 ){close(file);return;}
 FILE *f=fdopen(file,"r");if(!f){close(file);return;}
 char line[64];
 while(owner_count<MAX_CLIENTS&&fgets(line,sizeof(line),f)){
  line[strcspn(line,"\r\n")]=0;
  if(parse_device(line,&owners[owner_count]))owner_count++;
 }
 fclose(f);
 int pair[2],power[2];
 if(!owner_count||socketpair(AF_UNIX,SOCK_SEQPACKET,0,pair))return;
 if(!pipe(power)){
  pid_t helper=fork();
  if(!helper){
   close(pair[0]);close(pair[1]);close(power[1]);close(srv);if(web>=0)close(web);
   power_worker(power[0]);_exit(0);
  }
  close(power[0]);power_channel=power[1];
 }
 pid_t worker=fork();
 if(!worker){
  close(pair[0]);close(srv);if(web>=0)close(web);
#ifndef FILMORA_TEST
  if(setgroups(0,NULL)||setgid(1001)||setuid(1001)||geteuid()!=1001)_exit(7);
#endif
  rootfd=open(media_root,O_RDONLY|O_DIRECTORY);
  if(rootfd<0)_exit(8);
  removal_worker(pair[1]);_exit(0);
 }
 close(pair[1]);if(power_channel>=0){close(power_channel);power_channel=-1;}
 if(worker>0)removal_channel=pair[0];else close(pair[0]);
}
static void forward_removal(int fd,int id,const char *token,const char *device,const char *pair){
 if(pair?(!*pair||strlen(pair)>=32):(id<1||(token&&!valid_secret(token)))){
  fail(fd,403,"Unavailable",0);return;
 }
 Removal r={0};r.id=id;if(token)strcpy(r.token,token);
 if(device&&valid_secret(device))strcpy(r.device,device);
 if(pair)strcpy(r.pair,pair);
 struct iovec io={&r,sizeof(r)};
 union { struct cmsghdr align; char data[CMSG_SPACE(sizeof(int))]; } c;
 struct msghdr m={0};m.msg_iov=&io;m.msg_iovlen=1;m.msg_control=c.data;m.msg_controllen=sizeof(c);
 struct cmsghdr *h=CMSG_FIRSTHDR(&m);h->cmsg_level=SOL_SOCKET;h->cmsg_type=SCM_RIGHTS;
 h->cmsg_len=CMSG_LEN(sizeof(int));memcpy(CMSG_DATA(h),&fd,sizeof(fd));
 if(sendmsg(removal_channel,&m,MSG_DONTWAIT|MSG_NOSIGNAL)!=sizeof(r))fail(fd,503,"Removal unavailable",0);
}
