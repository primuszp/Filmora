/* Viewing state shared by the clients: resume points, watched marks, favourites and bookmarks.
 * Optional. It lives in its own database and never touches the NMJ or the ReadyMedia one. */
#define STATE_DB APP "/state/state.db"
#define STATE_BODY 65536
#define STATE_ROWS 20000
static int state_word(const char *s,size_t max){
 size_t n=strlen(s);if(!n||n>max)return 0;
 for(;*s;s++)if(!isalnum((unsigned char)*s)&&*s!='.'&&*s!='-'&&*s!='_')return 0;
 return 1;
}
static sqlite3_int64 state_number(sqlite3 *db,const char *sql){
 sqlite3_stmt *s=NULL;sqlite3_int64 n=-1;
 if(sqlite3_prepare_v2(db,sql,-1,&s,NULL)==SQLITE_OK&&sqlite3_step(s)==SQLITE_ROW)n=sqlite3_column_int64(s,0);
 sqlite3_finalize(s);return n;
}
/* One "age key value" line per change. The age in milliseconds makes the clocks of the clients irrelevant. */
static int state_write(sqlite3 *db,char *body,sqlite3_int64 now){
 sqlite3_int64 rev=state_number(db,"SELECT coalesce(max(rev),0) FROM state"),rows=state_number(db,"SELECT count(*) FROM state");
 sqlite3_stmt *s=NULL;int ok=rev>=0&&rows>=0&&sqlite3_prepare_v2(db,
  "INSERT INTO state(library,key,value,at,rev) VALUES(?1,?2,?3,?4,?5) "
  "ON CONFLICT(library,key) DO UPDATE SET value=excluded.value,at=excluded.at,rev=excluded.rev WHERE excluded.at>state.at",-1,&s,NULL)==SQLITE_OK;
 for(char *line=body;ok&&line&&*line;){
  char *next=strchr(line,'\n');if(next)*next++=0;
  char key[81],value[81],extra;unsigned long long age;const char *rest;
  if(u64(line,&rest,&age)||*rest!=' '||sscanf(rest+1,"%80s %80s %c",key,value,&extra)!=2||
     !state_word(key,80)||!state_word(value,80)||++rows>STATE_ROWS){ok=0;break;}
  sqlite3_bind_text(s,1,library,-1,SQLITE_STATIC);
  sqlite3_bind_text(s,2,key,-1,SQLITE_TRANSIENT);
  sqlite3_bind_text(s,3,value,-1,SQLITE_TRANSIENT);
  sqlite3_bind_int64(s,4,age<(unsigned long long)now?now-(sqlite3_int64)age:1);
  sqlite3_bind_int64(s,5,++rev);
  ok=sqlite3_step(s)==SQLITE_DONE;
  sqlite3_reset(s);line=next;
 }
 sqlite3_finalize(s);return ok;
}
static void state_request(int fd,const char *query,char *body,int head){
 struct stat st;sqlite3 *db=NULL;sqlite3_stmt *s=NULL;sqlite3_str *o=NULL;int rc=SQLITE_ERROR;
 const char *from,*end;unsigned long long since=0;
 if(lstat(APP "/state",&st)||!S_ISDIR(st.st_mode)){fail(fd,404,"Shared state is off",head);return;}
 if(query&&*query&&(!starts(query,"since=")||(from=query+6,u64(from,&end,&since))||*end||since>INT64_MAX)){fail(fd,400,"Invalid state",head);return;}
 if(sqlite3_open_v2(STATE_DB,&db,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE|SQLITE_OPEN_NOFOLLOW,NULL)!=SQLITE_OK)goto done;
 sqlite3_busy_timeout(db,3000);
 if(!run_sql(db,"CREATE TABLE IF NOT EXISTS state(library TEXT,key TEXT,value TEXT NOT NULL,at INTEGER NOT NULL,rev INTEGER NOT NULL,PRIMARY KEY(library,key)) WITHOUT ROWID")||
    !run_sql(db,body?"BEGIN IMMEDIATE":"BEGIN"))goto done;
 struct timeval t;gettimeofday(&t,NULL);
 /* The A-210 starts in 2010 until the time arrives. Never let a new change look older than a stored one.
  * The clients hold a position back for up to 30 seconds, so a minute covers the age of every fresh change. */
 sqlite3_int64 now=(sqlite3_int64)t.tv_sec*1000+t.tv_usec/1000,last=state_number(db,"SELECT coalesce(max(at),0) FROM state");
 if(last>=now)now=last+60000;
 if(body&&!state_write(db,body,now)){sqlite3_close(db);fail(fd,400,"Invalid state",head);return;}
 if(sqlite3_prepare_v2(db,"SELECT key,value,at FROM state WHERE library=?1 AND rev>?2 ORDER BY rev",-1,&s,NULL)!=SQLITE_OK)goto done;
 sqlite3_bind_text(s,1,library,-1,SQLITE_STATIC);sqlite3_bind_int64(s,2,(sqlite3_int64)since);
 o=sqlite3_str_new(NULL);
 sqlite3_str_appendf(o,"{\"now\":%lld,\"rev\":%lld,\"entries\":[",now,state_number(db,"SELECT coalesce(max(rev),0) FROM state"));
 for(int i=0;(rc=sqlite3_step(s))==SQLITE_ROW;i++){
  sqlite3_str_appendall(o,i?",[":"[");js(o,txt(s,0));sqlite3_str_appendchar(o,1,',');js(o,txt(s,1));
  sqlite3_str_appendf(o,",%lld]",sqlite3_column_int64(s,2));
 }
 sqlite3_str_appendall(o,"]}");
done:
 sqlite3_finalize(s);
 if(rc==SQLITE_DONE&&!run_sql(db,"COMMIT"))rc=SQLITE_ERROR;
 sqlite3_close(db);
 if(rc==SQLITE_DONE){send_json(fd,o,head);return;}
 if(o)sqlite3_free(sqlite3_str_finish(o));
 fail(fd,503,"Shared state unavailable",head);
}
/* The request body of one change set. The header buffer may already hold its first bytes. */
static char *state_body(int fd,const char *start,size_t have,long length){
 if(length<0||length>STATE_BODY||have>(size_t)length)return NULL;
 char *b=malloc(length+1);if(!b)return NULL;
 memcpy(b,start,have);
 while(have<(size_t)length){
  ssize_t k=recv(fd,b+have,length-have,0);
  if(k<0&&errno==EINTR)continue;
  if(k<=0){free(b);return NULL;}
  have+=k;
 }
 b[have]=0;
 if(strlen(b)!=have){free(b);return NULL;}
 return b;
}
