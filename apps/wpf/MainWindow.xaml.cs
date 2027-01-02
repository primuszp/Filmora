using System.ComponentModel;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace Filmora;

public partial class MainWindow : Window
{
    static readonly string Root = AppContext.BaseDirectory;
    readonly History history;
    readonly Plex plex;
    readonly List<Movie> popcorn = [];
    readonly List<Movie> movies = []; // of the chosen source
    readonly Dictionary<(int Id, bool Plex), Movie> loaded = [];
    readonly List<Movie> features = [];
    readonly DispatcherTimer toast = new() { Interval = TimeSpan.FromSeconds(5) };
    readonly DispatcherTimer debounce = new() { Interval = TimeSpan.FromMilliseconds(160) };
    readonly SemaphoreSlim downloads = new(3);
    readonly Dictionary<string, BitmapSource> images = [];
    Dictionary<int, int> artwork = [];
    Library? server;
    Viewing state = new();
    Movie? detail, hero;
    BoxStatus? status;
    int feature, season, request, opening;
    string tab = "all";
    bool updating, connecting, sharing, exchanging, again, touched, looking;
    string ownList = "";
    DateTime looked;
    readonly DispatcherTimer look = new() { Interval = TimeSpan.FromMinutes(5) };
    readonly DispatcherTimer pull = new() { Interval = TimeSpan.FromSeconds(60) };
    double savedScroll;
    CancellationTokenSource session = new();
    Brush Orange => (Brush)FindResource("Orange");
    Brush Muted => (Brush)FindResource("Muted");
    Brush Navy => (Brush)FindResource("Panel");
    Brush Gold => (Brush)FindResource("Gold");
    Brush Ink => (Brush)FindResource("Text");
    static Visibility ShowIf(bool visible) => visible ? Visibility.Visible : Visibility.Collapsed;

    public MainWindow()
    {
        InitializeComponent();
        var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Filmora");
#if DEBUG
        if (Environment.GetEnvironmentVariable("FILMORA_TEST_DIR") is string dir)
        {
            profile = Directory.CreateTempSubdirectory("Filmora-").FullName;
            ShowInTaskbar = false;
            WindowStartupLocation = WindowStartupLocation.Manual;
            Left = -10000; Top = -10000;
        }
#endif
        history = new History(profile);
        plex = new Plex(history);
        Theme.Select(history.Theme);
        ApplyLanguage(history.Language);
        UiTheme.SelectedIndex = Array.IndexOf(Theme.Names, Theme.Current);
        UiLanguage.ItemsSource = Ui.Choices;
        UiLanguage.SelectedValue = Ui.Code;
        toast.Tick += (_, _) => { toast.Stop(); Message.Visibility = Visibility.Collapsed; };
        pull.Tick += (_, _) => _ = Share();
        // Only Plex is asked by the clock, so that the disk of the Popcorn can rest.
        look.Tick += (_, _) => { if (plex.Linked && WindowState != WindowState.Minimized) _ = Look(false); };
        debounce.Tick += (_, _) => { debounce.Stop(); Render(); };
    }

