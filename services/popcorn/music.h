/* ReadyMedia is a separate, optional, read-only catalogue. Never take a path
 * from the HTTP client. Both the database and the file must match this drive. */
#ifdef FILMORA_TEST
#define MUSIC_DB "ready"
#else
#define MUSIC_DB "/nmt/readymedia-1.3.3/catalog"
#endif

static const char *song_path(const char *p){
 size_t n=strlen(media_root);
 if(!starts(p,media_root)||!starts(p+n,"/Music/")||strstr(p,"/../")||
    strstr(p,"/./")||strchr(p,'\\')||strlen(p)>=PATH_MAX)return NULL;
 return p+n+1;
}
static const char *audio_mime(const char *file){
 const char *x=extension(file);
 if(!strcasecmp(x,"mp3"))return "audio/mpeg";
 if(!strcasecmp(x,"flac"))return "audio/flac";
 if(!strcasecmp(x,"m4a"))return "audio/mp4";
 if(!strcasecmp(x,"ogg"))return "audio/ogg";
 if(!strcasecmp(x,"wav"))return "audio/wav";
 return NULL;
}
static uint64_t music_key(const char *rel){
 uint64_t key=14695981039346656037ULL;
 for(const unsigned char *p=(const unsigned char*)rel;*p;p++)key=(key^*p)*1099511628211ULL;
 return key;
}
/* Full-size artwork only. No title matching: compilations can share a name. */
static int album_poster(const char *rel,const char **type){
 int dir=open(APP "/album-art",O_RDONLY|O_DIRECTORY|O_NOFOLLOW);
 int file=-1;
 if(dir>=0){
  char name[32];
  snprintf(name,sizeof(name),"%016llx.jpg",(unsigned long long)music_key(rel));
  file=walk_file(dir,name);close(dir);
  if(file>=0){*type="image/jpeg";return file;}
 }
 sqlite3 *nmj=database(0);
 if(!nmj)return -1;
 sqlite3_db_config(nmj,SQLITE_DBCONFIG_TRUSTED_SCHEMA,0,NULL);
 sqlite3_stmt *s=NULL;
 const char *sql="SELECT p.POSTER FROM SONGS s JOIN SONG_ALBUMS_SONGS x ON x.SONGS_ID=s.ID "
                 "JOIN SONG_ALBUM_POSTERS p ON p.ID=x.ALBUMS_ID WHERE s.PATH=?1";
 if(prepare(nmj,&s,sql,-1)){
  sqlite3_bind_text(s,1,rel,-1,SQLITE_TRANSIENT);
  if(sqlite3_step(s)==SQLITE_ROW){
   const char *path=txt(s,0);
   if(starts(path,"nmj_database/media/music/poster/")&&(*type=mime(path,1)))
    file=walk_file(rootfd,path);
  }
 }
 sqlite3_finalize(s);sqlite3_close(nmj);
 return file;
}
static int album_file(const char *rel,const char *art,const char **type){
 int poster=album_poster(rel,type);
 if(poster>=0)return poster;
 const char *candidates[]={"Folder.jpg","folder.jpg","cover.jpg","Cover.jpg","cover.png",NULL};
 for(int i=0;candidates[i];i++){
  char p[PATH_MAX];
  int dir=(int)(strrchr(rel,'/')-rel);
  if(snprintf(p,sizeof(p),"%.*s/%s",dir,rel,candidates[i])>=(int)sizeof(p))continue;
  int f=walk_file(rootfd,p);
  if(f>=0){*type=mime(p,1);return f;}
 }
 *type=mime(art,1);
 if(!*type)return -1;
 const char *original=song_path(art);
 if(original)return walk_file(rootfd,original);
 const char *cache=MUSIC_DB "/art_cache";
 if(!starts(art,cache)||!song_path(art+strlen(cache)))return -1;
 int dir=open(MUSIC_DB "/art_cache",O_RDONLY|O_DIRECTORY|O_NOFOLLOW);
 if(dir<0)return -1;
 int f=walk_file(dir,art+strlen(cache)+1);close(dir);return f;
}
static void music_request(int fd,int id,int art,const char *range,int head){
 sqlite3 *db=NULL;sqlite3_stmt *s=NULL;
 int file=-1,rc=SQLITE_ERROR;
 const char *type=NULL;
 sqlite3_str *o=NULL;
 if(sqlite3_open_v2(MUSIC_DB "/files.db",&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_NOFOLLOW,NULL)!=SQLITE_OK)goto done;
 sqlite3_db_config(db,SQLITE_DBCONFIG_TRUSTED_SCHEMA,0,NULL);
 sqlite3_busy_timeout(db,1500);
 if(id>0){
  if(!prepare(db,&s,"SELECT d.PATH,a.PATH FROM DETAILS d LEFT JOIN ALBUM_ART a ON d.ALBUM_ART=a.ID WHERE d.ID=?1 AND d.MIME GLOB 'audio/*'",id))goto done;
  rc=sqlite3_step(s);
  if(rc==SQLITE_ROW){
   const char *rel=song_path(txt(s,0));
   if(rel&&(type=audio_mime(rel)))file=art?album_file(rel,txt(s,1),&type):walk_file(rootfd,rel);
  }
 }else{
  if(!prepare(db,&s,"SELECT ID,PATH,TITLE,ARTIST,ALBUM,CREATOR,GENRE,DATE,DURATION,TRACK,DISC,BITRATE,SAMPLERATE FROM DETAILS WHERE MIME GLOB 'audio/*' ORDER BY ALBUM,DISC,TRACK,ID",-1))goto done;
  o=sqlite3_str_new(NULL);sqlite3_str_appendall(o,"{");jkey(o,"library",library);sqlite3_str_appendall(o,",\"tracks\":[");
  int count=0;
  while((rc=sqlite3_step(s))==SQLITE_ROW){
   const char *rel=song_path(txt(s,1));
   if(!rel||!audio_mime(rel)||sqlite3_column_int(s,0)<1)continue;
   /* Stable local playlist key, independent of regenerated ReadyMedia IDs. */
   uint64_t key=music_key(rel);
   if(count++)sqlite3_str_appendall(o,",");
   sqlite3_str_appendf(o,"{\"id\":%d,\"key\":\"%016llx\",",sqlite3_column_int(s,0),(unsigned long long)key);
   const char *fields[]={"title","artist","album","creator","genre","date","duration"};
   for(int i=0;i<7;i++){
    const char *v=txt(s,i+2);
    jkey(o,fields[i],i==0&&!*v?strrchr(rel,'/')+1:v);
    sqlite3_str_appendall(o,",");
   }
   jkey(o,"format",extension(rel));
   sqlite3_str_appendf(o,",\"number\":%d,\"disc\":%d,\"bitrate\":%d,\"hz\":%d,\"book\":%s}",
      sqlite3_column_int(s,9),sqlite3_column_int(s,10),sqlite3_column_int(s,11),sqlite3_column_int(s,12),
      starts(rel,"Music/Audiobooks/")||!strcasecmp(txt(s,6),"Audiobook")?"true":"false");
  }
  sqlite3_str_appendall(o,"]}");
 }
done:
 sqlite3_finalize(s);sqlite3_close(db);
 if(id<0&&rc==SQLITE_DONE){send_json(fd,o,head);return;}
 if(o)sqlite3_free(sqlite3_str_finish(o));
 if(file>=0){send_file(fd,file,type,range,head,0,art);return;}
 if(rc==SQLITE_DONE||rc==SQLITE_ROW)fail(fd,404,"Unavailable",head);
 else fail(fd,503,"Music catalogue unavailable",head);
}
