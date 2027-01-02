/* Local media catalogue, Popcorn Hour A-210.
 * The HTTP worker stays read-only. Movie removal is opt-in and isolated. */
#define _GNU_SOURCE
#define _FILE_OFFSET_BITS 64
#include <sys/types.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <sys/sendfile.h>
#include <sys/statvfs.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <netinet/ether.h>
#include <sys/mman.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <unistd.h>
#include <signal.h>
#include <grp.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <strings.h>
#include <limits.h>
#include <ctype.h>
#include <dirent.h>
#include <poll.h>
#include <time.h>
#include "sqlite3.h"
#include "filmora-config.h"
#ifdef FILMORA_TEST
#define APP "."
#define NEIGHBOURS "arp"
#else
#define APP "/persistfs/pch-jukebox"
#define NEIGHBOURS "/proc/net/arp"
#endif
static char db_path[PATH_MAX],video_prefix[NAME_MAX+2],origin[48],origin80[48],html_headers[1024];
static const char *library, *media_root;
static struct in_addr bind_ip;
static uint32_t network;
#ifndef FILMORA_TV
#define FILMORA_TV 0U
#endif
#define PORT 8095
#define VERSION "0.16.1"
#define MAXWORKERS 10
static int rootfd=-1;
static int tv_diag=0;
static void tvlog(const char *msg){if(tv_diag){fprintf(stderr,"TV %s\n",msg);fflush(stderr);}}
static int out(int fd,const void *v,size_t n){
 const char *p=v;while(n){ssize_t k=send(fd,p,n,MSG_NOSIGNAL);if(k<0&&errno==EINTR)continue;if(k<=0)return -1;p+=k;n-=k;}return 0;
}
static void reply(int fd,int status,const char *reason,const char *type,const char *data,int head){
 char h[1024];size_t n=strlen(data);if(tv_diag){fprintf(stderr,"TV reply %d\n",status);fflush(stderr);}int m=snprintf(h,sizeof(h),
 "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %zu\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n",status,reason,type,n);
 if(m>0&&(size_t)m<sizeof(h)&&out(fd,h,m)==0&&!head)out(fd,data,n);
}
static void fail(int fd,int status,const char *msg,int head){
 reply(fd,status,status==403?"Forbidden":status==404?"Not Found":status==405?"Method Not Allowed":status==416?"Range Not Satisfiable":status==503?"Service Unavailable":"Bad Request","text/plain; charset=utf-8",msg,head);
}
static int starts(const char*s,const char*p){return strncmp(s,p,strlen(p))==0;}
/* Walk components with openat and O_NOFOLLOW; never expose arbitrary paths. */
static int walk_file(int base,const char *p){
 if(!p||strlen(p)>=PATH_MAX||!p[0]||p[0]=='/'||strchr(p,'\\'))return -1;
 char tmp[PATH_MAX];strcpy(tmp,p);int fd=dup(base);if(fd<0)return -1;
 char *cur=tmp;
 while(cur){
  char *slash=strchr(cur,'/');if(slash)*slash=0;
  if(!cur[0]||!strcmp(cur,".")||!strcmp(cur,"..")){close(fd);return -1;}
  int next=openat(fd,cur,O_RDONLY|O_NOFOLLOW|O_NONBLOCK|(slash?O_DIRECTORY:0));close(fd);
  if(next<0)return -1;fd=next;if(!slash)break;cur=slash+1;
 }
 struct stat st;if(fstat(fd,&st)||!S_ISREG(st.st_mode)){close(fd);return -1;}return fd;
}
static int open_media(const char *p,int poster){
 if(!p||strlen(p)>=PATH_MAX||!p[0]||p[0]=='/'||strchr(p,'\\'))return -1;
 if(!starts(p,video_prefix)&&!(poster&&starts(p,"nmj_database/media/")))return -1;
 return walk_file(rootfd,p);
}
static const char *mime(const char *p,int poster){
 const char *x=strrchr(p,'.');if(!x)return NULL;
 if(poster){if(!strcasecmp(x,".jpg")||!strcasecmp(x,".jpeg"))return "image/jpeg";if(!strcasecmp(x,".png"))return "image/png";if(!strcasecmp(x,".webp"))return "image/webp";return NULL;}
 if(!strcasecmp(x,".mp4")||!strcasecmp(x,".m4v"))return "video/mp4";
 if(!strcasecmp(x,".mkv"))return "video/x-matroska";
 if(!strcasecmp(x,".avi"))return "video/x-msvideo";
 if(!strcasecmp(x,".mov"))return "video/quicktime";
 if(!strcasecmp(x,".mpg")||!strcasecmp(x,".mpeg")||!strcasecmp(x,".vob"))return "video/mpeg";
 if(!strcasecmp(x,".ts")||!strcasecmp(x,".m2ts"))return "video/mp2t";
 if(!strcasecmp(x,".webm"))return "video/webm";
 return NULL;
}
static const char *extension(const char *p){const char *q=p?strrchr(p,'.'):NULL;return q?q+1:"";}
static int u64(const char *s,const char **end,unsigned long long *v){
 if(!isdigit((unsigned char)*s))return -1;errno=0;char *e;*v=strtoull(s,&e,10);if(errno)return -1;*end=e;return 0;
}
static int getrange(const char *r,off_t size,off_t *a,off_t *z){
 *a=0;*z=size?size-1:0;if(!r)return 0;
 if(size<=0||!starts(r,"bytes="))return -1;
 const char *s=r+6,*e;unsigned long long x,y;
 if(*s=='-'){
  if(u64(s+1,&e,&x)||*e||x==0)return -1;
  *a=x>=(unsigned long long)size?0:size-(off_t)x;return 1;
 }
 if(u64(s,&e,&x)||*e!='-'||x>=(unsigned long long)size)return -1;
 *a=(off_t)x;s=e+1;if(!*s)return 1;
 if(u64(s,&e,&y)||*e||y<x)return -1;
 if(y<(unsigned long long)size)*z=(off_t)y;
 return 1;
}
static const char *known_tag=""; /* If-None-Match of this request */
static void send_file(int fd,int in,const char *type,const char *range,int head,int is_html,int cache){
 struct stat st;if(fstat(in,&st)||!S_ISREG(st.st_mode)){close(in);fail(fd,404,"Nem talalhato.",head);return;}
 off_t a,z;int partial=getrange(range,st.st_size,&a,&z);char h[2048],tag[64]="";
 if(is_html||cache){
  snprintf(tag,sizeof(tag),"\"%llx-%llx\"",(unsigned long long)st.st_mtime,(unsigned long long)st.st_size);
  if(!range&&!strcmp(known_tag,tag)){
   int n=snprintf(h,sizeof(h),"HTTP/1.1 304 Not Modified\r\nETag: %s\r\nConnection: close\r\n\r\n",tag);out(fd,h,n);close(in);return;
  }
 }
 if(partial<0){int n=snprintf(h,sizeof(h),"HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */%lld\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",(long long)st.st_size);out(fd,h,n);close(in);return;}
 long long len=st.st_size?(long long)(z-a+1):0;char cr[160]="";
 if(partial)snprintf(cr,sizeof(cr),"Content-Range: bytes %lld-%lld/%lld\r\n",(long long)a,(long long)z,(long long)st.st_size);
 if(tv_diag){fprintf(stderr,"TV file %s %s\n",partial?"206":"200",is_html?"HTML":"media");fflush(stderr);}
 int n=snprintf(h,sizeof(h),"HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %lld\r\nAccept-Ranges: bytes\r\n%sConnection: close\r\nCache-Control: %s\r\n%s%s%sX-Content-Type-Options: nosniff\r\n%s\r\n",
 partial?"206 Partial Content":"200 OK",type,len,cr,cache?"private, max-age=3600":is_html?"no-cache":"no-store",*tag?"ETag: ":"",tag,*tag?"\r\n":"",is_html?html_headers:"");
 if(n<=0||(size_t)n>=sizeof(h)||out(fd,h,n)||head||!len){close(in);return;}
 off_t pos=a;long long remain=len;int fallback=0;char buf[32768];
 while(remain>0){
  if(!fallback){size_t chunk=remain>524288?524288:(size_t)remain;ssize_t k=sendfile(fd,in,&pos,chunk);
   if(k>0){remain-=k;continue;}if(k<0&&errno==EINTR)continue;
   if(k<0&&(errno==EINVAL||errno==ENOSYS)){fallback=1;if(lseek(in,pos,SEEK_SET)<0)break;}else break;
  }
  size_t chunk=remain>(long long)sizeof(buf)?sizeof(buf):(size_t)remain;ssize_t k=read(in,buf,chunk);
  if(k<0&&errno==EINTR)continue;if(k<=0||out(fd,buf,k))break;remain-=k;
 }close(in);
}
static sqlite3 *database(int overlay){
 sqlite3 *db=NULL;
 if(sqlite3_open_v2(db_path,&db,SQLITE_OPEN_READONLY,NULL)!=SQLITE_OK){if(db)sqlite3_close(db);return NULL;}
 sqlite3_busy_timeout(db,1200);sqlite3_db_config(db,SQLITE_DBCONFIG_DEFENSIVE,1,NULL);
 if(sqlite3_exec(db,overlay?FILMORA_CATALOG:"PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;",NULL,NULL,NULL)!=SQLITE_OK){sqlite3_close(db);return NULL;}
 return db;
}
static const char *txt(sqlite3_stmt *s,int i){const unsigned char*t=sqlite3_column_text(s,i);return t?(const char*)t:"";}
static void js(sqlite3_str *o,const char *s){
 sqlite3_str_appendchar(o,1,'"');
 for(const unsigned char*p=(const unsigned char*)(s?s:"");*p;p++){
  if(*p=='"'||*p=='\\'){sqlite3_str_appendchar(o,1,'\\');sqlite3_str_appendchar(o,1,*p);}
  else if(*p<32)sqlite3_str_appendf(o,"\\u%04x",(unsigned)*p);
  else sqlite3_str_appendchar(o,1,*p);
 }sqlite3_str_appendchar(o,1,'"');
}
static void jkey(sqlite3_str *o,const char *key,const char *val){sqlite3_str_appendf(o,"\"%s\":",key);js(o,val);}
static int prepare(sqlite3 *d,sqlite3_stmt **s,const char *sql,int id){
 int rc=sqlite3_prepare_v2(d,sql,-1,s,NULL);if(rc!=SQLITE_OK)return 0;if(id>=0)sqlite3_bind_int(*s,1,id);return 1;
}
static void send_json(int fd,sqlite3_str *o,int head){
 int err=sqlite3_str_errcode(o);char*s=sqlite3_str_finish(o);
 if(err!=SQLITE_OK||!s){if(s)sqlite3_free(s);fail(fd,503,"Nem sikerult az adatbazis-lekerdezes.",head);return;}
 reply(fd,200,"OK","application/json; charset=utf-8",s,head);sqlite3_free(s);
}
static const char *basic=
 "SELECT s.ID,s.TITLE,s.YEAR,s.RATING,s.TITLE_TYPE,"
 "COALESCE((SELECT group_concat(g.NAME,', ') FROM SHOWS_GENRES sg JOIN VIDEO_GENRES g ON g.ID=sg.GENRES_ID WHERE sg.SHOWS_ID=s.ID),''),"
 "CASE WHEN length(p.THUMBNAIL)>0 OR length(p.POSTER)>0 THEN 1 ELSE 0 END,"
 "CASE WHEN s.TITLE_TYPE='2' THEN (SELECT count(*) FROM EPISODES e WHERE e.SERIES_ID=s.ID) ELSE 1 END, length(p.WALLPAPER)>0,"
 /* Two plain joins: one shared IN list makes SQLite rescan EPISODES for every row, minutes on this CPU. */
 "COALESCE(CASE WHEN s.TITLE_TYPE='2' THEN (SELECT max(v.CREATE_TIME) FROM EPISODES e JOIN SHOWS_VIDEOS x ON x.SHOWS_ID=e.EPISODE_ID "
 "JOIN VIDEOS v ON v.ID=x.VIDEOS_ID WHERE e.SERIES_ID=s.ID) ELSE "
 "(SELECT max(v.CREATE_TIME) FROM SHOWS_VIDEOS x JOIN VIDEOS v ON v.ID=x.VIDEOS_ID WHERE x.SHOWS_ID=s.ID) END,'') "
 "FROM listing s LEFT JOIN VIDEO_POSTERS p ON p.ID=s.ID ";