    async void Start(object sender, RoutedEventArgs e)
    {
#if DEBUG
        if (Environment.GetEnvironmentVariable("FILMORA_TEST_DIR") is string dir) { await CheckUi(dir); return; }
#endif
        var home = Path.Combine(Root, "home.txt");
        var host = history.Server;
        if (host == "" && File.Exists(home)) host = File.ReadAllText(home).Trim();
        if (host == "") { Settings(sender, e); return; }
        await LoadServer(host);
    }
    void Tell(string text)
    {
        Notice.Text = text;
        Message.Visibility = Visibility.Visible;
        toast.Stop(); toast.Start();
    }
    void Save()
    {
        try { history.Save(); }
        catch (Exception ex) { Tell(Ui.Text("couldNotSaveLocalHistory") + " " + ex.Message); }
    }
    void ClosingApp(object? sender, CancelEventArgs e)
    {
        (MusicHost.Content as MusicView)?.Dispose();
        session.Cancel();
        debounce.Stop(); toast.Stop(); pull.Stop(); look.Stop();
        if (server == null) return;
        var (sent, text) = state.Changes();
        if (sharing && sent.Count > 0)
            try { if (Task.Run(() => server.Exchange(state.Revision, text, default)) is var last && last.Wait(2000) && last.Result is { } reply) state.Receive(reply, sent); }
            catch (AggregateException) { } // The changes are kept and sent at the next start.
        Save();
    }
    void ApplyLanguage(string code)
    {
        Ui.Select(code);
        Language = System.Windows.Markup.XmlLanguage.GetLanguage(Ui.Code);
        foreach (var key in Ui.Keys) Application.Current.Resources["lang." + key] = Ui.Text(key);
    }
    void ChangeLanguage(object sender, SelectionChangedEventArgs e)
    {
        if (UiLanguage.SelectedValue is not string code || code == Ui.Code) return;
        var genre = Genres.SelectedIndex > 0 ? (string)Genres.SelectedItem : "";
        ApplyLanguage(code);
        history.Language = Ui.Code;
        Save();
        ErrorText.Text = "";
        ShowBoxState();
        ShowPlexLink();
        Repaint(genre);
    }
    void ChangeTheme(object sender, SelectionChangedEventArgs e)
    {
        if (!IsLoaded || Theme.Names[UiTheme.SelectedIndex] == Theme.Current) return;
        Theme.Select(Theme.Names[UiTheme.SelectedIndex]);
        history.Theme = Theme.Current;
        Save();
        Repaint(Genres.SelectedIndex > 0 ? (string)Genres.SelectedItem : "");
    }
    // Cards and rows are built in code, so they are rebuilt with the new texts and colours.
    void Repaint(string genre, bool restore = false)
    {
        if (server == null) return;
        updating = true;
        SetGenres();
        if (genre != "") Genres.SelectedItem = Ui.Genre(genre);
        if (Genres.SelectedIndex < 0) Genres.SelectedIndex = 0;
        updating = false;
        if (detail != null) { PaintTabs(); Paint(detail, true); ListParts(); }
        else Render(restore);
    }
    void SetGenres()
    {
        Source.Visibility = ShowIf(plex.Titles != null);
        Source.ItemsSource = new[] { Ui.Text("sourceAll"), Ui.Text("sourcePopcorn"), Ui.Text("sourcePlex") };
        Source.SelectedIndex = Math.Max(0, Array.IndexOf(Plex.Sources, state.Source));
        Genres.ItemsSource = new[] { Ui.Text("allGenres") }.Concat(movies.SelectMany(t => t.Genres).Distinct()
            .OrderBy(x => x, StringComparer.Create(Ui.Culture, true))).ToArray();
        Genres.SelectedIndex = 0;
    }
    // Everything below the chosen source: the titles, the picks above them and the genres.
    void SetTitles()
    {
        movies.Clear(); movies.AddRange(plex.Choose(state.Source, popcorn));
        var shown = features.ElementAtOrDefault(feature)?.Id;
        features.Clear();
        // The files of Plex may be out of reach, so it gives the picks only when it was chosen alone.
        var picks = state.Source == "plex" && plex.Titles != null ? movies : popcorn;
        features.AddRange(picks.Where(t => t.Wallpaper).OrderByDescending(t => t.Rating)
            .ThenBy(t => t.Name).Take(12));
        if (features.Count == 0) features.AddRange(picks.Take(8));
        int first = features.FindIndex(m => m.Series);
        if (first > 0) (features[0], features[first]) = (features[first], features[0]);
        feature = Math.Max(0, features.FindIndex(m => m.Id == shown));
    }
    void SourceChanged(object sender, SelectionChangedEventArgs e)
    {
        if (updating || server == null || Source.SelectedIndex < 0) return;
        state.Source = Plex.Sources[Source.SelectedIndex];
        Save();
        SetTitles();
        Repaint(Genres.SelectedIndex > 0 ? (string)Genres.SelectedItem : "");
    }
    // Plex answers later than the Popcorn. An open title stays open.
    async Task LoadPlex()
    {
        if (!plex.Linked) return;
        var token = session.Token;
        try { await plex.Load(token); }
        catch (Exception ex) { if (!token.IsCancellationRequested) Tell(ex.Message); }
        if (!token.IsCancellationRequested) ShowPlex();
    }
    void ShowPlex()
    {
        ShowPlexLink();
        if (server == null) return;
        KeepPlace(() => { SetTitles(); Repaint(Genres.SelectedIndex > 0 ? (string)Genres.SelectedItem : "", true); });
    }
    void KeepPlace(Action paint)
    {
        var focused = ((Keyboard.FocusedElement as Button)?.Tag as Movie)?.Id;
        if (detail == null) savedScroll = Scroll.VerticalOffset;
        paint();
        if (focused != null) Cards.FirstOrDefault(b => ((Movie)b.Tag).Id == focused)?.Focus();
    }
    void LookAgain(object? sender, EventArgs e)
    {
        if (DateTime.UtcNow - looked > TimeSpan.FromMinutes(1)) _ = Look(true);
    }
    static List<Movie> Listed(Catalog index) => index.Titles.Where(x => x.Id > 0 && x.Playable > 0 && x.Type is "1" or "2").ToList();
    // Keeps the lists true to their sources when somebody comes back to the window or to the list.
    async Task Look(bool own)
    {
        if (server is not { } client || looking || connecting || detail != null || MusicHost.Content != null || OwnedWindows.Count > 0 || !Shell.IsEnabled) return;
        looking = true;
        var token = session.Token;
        bool news = false;
        try
        {
            if (own)
                try
                {
                    var titles = Listed(await client.Fetch<Catalog>("api/catalog", token));
                    var text = JsonSerializer.Serialize(titles);
                    // While the list is being rebuilt it may be empty for a moment.
                    if (!token.IsCancellationRequested && titles.Count > 0 && text != ownList)
                    {
                        ownList = text; news = true;
                        popcorn.Clear(); popcorn.AddRange(titles);
                    }
                }
                catch (Exception) { } // Looked at again later.
            bool had = plex.Titles != null;
            try { news |= await plex.Load(token); } catch (PlexException) { news |= had; }
        }
        catch (OperationCanceledException) { return; }
        finally { looking = false; looked = DateTime.UtcNow; }
        if (!news || token.IsCancellationRequested) return;
        loaded.Clear();
        ShowPlex();
    }
    void ShowPlexLink()
    {
        PlexLink.Content = Ui.Text(plex.Linked ? "plexDisconnect" : "plexConnect");
        PlexNote.Visibility = ShowIf(plex.Linked && plex.Titles == null);
    }
    async void LinkPlex(object sender, RoutedEventArgs e)
    {
        if (plex.Linked) { _ = plex.Disconnect(); ShowPlex(); return; }
        var info = new TextBlock { Text = Ui.Text("plexPreparing"), TextWrapping = TextWrapping.Wrap, FontSize = 15 };
        var code = new TextBlock { FontSize = 42, FontWeight = FontWeights.Bold, Foreground = Gold, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 12, 0, 18) };
        var (box, cancel, ok) = Question("Filmora", Ui.Text("plexConnect"), "", info, code);
        ok.Visibility = Visibility.Collapsed;
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(session.Token);
        async Task Run()
        {
            string text;
            try
            {
                var pin = await plex.Request(stop.Token);
                info.Text = Ui.Text("plexLinkHelp");
                code.Text = pin.Code;
                var until = DateTime.UtcNow.AddSeconds(pin.Seconds > 0 ? pin.Seconds : 900);
                bool approved = false;
                while (!approved && DateTime.UtcNow < until) { await Task.Delay(2500, stop.Token); approved = await plex.Approved(pin, stop.Token); }
                if (!approved) text = Ui.Text("plexExpired");
                else
                {
                    code.Text = "";
                    info.Text = Ui.Text("plexLoading");
                    await plex.Load(stop.Token);
                    text = Ui.Text("plexConnected", plex.Titles!.Count);
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception ex) { text = ex is PlexException ? ex.Message : Ui.Text("plexOffline"); }
            code.Text = "";
            info.Text = text;
            cancel.Content = Ui.Text("close");
        }
        box.Loaded += (_, _) => { cancel.Focus(); _ = Run(); };
        box.ShowDialog();
        stop.Cancel();
        ShowPlex();
        // Closed after the approval but before the list arrived.
        if (plex.Linked && plex.Titles == null) await LoadPlex();
    }
    void Settings(object sender, RoutedEventArgs e)
    {
        if (connecting) return;
        Address.Text = server?.Base.Authority ?? history.Server;
        ErrorText.Text = "";
        Shell.IsEnabled = false;
        Preferences.Visibility = Visibility.Visible;
        Address.Focus(); Address.SelectAll();
        status = null;
        ShowBoxState();
        ShowPlexLink();
        _ = LoadBoxState();
    }
    async Task LoadBoxState()
    {
        if (server is not { } client) return;
        // An older server has no status address. The block stays hidden then.
        try { status = await client.Fetch<BoxStatus>("api/status", session.Token); } catch (Exception) { return; }
        ShowBoxState();
    }
    void ShowBoxState()
    {
        BoxState.Visibility = ShowIf(status != null);
        if (status == null) return;
        DiskSpace.Visibility = DiskBar.Visibility = ShowIf(status.Total > 0);
        if (status.Total > 0) DiskUsed.ScaleX = 1 - (double)status.Free / status.Total;
        DiskSpace.Text = Ui.Text("diskSpace", (status.Free / 1e12).ToString("F2", Ui.Culture), (status.Total / 1e12).ToString("F2", Ui.Culture));
        DiskWarning.Visibility = ShowIf(status.Healthy == false);
        BoxFacts.Text = string.Join("   ·   ", new[] { status.Healthy == true ? Ui.Text("diskHealthy") : "",
            status.Celsius > 0 ? status.Celsius + " °C" : "", status.Uptime > 0 ? Ui.Text("uptime", Ui.Duration(status.Uptime)) : "" }.Where(s => s != ""));
    }
    void CancelSettings(object sender, RoutedEventArgs e)
    {
        if (connecting) return;
        Preferences.Visibility = Visibility.Collapsed;
        Shell.IsEnabled = true;
        if (server == null) Empty.Text = Ui.Text("connectHint");
    }
    async void PowerCommand(object sender, RoutedEventArgs e)
    {
        if (server is not { } client || connecting) return;
        var button = (Button)sender;
        var action = (string)button.Tag;
        bool off = action == "poweroff";
        if (MessageBox.Show(this, Ui.Text(off ? "powerOffHelp" : "powerRebootHelp"), Ui.Text(off ? "powerOff" : "powerReboot"),
            MessageBoxButton.OKCancel, MessageBoxImage.Warning, MessageBoxResult.Cancel) != MessageBoxResult.OK) return;
        Power.IsEnabled = false;
        ErrorText.Text = Ui.Text("powerSending");
        try
        {
            ErrorText.Text = await client.Command(action, session.Token) == null ? Ui.Text("powerFailed") :
                Ui.Text(off ? "powerOffSent" : "powerRebootSent");
        }
        catch (Exception) { ErrorText.Text = Ui.Text("powerUnknown"); }
        finally { Power.IsEnabled = true; }
    }
    async void ConnectServer(object sender, RoutedEventArgs e) => await LoadServer(Address.Text);
    async void Refresh(object sender, RoutedEventArgs e)
    {
        if (server == null) Settings(sender, e); else await LoadServer(server.Base.AbsoluteUri);
    }
    async Task LoadServer(string host)
    {
        if (connecting) return;
        connecting = true;
        Connect.IsEnabled = Shell.IsEnabled = false;
        ErrorText.Text = Ui.Text("connecting");
        if (server == null) Empty.Text = Ui.Text("loadingYourLibrary");
        try
        {
            var next = new Library(Library.Address(host));
            var index = await next.Fetch<Catalog>("api/catalog", session.Token);
            var titles = Listed(index);
            if (titles.Count == 0) throw new InvalidDataException(Ui.Text("noPlayableVideosInThisCatalog"));
            var art = Path.Combine(Root, "artwork.json");
            var home = Path.Combine(Root, "home.txt");
            artwork = index.Library == "legacy" && File.Exists(art) && File.Exists(home)
                && Library.Address(File.ReadAllText(home)) == next.Base
                ? JsonSerializer.Deserialize<Dictionary<int, int>>(File.ReadAllText(art)) ?? [] : [];
            session.Cancel(); session.Dispose(); session = new();
            server = next;
            Power.Visibility = ShowIf(index.CanPower);
            history.Server = next.Base.AbsoluteUri;
            state = history.For(next.Base.Authority + "|" + index.Library);
            Save();
            pull.Stop();
            ownList = JsonSerializer.Serialize(titles);
            looked = DateTime.UtcNow;
            look.Start();
            popcorn.Clear(); popcorn.AddRange(titles); loaded.Clear(); images.Clear();
            hero = detail = null;
            tab = "all";
            SetTitles();
            updating = true;
            Search.Clear();
            SetGenres();
            Sort.SelectedIndex = state.SortIndex is > 0 and < 4 ? state.SortIndex : 0;
            updating = false;
            Preferences.Visibility = Visibility.Collapsed;
            Shell.IsEnabled = true;
            Render();
            StartSharing();
            _ = LoadPlex();
        }
        catch (Exception ex)
        {
            if (session.IsCancellationRequested) return;
            Address.Text = host;
            Preferences.Visibility = Visibility.Visible;
            ErrorText.Text = Ui.Text("couldNotConnect") + " " + ex.Message;
            Address.Focus();
        }
        finally { connecting = false; Connect.IsEnabled = true; }
    }
    async void StartSharing()
    {
#if DEBUG
        if (Environment.GetEnvironmentVariable("FILMORA_TEST_DIR") != null) return; // Never touch the real history.
#endif
        sharing = true;
        pull.Start();
        await Share();
        var (viewing, token) = (state, session.Token);
        if (viewing.Seeded) return;
        try
        {
            foreach (var id in viewing.Favorites) viewing.PutOld("fav." + id, "yes");
            foreach (var m in popcorn.Where(m => viewing.Completed.GetValueOrDefault(m.Id) > 0 || viewing.LastVideo.ContainsKey(m.Id)).ToList())
            {
                var full = await Get(m, "popcorn");
                token.ThrowIfCancellationRequested();
                viewing.Seed(full);
            }
            viewing.Seeded = true;
            Save();
            await Share();
        }
        catch (Exception) { } // Tried again at the next start.
    }
    async Task Share()
    {
        if (!sharing || server is not { } client) return;
        if (exchanging) { again = true; return; }
        exchanging = true;
        var (viewing, token) = (state, session.Token);
        bool news = false;
        try
        {
            do
            {
                again = false;
                var (sent, text) = viewing.Changes();
                var reply = await client.Exchange(viewing.Revision, text, token);
                // An older or unprepared server has no shared state. Everything stays on this computer then.
                if (reply == null) { sharing = false; pull.Stop(); return; }
                news |= viewing.Receive(reply, sent);
            } while (again || viewing.Dirty.Count > 0);
            Save();
            if (news && viewing == state) ShowNews();
        }
        catch (Exception) { } // The changes are kept and sent later.
        finally { exchanging = false; }
        if (again && viewing != state) _ = Share(); // Another Popcorn was chosen meanwhile.
    }
    // Another device has watched something.
    void ShowNews()
    {
        if (detail != null)
        {
            if (!touched && state.Next(detail) is { } next) season = next.Season;
            FavoriteIcon(); ListParts();
            return;
        }
        if (opening == request) return; // A title is just opening. Repainting the list would cancel it.
        KeepPlace(() => Render(true));
    }
    void SelectTab(object sender, RoutedEventArgs e) { tab = (string)((Button)sender).Tag; Render(); }
    void ClearQuery(object sender, RoutedEventArgs e) { Search.Clear(); Search.Focus(); }
    void SearchChanged(object sender, TextChangedEventArgs e)
    {
        if (!IsLoaded) return;
        Placeholder.Visibility = ShowIf(Search.Text == "");
        Clear.Visibility = ShowIf(Search.Text != "");
        if (updating) return;
        debounce.Stop(); debounce.Start();
    }
    void FilterChanged(object sender, SelectionChangedEventArgs e)
    {
        if (updating || !IsLoaded || server == null) return;
        if (sender == Sort && Sort.SelectedIndex >= 0)
        {
            state.SortIndex = Sort.SelectedIndex;
            Save();
        }
        Render();
    }
    void PaintTabs()
    {
        foreach (Button b in Tabs.Children)
        {
            b.Background = tab == (string)b.Tag ? Navy : Brushes.Transparent;
            b.Foreground = tab == (string)b.Tag ? Gold : Muted;
        }
    }
    void Render(bool restore = false)
    {
        if (server == null) return;
        debounce.Stop();
        detail = null; request++;
        RemoveFilm.Visibility = Return.Visibility = Details.Visibility = Visibility.Collapsed;
        Browse.Visibility = Visibility.Visible;
        var genre = Genres.SelectedIndex > 0 ? (string)Genres.SelectedItem : "";
        PaintTabs();
        var result = movies.Where(m => (tab == "fav" ? state.Favorites.Contains(m.Id) : tab == "all" || tab == m.Type) && m.Matches(Search.Text, genre));
        result = Sort.SelectedIndex switch
        {
            1 => result.OrderByDescending(x => x.Rating).ThenBy(x => x.Name),
            2 => result.OrderByDescending(x => x.Year).ThenBy(x => x.Name),
            3 => result.OrderByDescending(x => x.Added, StringComparer.Ordinal).ThenBy(x => x.Name),
            _ => result.OrderBy(x => x.Name, StringComparer.CurrentCultureIgnoreCase)
        };
        bool front = tab == "all" && string.IsNullOrWhiteSpace(Search.Text) && genre == "" && Sort.SelectedIndex == 0;
        front = front && features.Count > 0;
        Hero.Visibility = ShowIf(front);
        if (front) _ = ShowFeature();
        Section.Text = Search.Text.Length > 0 ? Ui.Text("results") : tab switch { "1" => Ui.Text("movies"), "2" => Ui.Text("series"), "fav" => Ui.Text("favorites"), _ => Ui.Text("mediaLibrary") };
        Shelf.Children.Clear(); Continue.Children.Clear();
        var started = tab == "all" && genre == "" && string.IsNullOrWhiteSpace(Search.Text) ? state.Continuing(movies) : [];
        foreach (var (m, label) in started) Continue.Children.Add(Card(m, label));
        ContinueRow.Visibility = ShowIf(started.Count > 0);
        foreach (var m in result.Where(m => !started.Any(s => s.Title == m))) Shelf.Children.Add(Card(m));
        int size = Cards.Count();
        Count.Text = front ? Ui.Count("movie", movies.Count(m => !m.Series)) + "   ·   " + Ui.Count("show", movies.Count(m => m.Series)) : Ui.Count("title", size);
        Empty.Visibility = ShowIf(size == 0);
        Empty.Text = tab == "fav" && state.Favorites.Count == 0 ? Ui.Text("favoriteHelp") : Ui.Text("noMatchesDesktop");
        SizeCards();
        Scroll.ScrollToVerticalOffset(restore ? savedScroll : 0);
        Dispatcher.InvokeAsync(VisiblePosters, DispatcherPriority.Loaded);
    }

