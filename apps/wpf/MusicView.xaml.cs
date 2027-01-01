using System.Globalization;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using LibVLCSharp.Shared;
using AudioPlayer = LibVLCSharp.Shared.MediaPlayer;

namespace Filmora;

record MusicCatalog(List<Song> Tracks);
record Song(int Id, string Key, string Title, string Artist, string Creator, string Album,
            string Date, string Genre, string Duration, int Number, int Bitrate, int Hz, string Format, bool Book)
{
    public string By => Creator != "" ? Creator : Artist;
    public string Year => Date[..Math.Min(Date.Length,4)];
    // The first genre of a book is its category, a second one names a collection within it.
    public string[] Shelves => Genre.Split([',', ';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Where(g=>!g.Equals("Audiobook",StringComparison.OrdinalIgnoreCase)).ToArray();
    public string Genres => string.Join(", ",Genre.Split([',', ';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(Ui.Genre));
    public int Seconds => TimeSpan.TryParse(Duration, CultureInfo.InvariantCulture, out var t) ? (int)t.TotalSeconds : 0;
    public bool Matches(string query) => CultureInfo.CurrentCulture.CompareInfo.IndexOf(
        $"{Artist} {Title} {Album} {Creator} {Genre} {Date}", query, CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) >= 0;
}

public partial class MusicView : UserControl, IDisposable
{
    readonly Library server;
    readonly Viewing state;
    readonly Action save, share, exit;
    readonly Action<string> tell;
    readonly Dictionary<string,List<string>> lists;
    readonly CancellationTokenSource life = new();
    readonly SemaphoreSlim downloads = new(3);
    readonly Dictionary<string,BitmapSource> images = [];
    readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromMilliseconds(400) };
    readonly Dictionary<string,Song> tracks = [];
    readonly Dictionary<string,Button> rows = [];
    List<Song> queue = [];
    string? detail;
    string[] categories = [""]; // in the order of the list, the first one means all
    string Category => categories[Math.Max(0,Categories.SelectedIndex)];
    int tab, index;
    bool ticking, ready, reached;
    readonly Dictionary<string,string> bookOf = [];
    static readonly double[] Rates = [1, 1.25, 1.5, 1.75, 2, .75];
    static readonly int[] Naps = [0, 15, 30, 45, 60, -1]; // -1: the end of the chapter
    int nap, startAt, savedAt;
    long at, length;
    DateTime sleepAt;
    double offset;
    LibVLC? engine;
    AudioPlayer? player;
    Brush Gold => (Brush)FindResource("Gold");
    Brush Muted => (Brush)FindResource("Muted");
    static Visibility Show(bool yes) => yes ? Visibility.Visible : Visibility.Collapsed;
    static string Time(int sec) => $"{sec/60}:{sec%60:00}";
    static string Join(params string[] parts) => string.Join("  ·  ", parts.Where(x => x.Length > 0));

    public MusicView(Library library, Viewing viewing, Action persist, Action send, Action<string> notice, Action close)
    {
        server=library; state=viewing; lists=viewing.MusicLists; save=persist; share=send; tell=notice; exit=close;
        InitializeComponent();
        timer.Tick += Tick;
    }
    async void LoadLibrary(object sender, RoutedEventArgs e)
    {
        Loaded -= LoadLibrary;
        Nav.IsEnabled = Query.IsEnabled = false;
        ReturnButton.Focus();
        LabelIn(Body,Ui.Text("loadingMusic"),20);
        try
        {
            var result = await server.Fetch<MusicCatalog>("api/music", life.Token);
            if (life.IsCancellationRequested) return;
            static string Decode(string value) => System.Net.WebUtility.HtmlDecode(System.Net.WebUtility.HtmlDecode(value));
            foreach (var t in result.Tracks)
                tracks[t.Key] = t with { Title=Decode(t.Title), Album=Decode(t.Album), Creator=Decode(t.Creator),
                    Artist=Decode(t.Artist), Genre=Decode(t.Genre) };
            foreach (var book in tracks.Values.Where(t=>t.Book).GroupBy(t=>t.Album))
                foreach (var t in book) bookOf[t.Key]="book."+book.First().Key;
            ListCategories();
            ready = Nav.IsEnabled = Query.IsEnabled = true;
            Render();
            Nav.Children[0].Focus();
        }
        catch (OperationCanceledException) when (life.IsCancellationRequested) { }
        catch (Exception)
        {
            Body.Children.Clear();
            LabelIn(Body,Ui.Text("musicServerError"),18);
        }
    }
    TextBlock LabelIn(Panel parent, string text, double size=14, Brush? color=null)
    {
        var label = new TextBlock { Text=text, FontSize=size, TextTrimming=TextTrimming.CharacterEllipsis,
            FontWeight=size>=16 ? FontWeights.SemiBold : FontWeights.Normal, Margin=new(0,3,0,3), ToolTip=text };
        if (color!=null) label.Foreground=color;
        parent.Children.Add(label);
        return label;
    }
    Button ActionIn(Panel parent, string label, Action click, bool primary=false)
    {
        Button b = new() { Content=label, Margin=new(0,4,8,4), Style=(Style)FindResource(primary?"Primary":"Btn") };
        b.Click += (_,_)=>click();
        parent.Children.Add(b);
        return b;
    }
    async void SetCover(Image image, Song? song, int size)
    {
        image.Source = null;
        image.Tag = song;
        if (song==null) return;
        var key=song.Key+"-"+size;
        try
        {
            if (!images.TryGetValue(key,out var picture))
            {
                // The request timeout includes queueing, so wait here and skip covers that have left the screen.
                byte[] bytes;
                await Dispatcher.Yield(DispatcherPriority.Background);
                await downloads.WaitAsync(life.Token);
                try
                {
                    if (!ReferenceEquals(image.Tag,song) || !image.IsLoaded) return;
                    bytes=await server.Image($"album-art/{song.Id}?large=3&k={song.Key}",life.Token);
                }
                finally { downloads.Release(); }
                if (life.IsCancellationRequested) return;
                using var stream=new MemoryStream(bytes);
                var decoded=new BitmapImage();
                decoded.BeginInit();
                decoded.CacheOption=BitmapCacheOption.OnLoad;
                decoded.DecodePixelWidth=size;
                decoded.StreamSource=stream;
                decoded.EndInit(); decoded.Freeze();
                images[key]=picture=decoded;
            }
            if (ReferenceEquals(image.Tag,song)) image.Source=picture;
        }
        catch (Exception) { /* Keep the local placeholder when artwork is missing. */ }
    }
    void Cover(Panel target, Song? song, int side)
    {
        Grid box=new(){ Width=side, Height=side, Background=(Brush)FindResource("Panel"),
            Clip=new RectangleGeometry(new Rect(0,0,side,side),12,12), Margin=new(0,0,0,10) };
        var note=LabelIn(box,"♫",52,Gold);
        note.VerticalAlignment=VerticalAlignment.Center;
        note.HorizontalAlignment=HorizontalAlignment.Center;
        Image image=new(){ Stretch=Stretch.UniformToFill };
        box.Children.Add(image);target.Children.Add(box);
        SetCover(image,song,side*2);
    }
    void SelectSection(object sender, RoutedEventArgs e)
    {
        tab=int.Parse((string)((Button)sender).Tag);
        detail=null;
        if (Query.Text!="") Query.Clear(); else Render();
    }
    void ListCategories()
    {
        var found=tracks.Values.Where(t=>t.Book).GroupBy(t=>t.Album).Select(g=>g.First().Shelves)
            .SelectMany(all=>all.Select((name,i)=>(Name:name,Parent:i==0?"":all[0])))
            .GroupBy(c=>c.Name).Select(g=>(g.Key,g.First().Parent,Count:g.Count()))
            .OrderBy(c=>Ui.Genre(c.Parent==""?c.Key:c.Parent)).ThenBy(c=>c.Parent!="").ThenBy(c=>c.Key).ToList();
        categories=["",..found.Select(c=>c.Key)];
        Categories.ItemsSource=new[]{Ui.Text("allCategories")}
            .Concat(found.Select(c=>(c.Parent==""?"":"     ")+Ui.Genre(c.Key)+"  ·  "+c.Count)).ToList();
        Categories.SelectedIndex=0;
    }
    void CategoryChanged(object sender, SelectionChangedEventArgs e)
    {
        if (ready) Render();
    }
    void SearchChanged(object sender, TextChangedEventArgs e)
    {
        Placeholder.Visibility=Show(Query.Text=="");
        if (ready) Render();
    }
    void GoBack(object sender,RoutedEventArgs e)
    {
        if (detail!=null) { detail=null; Render(); Scroll.ScrollToVerticalOffset(offset); }
        else if (Query.Text!="") Query.Clear();
        else if (tab==1 && Category!="") Categories.SelectedIndex=0;
        else exit();
    }
    public void HandleKey(KeyEventArgs e)
    {
        if (Categories.IsDropDownOpen) return;
        if (e.Key==Key.Escape) GoBack(this,e);
        else if (e.Key==Key.F && Keyboard.Modifiers==ModifierKeys.Control && SearchBox.IsVisible) { Query.Focus(); Query.SelectAll(); }
        else if (e.Key==Key.MediaPlayPause) Pause(this,e);
        else if (e.Key==Key.MediaNextTrack) Next(this,e);
        else if (e.Key==Key.MediaPreviousTrack) Previous(this,e);
        else return;
        e.Handled=true;
    }
    void Render()
    {
        Body.Children.Clear(); rows.Clear(); Scroll.ScrollToTop();
        bool list=tab==2;
        ReturnButton.Content=detail==null?Ui.Text("desktopLibrary"):Ui.Text("musicBack");
        Nav.Visibility=Show(detail==null);
        SearchBox.Visibility=Show(detail==null&&!list);
        Categories.Visibility=Show(detail==null&&tab==1&&categories.Length>1);
        AddList.Visibility=Show(detail==null&&list);
        foreach (Button b in Nav.Children)
        {
            bool current=(string)b.Tag==tab.ToString();
            b.Foreground=current?Gold:Muted;
            b.Background=current?(Brush)FindResource("Panel"):Brushes.Transparent;
        }
        var selected=tracks.Values.Where(t=>t.Book==(tab==1));
        if (tab==1 && Category!="")
        {
            var inside=tracks.Values.Where(t=>t.Book).GroupBy(t=>t.Album).Where(g=>g.First().Shelves.Contains(Category)).Select(g=>g.Key).ToHashSet();
            selected=selected.Where(t=>inside.Contains(t.Album));
        }
        if (!string.IsNullOrWhiteSpace(Query.Text))
        {
            var found=selected.Where(t=>t.Matches(Query.Text.Trim())).ToList();
            LabelIn(Body,Ui.Count("result", found.Count),26);
            Songs(Body,found,false);
            return;
        }
        var groups = list ? lists.ToDictionary(l=>l.Key,l=>l.Value.Where(tracks.ContainsKey).Select(k=>tracks[k]).ToList()) :
            selected.GroupBy(t=>t.Album.Length>0?t.Album:Ui.Text("unknownAlbum")).OrderByDescending(g=>Place(g.ToList())==null?0:state.Time(bookOf[g.First().Key])).ThenBy(g=>g.First().By).ThenBy(g=>g.Key).ToDictionary(g=>g.Key,g=>g.ToList());
        if (detail!=null) { Album(detail,groups[detail],list);return; }
        LabelIn(Body,"F I L M O R A    /    Z E N E",12,Gold);
        LabelIn(Body,tab==1&&Category!=""?Ui.Genre(Category):new[]{Ui.Text("albums"),Ui.Text("audiobooks"),Ui.Text("playlists")}[tab],35);
        LabelIn(Body,Ui.Count(new[]{"album","book","list"}[tab], groups.Count)+"   ·   "+Ui.Count(tab==1?"chapter":"track", groups.Values.Sum(g=>g.Count)),15,Muted);
        if (list&&groups.Count==0) LabelIn(Body,Ui.Text("desktopNewPlaylistHelp"),16);
        WrapPanel shelf=new(){Margin=new(-8,18,0,0)};
        Body.Children.Add(shelf);
        foreach (var (name,songs) in groups)
        {
            var first=songs.FirstOrDefault();
            var card=ActionIn(shelf,"",()=>{offset=Scroll.VerticalOffset;detail=name;Render();});
            card.Background=Brushes.Transparent;card.Padding=new(8);card.Margin=new(0,0,10,14);
            StackPanel tile=new(){Width=181};
            Cover(tile,first,181);
            LabelIn(tile,name,16);
            if (Place(songs) is {} mark) LabelIn(tile,$"▶ {mark.Index+1} / {songs.Count} · {Time(mark.Second)}",14,Gold);
            else LabelIn(tile,list?Ui.Count("track", songs.Count):Join(first!.By,first.Year)).Opacity=.75;
            card.Content=tile;
        }
    }
    void Album(string name,List<Song> songs,bool list)
    {
        DockPanel layout=new(); Body.Children.Add(layout);
        StackPanel meta=new(){Width=245,Margin=new(0,0,30,0)};
        layout.Children.Add(meta);
        var first=songs.FirstOrDefault();
        Cover(meta,first,245);
        LabelIn(meta,list?Ui.Text("playlist"):tab==1?Ui.Text("audiobook"):Ui.Text("albumTag"),13,Gold);
        LabelIn(meta,name,25).TextWrapping=TextWrapping.Wrap;
        if (!list&&first!=null)
        {
            LabelIn(meta,first.By,17).TextWrapping=TextWrapping.Wrap;
            LabelIn(meta,Join(first.Year,first.Genres),15,Muted).TextWrapping=TextWrapping.Wrap;
            LabelIn(meta,Join(first.Format.ToUpperInvariant(),first.Bitrate>0?$"{first.Bitrate/1000} kbps":"",
                first.Hz>0?$"{first.Hz/1000.0:g} kHz":""),14,Muted);
        }
        LabelIn(meta,Join(Ui.Count(tab==1?"chapter":"track", songs.Count),Time(songs.Sum(s=>s.Seconds))),15,Muted);
        StackPanel right=new();layout.Children.Add(right);
        WrapPanel actions=new(){Margin=new(0,0,0,14)};right.Children.Add(actions);
        if (songs.Count>0)
        {
            var mark=Place(songs);
            if (mark is {} m) ActionIn(actions,$"▶   {Ui.Text("resume")} · {m.Index+1} / {songs.Count} · {Time(m.Second)}",()=>
            {
                var now=Place(songs)??m;
                Play(songs,now.Index,now.Second);
            },true);
            ActionIn(actions,Ui.Text(mark==null?"desktopPlay":"fromStart"),()=>Play(songs,0),mark==null);
            if (first?.Book!=true) ActionIn(actions,Ui.Text("shuffle"),()=>Play(songs.OrderBy(_=>Random.Shared.Next()).ToList(),0));
            if (!list) ActionIn(actions,Ui.Text("desktopAddToPlaylist"),()=>AddSongs(songs));
        }
        else LabelIn(right,Ui.Text("selectOnAnAlbumToAdd"));
        if (list)
        {
            ActionIn(actions,Ui.Text("rename"),()=>Edit(name,[]));
            ActionIn(actions,Ui.Text("deletePlaylist"),()=>
            {
                if (MessageBox.Show(Window.GetWindow(this),Ui.Text("deletePlaylistPrompt", name),
                    "Filmora",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)!=MessageBoxResult.Yes) return;
                lists.Remove(name);save();detail=null;Render();
            });
        }
        Songs(right,songs,list);
    }
    void Songs(Panel parent,List<Song> songs,bool list)
    {
        foreach (var (song,i) in songs.Select((s,i)=>(s,i)))
        {
            DockPanel row=new();parent.Children.Add(row);
            StackPanel tools=new(){Orientation=Orientation.Horizontal,VerticalAlignment=VerticalAlignment.Center};
            DockPanel.SetDock(tools,Dock.Right);row.Children.Add(tools);
            if (list)
            {
                void Move(int step)
                {
                    var keys=lists[detail!];
                    int target=step==0?0:keys.IndexOf(songs[i+step].Key);
                    keys.Remove(song.Key);
                    if (step!=0) keys.Insert(target,song.Key);
                    var y=Scroll.VerticalOffset;save();Render();Scroll.ScrollToVerticalOffset(y);
                }
                if (i>0) ActionIn(tools,"↑",()=>Move(-1)).ToolTip=Ui.Text("moveUp");
                if (i+1<songs.Count) ActionIn(tools,"↓",()=>Move(1)).ToolTip=Ui.Text("moveDown");
                ActionIn(tools,"−",()=>Move(0)).ToolTip=Ui.Text("removeFromPlaylist");
            }
            else ActionIn(tools,"＋",()=>AddSongs([song])).ToolTip=Ui.Text("addToPlaylist");
            var b=ActionIn(row,"",()=>Play(songs,i));
            rows[song.Key]=b;
            b.HorizontalContentAlignment=HorizontalAlignment.Stretch;
            b.Padding=new(14,4,14,4);
            DockPanel item=new(); b.Content=item;
            var number=LabelIn(item,(list||song.Number<=0?i+1:song.Number).ToString("00"));
            number.Width=42;number.Opacity=.75;number.VerticalAlignment=VerticalAlignment.Center;
            var length=LabelIn(item,Time(song.Seconds));
            DockPanel.SetDock(length,Dock.Right);length.VerticalAlignment=VerticalAlignment.Center;
            StackPanel caption=new();item.Children.Add(caption);
            LabelIn(caption,song.Title,16);LabelIn(caption,Join(song.Artist,song.Album),13).Opacity=.75;
        }
        Highlight();
    }
    void NewList(object sender,RoutedEventArgs e) => Edit(null,[]);
    void AddSongs(List<Song> songs)
    {
        if (lists.Count==0) {Edit(null,songs);return;}
        ContextMenu menu=new();
        MenuItem create=new(){Header=Ui.Text("desktopNewPlaylist")};
        create.Click+=(_,_)=>Edit(null,songs);
        menu.Items.Add(create);
        foreach (var (name,keys) in lists)
        {
            MenuItem option=new(){Header=new TextBlock{Text=name}};
            option.Click+=(_,_)=>
            {
                int count=keys.Count;
                foreach(var song in songs) if (!keys.Contains(song.Key)) keys.Add(song.Key);
                tell(keys.Count==count?Ui.Text("alreadyOnThisPlaylist"):Ui.Text("added") + " "+name);
                save();
            };
            menu.Items.Add(option);
        }
        menu.PlacementTarget=Keyboard.FocusedElement as UIElement ?? this;
        menu.Placement=System.Windows.Controls.Primitives.PlacementMode.Bottom;
        menu.IsOpen=true;
    }
    void Edit(string? old,List<Song> add)
    {
        StackPanel box=new(){Margin=new(24)};
        Window dialog=new(){Owner=Window.GetWindow(this),Title="Filmora",Width=420,SizeToContent=SizeToContent.Height,
            ResizeMode=ResizeMode.NoResize,WindowStartupLocation=WindowStartupLocation.CenterOwner,
            Background=(Brush)FindResource("Dialog"),Foreground=(Brush)FindResource("Text"),Content=box};
        LabelIn(box,old==null?Ui.Text("newPlaylist"):Ui.Text("renamePlaylist"),21);
        TextBox input=new(){MaxLength=56,Text=old??"",Margin=new(0,14,0,6),Padding=new(10),FontSize=16};
        box.Children.Add(input);
        var warning=LabelIn(box,"",14,Gold);
        StackPanel actions=new(){Orientation=Orientation.Horizontal};
        box.Children.Add(actions);
        ActionIn(actions,Ui.Text("save"),()=>
        {
            var name=input.Text.Trim();
            if (name==""||lists.Keys.Any(k=>k!=old&&k.Equals(name,StringComparison.CurrentCultureIgnoreCase)))
            {warning.Text=Ui.Text("enterAUniqueName");return;}
            var keys=old==null?add.Select(s=>s.Key).Distinct().ToList():lists[old];
            if (old!=null) { lists.Remove(old);detail=name; }
            lists[name]=keys;
            save();dialog.DialogResult=true;
        },true).IsDefault=true;
        ActionIn(actions,Ui.Text("cancel"),()=>dialog.DialogResult=false).IsCancel=true;
        dialog.Loaded+=(_,_)=>{ input.Focus();input.SelectAll(); };
        if (dialog.ShowDialog()==true)
        {
            if (tab==2) Render();
            else tell(Ui.Text("playlistCreated") + " "+input.Text.Trim());
        }
    }
    void Highlight()
    {
        foreach (var (key,b) in rows)
            b.Foreground=queue.Count>0 && queue[index].Key==key?Gold:(Brush)FindResource("Text");
    }
    // A bookmark is the chapter and the second, stored under the first chapter of the book.
    void KeepPlace(Song song,int second)
    {
        if (!bookOf.TryGetValue(song.Key,out var key)) return;
        savedAt=second;
        state.Put(key,song.Key+"."+second);
        save();
    }
    (int Index,int Second)? Place(List<Song> songs)
    {
        if (songs.Count==0 || !bookOf.TryGetValue(songs[0].Key,out var key) || state.Read(key).Split('.') is not [var chapter,var second]) return null;
        int i=songs.FindIndex(s=>s.Key==chapter);
        return i<0?null:(i,int.TryParse(second,out var n)?n:0);
    }
    void KeepCurrent()
    {
        if (player==null || !reached) return;
        KeepPlace(queue[index],(int)(player.Time/1000));
        share();
    }
    void PaintExtra()
    {
        RateButton.Visibility=Show(queue.Count>0 && queue[index].Book);
        RateButton.Content=state.BookRate.ToString("0.##",Ui.Culture)+"×";
        SleepButton.Content=nap==0?Ui.Text("sleepOff"):nap<0?Ui.Text("sleepChapter"):
            Ui.Text("sleepMinutes",Math.Max(1,(int)Math.Ceiling((sleepAt-DateTime.UtcNow).TotalMinutes)));
    }
    void ChangeRate(object sender,RoutedEventArgs e)
    {
        state.BookRate=Rates[(Array.IndexOf(Rates,state.BookRate)+1)%Rates.Length];
        save();PaintExtra();
    }
    void ChangeSleep(object sender,RoutedEventArgs e)
    {
        int count=queue.Count>0 && queue[index].Book?Naps.Length:Naps.Length-1;
        nap=Naps[(Array.IndexOf(Naps,nap)+1)%count];
        sleepAt=DateTime.UtcNow.AddMinutes(nap);
        PaintExtra();
    }
    void Play(List<Song> songs,int i,int from=0)
    {
        if (songs.Count==0||life.IsCancellationRequested) return;
        try
        {
            if (engine==null)
            {
                Core.Initialize(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"VideoLAN","VLC"));
                List<string> options=["--no-video","--no-osd","--no-metadata-network-access"];
#if DEBUG
                if (Environment.GetEnvironmentVariable("FILMORA_TEST_DIR")!=null) options.Add("--aout=dummy");
#endif
                engine=new LibVLC(options.ToArray());
            }
            ReleasePlayer();
            queue=songs; index=i; startAt=savedAt=from; reached=false; at=length=0;
            if (nap<0 && !songs[i].Book) nap=0;
            PaintExtra();
            var t=songs[i];
            var active=new AudioPlayer(engine);
            player=active;
            active.EndReached+=(_,_)=>Dispatcher.InvokeAsync(()=>
            {
                if (player!=active) return;
                if (!Viewing.Ended(at,length) && !Viewing.Ended(at,queue[index].Seconds*1000L))
                {
                    if (reached) KeepPlace(queue[index],(int)(at/1000));
                    Broken();return;
                }
                if (index+1<queue.Count && nap>=0) Play(queue,index+1);
                else
                {
                    if (index+1<queue.Count)
                    {
                        index++;SongTitle.Text=queue[index].Title;Highlight();
                        KeepPlace(queue[index],0);FallAsleep();share();
                    }
                    else if (bookOf.TryGetValue(queue[index].Key,out var key))
                    {
                        // The queue may be a search result, so the book itself tells whether it has ended.
                        var following=tracks.Values.Where(t=>t.Book&&t.Album==queue[index].Album).SkipWhile(t=>t.Key!=queue[index].Key).Skip(1).FirstOrDefault();
                        if (following!=null) KeepPlace(following,0); else {state.Put(key,"0");save();}
                        share();
                    }
                    timer.Stop();PlayButton.Content="\uE768";ReleasePlayer();}
            });
            active.EncounteredError+=(_,_)=>Dispatcher.InvokeAsync(()=>
            {
                if (player!=active) return;
                Broken();
            });
            SongTitle.Text=t.Title;SongArtist.Text=Join(t.Artist,t.Album);
            SetCover(Art,t,120);
            Highlight();
            Bar.Visibility=Visibility.Visible;
            using var media=new Media(engine,server.Url("audio/"+t.Id));
            if (from>0) media.AddOption(":start-time="+from);
            if (!active.Play(media)) throw new InvalidOperationException(Ui.Text("couldNotStartPlayback"));
            timer.Start();Tick(this,EventArgs.Empty);
        }
        catch (Exception ex) { timer.Stop();ReleasePlayer();tell("VLC · "+ex.Message); }
    }
    void Broken()
    {
        timer.Stop();ReleasePlayer();PlayButton.Content="\uE768";tell(Ui.Text("audioFileUnavailable"));
    }
    void Tick(object? sender,EventArgs e)
    {
        if (player==null) return;
        ticking=true;
        Seek.Value=Math.Max(0,player.Position*1000);
        Clock.Text=Time((int)Math.Max(0,player.Time/1000))+"  /  "+Time((int)Math.Max(0,player.Length/1000));
        PlayButton.Content=player.IsPlaying?"\uE769":"\uE768";
        ticking=false;
        if (!player.IsPlaying) return;
        (at,length)=(player.Time,player.Length);
        float rate=queue[index].Book?(float)state.BookRate:1;
        if (Math.Abs(player.Rate-rate)>.01) player.SetRate(rate);
        int second=(int)(player.Time/1000);
        if (second>=startAt) reached=true;
        if (reached && Math.Abs(second-savedAt)>=10) KeepPlace(queue[index],second);
        if (nap<=0) return;
        if (DateTime.UtcNow<sleepAt) {PaintExtra();return;}
        player.SetPause(true);KeepCurrent();FallAsleep();
    }
    void FallAsleep()
    {
        nap=0;PaintExtra();
        tell(Ui.Text("sleepDone"));
    }
    void SeekTo(object sender,RoutedPropertyChangedEventArgs<double> e)
    {
        if (!ticking && player?.IsSeekable==true) { player.Position=(float)(e.NewValue/1000); at=(long)(e.NewValue/1000*length); }
    }
    void Pause(object sender,RoutedEventArgs e)
    {
        if (nap>0 && DateTime.UtcNow>=sleepAt) {nap=0;PaintExtra();}
        // After an error go on from the bookmark of this chapter.
        if (player==null) Play(queue,index,Place(queue) is { } p && p.Index==index ? p.Second : 0);else {player.Pause();KeepCurrent();}
    }
    void Previous(object sender,RoutedEventArgs e)
    {
        if (queue.Count>0) Play(queue,(index+queue.Count-1)%queue.Count);
    }
    void Next(object sender,RoutedEventArgs e)
    {
        if (queue.Count>0) Play(queue,(index+1)%queue.Count);
    }
    void ReleasePlayer()
    {
        var old=player;player=null;old?.Stop();old?.Dispose();
    }
    public void Dispose()
    {
        KeepCurrent();timer.Stop();life.Cancel();ReleasePlayer();engine?.Dispose();life.Dispose();
    }
}