static void basic_row(sqlite3_str *o,sqlite3_stmt*s){
 sqlite3_str_appendf(o,"{\"id\":%d,",sqlite3_column_int(s,0));jkey(o,"title",txt(s,1));sqlite3_str_appendchar(o,1,',');jkey(o,"year",txt(s,2));
 sqlite3_str_appendf(o,",\"rating\":%.1f,",sqlite3_column_double(s,3));jkey(o,"type",txt(s,4));sqlite3_str_appendchar(o,1,',');jkey(o,"genre",txt(s,5));
 sqlite3_str_appendf(o,",\"poster\":%s,\"count\":%d",sqlite3_column_int(s,6)?"true":"false",sqlite3_column_int(s,7));sqlite3_str_appendf(o,",\"wallpaper\":%s",sqlite3_column_int(s,8)?"true":"false");
 sqlite3_str_appendchar(o,1,',');jkey(o,"added",txt(s,9));
}
static int playable(const char *p){
 int h=mime(p,0)?open_media(p,0):-1;if(h<0)return 0;
 struct stat st;int ok=fstat(h,&st)==0&&st.st_size>0;close(h);return ok;
}
static int pairing_available=0,may_remove=0;
static void catalog(int fd,sqlite3 *db,int head){
 sqlite3_stmt*s=NULL;char*q=sqlite3_mprintf("%s WHERE s.TITLE_TYPE IN ('1','2') ORDER BY s.TITLE COLLATE NOCASE,s.ID",basic);
 int ok=q&&prepare(db,&s,q,-1);sqlite3_free(q);if(!ok){fail(fd,503,"Adatbazis hiba.",head);return;}
 sqlite3_str*o=sqlite3_str_new(db);sqlite3_str_appendchar(o,1,'{');jkey(o,"library",library);if(pairing_available)sqlite3_str_appendall(o,",\"canPair\":true");if(may_remove)sqlite3_str_appendall(o,",\"canPower\":true");sqlite3_str_appendall(o,",\"titles\":[");int first=1,rc;
 sqlite3_stmt *paths=NULL;
 const char *check="SELECT path FROM files WHERE sid=?1 UNION ALL SELECT v.PATH FROM EPISODES e JOIN SHOWS_VIDEOS sv ON sv.SHOWS_ID=e.EPISODE_ID JOIN VIDEOS v ON v.ID=sv.VIDEOS_ID WHERE e.SERIES_ID=?1";
 if(!prepare(db,&paths,check,-1)){sqlite3_finalize(s);sqlite3_free(sqlite3_str_finish(o));fail(fd,503,"No file list",head);return;}
 while((rc=sqlite3_step(s))==SQLITE_ROW){
  sqlite3_reset(paths);sqlite3_bind_int(paths,1,sqlite3_column_int(s,0));int n=0,st;
  while((st=sqlite3_step(paths))==SQLITE_ROW){if(playable(txt(paths,0)))n++;}
  if(st!=SQLITE_DONE){rc=st;break;}if(!n)continue;
  if(!first)sqlite3_str_appendchar(o,1,',');first=0;basic_row(o,s);sqlite3_str_appendf(o,",\"playable\":%d",n);sqlite3_str_appendchar(o,1,'}');}
 sqlite3_finalize(paths);sqlite3_finalize(s);sqlite3_str_appendall(o,"]}");
 if(rc!=SQLITE_DONE){sqlite3_free(sqlite3_str_finish(o));fail(fd,503,"Adatbazis hiba.",head);return;}send_json(fd,o,head);
}
static void detail(int fd,sqlite3 *db,int id,int head){
 sqlite3_stmt*s=NULL;char*q=sqlite3_mprintf("%s WHERE s.ID=?1 AND s.TITLE_TYPE IN ('1','2')",basic);int ok=q&&prepare(db,&s,q,id);sqlite3_free(q);
 if(!ok||sqlite3_step(s)!=SQLITE_ROW){if(s)sqlite3_finalize(s);fail(fd,404,"Ismeretlen cim.",head);return;}
 sqlite3_str*o=sqlite3_str_new(db);basic_row(o,s);int series=!strcmp(txt(s,4),"2");
 if(!series&&may_remove)sqlite3_str_appendall(o,",\"canDelete\":true");
 sqlite3_finalize(s);s=NULL;
 sqlite3_str_appendall(o,",\"summary\":");
 if(prepare(db,&s,"SELECT SUMMARY FROM SYNOPSISES WHERE ID=?1 UNION ALL SELECT summary FROM more WHERE id=?1",id)&&sqlite3_step(s)==SQLITE_ROW)js(o,txt(s,0));else js(o,"");if(s)sqlite3_finalize(s);s=NULL;
 sqlite3_str_appendall(o,",\"people\":[");
 if(prepare(db,&s,"SELECT DISTINCT p.NAME FROM SHOWS_PERSONS sp JOIN VIDEO_PERSONS p ON p.ID=sp.PERSONS_ID WHERE sp.SHOWS_ID=?1 LIMIT 8",id)){
  int f=1;while(sqlite3_step(s)==SQLITE_ROW){if(!f)sqlite3_str_appendchar(o,1,',');f=0;js(o,txt(s,0));}
 }if(s)sqlite3_finalize(s);s=NULL;sqlite3_str_appendall(o,"],\"videos\":[");
 const char *sql=series?
 "SELECT COALESCE(v.ID,0),ep.TITLE,e.SEASON,e.EPISODE,v.PATH,COALESCE(vp.VIDEO_CODEC,''),COALESCE(vp.RUNTIME,0),COALESCE(vp.RESOLUTION,'') FROM EPISODES e JOIN SHOWS ep ON ep.ID=e.EPISODE_ID LEFT JOIN SHOWS_VIDEOS sv ON sv.SHOWS_ID=ep.ID LEFT JOIN VIDEOS v ON v.ID=sv.VIDEOS_ID LEFT JOIN VIDEO_PROPERTIES vp ON vp.ID=v.ID WHERE e.SERIES_ID=?1 UNION ALL SELECT vid,title,sn,en,path,'',0,'' FROM bonus WHERE sid=?1 ORDER BY 3,4,2":
 "SELECT COALESCE(v.ID,0),t.TITLE,0,0,v.PATH,COALESCE(vp.VIDEO_CODEC,''),COALESCE(vp.RUNTIME,0),COALESCE(vp.RESOLUTION,'') FROM SHOWS t LEFT JOIN SHOWS_VIDEOS sv ON sv.SHOWS_ID=t.ID LEFT JOIN VIDEOS v ON v.ID=sv.VIDEOS_ID LEFT JOIN VIDEO_PROPERTIES vp ON vp.ID=v.ID WHERE t.ID=?1 UNION ALL SELECT vid,title,sn,en,path,'',0,'' FROM bonus WHERE sid=?1";
 int rc=SQLITE_ERROR;
 if(prepare(db,&s,sql,id)){
  int f=1;while((rc=sqlite3_step(s))==SQLITE_ROW){
   const char *p=txt(s,4);int available=playable(p);if(!available)continue;
   if(!f)sqlite3_str_appendchar(o,1,',');f=0;sqlite3_str_appendf(o,"{\"id\":%d,",sqlite3_column_int(s,0));jkey(o,"title",txt(s,1));
   sqlite3_str_appendf(o,",\"season\":%d,\"episode\":%d,\"available\":%s,",sqlite3_column_int(s,2),sqlite3_column_int(s,3),available?"true":"false");
   jkey(o,"format",extension(p));sqlite3_str_appendchar(o,1,',');jkey(o,"codec",txt(s,5));sqlite3_str_appendf(o,",\"seconds\":%d,",sqlite3_column_int(s,6));jkey(o,"resolution",txt(s,7));sqlite3_str_appendchar(o,1,'}');
  }
 }if(s)sqlite3_finalize(s);
 if(rc!=SQLITE_DONE){sqlite3_free(sqlite3_str_finish(o));fail(fd,503,"Adatbazis hiba.",head);return;}
 sqlite3_str_appendall(o,"]}");send_json(fd,o,head);
}
static const char *video_query="SELECT PATH FROM main.VIDEOS WHERE ID=?1 UNION ALL SELECT path FROM bonus WHERE vid=?1 LIMIT 1";
/* Resolve a catalogue ID only. The browser sends the local URI to the A-210. */
static void popcorn_path(int fd,sqlite3 *db,int id,int head){
 sqlite3_stmt *s=NULL;
 char file[PATH_MAX];
 int ok=0;
 if(prepare(db,&s,video_query,id)&&sqlite3_step(s)==SQLITE_ROW){
  const char *p=txt(s,0);
  if(strlen(p)==(size_t)sqlite3_column_bytes(s,0)&&playable(p)&&!strpbrk(p,"\r\n")){
   int n=snprintf(file,sizeof(file),"%s/%s",media_root,p);
   ok=n>0&&n<(int)sizeof(file);
  }
 }
 if(s)sqlite3_finalize(s);
 if(!ok){fail(fd,404,"Video unavailable",head);return;}
 sqlite3_str *o=sqlite3_str_new(db);
 sqlite3_str_appendchar(o,1,'{');jkey(o,"path",file);sqlite3_str_appendchar(o,1,'}');
 send_json(fd,o,head);
}
static void media_by_id(int fd,sqlite3 *db,int id,int poster,const char*range,int head){
 sqlite3_stmt*s=NULL;const char *q=poster==2?"SELECT WALLPAPER FROM VIDEO_POSTERS WHERE ID=?1":poster?"SELECT POSTER,THUMBNAIL FROM VIDEO_POSTERS WHERE ID=?1":video_query;
 int in=-1;const char*type=NULL;
 if(prepare(db,&s,q,id)&&sqlite3_step(s)==SQLITE_ROW){
  for(int i=0;i<(poster==1?2:1);i++){const char*p=txt(s,i);type=mime(p,poster);if(type&&(in=open_media(p,poster))>=0)break;}
 }if(s)sqlite3_finalize(s);
 if(in<0){fail(fd,404,"A fajl nem erheto el.",head);return;}
 send_file(fd,in,type,range,head,0,poster);
}
static int id_path(const char*path,const char*prefix){
 if(!starts(path,prefix))return -1;const char*p=path+strlen(prefix),*e;unsigned long long n;
 if(u64(p,&e,&n)||*e||!n||n>INT_MAX)return -1;return (int)n;
}

