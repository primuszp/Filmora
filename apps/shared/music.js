// Album browser and persistent local playlists. Scoped to this server and library.
function musicRoom(baseUrl, tv) {
  let root, body, panel, bar, origin, query, category, tab, detail, restore, audio;
  let tracks, albums, lists, current, order, position, storeKey, opener, savedScroll;
  let playerTitle, playButton, scrub, elapsed, toast, timer, observer;
  let rateButton, sleepButton, sleep = 0, sleepAt = 0, startAt = 0, savedAt = 0;
  const rates = [1, 1.25, 1.5, 1.75, 2, 0.75], naps = [0, 15, 30, 45, 60, 'chapter'];
  const rate = () => rates.includes(Number(catalog.read('bookrate'))) ? Number(catalog.read('bookrate')) : 1;
  // A bookmark is the chapter and the second, stored under the first chapter of the book.
  function keepPlace(t, sec) {
    if (!t || !t.bookmark) return;
    savedAt = sec;
    catalog.save(t.bookmark, t.key + '.' + Math.floor(sec));
  }
  function place(songs) {
    const [key, sec] = String((songs[0] && songs[0].bookmark && catalog.read(songs[0].bookmark)) || '').split('.');
    const i = songs.findIndex(t => t.key === key);
    return i < 0 ? null : { i, sec: Number(sec) || 0 };
  }
  function paintExtra() {
    rateButton.hidden = !current || !current.book;
    rateButton.textContent = rate().toLocaleString(ui.code) + '×';
    sleepButton.textContent = sleep === 'chapter' ? ui.text('sleepChapter') :
      sleep ? ui.text('sleepMinutes', Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000))) : ui.text('sleepOff');
  }
  function changeRate() {
    catalog.save('bookrate', String(rates[(rates.indexOf(rate()) + 1) % rates.length]));
    audio.playbackRate = audio.defaultPlaybackRate = rate();
    paintExtra();
  }
  function changeSleep() {
    const options = current && current.book ? naps : naps.slice(0, -1);
    sleep = options[(options.indexOf(sleep) + 1) % options.length];
    sleepAt = Date.now() + sleep * 60000;
    paintExtra();
  }
  function fallAsleep() {
    sleep = 0;
    audio.pause();
    paintExtra();
    message(ui.text('sleepDone'));
  }

  function node(parent, tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = 'mu-' + cls;
    if (text != null) n.textContent = text;
    parent.appendChild(n);
    return n;
  }
  function button(parent, label, fn, cls, title) {
    const n = node(parent, 'button', cls || 'button', label);
    n.type = 'button';
    if (title) { n.title = title; n.setAttribute('aria-label', title); }
    n.onclick = fn;
    return n;
  }
  function focus(n) {
    if (!n) return;
    if (tv && body.contains(n)) lastBodyFocus=n;
    n.focus({preventScroll:true});
    if (tv && panel.hidden) return;
    n.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function message(text) {
    toast.textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => { toast.textContent = ''; }, 3800);
  }
  function loadArt(img, first) {
    pictures.add(img, img.dataset.url, img, ok => {
      // An unfinished image would cover the placeholder with an empty frame.
      if(ok)img.className='mu-ready';
      else img.remove();
    }, first);
  }
  function cover(parent, t, cls) {
    const box = node(parent, 'span', cls || 'cover');
    if (!t) return;
    if (t.book) box.classList.add('mu-book');
    const img = node(box, 'img');
    img.alt = '';
    img.dataset.url = baseUrl + '/album-art/' + t.id + '?large=3&k=' + t.key;
    if (observer && !cls) observer.observe(img);
    else loadArt(img, !!cls);
  }
  // ReadyMedia strings can contain XML escaping from more than one importer.
  const unescapeTag = s => String(s || '').replace(/&(?:amp;)+/g,'&')
    .replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');
  const time = sec => {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec/60) + ':' + String(sec%60).padStart(2,'0');
  };
  const seconds = t => t.duration.split(':').reduce((n,x) => n*60 + (+x || 0),0);
  const items = l => l.keys.map(k => tracks.get(k)).filter(Boolean);
  function save() {
    try { localStorage.setItem(storeKey, JSON.stringify(lists)); }
    catch (_) { message(ui.text('playlistSessionOnly')); }
  }
  function closePanel() {
    panel.hidden = true;
    panel.textContent = '';
    focus(restore && restore.isConnected ? restore : body.querySelector('button'));
  }
  function modal(title) {
    if (panel.hidden) restore = document.activeElement;
    panel.hidden = false;
    panel.textContent = '';
    const box = node(panel,'div','box');
    node(box,'h2',null,title);
    return box;
  }
  function edit(list, add) {
    const box = modal(list ? ui.text('renamePlaylist') : ui.text('newPlaylist'));
    const input = node(box,'input','input');
    input.type = 'text'; input.maxLength = 56;
    input.placeholder = ui.text('playlistName'); input.setAttribute('aria-label',ui.text('playlistName'));
    input.value = list ? list.name : '';
    const ok = () => {
      const name = input.value.trim();
      if (!name || lists.some(l=>l!==list && fold(l.name)===fold(name))) {
        message(ui.text('enterAUniqueName'));return;
      }
      if (list) list.name = name;
      else lists.push({name,keys:add ? add.map(t=>t.key) : []});
      save();closePanel();render();
    };
    button(box,ui.text('save'),ok,'primary');
    button(box,ui.text('cancel'),closePanel);
    focus(input);
  }
  function addToList(songs) {
    const box = modal(ui.text('addToPlaylist'));
    const create = button(box,ui.text('newPlaylistButton'),()=>edit(null,songs),'primary');
    lists.forEach(l=>button(box,l.name,()=>{
      const before = l.keys.length;
      songs.forEach(t=>{if (!l.keys.includes(t.key)) l.keys.push(t.key);});
      closePanel();message(before===l.keys.length?ui.text('alreadyOnThisPlaylist'):ui.text('added') + ' '+l.name);save();
    }));
    button(box,ui.text('cancel'),closePanel);
    focus(create);
  }
  // A book's first genre is its category, a second one names a collection within it.
  const shelves = book => book.songs[0].genre.split(/[,;|]/).map(g=>g.trim()).filter(g=>g && g.toLowerCase()!=='audiobook');
  function categories() {
    const found=new Map();
    albums.filter(a=>a.book).forEach(a=>shelves(a).forEach((name,i,all)=>{
      if(!found.has(name))found.set(name,{name,parent:i?all[0]:'',count:0});
      found.get(name).count++;
    }));
    const top=c=>ui.genre(c.parent||c.name);
    return Array.from(found.values()).sort((a,b)=>top(a).localeCompare(top(b),ui.code)||!!a.parent-!!b.parent||a.name.localeCompare(b.name,ui.code));
  }
  function pickCategory() {
    const box=modal(ui.text('category'));
    const option=(name,label,cls)=>{
      const b=button(box,label,()=>{category=name;closePanel();render();},cls);
      b.setAttribute('aria-pressed',String(category===name));
      return b;
    };
    option('',ui.text('allCategories'));
    categories().forEach(c=>option(c.name,ui.genre(c.name)+'  ·  '+c.count,c.parent?'button mu-inner':null));
    focus(box.querySelector('[aria-pressed=true]'));
  }
  function deleteList(l) {
    const box = modal(ui.text('deleteThisPlaylist'));
    node(box,'p',null,l.name + ' ' + ui.text('yourAudioFilesWillBeKept'));
    focus(button(box,ui.text('cancel'),closePanel));
    button(box,ui.text('deletePlaylist'),()=>{
      lists.splice(lists.indexOf(l),1);save();closePanel();detail=null;render();
    });
  }
  // A single SVG path per control avoids platform emoji and wrapping at narrow widths.
  const transportIcons = {
    previous: 'M5 5h2v14H5z M19 5v14L8 12z',
    play: 'M7 4v16l13-8z',
    pause: 'M6 5h4v14H6z M14 5h4v14h-4z',
    next: 'M17 5h2v14h-2z M5 5l11 7-11 7z',
  };
  function transportButton(parent, icon, label, action) {
    const b=button(parent,'',action,icon==='play'?'primary':'icon',label);
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',transportIcons[icon]);
    svg.appendChild(path);
    b.appendChild(svg);
    return b;
  }
  function highlight() {
    root.querySelectorAll('[data-song]').forEach(n=>{
      n.classList.toggle('is-playing',!!current && current.key===n.dataset.song);
    });
    playButton.querySelector('path').setAttribute('d',audio.paused ? transportIcons.play : transportIcons.pause);
    playButton.title = audio.paused?ui.text('play'):ui.text('pause');
    playButton.setAttribute('aria-label',playButton.title);
  }
  function toggle() {
    if (!current) return;
    if (!audio.paused) {audio.pause();return;}
    // A chapter that ended before sleep is over, and an expired timer must not stop the music again.
    if (audio.ended && order[position+1]) {play(order,position+1);return;}
    if (sleep && sleep !== 'chapter' && Date.now() >= sleepAt) {sleep = 0;paintExtra();}
    const task = audio.play();
    if (task) task.catch(err=>{if(root && err.name!=='AbortError')message(ui.text('playbackDidNotStartTryAgain'));});
  }
  function play(songs, i, from = 0) {
    if (!songs[i]) return;
    order = songs.slice(); position=i; current=order[i];
    startAt = savedAt = from;
    audio.pause();audio.src = baseUrl + '/audio/' + current.id;
    audio.playbackRate = audio.defaultPlaybackRate = current.book ? rate() : 1;
    if (sleep === 'chapter' && !current.book) sleep = 0;
    paintExtra();
    bar.hidden=false;
    if(tv) root.classList.add('mu-playing');
    playerTitle.textContent='';
    cover(playerTitle,current,'small');
    const info=node(playerTitle,'span','copy');
    node(info,'strong',null,current.title);
    node(info,'small',null,[current.artist,current.album].filter(Boolean).join(' · '));
    scrub.value=0;elapsed.textContent='0:00';
    highlight();toggle();
  }
  function start(songs, shuffle) {
    const q=songs.slice();
    if(shuffle) for(let i=q.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));[q[i],q[j]]=[q[j],q[i]];
    }
    play(q,0);
  }
  function jump(dir) { if(order.length) play(order,(position+dir+order.length)%order.length); }
  function player() {
    bar=node(root,'div','player');bar.hidden=true;
    playerTitle=node(bar,'div','now');
    const controls=node(bar,'div','transport');
    transportButton(controls,'previous',ui.text('previous'),()=>jump(-1));
    playButton=transportButton(controls,'play',ui.text('play'),toggle);
    transportButton(controls,'next',ui.text('next'),()=>jump(1));
    const extra=node(bar,'div','extra');
    rateButton=button(extra,'',changeRate,null,ui.text('playbackSpeed'));
    sleepButton=button(extra,'',changeSleep);
    paintExtra();
    const clock=node(bar,'div','clock');
    elapsed=node(clock,'span',null,'0:00');
    scrub=node(clock,'input');scrub.type='range';scrub.min=0;scrub.max=1000;
    scrub.setAttribute('aria-label',ui.text('position'));
    scrub.oninput=()=>{if(isFinite(audio.duration))audio.currentTime=scrub.value*audio.duration/1000;};
    audio=node(root,'audio');audio.hidden=true;
    audio.onplay=highlight;
    audio.onpause=()=>{
      highlight();
      if(current && !startAt && audio.currentTime>0 && !audio.ended){keepPlace(current,audio.currentTime);catalog.exchange();}
    };
    audio.onloadedmetadata=()=>{
      if(startAt && startAt<audio.duration-3)audio.currentTime=startAt;
      startAt=0;
    };
    audio.onended=()=>{
      const next=order[position+1];
      if(!next){
        // The queue may be a search result, so the book itself tells whether it has ended.
        if(current.following)keepPlace(current.following,0);
        else if(current.bookmark)catalog.save(current.bookmark,'0');
        highlight();
      }
      else if(sleep==='chapter'){keepPlace(next,0);catalog.exchange();fallAsleep();highlight();}
      else play(order,position+1);
    };
    audio.onerror=()=>{if(audio.hasAttribute('src'))message(ui.text('thisAudioFileIsUnavailable'));};
    audio.ontimeupdate=()=>{
      if(!isFinite(audio.duration))return;
      scrub.value=audio.currentTime*1000/(audio.duration||1);
      elapsed.textContent=time(audio.currentTime)+' / '+time(audio.duration);
      if(!startAt && Math.abs(audio.currentTime-savedAt)>=10)keepPlace(current,audio.currentTime);
      if(sleep && sleep!=='chapter'){if(Date.now()>=sleepAt)fallAsleep();else paintExtra();}
    };
  }
  function show(entry) {
    savedScroll=body.scrollTop;detail=entry;render();
  }
  function card(grid, entry) {
    const songs=entry.keys?items(entry):entry.songs;
    const b=button(grid,'',()=>show(entry),'card');
    cover(b,songs[0]);
    node(b,'strong',null,entry.name);
    const mark=entry.book && place(songs);
    if(mark)node(b,'small','going','▶ '+(mark.i+1)+' / '+songs.length+' · '+time(mark.sec));
    else node(b,'small',null,entry.keys?ui.count('track', songs.length):[entry.artist,entry.year].filter(Boolean).join(' · '));
    return b;
  }
  function rows(container,songs,list) {
    const host=tv?node(container,'div','tracks'):container;
    function draw(i) {
      const t=songs[i];
      const row=node(host,'div','row');row.dataset.song=t.key;
      const b=button(row,'',()=>play(songs,i),'song');
      node(b,'span','number',String(list?i+1:t.number||i+1).padStart(2,'0'));
      const label=node(b,'span','copy');
      node(label,'strong',null,t.title);
      node(label,'small',null,[t.artist,t.album].filter(Boolean).join('  ·  '));
      node(b,'span','length',time(seconds(t)));
      if(list){
        const index=list.keys.indexOf(t.key);
        const change=offset=>{
          const j=offset?list.keys.indexOf(songs[i+offset].key):index;
          list.keys.splice(index,1);
          if(offset)list.keys.splice(j,0,t.key);
          const y=body.scrollTop;save();render(false);body.scrollTop=y;
          if(tv && pageNav) pageNav.select(i+offset);
          else focus(body.querySelectorAll('.mu-song')[Math.min(i+offset,items(list).length-1)]||body.querySelector('button'));
        };
        if(i>0)button(row,'↑',()=>change(-1),'icon',ui.text('moveUp'));
        if(i+1<songs.length)button(row,'↓',()=>change(1),'icon',ui.text('moveDown'));
        button(row,'−',()=>change(0),'icon',ui.text('removeFromPlaylist'));
      }else button(row,'＋',()=>addToList([t]),'icon',ui.text('addToPlaylist'));
      return row;
    }
    if(tv) tvPages(host,songs.length,1,body.querySelector('.mu-page'),draw);
    else songs.forEach((_,i)=>draw(i));
  }
  function render(move=true,returned=null) {
    if(observer)observer.disconnect();
    pageNav=lastBodyFocus=null;
    if(tv)root.classList.toggle('mu-detail',!!detail);
    // Whatever slides under a resting pointer must not look selected.
    root.classList.remove('mu-hover');
    body.textContent='';body.scrollTop=0;
    const head=node(body,'div','heading');
    const back=button(head,detail?ui.text('back'):ui.text('library'),leave,'back');
    if(!detail){
      [ui.text('albums'),ui.text('audiobooks'),ui.text('myPlaylists')].forEach((name,i)=>{
        const b=button(head,name,()=>{tab=i;query='';render(false);focus(body.querySelector('[aria-pressed=true]'));},'tab');
        b.setAttribute('aria-pressed',String(tab===i));
      });
      if(tab===2)button(head,ui.text('newPlaylistButton'),()=>edit(),'primary');
      else{
        if(tab===1 && categories().length)button(head,(ui.genre(category)||ui.text('allCategories'))+'  ▾',pickCategory,'button mu-category',ui.text('category')+': '+(ui.genre(category)||ui.text('allCategories')));
        const search=node(head,'input','input');search.type='search';
        search.placeholder=ui.text('albumArtistTrackGenre');search.value=query;
        search.setAttribute('aria-label',ui.text('searchMusic'));
        search.oninput=()=>{query=search.value;libraryView();};
      }
    }
    const pageLabel=tv ? node(head,'span','page') : null;
    const content=node(body,'div','content');
    function libraryView(){
      content.textContent='';
      pageNav=null;
      if (tv) pageLabel.textContent='';
      let selected=tab===2?lists:albums.filter(a=>a.book===(tab===1) && (!tab || !category || shelves(a).includes(category)));
      if(tab===1){
        const open=selected.filter(a=>place(a.songs)), at=a=>catalog.time(a.songs[0].bookmark);
        selected=open.sort((a,b)=>at(b)-at(a)).concat(selected.filter(a=>!open.includes(a)));
      }
      const matches=fold(query);
      if(matches){
        const songs=[];
        selected.forEach(a=>a.songs.forEach(t=>{
          if(!t.search)t.search=fold([t.title,t.album,t.artist,t.creator,t.genre,t.date].join(' '));
          if(t.search.includes(matches))songs.push(t);
        }));
        node(content,'h2',null,ui.count('result', songs.length));rows(content,songs);highlight();return;
      }
      const heading=node(content,'div','intro');
      node(heading,'span','eyebrow','FILMORA   /   ZENE');
      node(heading,'h1',null,tab===1&&category?ui.genre(category):[ui.text('albums'),ui.text('audiobooks'),ui.text('playlists')][tab]);
      const total=selected.reduce((sum,a)=>sum+(a.keys?items(a):a.songs).length,0);
      if(selected.length)node(heading,'small',null,ui.count(['album','book','list'][tab], selected.length)+'   ·   '+ui.count(tab===1?'chapter':'track', total));
      else node(content,'p',null,tab===2?ui.text('playlistEmpty'):ui.text('noAlbumsAvailableYet'));
      const grid=node(content,'div','grid');
      function draw(i) {
        const b=card(grid,selected[i]);
        if(returned===selected[i])b.id='mu-return';
        return b;
      }
      if(tv) tvPages(grid,selected.length,6,pageLabel,draw,selected.indexOf(returned));
      else selected.forEach((_,i)=>draw(i));
    }
    if(!detail)libraryView();
    else{
      const list=detail.keys?detail:null,songs=list?items(list):detail.songs,t=songs[0];
      const layout=node(content,'div','layout'),meta=node(layout,'div','meta');
      cover(meta,t);
      const data=node(meta,'div','about');
      node(data,'span','eyebrow',list?ui.text('playlist'):detail.book?ui.text('audiobook'):ui.text('albumTag'));
      node(data,'h2',null,detail.name);
      if(!list)node(data,'strong',null,detail.artist);
      node(data,'p',null,[detail.year,!list&&ui.genres(t.genre),ui.count(detail.book?'chapter':'track', songs.length),time(songs.reduce((s,x)=>s+seconds(x),0))].filter(Boolean).join('  ·  '));
      if(!list)node(data,'small',null,[t.format.toUpperCase(),t.bitrate&&Math.round(t.bitrate/1000)+' kbps',t.hz&&t.hz/1000+' kHz'].filter(Boolean).join(' · '));
      const right=node(layout,'div','songs'),actions=node(right,'div','actions');
      if(t){
        const mark=place(songs);
        if(mark)button(actions,'▶  '+ui.text('resume')+' · '+(mark.i+1)+' / '+songs.length+' · '+time(mark.sec),()=>{
          const now=place(songs)||mark;
          play(songs,now.i,now.sec);
        },'primary');
        button(actions,ui.text(mark?'fromStart':'playIconPlay'),()=>start(songs,false),mark?null:'primary');
        if(!detail.book)button(actions,ui.text('shuffle'),()=>start(songs,true));
        if(!list)button(actions,ui.text('addToPlaylistButton'),()=>addToList(songs));
      }
      if(list){
        button(actions,ui.text('rename'),()=>edit(list));
        button(actions,ui.text('deletePlaylist'),()=>deleteList(list));
        if(!t)node(right,'p',null,ui.text('selectOnAnAlbumToAdd'));
      }
      rows(right,songs,list);highlight();
    }
    if(returned)body.scrollTop=savedScroll;
    if(move)focus(document.getElementById('mu-return')||content.querySelector('button')||
      head.querySelector('.mu-primary,[aria-pressed=true]')||back);
  }
  function leave() {
    if(!panel.hidden){closePanel();return;}
    if(detail){const old=detail;detail=null;render(true,old);return;}
    if(query){query='';render();return;}
    if(tab===1&&category){category='';render();return;}
    if(observer)observer.disconnect();
    clearTimeout(timer);
    pageNav=lastBodyFocus=null;
    if(current && !audio.paused && !startAt)keepPlace(current,audio.currentTime);
    catalog.exchange();
    sleep=0;
    audio.onplay=audio.onpause=audio.ontimeupdate=audio.onended=audio.onerror=audio.onloadedmetadata=null;
    audio.pause();audio.removeAttribute('src');audio.load();
    root.remove();root=null;origin.hidden=false;
    document.removeEventListener('keydown',keys,true);
    document.body.classList.remove('music-open');
    if(opener)opener.focus();
  }
  // Only the visible page belongs in the TV DOM. Arrow keys move by index,
  // independent of image timing, scrollIntoView or a running player.
  let pageNav, lastBodyFocus;
  function tvPages(host, count, columns, label, draw, initial=0) {
    if (!count) return;
    const size = columns===6 ? 12 : 8;
    let start=-1, cursor=0;
    function select(index, column=0, move=true) {
      cursor=Math.max(0,Math.min(index,count-1));
      const first=Math.floor(cursor/size)*size;
      if (first!==start) {
        start=first;
        host.textContent='';
        for(let i=first;i<Math.min(first+size,count);i++) {
          const item=draw(i);
          item.dataset.index=i;
        }
        label.textContent=columns===6
          ? (1+first/size)+' / '+Math.ceil(count/size)
          : (first+1)+'–'+Math.min(first+size,count)+' / '+count;
        if(columns===1) highlight();
      }
      if (!move) return;
      const item=host.children[cursor-first];
      const options=item.querySelectorAll('button');
      focus(columns===6 ? item : options[Math.min(options.length-1,column)]);
    }
    pageNav={host,columns,count,select,resume:()=>select(cursor)};
    select(initial,0,false);
  }
  function tvArrow(el,k) {
    const heading=body.querySelector('.mu-heading');
    const actions=body.querySelector('.mu-actions');
    const primary=actions && actions.querySelector('button');
    const selected=body.querySelector('.mu-tab[aria-pressed=true]') || body.querySelector('.mu-back');
    const side=k===37||k===39;
    const dir=k===37||k===38?-1:1;
    function along(parent,wrap=false) {
      const buttons=Array.from(parent.querySelectorAll('button,input'));
      const i=buttons.indexOf(el)+dir;
      focus(buttons[wrap?(i+buttons.length)%buttons.length:i]);
    }
    if (bar.contains(el)) {
      if(side) along(bar);
      else if(k===38) {
        if(lastBodyFocus && body.contains(lastBodyFocus)) focus(lastBodyFocus);
        else if(pageNav) pageNav.resume();
        else focus(primary||selected);
      }
      return;
    }
    if (heading && heading.contains(el)) {
      if(side) along(heading,true);
      else if(k===40) {
        if(primary) focus(primary);
        else if(pageNav) pageNav.resume();
        else focus(heading.querySelector('.mu-primary')||selected);
      } else if(current) focus(playButton);
      return;
    }
    if (actions && actions.contains(el)) {
      if(side) along(actions);
      else if(k===38) focus(selected);
      else if(pageNav) pageNav.resume();
      else if(current) focus(playButton);
      return;
    }
    if (!pageNav || !pageNav.host.contains(el)) {focus(primary||selected);return;}
    const {columns,count,select}=pageNav;
    const item=el.closest('[data-index]');
    const index=Number(item.dataset.index);
    if(columns===1 && side){along(item);return;}
    let to=index+dir*(side?1:columns);
    if(k===38 && to<0){focus(primary||selected);return;}
    if(k===40 && to>=count) {
      if(Math.floor(index/columns)<Math.floor((count-1)/columns)) to=count-1;
      else {if(current)focus(playButton);return;}
    }
    if(to<0||to>=count)return;
    select(to,columns===1?Array.from(item.children).indexOf(el):0);
  }
  function keys(e) {
    root.classList.add('mu-keys');
    const k=e.keyCode,el=document.activeElement,writing=el.tagName==='INPUT'&&el!==scrub;
    if (writing && k===13 && !tv) {
      e.preventDefault();e.stopImmediatePropagation();
      if (!panel.hidden) panel.querySelector('.mu-primary').click();
      else focus(body.querySelector('.mu-song,.mu-card'));
      return;
    }
    e.stopImmediatePropagation();
    if(writing && k!==27 && !(tv&&[38,40,10009].includes(k)) && k!==9)return;
    if([27,8,10009].includes(k)){e.preventDefault();leave();return;}
    if(!panel.hidden && k===9){
      const options=Array.from(panel.querySelectorAll('input,button'));
      e.preventDefault();focus(options[(options.indexOf(el)+(e.shiftKey?-1:1)+options.length)%options.length]);return;
    }
    if(!panel.hidden && k===32 && !tv)return;
    if(k===13&&tv){e.preventDefault();el.click();return;}
    if([415,19,10252,413,412,417,32].includes(k)){
      if(!tv && k===32 && el.tagName==='BUTTON')return;
      e.preventDefault();
      if(k===412||k===417)jump(k===412?-1:1);
      else if(k===413){audio.pause();audio.currentTime=0;}
      else if(k===19)audio.pause();
      else if(k!==415||audio.paused)toggle();
      return;
    }
    if(k<37||k>40)return;
    e.preventDefault();
    if(el===scrub&&(k===37||k===39)){
      if(isFinite(audio.duration))audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+(k===37?-10:10)));
      return;
    }
    if(tv && panel.hidden){tvArrow(el,k);return;}
    const here=el.getBoundingClientRect(),horizontal=k===37||k===39,dir=k===37||k===38?-1:1;
    let best,score=Infinity;
    (panel.hidden?root:panel).querySelectorAll('button,input').forEach(n=>{
      if(!n.offsetWidth||n===el)return;
      const b=n.getBoundingClientRect();
      const dx=b.left+b.width/2-here.left-here.width/2,dy=b.top+b.height/2-here.top-here.height/2;
      const delta=(horizontal?dx:dy)*dir,cross=Math.abs(horizontal?dy:dx);
      if(delta<5||horizontal&&cross>here.height*.6)return;
      const cost=delta+cross*2;
      if(cost<score){score=cost;best=n;}
    });
    if(!best&&tv&&current&&panel.hidden&&k===40)best=playButton;
    focus(best);
  }
  return function openMusic() {
    if(root)return;
    origin=document.querySelector(tv?'#library':'main.wrap');
    opener=document.getElementById('music-open');
    tab=0;detail=current=null;query=category='';order=[];
    origin.hidden=true;document.body.classList.add('music-open');
    root=node(document.body,'section','room');root.id='music-room';
    if(tv)root.classList.add('mu-tv');
    // Highlight focus only during keyboard or remote use, and hover only after a real mouse move.
    root.classList.toggle('mu-keys',tv||opener.matches(':focus-visible'));
    root.addEventListener('pointerdown',()=>root.classList.toggle('mu-keys',tv));
    root.addEventListener('pointermove',e=>{
      if(e.pointerType==='mouse'&&(e.movementX||e.movementY))root.classList.add('mu-hover');
    });
    body=node(root,'div','body');panel=node(root,'div','overlay');panel.hidden=true;
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    toast=node(root,'div','toast');toast.setAttribute('role','status');
    player();
    if(!tv && 'IntersectionObserver' in window)observer=new IntersectionObserver(entries=>{
      entries.forEach(e=>{if(e.isIntersecting && e.target.isConnected){loadArt(e.target);observer.unobserve(e.target);}});
    },{rootMargin:'250px'});
    focus(button(body,ui.text('library'),leave,'back'));
    node(body,'p',null,ui.text('loadingMusic'));
    document.addEventListener('keydown',keys,true);
    const page=root;
    const error=()=>{
      if(root!==page)return;
      body.textContent='';
      pageNav=null;
      focus(button(body,ui.text('library'),leave,'back'));
      node(body,'p',null,ui.text('musicServerError'));
    };
    getJson(baseUrl+'/api/music').then(data=>{
      if(page!==root)return;
      tracks=new Map();const groups=new Map();
      storeKey='filmora.music.v1.'+baseUrl+'.'+data.library;
      lists=[];
      try{lists=JSON.parse(localStorage.getItem(storeKey)||'[]').filter(l=>l&&typeof l.name==='string'&&Array.isArray(l.keys));}catch(_){}
      data.tracks.forEach(t=>{
        for(const field of ['title','artist','creator','album','genre'])t[field]=unescapeTag(t[field]);
        tracks.set(t.key,t);
        const name=t.album||ui.text('unknownAlbum'),artist=t.creator||t.artist||ui.text('unknownArtist'),year=t.date.slice(0,4);
        const key=JSON.stringify([t.book,name]);
        if(!groups.has(key))groups.set(key,{name,artist,year,book:t.book,songs:[]});
        groups.get(key).songs.push(t);
        if(t.book)t.bookmark='book.'+groups.get(key).songs[0].key;
      });
      groups.forEach(g=>g.songs.forEach((t,i)=>{if(t.book)t.following=g.songs[i+1];}));
      const compare=window.Intl && Intl.Collator ? new Intl.Collator(ui.code).compare : (a,b)=>a.localeCompare(b);
      albums=Array.from(groups.values()).sort((a,b)=>compare(a.artist,b.artist)||compare(a.name,b.name));
      render();
    }).catch(error);
  };
}