    IEnumerable<Button> Cards => Continue.Children.OfType<Button>().Concat(Shelf.Children.OfType<Button>());
    Button Card(Movie m, string label = "")
    {
        var b = new Button
        {
            Tag = m,
            Style = (Style)FindResource("CardButton"),
            Margin = new Thickness(6, 5, 6, 17),
            Padding = new Thickness(0),
            Background = Brushes.Transparent,
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            ToolTip = m.Name,
            Cursor = Cursors.Hand
        };
        var stack = new StackPanel();
        var box = new Grid { ClipToBounds = true, Background = Navy };
        var art = new Image { Stretch = Stretch.UniformToFill };
        var text = new TextBlock
        {
            Text = m.Name,
            Margin = new Thickness(12),
            TextWrapping = TextWrapping.Wrap,
            FontSize = 18,
            FontWeight = FontWeights.SemiBold,
            TextAlignment = TextAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center
        };
        box.Children.Add(art); box.Children.Add(text);
        if (m.Rating > 0) box.Children.Add(Badge(m.RatingText, HorizontalAlignment.Right, VerticalAlignment.Top, Orange));
        if (state.Favorites.Contains(m.Id)) box.Children.Add(Badge("♥", HorizontalAlignment.Left, VerticalAlignment.Top, Orange));
        var n = state.Completed.GetValueOrDefault(m.Id);
        if (n > 0) box.Children.Add(Badge(n == m.Playable ? Ui.Text("watched") : $"{n} / {m.Playable}", HorizontalAlignment.Left, VerticalAlignment.Bottom, Brushes.White));
        var ring = new Border { BorderThickness = new Thickness(3), CornerRadius = new CornerRadius(10), IsHitTestVisible = false };
        box.Children.Add(ring);
        box.SizeChanged += (_, _) => box.Clip = new RectangleGeometry(new Rect(box.RenderSize), 10, 10);
        void FocusArt() => ring.BorderBrush = (b.IsKeyboardFocused || b.IsMouseOver) ? Orange : Brushes.Transparent;
        b.MouseEnter += (_, _) => FocusArt(); b.MouseLeave += (_, _) => FocusArt();
        b.IsKeyboardFocusedChanged += (_, _) => FocusArt();
        stack.Children.Add(box);
        stack.Children.Add(new TextBlock
        {
            Text = m.Name,
            Foreground = Ink,
            Margin = new Thickness(1, 9, 1, 3),
            TextTrimming = TextTrimming.CharacterEllipsis,
            FontWeight = FontWeights.SemiBold,
            FontSize = 15
        });
        stack.Children.Add(new TextBlock
        {
            Text = label != "" ? "▶  " + label : string.Join("   ·   ", new[] { m.Year, m.Series ? Ui.Count("part", m.Playable) : m.Genres.FirstOrDefault() ?? m.Kind, m.OnPlex ? "Plex" : "" }.Where(s => s.Length > 0)),
            Foreground = label != "" ? Gold : Muted,
            TextTrimming = TextTrimming.CharacterEllipsis,
            FontSize = 13
        });
        b.Content = stack;
        b.Click += async (_, _) => await Open(m);
        System.Windows.Automation.AutomationProperties.SetName(b, m.Name);
        return b;
    }
    static Border Badge(string text, HorizontalAlignment x, VerticalAlignment y, Brush brush) => new()
    {
        Background = new SolidColorBrush(Color.FromArgb(224, 10, 17, 28)),
        Margin = new Thickness(9),
        Padding = new Thickness(7, 3, 7, 3),
        HorizontalAlignment = x,
        VerticalAlignment = y,
        CornerRadius = new CornerRadius(5),
        Child = new TextBlock { Text = text, Foreground = brush, FontSize = 12, FontWeight = FontWeights.SemiBold }
    };
    void Resize(object sender, SizeChangedEventArgs e)
    {
        if (!IsLoaded) return;
        SizeCards();
        HeroText.Width = Math.Clamp(ActualWidth * .46, 405, 630);
        if (detail == null) Hero.Height = Math.Clamp(ActualHeight * .39, 320, 400);
    }
    void SizeCards()
    {
        double width = Scroll.ViewportWidth - 60;
        if (width < 100) width = ActualWidth - 80;
        var w = Math.Floor(width / Math.Max(4, (int)(width / 194))) - 12;
        foreach (var b in Cards)
        {
            b.Width = w;
            ((Grid)((StackPanel)b.Content).Children[0]).Height = Math.Round(w * 1.48);
        }
    }
    void ScrollChanged(object sender, ScrollChangedEventArgs e)
    {
        if (e.ViewportWidthChange != 0) SizeCards();
        VisiblePosters();
    }
    void VisiblePosters()
    {
        if (!IsLoaded || Browse.Visibility != Visibility.Visible || server == null) return;
        foreach (var b in Cards)
        {
            if (!b.IsLoaded || !b.IsArrangeValid || b.ActualHeight <= 0) continue;
            double y = b.TranslatePoint(new Point(), Scroll).Y;
            if (y > Scroll.ActualHeight + 170) break;
            var grid = (Grid)((StackPanel)b.Content).Children[0];
            var image = (Image)grid.Children[0];
            if (y < -b.ActualHeight)
            {
                if (image.Source != null && !images.ContainsKey(PictureKey((Movie)b.Tag, false)))
                {
                    image.Source = null; image.Tag = null;
                    grid.Children[1].Visibility = Visibility.Visible;
                }
                continue;
            }
            if (image.Tag != null) continue;
            image.Tag = true;
            _ = Poster((Movie)b.Tag, image, (TextBlock)grid.Children[1]);
        }
    }
    async Task Poster(Movie movie, Image image, TextBlock text)
    {
        var art = await Picture(movie, false);
        if (art == null) return;
        image.Source = art;
        if (movie.Poster) text.Visibility = Visibility.Collapsed;
        else
        {
            text.VerticalAlignment = VerticalAlignment.Bottom;
            text.Background = new SolidColorBrush(Color.FromArgb(190, 10, 17, 28));
            text.Padding = new Thickness(6);
            text.Foreground = Brushes.White;
        }
    }
    static string PictureKey(Movie m, bool wide) => (wide ? m.WallpaperUrl : m.PosterUrl) is { Length: > 0 } url ? url : (wide ? "wallpaper/" : "poster/") + m.Id;
    async Task<BitmapSource?> Picture(Movie m, bool wide)
    {
        var token = session.Token;
        var key = PictureKey(m, wide);
        if (images.TryGetValue(key, out var existing)) return existing;
        try
        {
            await downloads.WaitAsync(token);
            try
            {
                if (images.TryGetValue(key, out existing)) return existing;
                byte[] bytes;
                if (m.OnPlex) { if (!key.Contains("://")) return null; bytes = await plex.Image(key, token); }
                else if (wide ? m.Wallpaper : m.Poster) bytes = await server!.Image(key, token);
                else if (artwork.TryGetValue(m.Id, out var n))
                    bytes = await File.ReadAllBytesAsync(Path.Combine(Root, $"scene-{n}.jpg"), token);
                else return null;
                var bitmap = await Task.Run(() =>
                {
                    using var stream = new MemoryStream(bytes);
                    var img = new BitmapImage();
                    img.BeginInit(); img.CacheOption = BitmapCacheOption.OnLoad;
                    img.DecodePixelWidth = wide ? 1600 : 390; img.StreamSource = stream; img.EndInit(); img.Freeze();
                    return img;
                }, token);
                if (token.IsCancellationRequested) return null;
                if (images.Count >= 90) images.Remove(images.Keys.First());
                images[key] = bitmap;
                return bitmap;
            }
            finally { downloads.Release(); }
        }
        catch (Exception) { return null; } // Keep text visible on missing, corrupt or offline covers.
    }
    // The side is the wish of the viewer: "popcorn", "plex" or the usual one.
    async Task<Movie> Get(Movie movie, string side = "")
    {
        bool second = side == "" ? plex.Prefers(movie.Id, state.Source) : side == "plex";
        if (loaded.TryGetValue((movie.Id, second), out var known)) return known;
        var token = session.Token;
        Movie data;
        if (second)
        {
            bool both = plex.Pair(movie.Id).Own != null;
            List<Video> mine = [];
            if (both) try { mine = (await Get(movie, "popcorn")).Parts.ToList(); } catch (Exception) when (!token.IsCancellationRequested) { }
            try { data = await plex.Title(movie.Id, mine, state, token); }
            catch (PlexException) when (both && side == "") { return await Get(movie, "popcorn"); }
        }
        else data = await server!.Fetch<Movie>("api/title/" + movie.Id, token);
        token.ThrowIfCancellationRequested();
        if (data.Id != movie.Id || !data.Parts.Any()) throw new InvalidDataException(Ui.Text("noVideoAvailable"));
        data.Playable = data.Parts.Count();
        return loaded[(movie.Id, second)] = data;
    }
    async Task ShowFeature()
    {
        int ticket = ++request;
        var pick = features[feature];
        Paint(pick, false);
        try { var data = await Get(pick); if (ticket == request) Paint(data, false); }
        catch (Exception) { if (ticket == request) Tell(Ui.Text("detailsForThisPickAreUnavailable")); }
    }
    void Prev(object s, RoutedEventArgs e) { feature = (feature + features.Count - 1) % features.Count; _ = ShowFeature(); }
    void Next(object s, RoutedEventArgs e) { feature = (feature + 1) % features.Count; _ = ShowFeature(); }
    async void MoreInfo(object s, RoutedEventArgs e) { if (hero != null) await Open(hero); }
    async Task Open(Movie movie, string side = "")
    {
        var ticket = opening = ++request;
        if (detail == null) savedScroll = Scroll.VerticalOffset;
        try
        {
            var data = await Get(movie, side);
            if (ticket != request) return;
            detail = data;
            Browse.Visibility = Visibility.Collapsed;
            Details.Visibility = Hero.Visibility = Visibility.Visible;
            Paint(data, true);
            Plot.Text = data.Storyline;
            Plot.Visibility = ShowIf(Plot.Text.Length > 0);
            Cast.Text = data.Actors;
            touched = false;
            season = state.Next(data)?.Season ?? state.Seasons.GetValueOrDefault(data.Id, data.Parts.First().Season);
            if (!data.Parts.Any(v => v.Season == season)) season = data.Parts.First().Season;
            ListParts();
            Scroll.ScrollToTop();
            if (side == "") Return.Focus(); else Sides.Children[data.OnPlex ? 1 : 0].Focus();
            _ = Share();
        }
        catch (Exception ex) { if (ticket == request) { looked = default; Tell(Ui.Text("couldNotLoadDetails") + " " + ex.Message); } }
        finally { if (opening == ticket) opening = -1; }
    }
    void Back(object s, RoutedEventArgs e) { if (detail != null) { Render(true); LookAgain(s, e); } }
    // A title found in both places: where to play it from.
    void ShowSides(Movie movie, bool full)
    {
        Sides.Children.Clear();
        var (own, other) = plex.Pair(movie.Id);
        Sides.Visibility = ShowIf(full && own != null && other != null);
        if (own == null || other == null) return;
        foreach (var (side, label, m) in new[] { ("popcorn", Ui.Text("sourcePopcorn"), own), ("plex", Ui.Text("sourcePlex"), other) })
        {
            var b = new Button { Content = label + (m.Series ? "   ·   " + Ui.Count("part", m.Playable) : ""), Margin = new Thickness(0, 0, 8, 0) };
            if (movie.OnPlex == (side == "plex")) { b.Background = (Brush)FindResource("Chosen"); b.Foreground = (Brush)FindResource("OnChosen"); }
            else b.Click += async (_, _) => await Open(movie, side);
            Sides.Children.Add(b);
        }
    }
    void Paint(Movie movie, bool full)
    {
        bool change = hero?.Id != movie.Id || hero.OnPlex != movie.OnPlex;
        ShowSides(movie, full);
        hero = movie;
        Hero.Height = full ? 305 : Math.Clamp(ActualHeight * .39, 320, 400);
        RemoveFilm.Visibility = ShowIf(full && !movie.Series && movie.CanDelete);
        Return.Visibility = ShowIf(full); Carousel.Visibility = More.Visibility = ShowIf(!full);
        Kicker.Text = full ? movie.Kind.ToUpperInvariant() : movie.Series ? Ui.Text("featuredShow") : Ui.Text("featuredMovie");
        Headline.Text = movie.Name; Headline.FontSize = movie.Name.Length > 36 ? 31 : 41;
        Stars.Text = movie.Rating > 0 ? movie.RatingText + "     " : ""; Metadata.Text = movie.Metadata;
        Story.Visibility = ShowIf(!full && movie.Storyline.Length > 0); Story.Text = movie.Storyline;
        FavoriteIcon();
        Play.IsEnabled = movie.Parts.Any();
        PlayLabel();
        if (change) { Backdrop.Source = null; _ = BackgroundFor(movie); }
    }
    async Task BackgroundFor(Movie m)
    {
        var source = await Picture(m, true);
        if (hero?.Id == m.Id && hero.OnPlex == m.OnPlex && source != null) Backdrop.Source = source;
    }
    async void RemoveSelected(object sender, RoutedEventArgs args)
    {
        var movie = detail;
        var client = server;
        if (movie == null || movie.Series || !movie.CanDelete || client == null || !RemoveFilm.IsEnabled) return;
        RemoveFilm.IsEnabled = false;
        bool sent = false;
        try
        {
            var plan = await client.RemoveMovie(movie.Id, "preview", session.Token);
            if (client != server || movie != detail) return;
            if (plan.State != "preview" || plan.Id != movie.Id || plan.Title != movie.Title ||
                plan.Token?.Length != 32 || plan.Paths is not {Length: > 0})
            {
                Tell(Ui.Text("desktopDeleteUnsafe"));
                return;
            }
            var (box, cancel, ok) = Question(Ui.Text("filmoraDelete"), Ui.Text("deleteThisMovie"), movie.Name,
              new TextBlock { TextWrapping = TextWrapping.Wrap, FontSize = 15,
                Text = Ui.Text("deleteWarning") + " " + Ui.Count("item", plan.Paths.Length) + " · " + (plan.Bytes / 1e9).ToString("F2", Ui.Culture) + " GB." +
                (plan.Shared ? " " + Ui.Text("sharedFolderSafe") : "") },
              new ScrollViewer { MaxHeight = 210, VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                Margin = new Thickness(0,16,0,18), Content = new TextBlock { Foreground = Muted, TextWrapping = TextWrapping.Wrap,
                Text = string.Join("\n\n", plan.Paths) } });
            ok.Background = Brushes.Firebrick; ok.Foreground = Brushes.White;
            box.Loaded += (_, _) => cancel.Focus();
            ok.Click += (_, _) => box.DialogResult = true;
            if (box.ShowDialog() != true || movie != detail || server != client) return;
            sent = true;
            Shell.IsEnabled = false;
            var result = await client.RemoveMovie(movie.Id, plan.Token, session.Token);
            if (result.State is "deleted" or "cleanup")
            {
                state.LastVideo.Remove(movie.Id); state.Seasons.Remove(movie.Id);
                state.Put("fav." + movie.Id, "no");
                foreach (var part in movie.Parts) Mark(movie, part, false);
                popcorn.RemoveAll(m => m.Id == movie.Id); loaded.Clear();
                SetTitles();
                Render(true);
                Tell(result.State == "deleted" ? Ui.Text("movieDeleted") : Ui.Text("deletePartial"));
            }
            else Tell(result.State == "recovery" ? Ui.Text("desktopRecoveryFailed") : Ui.Text("nothingWasDeletedRefreshTheCatalog"));
        }
        catch (Exception) { Tell(sent ? Ui.Text("desktopDeleteStatusUnknown") : Ui.Text("deleteCheckFailed")); }
        finally { RemoveFilm.IsEnabled = true; if (sent) Shell.IsEnabled = true; }
    }
    void FavoriteIcon()
    {
        bool liked = hero != null && state.Favorites.Contains(hero.Id);
        Favorite.Content = liked ? "\uEB52" : "\uEB51";
        Favorite.Foreground = liked ? Gold : Ink;
        Favorite.ToolTip = liked ? Ui.Text("desktopRemoveFavorite") : Ui.Text("addToFavorites");
    }
    void ToggleFavorite(object s, RoutedEventArgs e)
    {
        if (hero == null) return;
        state.Put("fav." + hero.Id, state.Favorites.Contains(hero.Id) ? "no" : "yes");
        Save(); FavoriteIcon(); _ = Share();
        if (detail == null) Render();
    }
    IEnumerable<Video> Current(Movie m) => detail == null ? m.Parts : m.Parts.Where(v => v.Season == season);
    Video? Suggested()
    {
        if (hero == null) return null;
        var parts = Current(hero).ToList();
        var next = state.Next(hero);
        return parts.FirstOrDefault(v => v.Id == next?.Id) ?? parts.FirstOrDefault(v => !state.Seen.Contains(v.Id)) ?? parts.FirstOrDefault();
    }
    void PlayLabel()
    {
        var v = Suggested();
        Play.Content = "▶   " + (v != null && state.Positions.ContainsKey(v.Id) ? Ui.Text("resume") : Ui.Text("play")) +
            (hero?.Series == true && v != null ? $"    S{v.Season:00} E{v.Episode:00}" : "");
    }
    void ListParts()
    {
        var m = detail!;
        PlayLabel();
        Seasons.Children.Clear(); Episodes.Children.Clear();
        if (m.Series) foreach (var group in m.Parts.GroupBy(v => v.Season))
        {
            int n = group.Key;
            var b = new Button { Content = n > 0 ? Ui.Text("season", n) : Ui.Text("specials"), Margin = new Thickness(0, 0, 8, 7) };
            if (n == season) { b.Background = (Brush)FindResource("Chosen"); b.Foreground = (Brush)FindResource("OnChosen"); }
            int at = Seasons.Children.Count;
            b.Click += (_, _) => { touched = true; season = n; state.Seasons[m.Id] = n; Save(); ListParts(); Seasons.Children[at].Focus(); };
            Seasons.Children.Add(b);
        }
        var list = Current(m).ToList();
        if (m.Series) Seasons.Children.Add(new TextBlock { Text = Ui.Text("watchedRatio", list.Count(v => state.Seen.Contains(v.Id)), list.Count), Foreground = Muted, Margin = new Thickness(10, 8, 0, 0) });
        foreach (var v in list)
        {
            var row = new DockPanel { Margin = new Thickness(0, 0, 0, 7) };
            var marked = state.Seen.Contains(v.Id);
            var mark = new Button
            {
                Content = marked ? Ui.Text("desktopWatched") : Ui.Text("desktopMark"),
                Width = 138,
                Foreground = marked ? (Brush)FindResource("Done") : Muted,
                ToolTip = marked ? Ui.Text("markAsUnwatched") : Ui.Text("markAsWatched"),
                Margin = new Thickness(8, 0, 0, 0)
            };
            int at = Episodes.Children.Count;
            mark.Click += (_, _) => { Mark(m, v, !marked); ListParts(); ((DockPanel)Episodes.Children[at]).Children[0].Focus(); };
            DockPanel.SetDock(mark, Dock.Right); row.Children.Add(mark);
            string label = Movie.Clean(v.Title);
            if (m.Series) label = Ui.Text("episode", v.Episode) + (label == m.Name || label == "" ? "" : "   ·   " + label);
            var line = new DockPanel();
            var pos = state.Positions.GetValueOrDefault(v.Id);
            var meta = new TextBlock { Text = (pos > 0 ? Ui.Text("resume") + " " + Clock(pos) + "    " : "") + (m.Parts.Count() > 1 && v.Runtime != "" ? v.Runtime + " · " : "") + v.Info, Opacity = 0.85, FontWeight = FontWeights.Normal };
            DockPanel.SetDock(meta, Dock.Right); line.Children.Add(meta);
            line.Children.Add(new TextBlock { Text = "▶     " + label, TextTrimming = TextTrimming.CharacterEllipsis });
            var play = new Button { Content = line, HorizontalContentAlignment = HorizontalAlignment.Stretch, Padding = new Thickness(18, 14, 18, 14) };
            play.Click += (_, _) => StartPlayer(m, v);
            row.Children.Add(play); Episodes.Children.Add(row);
        }
    }
    static string Clock(long ms) => TimeSpan.FromMilliseconds(Math.Max(0, ms)).ToString(@"h\:mm\:ss");
    void Mark(Movie m, Video v, bool value)
    {
        touched = true;
        state.Put("ms." + Viewing.Key(m.Id, v), "0");
        state.Put(Viewing.Key(m.Id, v), value ? "yes" : "no");
        Save(); _ = Share();
    }
    void PlayMain(object s, RoutedEventArgs e) { if (hero != null && Suggested() is Video v) StartPlayer(hero, v); }
    void StartPlayer(Movie m, Video v)
    {
        for (Video? item = v; item != null;) item = PlayOne(m, item);
    }
    // Returns the next episode when this one has ended and nobody stopped the countdown.
    Video? PlayOne(Movie m, Video v)
    {
        try
        {
            var window = new PlayerWindow(server!, plex, v, m.Name, state.Positions.GetValueOrDefault(v.Id)) { Owner = this };
            window.Volume.Value = history.Volume;
            window.ShowDialog();
            history.Volume = (int)window.Volume.Value;
            if (window.Finished) Mark(m, v, true);
            else if (window.Position >= 5000 || window.Restarted)
            {
                touched = true;
                state.Put("ms." + Viewing.Key(m.Id, v), window.Position >= 5000 ? window.Position.ToString() : "0");
                Save(); _ = Share();
            }
            var following = window.Finished ? m.Parts.SkipWhile(p => p.Id != v.Id).Skip(1).FirstOrDefault() : null;
            if (detail == null) Render();
            else
            {
                if (following != null) season = following.Season;
                ListParts();
                // The rows are new, so put the focus back: on the next part after a finished one.
                int at = Math.Max(0, Current(m).ToList().FindIndex(p => p.Id == (following ?? v).Id));
                ((DockPanel)Episodes.Children[at]).Children[1].Focus();
            }
            return following != null && m.Series && Countdown(following) ? following : null;
        }
        catch (Exception ex) { Tell(Ui.Text("couldNotStartThePlayer") + " " + ex.Message); return null; }
    }
    bool Countdown(Video v)
    {
        int left = 10;
        var info = new TextBlock { Text = Ui.Text("startsIn", left), Foreground = Muted, FontSize = 15, Margin = new Thickness(0,0,0,18) };
        var (box, _, ok) = Question("Filmora", Ui.Text("nextEpisode"), $"S{v.Season:00} E{v.Episode:00}   ·   {Movie.Clean(v.Title)}", info);
        ok.Content = Ui.Text("play");
        ok.IsDefault = true;
        var tick = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        tick.Tick += (_, _) => { if (--left > 0) info.Text = Ui.Text("startsIn", left); else box.DialogResult = true; };
        ok.Click += (_, _) => box.DialogResult = true;
        box.Loaded += (_, _) => { ok.Focus(); tick.Start(); };
        box.Closed += (_, _) => tick.Stop();
        return box.ShowDialog() == true;
    }
    // The frame of every question: heading, title, content and two buttons.
    (Window Box, Button Cancel, Button Ok) Question(string caption, string heading, string title, params UIElement[] body)
    {
        var panel = new StackPanel { Margin = new Thickness(24) };
        var box = new Window {
            Owner = this, Title = caption, WindowStartupLocation = WindowStartupLocation.CenterOwner,
            Width = 540, SizeToContent = SizeToContent.Height, ResizeMode = ResizeMode.NoResize,
            Background = (Brush)FindResource("Dialog"), Foreground = Ink, Content = panel, ShowInTaskbar = false
        };
        panel.Children.Add(new TextBlock { Text = heading, FontSize = 23, FontWeight = FontWeights.SemiBold, Margin = new Thickness(0,0,0,12) });
        if (title != "") panel.Children.Add(new TextBlock { Text = title, Foreground = Gold, TextWrapping = TextWrapping.Wrap, FontSize = 18, Margin = new Thickness(0,0,0,12) });
        foreach (var item in body) panel.Children.Add(item);
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right };
        var cancel = new Button { Content = Ui.Text("dismiss"), IsCancel = true, MinWidth = 120, Height = 42 };
        var ok = new Button { Content = "OK", MinWidth = 110, Height = 42, Margin = new Thickness(12,0,0,0), Style = (Style)FindResource("Primary") };
        buttons.Children.Add(cancel); buttons.Children.Add(ok); panel.Children.Add(buttons);
        return (box, cancel, ok);
    }
    // The computer with tools/sync_library.py --watch looks the videos up, then adds them on request.
    async void FindNewVideos(object sender, RoutedEventArgs e)
    {
        if (server is not { } client || connecting) return;
        var info = new TextBlock { Text = Ui.Text("syncSearching"), TextWrapping = TextWrapping.Wrap, FontSize = 15, Margin = new Thickness(0,0,0,12) };
        var rows = new TextBlock { Foreground = Muted, TextWrapping = TextWrapping.Wrap };
        var (box, cancel, ok) = Question("Filmora", Ui.Text("findVideos"), "", info,
            new ScrollViewer { MaxHeight = 260, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Margin = new Thickness(0,0,0,18), Content = rows });
        ok.Content = Ui.Text("syncAdd");
        ok.Visibility = Visibility.Collapsed;
        bool added = false;
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(session.Token);
        async Task Run(string action)
        {
            string text;
            try
            {
                var sent = await client.Command(action, stop.Token);
                SyncResult? r = null;
                // The computer answers within seconds. Looking up many titles can take minutes.
                var begun = DateTime.UtcNow;
                while (sent != null && r?.State is null or "working" && (DateTime.UtcNow - begun).TotalSeconds < (r == null ? 30 : 900))
                {
                    await Task.Delay(2000, stop.Token);
                    try { if (await client.Fetch<SyncResult>("api/sync", stop.Token) is var x && x.Id == sent.Id) r = x; }
                    catch (System.Net.Http.HttpRequestException) { }
                }
                if (r == null || r.State == "working") text = Ui.Text("syncUnavailable");
                else if (r.State != "done") text = r.Text;
                else
                {
                    rows.Text = string.Join("\n", r.Done.Concat(r.Unsure.Select(x => Ui.Text("syncUnsure") + " " + x)));
                    added |= action == "add" && r.Done.Length > 0;
                    text = action == "add" ? Ui.Text("syncAdded", r.Done.Length) : r.Done.Length == 0 ? Ui.Text("syncNothing") : Ui.Text("syncFound", r.Done.Length);
                    if (action == "scan" && r.Done.Length > 0) { ok.Visibility = Visibility.Visible; ok.Focus(); }
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { return; }
            catch (Exception) { text = Ui.Text("syncUnavailable"); }
            info.Text = text;
            if (ok.Visibility != Visibility.Visible) { cancel.Content = Ui.Text("close"); cancel.Focus(); }
        }
        box.Loaded += (_, _) => { cancel.Focus(); _ = Run("scan"); };
        ok.Click += (_, _) =>
        {
            // The computer goes on even when nobody waits for it, so the window can be closed.
            ok.Visibility = Visibility.Collapsed; cancel.Focus();
            info.Text = Ui.Text("syncAdding");
            _ = Run("add");
        };
        box.ShowDialog();
        stop.Cancel();
        if (added) await LoadServer(client.Base.AbsoluteUri);
    }
    void OpenMusic(object sender, RoutedEventArgs e)
    {
        if (server == null || connecting || MusicHost.Content != null) return;
        debounce.Stop();
        Shell.Visibility = Visibility.Collapsed;
        MusicHost.Visibility = Visibility.Visible;
        MusicHost.Content = new MusicView(server, state, Save, () => _ = Share(), Tell, () =>
        {
            (MusicHost.Content as MusicView)?.Dispose();
            MusicHost.Content = null;
            MusicHost.Visibility = Visibility.Collapsed;
            Shell.Visibility = Visibility.Visible;
            MusicTab.Focus();
        });
    }
    void KeyPressed(object sender, KeyEventArgs e)
    {
        if (MusicHost.Content is MusicView music)
        {
            music.HandleKey(e);
            return;
        }
        if (Preferences.Visibility == Visibility.Visible)
        {
            if (UiLanguage.IsDropDownOpen) return;
            if (e.Key == Key.Escape) CancelSettings(sender, e);
            else if (e.Key == Key.Enter && Address.IsKeyboardFocused) ConnectServer(sender, e); else return;
        }
        else if (e.Key == Key.F && Keyboard.Modifiers == ModifierKeys.Control) { Search.Focus(); Search.SelectAll(); }
        else if (e.Key == Key.F5) Refresh(sender, e);
        else if (e.Key == Key.Escape)
        {
            if (Genres.IsDropDownOpen || Sort.IsDropDownOpen || Source.IsDropDownOpen) return;
            if (detail != null) Back(sender, e); else if (Search.Text != "") Search.Clear(); else Genres.SelectedIndex = 0;
        }
        else return;
        e.Handled = true;
    }
}