#define MAXSUB 32
#define SUBLIMIT (1024*1024)
struct subentry {char path[PATH_MAX];char label[256];char lang[8];int forced;};
static int sub_ext(const char *p){const char *x=strrchr(p,'.');return x&&(!strcasecmp(x,".srt")||!strcasecmp(x,".vtt"));}
static void identify_sub(struct subentry *e,const char *suffix){
 const char *l="";char b[256];snprintf(b,sizeof(b),"%s",suffix);
 for(char *p=b;*p;p++)if(*p=='.'||*p=='_'||*p=='-'||*p=='['||*p==']'||*p=='('||*p==')')*p=' ';
 char *save=NULL,*t=strtok_r(b," ",&save);while(t){
  if(!strcasecmp(t,"hu")||!strcasecmp(t,"hun")||!strcasecmp(t,"hungarian")||!strcasecmp(t,"magyar"))l="hu";
  else if(!strcasecmp(t,"en")||!strcasecmp(t,"eng")||!strcasecmp(t,"english"))l="en";
  else if(!strcasecmp(t,"de")||!strcasecmp(t,"ger")||!strcasecmp(t,"deu")||!strcasecmp(t,"german"))l="de";
  else if(!strcasecmp(t,"fr")||!strcasecmp(t,"fre")||!strcasecmp(t,"fra"))l="fr";
  else if(!strcasecmp(t,"es")||!strcasecmp(t,"spa"))l="es";
  else if(!strcasecmp(t,"it")||!strcasecmp(t,"ita"))l="it";
  else if(!strcasecmp(t,"ja")||!strcasecmp(t,"jpn"))l="ja";
  else if(!strcasecmp(t,"forced")||!strcasecmp(t,"forc")||!strcasecmp(t,"kenyszeritett"))e->forced=1;
  t=strtok_r(NULL," ",&save);
 }snprintf(e->lang,sizeof(e->lang),"%s",l);
}
static int open_video_dir(const char *path){
 if(!starts(path,video_prefix)&&(strlen(path)!=strlen(video_prefix)-1||strncmp(path,video_prefix,strlen(path))))return -1;
 if(strlen(path)>=PATH_MAX||strchr(path,'\\'))return -1;
 char tmp[PATH_MAX];strcpy(tmp,path);int fd=dup(rootfd);if(fd<0)return -1;
 char *cur=tmp;while(cur){char *s=strchr(cur,'/');if(s)*s=0;
  if(!*cur||!strcmp(cur,".")||!strcmp(cur,"..")){close(fd);return -1;}
  int next=openat(fd,cur,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_NONBLOCK);close(fd);if(next<0)return -1;fd=next;cur=s?s+1:NULL;
 }return fd;
}
static void add_sub(struct subentry *out,int *count,const char *p,const char *suffix){
 if(*count>=MAXSUB||strlen(p)>=PATH_MAX||!sub_ext(p))return;
 for(int i=0;i<*count;i++)if(!strcmp(out[i].path,p))return;
 int in=open_media(p,0);if(in<0)return;struct stat st;int ok=!fstat(in,&st)&&st.st_size>0&&st.st_size<=SUBLIMIT;close(in);if(!ok)return;
 struct subentry *e=&out[(*count)++];memset(e,0,sizeof(*e));strcpy(e->path,p);
 const char *name=strrchr(p,'/');snprintf(e->label,sizeof(e->label),"%s",name?name+1:p);identify_sub(e,suffix);
}
static int subcmp(const void *a,const void *b){return strcmp(((const struct subentry*)a)->path,((const struct subentry*)b)->path);}
static int subtitles_for(sqlite3 *db,int id,struct subentry *list){
 sqlite3_stmt*s=NULL;char video[PATH_MAX];int count=0;
 if(!prepare(db,&s,video_query,id)||sqlite3_step(s)!=SQLITE_ROW||strlen(txt(s,0))>=sizeof(video)){if(s)sqlite3_finalize(s);return -1;}
 strcpy(video,txt(s,0));sqlite3_finalize(s);s=NULL;
 int v=open_media(video,0);if(v<0)return -1;close(v);
 char folder[PATH_MAX];strcpy(folder,video);char *name=strrchr(folder,'/');if(!name)return -1;*name++=0;
 size_t stem=strlen(name);const char *dot=strrchr(name,'.');if(dot)stem=dot-name;
 if(prepare(db,&s,"SELECT FILE_NAME,LANGUAGE FROM VIDEO_SUBTITLES WHERE VIDEOS_ID=?1 AND TYPE='EXTERNAL' ORDER BY ID",id)){
  while(sqlite3_step(s)==SQLITE_ROW&&count<MAXSUB){
   for(int col=0;col<2;col++){const char *p=txt(s,col),*b=strrchr(p,'/');if(!b)continue;b++;
    const char *suffix=(strlen(b)>=stem&&!strncasecmp(b,name,stem))?b+stem:b;add_sub(list,&count,p,suffix);}
  }
 }if(s)sqlite3_finalize(s);
 int dir=open_video_dir(folder);if(dir>=0){DIR *dp=fdopendir(dir);if(dp){struct dirent *de;int scanned=0;while((de=readdir(dp))&&++scanned<=12000&&count<MAXSUB){
  const char *f=de->d_name;size_t len=strlen(f);if(len<=stem||strncasecmp(f,name,stem)||!strchr(". _-[(",f[stem])||!sub_ext(f))continue;
  char p[PATH_MAX];int n=snprintf(p,sizeof(p),"%s/%s",folder,f);if(n>0&&n<(int)sizeof(p))add_sub(list,&count,p,f+stem);
 }closedir(dp);}else close(dir);}
 qsort(list,count,sizeof(*list),subcmp);return count;
}
static int utf8_valid(const unsigned char *p,size_t n){
 for(size_t i=0;i<n;){unsigned c=p[i++],v,min,k;if(c<128)continue;
  if(c>=0xc2&&c<=0xdf){v=c&31;k=1;min=128;}else if(c>=0xe0&&c<=0xef){v=c&15;k=2;min=2048;}else if(c>=0xf0&&c<=0xf4){v=c&7;k=3;min=65536;}else return 0;
  if(k>n-i)return 0;while(k--){c=p[i++];if((c&192)!=128)return 0;v=(v<<6)|(c&63);}if(v<min||v>0x10ffff||(v>=0xd800&&v<=0xdfff))return 0;
 }return 1;
}
static const unsigned short cp1250[128]={8364,65533,8218,65533,8222,8230,8224,8225,65533,8240,352,8249,346,356,381,377,65533,8216,8217,8220,8221,8226,8211,8212,65533,8482,353,8250,347,357,382,378,160,711,728,321,164,260,166,167,168,169,350,171,172,173,174,379,176,177,731,322,180,181,182,183,184,261,351,187,317,733,318,380,340,193,194,258,196,313,262,199,268,201,280,203,282,205,206,270,272,323,327,211,212,336,214,215,344,366,218,368,220,221,354,223,341,225,226,259,228,314,263,231,269,233,281,235,283,237,238,271,273,324,328,243,244,337,246,247,345,367,250,369,252,253,355,729};
static void emit_utf8(char *b,size_t *n,unsigned u){
 if(u<0x80)b[(*n)++]=u;else if(u<0x800){b[(*n)++]=0xc0|(u>>6);b[(*n)++]=0x80|(u&63);}
 else if(u<0x10000){b[(*n)++]=0xe0|(u>>12);b[(*n)++]=0x80|((u>>6)&63);b[(*n)++]=0x80|(u&63);}
 else{b[(*n)++]=0xf0|(u>>18);b[(*n)++]=0x80|((u>>12)&63);b[(*n)++]=0x80|((u>>6)&63);b[(*n)++]=0x80|(u&63);}
}
static char *to_utf8(const unsigned char *p,size_t n){
 char *b=malloc(n*3+1);if(!b)return NULL;size_t j=0;
 if(n>=2&&((p[0]==255&&p[1]==254)||(p[0]==254&&p[1]==255))){
  int le=p[0]==255;for(size_t i=2;i+1<n;i+=2){unsigned u=le?(p[i]|p[i+1]<<8):(p[i]<<8|p[i+1]);
   if(u>=0xd800&&u<=0xdbff&&i+3<n){unsigned lo=le?(p[i+2]|p[i+3]<<8):(p[i+2]<<8|p[i+3]);if(lo>=0xdc00&&lo<=0xdfff){u=0x10000+((u-0xd800)<<10)+(lo-0xdc00);i+=2;}}
   if((u>=0xd800&&u<=0xdfff)||!u)u=0xfffd;emit_utf8(b,&j,u);}
 }else{
  size_t start=n>=3&&p[0]==239&&p[1]==187&&p[2]==191?3:0;int valid=utf8_valid(p+start,n-start);
  for(size_t i=start;i<n;i++){unsigned u=p[i];if(valid){b[j++]=u?u:' ';}else emit_utf8(b,&j,u>=128?cp1250[u-128]:u?u:' ');}
 }b[j]=0;return b;
}
static void serve_subtitle(int fd,struct subentry *e,int head){
 int in=open_media(e->path,0);if(in<0){fail(fd,404,"Subtitle unavailable",head);return;}
 struct stat st;if(fstat(in,&st)||st.st_size<=0||st.st_size>SUBLIMIT){close(in);fail(fd,404,"Subtitle unavailable",head);return;}
 size_t n=st.st_size,got=0;unsigned char*raw=malloc(n);if(!raw){close(in);fail(fd,503,"Memory",head);return;}
 while(got<n){ssize_t k=read(in,raw+got,n-got);if(k<0&&errno==EINTR)continue;if(k<=0)break;got+=k;}close(in);
 if(got!=n){free(raw);fail(fd,404,"Subtitle read error",head);return;}char *utf=to_utf8(raw,n);free(raw);if(!utf){fail(fd,503,"Memory",head);return;}
 char *vtt=malloc(strlen(utf)+16);if(!vtt){free(utf);fail(fd,503,"Memory",head);return;}size_t j=0;
 int existing=starts(utf,"WEBVTT");if(!existing){memcpy(vtt,"WEBVTT\n\n",8);j=8;}
 char *line=utf;while(*line){char *end=strpbrk(line,"\r\n");size_t len=end?(size_t)(end-line):strlen(line);
  int timing=!existing&&memmem(line,len," --> ",5)!=NULL;
  for(size_t i=0;i<len;i++){char x=line[i];if(timing&&x==','&&i>=2&&i+3<len&&isdigit((unsigned char)line[i-1])&&isdigit((unsigned char)line[i+1])&&isdigit((unsigned char)line[i+2])&&isdigit((unsigned char)line[i+3]))x='.';vtt[j++]=x;}
  vtt[j++]='\n';if(!end)break;line=end+1;if(*end=='\r'&&*line=='\n')line++;
 }vtt[j]=0;free(utf);reply(fd,200,"OK","text/vtt; charset=utf-8",vtt,head);free(vtt);
}
static int parse_sub_path(const char *path,int *idx){
 const char *p="/subtitle/";if(!starts(path,p))return -1;const char *e;unsigned long long a,b;
 if(u64(path+strlen(p),&e,&a)||*e!='/'||a==0||a>INT_MAX||u64(e+1,&e,&b)||*e||b>=MAXSUB)return -1;*idx=(int)b;return (int)a;
}
static void subtitle_endpoint(int fd,sqlite3 *db,int video,int idx,int head){
 struct subentry *list=calloc(MAXSUB,sizeof(*list));if(!list){fail(fd,503,"Memory",head);return;}
 int n=subtitles_for(db,video,list);if(n<0){free(list);fail(fd,404,"Video unavailable",head);return;}
 if(idx>=0){if(idx>=n)fail(fd,404,"Subtitle unavailable",head);else serve_subtitle(fd,&list[idx],head);free(list);return;}
 sqlite3_str*o=sqlite3_str_new(db);sqlite3_str_appendall(o,"{\"subtitles\":[");
 for(int i=0;i<n;i++){if(i)sqlite3_str_appendchar(o,1,',');sqlite3_str_appendf(o,"{\"id\":%d,",i);jkey(o,"label",list[i].label);sqlite3_str_appendchar(o,1,',');jkey(o,"lang",list[i].lang);sqlite3_str_appendf(o,",\"forced\":%s}",list[i].forced?"true":"false");}
 sqlite3_str_appendall(o,"]}");free(list);send_json(fd,o,head);
}

