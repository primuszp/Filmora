/* A router may give a device a new address. Its hardware address stays, so the
 * operator can list that instead. The kernel knows both for every LAN peer. */
typedef struct {struct in_addr ip; struct ether_addr mac;} Device; /* ip 0: known by mac */
static time_t *swept;

static int lan_address(struct in_addr ip){
 uint32_t h=ntohl(ip.s_addr);
 return (h&0xffffff00U)==network&&(h&255)&&(h&255)<255&&ip.s_addr!=bind_ip.s_addr;
}
static int parse_device(const char *text,Device *d){
 memset(d,0,sizeof(*d));
 if(inet_pton(AF_INET,text,&d->ip)==1)return lan_address(d->ip);
 return strlen(text)==17&&ether_aton_r(text,&d->mac)!=NULL;
}
/* After an address change the old entry may linger, so callers can ask for the nth. */
static int find_address(const struct ether_addr *mac,int nth,struct in_addr *ip){
 FILE *f=fopen(NEIGHBOURS,"r");if(!f)return 0;
 char line[256],host[16],hw[18];unsigned flags;struct ether_addr m;int found=0;
 while(!found&&fgets(line,sizeof(line),f))
  found=sscanf(line,"%15s %*s %x %17s",host,&flags,hw)==3&&(flags&2)&&
   ether_aton_r(hw,&m)&&!memcmp(&m,mac,sizeof(m))&&
   inet_pton(AF_INET,host,ip)==1&&lan_address(*ip)&&nth--==0;
 fclose(f);return found;
}
static int is_device(const Device *d,struct in_addr peer){
 if(d->ip.s_addr)return d->ip.s_addr==peer.s_addr;
 struct in_addr ip;
 for(int i=0;find_address(&d->mac,i,&ip);i++)if(ip.s_addr==peer.s_addr)return 1;
 return 0;
}
/* Requests run in separate processes, so the time of the last sweep is shared. */
static void share_sweep_time(void){
 swept=mmap(NULL,sizeof(*swept),PROT_READ|PROT_WRITE,MAP_SHARED|MAP_ANONYMOUS,-1,0);
 if(swept==MAP_FAILED)swept=NULL;
}
/* An empty datagram to each address makes the kernel ask who is there. */
static int sweep_lan(void){
 struct timespec now;
 if(!swept||clock_gettime(CLOCK_MONOTONIC,&now)||(*swept&&now.tv_sec-*swept<30))return 0;
 *swept=now.tv_sec;
 int s=socket(AF_INET,SOCK_DGRAM,0);if(s<0)return 0;
 int room=262144;setsockopt(s,SOL_SOCKET,SO_SNDBUF,&room,sizeof(room));
 struct sockaddr_in a={0};a.sin_family=AF_INET;a.sin_port=htons(9);
 for(uint32_t i=1;i<255;i++){
  a.sin_addr.s_addr=htonl(network|i);
  if(lan_address(a.sin_addr))sendto(s,"",0,MSG_DONTWAIT,(struct sockaddr*)&a,sizeof(a));
 }
 close(s);return 1;
}