/* Free space, uptime and the result of an optional root-run SMART check (see docs/A210.md). */
static void status_request(int fd,int head){
 sqlite3_str *o=sqlite3_str_new(NULL);struct statvfs space;double up=0;char line[256]="";
 sqlite3_str_appendchar(o,1,'{');jkey(o,"version",VERSION);
 if(!fstatvfs(rootfd,&space))sqlite3_str_appendf(o,",\"free\":%lld,\"total\":%lld",
  (long long)space.f_bavail*(long long)space.f_frsize,(long long)space.f_blocks*(long long)space.f_frsize);
 FILE *f=fopen("/proc/uptime","r");
 if(f){if(fscanf(f,"%lf",&up)==1)sqlite3_str_appendf(o,",\"uptime\":%lld",(long long)up);fclose(f);}
 int in=open(APP "/disk-status",O_RDONLY|O_NOFOLLOW|O_NONBLOCK);struct stat st;
 /* An old report says nothing about the disk today. */
 if(in>=0&&!fstat(in,&st)&&S_ISREG(st.st_mode)&&time(NULL)-st.st_mtime<7*86400&&read(in,line,sizeof(line)-1)>0){
  const char *t=strstr(line,"TEMPERATURE_C=");int celsius=t?atoi(t+14):0;
  if(starts(line,"STATUS=OK ")||starts(line,"STATUS=WARNING "))
   sqlite3_str_appendf(o,",\"healthy\":%s",line[7]=='O'?"true":"false");
  if(celsius>0&&celsius<100)sqlite3_str_appendf(o,",\"celsius\":%d",celsius);
 }
 if(in>=0)close(in);
 sqlite3_str_appendchar(o,1,'}');send_json(fd,o,head);
}

#include "neighbours.h"
#include "music.h"
#include "samsung.h"
#include "remove_movie.h"
#include "state.h"

static void handle(int fd){
 struct timeval t={10,0};setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&t,sizeof(t));t.tv_sec=20;setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&t,sizeof(t));
 char req[8193];size_t n=0;
 while(n<sizeof(req)-1){ssize_t k=recv(fd,req+n,sizeof(req)-1-n,0);if(k<0&&errno==EINTR)continue;if(k<=0){tvlog("connection closed before HTTP");return;}n+=k;req[n]=0;if(n>=3&&(unsigned char)req[0]==0x16&&(unsigned char)req[1]==0x03){tvlog("TLS attempt on plain HTTP");return;}if(strstr(req,"\r\n\r\n"))break;}
 char *end=strstr(req,"\r\n\r\n");if(!end){tvlog("incomplete HTTP request");fail(fd,400,"Invalid request",0);return;}*end=0;
 char *line=strstr(req,"\r\n");if(!line){line=req+strlen(req);}else *line=0;
 char method[8],path[256],version[16],extra;
 if(sscanf(req,"%7s %255s %15s %c",method,path,version,&extra)!=3||strncmp(version,"HTTP/1.",7)){fail(fd,400,"Invalid request",0);return;}
 int head=!strcmp(method,"HEAD"),post=!strcmp(method,"POST");
 if(strcmp(method,"GET")&&!head&&!post){fail(fd,405,"Unsupported method",0);return;}
 int state_header=0;long length=-1;
 int tv_header=0,local_origin=0,local_host=0,foreign=0;
 const char *confirmation=NULL,*pair=NULL;char device[33]={0};
 int hdmi=0;
 char range[128],*rp=NULL;
 if(line<end){char *p=line+2;while(p<end){char *z=strstr(p,"\r\n");if(z)*z=0;
  if(!strncasecmp(p,"X-Filmora-Remove: ",18))confirmation=p+18;
  if(!strncasecmp(p,"X-Filmora-Pair: ",16))pair=p+16;
  if(!strncasecmp(p,"Cookie: ",8)){
   const char *v=p+8;
   while(v&&*v){
    while(*v==' ')v++;
    if(starts(v,DEVICE_COOKIE)){
     v+=strlen(DEVICE_COOKIE);
     if(strcspn(v,";")==32)memcpy(device,v,32);
     break;
    }
    v=strchr(v,';');if(v)v++;
   }
  }
  if(!strcasecmp(p,"X-Filmora-Player: hdmi"))hdmi=1;
  if(!strcasecmp(p,"X-Filmora-Player: tv"))tv_header=1;
  if(!strcasecmp(p,"X-Filmora-State: 1"))state_header=1;
  if(!strncasecmp(p,"Content-Length: ",16)){const char *z2;unsigned long long v;if(u64(p+16,&z2,&v)||*z2||v>STATE_BODY){fail(fd,400,"Invalid length",head);return;}length=(long)v;}
  if(!strncasecmp(p,"Origin: ",8)){
   char value[64];int l=snprintf(value,sizeof(value),"%s/",p+8);
   local_origin=l>0&&l<(int)sizeof(value)&&(!strcmp(value,origin)||!strcmp(value,origin80));
   if(!local_origin&&strcmp(p+8,"null")&&strncmp(p+8,"file://",7))foreign=1;
  }
  if(!strncasecmp(p,"Host: ",6)){
   char value[64];int l=snprintf(value,sizeof(value),"http://%s/",p+6);
   local_host=l>0&&l<(int)sizeof(value)&&(!strcmp(value,origin)||!strcmp(value,origin80));
  }
  if(!strncasecmp(p,"If-None-Match: ",15))known_tag=p+15;
  if(!strncasecmp(p,"Range:",6)){p+=6;while(*p==' '||*p=='\t')p++;if(strlen(p)>=sizeof(range)||rp){fail(fd,400,"Invalid range",head);return;}strcpy(range,p);rp=range;}if(!z)break;p=z+2;}}
 char *query=strchr(path,'?');if(query)*query=0;
 const char *prefix=starts(path,origin)?origin:starts(path,origin80)?origin80:NULL;
 if(prefix){char *suffix=path+strlen(prefix)-1;memmove(path,suffix,strlen(suffix)+1);}
 struct stat pair_stat;
 pairing_available=removal_channel>=0&&local_host&&!foreign&&
   !lstat(DEVICE_DIR,&pair_stat)&&S_ISDIR(pair_stat.st_mode)&&!(pair_stat.st_mode&077);
 may_remove=removal_channel>=0&&local_host&&!foreign&&owner_index(fd)>=0;
 if(starts(path,"/api/remove/")){
  int browser=local_origin&&local_host&&!foreign&&removal_channel>=0;
  if(!strcmp(path,"/api/remove/browser")){
   /* The desktop and TV clients send no local Origin; their address is checked again by the worker. */
   if(!post||!pair||confirmation||(!browser&&!(may_remove&&(power_command(pair)||sync_command(pair))))){fail(fd,403,"Unavailable",head);return;}
   forward_removal(fd,0,NULL,device,pair);return;
  }
  if(!post||!confirmation||pair||(!may_remove&&(!browser||!valid_secret(device)))){
   fail(fd,403,"Unavailable",head);return;
  }
  forward_removal(fd,id_path(path,"/api/remove/"),!strcmp(confirmation,"preview")?NULL:confirmation,device,NULL);
  return;
 }
 if(!strcmp(path,"/api/tv")||starts(path,"/api/tv/")){
  if(!tv_header||head||!local_host||(post&&!local_origin)){fail(fd,403,"Local TV request required",head);return;}
  tv_action(fd,path,post);return;
 }
 if(!strcmp(path,"/api/state")){
  char *body=NULL;
  /* Any device on the home network may save its state, but no web page from elsewhere may do it for them. */
  if(post&&(!state_header||!local_host||foreign)){fail(fd,403,"Local request required",head);return;}
  if(post&&!(body=state_body(fd,end+4,n-(size_t)(end+4-req),length))){fail(fd,400,"Invalid state",head);return;}
  state_request(fd,query?query+1:NULL,body,head);free(body);return;
 }
 if(!strcmp(path,"/api/sync")&&!post){
  int dir=openat(rootfd,SYNC_DIR,O_RDONLY|O_DIRECTORY|O_NOFOLLOW),in=dir<0?-1:walk_file(dir,"result.json");
  if(dir>=0)close(dir);
  if(in<0)fail(fd,404,"No result",head);else send_file(fd,in,"application/json",NULL,head,0,0);
  return;
 }
 if(post){fail(fd,405,"Only GET and HEAD",0);return;}
 if(tv_diag)tvlog(!strcmp(path,"/")||!strcmp(path,"/index.html")?"request home":!strcmp(path,"/health")?"request health":!strcmp(path,"/api/catalog")?"request catalog":"request asset");
 if(!strcmp(path,"/")||!strcmp(path,"/index.html")){
  int in=open(APP "/index.html",O_RDONLY|O_NOFOLLOW);if(in<0){fail(fd,503,"Jukebox UI missing",head);return;}send_file(fd,in,"text/html; charset=utf-8",NULL,head,1,0);return;
 }
 /* Fixed local assets only. Never resolve a path from the incoming suffix. */
 if(starts(path,"/avi-0822/")){
  static const char *names[]={"index.js","worker.js","libav.wasm","libav-jspi.wasm"};
  for(size_t i=0;i<sizeof(names)/sizeof(names[0]);i++){
   if(strcmp(path+10,names[i]))continue;
   char file[128];snprintf(file,sizeof(file),APP "/avi-0822-%s",names[i]);
   int in=open(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
   if(in<0)break;
   send_file(fd,in,i<2?"application/javascript":"application/wasm",rp,head,0,1);return;
  }
  fail(fd,404,"Not found",head);return;
 }
 if(!strcmp(path,"/health")){reply(fd,200,"OK","application/json",removal_channel<0?"{\"app\":\"PCH Jukebox\",\"readOnly\":true}":"{\"app\":\"PCH Jukebox\",\"readOnly\":false}",head);return;}
 if(!strcmp(path,"/api/status")){status_request(fd,head);return;}
 int track=id_path(path,"/audio/"),art=id_path(path,"/album-art/");
 if(track>0||art>0||!strcmp(path,"/api/music")){
  music_request(fd,track>0?track:art,art>0,rp,head);return;
 }
 int remote=id_path(path,"/api/popcorn/");
 if(remote>0&&!hdmi){fail(fd,403,"Player request required",head);return;}
 int wall=id_path(path,"/wallpaper/");int title=id_path(path,"/api/title/"),poster=id_path(path,"/poster/"),video=id_path(path,"/video/");
 int sl=id_path(path,"/api/subtitles/"),si=-1,svid=parse_sub_path(path,&si);
 if(strcmp(path,"/api/catalog")&&wall<0&&title<0&&poster<0&&video<0&&sl<0&&svid<0&&remote<0){fail(fd,404,"Not found",head);return;}
 sqlite3*db=database(remote>0 || title>0 || !strcmp(path,"/api/catalog") || video>0 || svid>0 || sl>0);if(!db){fail(fd,503,"Az NMJ adatbazis nem erheto el.",head);return;}
 if(!strcmp(path,"/api/catalog"))catalog(fd,db,head);
 else if(remote>0)popcorn_path(fd,db,remote,head);
 else if(title>0)detail(fd,db,title,head);
 else if(wall>0)media_by_id(fd,db,wall,2,rp,head);
 else if(poster>0)media_by_id(fd,db,poster,1,rp,head);
 else if(sl>0)subtitle_endpoint(fd,db,sl,-1,head);
 else if(svid>0)subtitle_endpoint(fd,db,svid,si,head);
 else media_by_id(fd,db,video,0,rp,head);
 sqlite3_close(db);
}
static int allowed(struct sockaddr_in *a){uint32_t h=ntohl(a->sin_addr.s_addr);return (h&0xffffff00U)==network&&(h&255)>0&&(h&255)<255;}
static int listen_on(int port){
 int srv=socket(AF_INET,SOCK_STREAM,0);if(srv<0)return -1;int one=1;setsockopt(srv,SOL_SOCKET,SO_REUSEADDR,&one,sizeof(one));
 /* Browsers open spare connections. Do not give a worker to one before it asks for something. */
 int wait=5;setsockopt(srv,IPPROTO_TCP,TCP_DEFER_ACCEPT,&wait,sizeof(wait));
 struct sockaddr_in a;memset(&a,0,sizeof(a));a.sin_family=AF_INET;a.sin_port=htons(port);a.sin_addr=bind_ip;
 if(bind(srv,(struct sockaddr*)&a,sizeof(a))||listen(srv,32)){close(srv);return -1;}return srv;
}
/* The browser talks to the user's own Plex server directly. Its address is not known here, only its port. */
#define PLEX "http://*:32400 https://*.plex.direct:32400"
static int configure(const char *host,const char *root,const char *folder,const char *id){
 if(inet_pton(AF_INET,host,&bind_ip)!=1 || *root!='/' || !*folder || *folder=='.' ||
    strpbrk(folder,"/\\") || !strcmp(folder,"nmj_database") || strlen(folder)>NAME_MAX)return 0;
 uint32_t ip=ntohl(bind_ip.s_addr);
 network=ip&0xffffff00U;
#ifdef FILMORA_TEST
 if(ip!=0x7f000001U)return 0;
#else
 if((ip>>24)!=10 && (ip>>20)!=0xac1 && (ip>>16)!=0xc0a8)return 0;
#endif
 if(!(ip&255) || (ip&255)==255 || !*id || strlen(id)>64)return 0;
 for(const unsigned char *p=(const unsigned char*)id;*p;p++)if(!isalnum(*p)&&*p!='-'&&*p!='_')return 0;
 library=id;media_root=root;
 snprintf(origin,sizeof(origin),"http://%s:%d/",host,PORT);
 snprintf(origin80,sizeof(origin80),"http://%s/",host);
 snprintf(html_headers,sizeof(html_headers),"Content-Security-Policy: default-src 'self'; img-src 'self' data: " PLEX "; media-src 'self' blob: data: " PLEX "; connect-src 'self' http://%s:8008/playback https://plex.tv " PLEX "; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; worker-src 'self'; frame-ancestors 'none'\r\nReferrer-Policy: no-referrer\r\n",host);
 snprintf(video_prefix,sizeof(video_prefix),"%s/",folder);
 return snprintf(db_path,sizeof(db_path),"%s/nmj_database/media.db",root)<(int)sizeof(db_path);
}
int main(int argc,char **argv){
 if(argc==2&&!strcmp(argv[1],"--version")){printf("Filmora A-210 " VERSION "; SQLite %s; read-only by default\n",sqlite3_libversion());return 0;}
#ifdef FILMORA_HOST
 const char *defaults[]={argv[0],FILMORA_HOST,"/opt/sybhttpd/localhost.drives/SATA_DISK","Video","legacy"};
 const char **args=argc==1?defaults:(const char**)argv;
 if(argc==1)argc=5;
#else
 const char **args=(const char**)argv;
#endif
 if(argc!=5||!configure(args[1],args[2],args[3],args[4])){
  fprintf(stderr,"Expected: pch-jukebox LAN_IP /absolute/media/root video_folder library_id\n");return 2;
 }
 signal(SIGPIPE,SIG_IGN);
 int srv=listen_on(PORT);if(srv<0){perror("bind/listen 8095");return 4;}
 int web=-1;
#ifndef FILMORA_TEST
 web=listen_on(80);if(web<0)perror("optional port 80");
#endif
 share_sweep_time();
 start_removal(srv,web);
#ifndef FILMORA_TEST
 if(geteuid()==0&&(setgroups(0,NULL)||setgid(99)||setuid(99))){perror("drop privileges");return 5;}
 if(geteuid()!=99){fprintf(stderr,"expected uid 99\n");return 5;}
#endif
 rootfd=open(args[2],O_RDONLY|O_DIRECTORY);
 sqlite3*db=database(1);
 if(rootfd<0||!db){fprintf(stderr,"media root or DB unavailable\n");return 6;}
 sqlite3_stmt *schema=NULL;
 if(!prepare(db,&schema,basic,-1)){fprintf(stderr,"Unsupported NMJ schema: %s\n",sqlite3_errmsg(db));return 6;}
 sqlite3_finalize(schema);sqlite3_close(db);
 fprintf(stderr,"READY %s:%d uid=%d SQLite=%s port80=%s\n",args[1],PORT,(int)geteuid(),sqlite3_libversion(),web>=0?"YES":"NO");fflush(stderr);
 int workers=0;unsigned tv_count=0;for(;;){
  int st;while(waitpid(-1,&st,workers<MAXWORKERS?WNOHANG:0)>0)if(workers>0)workers--;
  struct pollfd pf[2]={{srv,POLLIN,0},{web,POLLIN,0}};
  int pr=poll(pf,web>=0?2:1,-1);if(pr<0){if(errno==EINTR)continue;perror("poll");return 7;}
  int listener=(pf[0].revents&POLLIN)?srv:((web>=0&&(pf[1].revents&POLLIN))?web:-1);
  if(listener<0)continue;
  struct sockaddr_in peer;socklen_t sz=sizeof(peer);int fd=accept(listener,(struct sockaddr*)&peer,&sz);
  /* A dropped client or a full descriptor table must not stop the server. */
  if(fd<0){if(errno!=EINTR&&errno!=ECONNABORTED){perror("accept");usleep(100000);}continue;}
  if(!allowed(&peer)){close(fd);continue;}
  int diag=(ntohl(peer.sin_addr.s_addr)==FILMORA_TV&&tv_count<40);if(diag)tv_count++;
  pid_t pid=fork();if(pid==0){close(srv);if(web>=0)close(web);tv_diag=diag;if(diag)tvlog(listener==web?"port 80 connected":"port 8095 connected");handle(fd);close(fd);_exit(0);}if(pid>0)workers++;else fail(fd,503,"Server busy",0);close(fd);
 }
}
