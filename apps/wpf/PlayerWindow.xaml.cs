using LibVLCSharp.Shared;
using LibVLCSharp.Shared.Structures;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Threading;

namespace Filmora;

public partial class PlayerWindow : Window
{
    readonly Library lib;
    readonly Plex plex;
    readonly Video item;
    readonly long resume;
    readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromMilliseconds(350) };
    LibVLC? engine;
    MediaPlayer? player;
    bool closed, changing, seeking, resumed, manualAudio, manualSub, failed;
    int aCount = -1, sCount = -1;
    DateTime wake = DateTime.UtcNow;
    Point mouse;
    public long Position { get; private set; }
    long length;
    static readonly float[] Rates = [0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f];
    public bool Restarted { get; private set; }
    public float PlaybackRate => player?.Rate ?? 1f;
    public bool Finished { get; private set; }
    public string? TestFile { get; init; }
    public PlayerWindow(Library library, Plex second, Video video, string title, long position)
    {
        lib = library; plex = second; item = video; resume = position;
        // Films play on a dark frame in every theme.
        if (Theme.Current == "light") Theme.Fill(Resources, "dark");
        InitializeComponent();
        Speed.ItemsSource = Rates.Select(r => r.ToString("0.##", Ui.Culture) + "×").ToArray();
        Speed.SelectedIndex = 1;
        Title = Caption.Text = title + (video.Episode > 0 ? "    •    " + Ui.Text("seasonEpisode", video.Season, video.Episode) : "");
    }
    async void Start(object sender, RoutedEventArgs e)
    {
        try
        {
            Feedback.Text = Ui.Text("loading");
            string vlc = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "VideoLAN", "VLC");
            if (!File.Exists(Path.Combine(vlc, "libvlc.dll"))) throw new FileNotFoundException(Ui.Text("vlcRequired"));
            Core.Initialize(vlc);
            engine = new LibVLC("--no-video-title-show", "--no-osd", "--no-metadata-network-access");
            player = new MediaPlayer(engine);
            player.EnableKeyInput = false;
            player.EnableMouseInput = false;
            Surface.MediaPlayer = player;
            player.EndReached += (_, _) => Dispatcher.InvokeAsync(() =>
            {
                if (closed) return;
                if (!Viewing.Ended(Position, length)) { Error(Ui.Text("desktopVideoError")); return; }
                Finished = true; Close();
            });
            player.EncounteredError += (_, _) => Dispatcher.InvokeAsync(() => Error(Ui.Text("desktopVideoError")));
            using var media = new Media(engine, TestFile != null ? new Uri(TestFile) : item.Url != "" ? new Uri(item.Url) : lib.Url("video/" + item.Id));
            media.AddOption(":audio-language=hun,hu,mag");
            media.AddOption(":network-caching=1800");
            if (TestFile == null)
            {
                using var limit = new CancellationTokenSource(3500);
                try
                {
                    var subs = item.Url != "" ? (await plex.Subtitles(item, limit.Token)).Select(s => new Uri(s)) :
                        (await lib.Fetch<SubtitleList>("api/subtitles/" + item.Id, limit.Token)).Subtitles.Where(s => s.Id >= 0)
                            .Select(s => lib.Url($"subtitle/{item.Id}/{s.Id}"));
                    if (closed) return;
                    foreach (var sub in subs.Take(32)) media.AddSlave(MediaSlaveType.Subtitle, 2, sub);
                }
                catch (Exception) { /* A missing subtitle listing should not prevent playback. */ }
            }
            if (closed) return;
            if (!player.Play(media)) throw new InvalidOperationException(Ui.Text("musicPlaybackError"));
            player.Volume = (int)Volume.Value;
            timer.Tick += Tick;
            timer.Start();
        }
        catch (Exception ex) { if (!closed) Error(ex.Message); }
    }
    void Error(string message)
    {
        if (closed) return;
        failed = true;
        Feedback.Text = message;
        ShowBar();
    }
    static bool Hungarian(string name) => new[] { "magyar", "hungarian", "[hu]", "hun]", "(hu)", "(hun)", ".hu." }
        .Any(s => name.Contains(s, StringComparison.OrdinalIgnoreCase));
    static bool Forced(string name) => name.Contains("forc", StringComparison.OrdinalIgnoreCase) ||
        name.Contains("kényszer", StringComparison.OrdinalIgnoreCase);
    void Tracks()
    {
        if (player == null) return;
        changing = true;
        try
        {
            if (player.AudioTrackCount != aCount)
            {
                var tracks = player.AudioTrackDescription.Where(t => t.Id >= 0).ToArray();
                aCount = player.AudioTrackCount;
                Audio.Items.Clear();
                foreach (var t in tracks) Audio.Items.Add(new ComboBoxItem { Content = t.Name, Tag = t.Id });
                var selected = Array.FindIndex(tracks, t => Hungarian(t.Name));
                if (!manualAudio && selected >= 0) player.SetAudioTrack(tracks[selected].Id);
                Audio.SelectedIndex = Array.FindIndex(tracks, t => t.Id == player.AudioTrack);
            }
            if (player.SpuCount != sCount)
            {
                var tracks = player.SpuDescription.Where(t => t.Id >= 0).ToArray();
                sCount = player.SpuCount;
                Subs.Items.Clear();
                Subs.Items.Add(new ComboBoxItem { Content = Ui.Text("disabled"), Tag = -1 });
                foreach (var t in tracks) Subs.Items.Add(new ComboBoxItem { Content = t.Name, Tag = t.Id });
                var index = Array.FindIndex(tracks, t => Hungarian(t.Name) && Forced(t.Name));
                int choice = manualSub ? player.Spu : index < 0 ? -1 : tracks[index].Id;
                if (!manualSub) player.SetSpu(choice);
                Subs.SelectedIndex = Array.FindIndex(tracks, t => t.Id == choice) + 1;
            }
        }
        finally { changing = false; }
    }
    static string Clock(long ms) => TimeSpan.FromMilliseconds(Math.Max(0, ms)).ToString(@"h\:mm\:ss");
    void Tick(object? sender, EventArgs e)
    {
        if (player == null || closed || failed) return;
        if (!player.IsPlaying && player.State != VLCState.Paused) return;
        Feedback.Text = "";
        Pause.Content = player.IsPlaying ? "\uE769" : "\uE768";
        Pause.ToolTip = player.IsPlaying ? Ui.Text("pauseSpace") : Ui.Text("resumeSpace");
        System.Windows.Automation.AutomationProperties.SetName(Pause, (string)Pause.ToolTip);
        MuteIcon(player.Mute); // Windows keeps the mute of the previous video.
        Tracks();
        length = player.Length;
        if (!resumed && length > 0 && player.IsSeekable)
        {
            resumed = true;
            if (resume > 0 && resume < length - 3000) player.Time = resume;
        }
        Position = Math.Max(0, player.Time);
        if (!seeking) { Seek.Maximum = Math.Max(1, length); Seek.Value = Position; }
        TimeText.Text = Clock(Position) + "  /  " + Clock(length);
        // VLC uses a child HWND, so mouse movement over the picture bypasses WPF.
        var now = Mouse.GetPosition(this);
        if (now != mouse) { mouse = now; ShowBar(); }
        if (!player.IsPlaying) ShowBar();
        else if (WindowState == WindowState.Maximized && !seeking && !Audio.IsDropDownOpen && !Subs.IsDropDownOpen && !Speed.IsDropDownOpen &&
            !Controls.IsMouseOver && !TopBar.IsMouseOver && (DateTime.UtcNow - wake).TotalSeconds > 3)
            TopBar.Visibility = Controls.Visibility = Visibility.Collapsed;
    }
    void AudioChanged(object s, SelectionChangedEventArgs e)
    {
        if (changing || player == null || Audio.SelectedItem is not ComboBoxItem option) return;
        manualAudio = true;
        if (!player.SetAudioTrack((int)option.Tag)) aCount = -1;
    }
    void SubChanged(object s, SelectionChangedEventArgs e)
    {
        if (changing || player == null || Subs.SelectedItem is not ComboBoxItem option) return;
        manualSub = true;
        if (!player.SetSpu((int)option.Tag)) sCount = -1;
    }
    void ShowBar() { wake = DateTime.UtcNow; TopBar.Visibility = Controls.Visibility = Visibility.Visible; }
    void Wake(object sender, MouseEventArgs e) => ShowBar();
    void PausePlay(object sender, RoutedEventArgs e) { player?.Pause(); ShowBar(); }
    void Leave(object s, RoutedEventArgs e) => Close();
    void Jump(long delta)
    {
        if (player is { IsSeekable: true, Length: > 0 }) Position = player.Time = Math.Clamp(player.Time + delta, 0, player.Length - 1);
        ShowBar();
    }
    void RestartPlay(object s, RoutedEventArgs e)
    {
        if (player is not { IsSeekable: true } || failed) return;
        resumed = Restarted = true;
        Position = player.Time = 0;
        Seek.Value = 0;
        if (player.State == VLCState.Paused) player.SetPause(false);
        ShowBar();
    }
    void RateChanged(object sender, SelectionChangedEventArgs e)
    {
        if (changing || player == null || Speed.SelectedIndex < 0) return;
        int previous = Array.IndexOf(Rates, PlaybackRate);
        if (player.SetRate(Rates[Speed.SelectedIndex]) != 0)
        {
            changing = true;
            Speed.SelectedIndex = previous < 0 ? 1 : previous;
            changing = false;
            Feedback.Text = Ui.Text("thisSpeedIsUnavailable");
        }
        ShowBar();
    }
    void Rewind(object s, RoutedEventArgs e) => Jump(-10000);
    void Forward(object s, RoutedEventArgs e) => Jump(10000);
    void SeekStart(object s, MouseButtonEventArgs e) => seeking = true;
    void SeekEnd(object s, MouseButtonEventArgs e) { seeking = false; if (player?.IsSeekable == true) Position = player.Time = (long)Seek.Value; }
    void VolumeChanged(object s, RoutedPropertyChangedEventArgs<double> e) { if (player != null) player.Volume = (int)e.NewValue; }
    void MuteIcon(bool muted) => Mute.Content = muted ? "\uE74F" : "\uE767";
    void ToggleMute(object s, RoutedEventArgs e)
    {
        if (player == null) return;
        bool muted = !player.Mute; // VLC applies it later, so reading it back shows the old state.
        player.Mute = muted; MuteIcon(muted);
    }
    void Fullscreen(object s, RoutedEventArgs e)
    {
        var full = WindowState != WindowState.Maximized;
        WindowState = WindowState.Normal;
        WindowStyle = full ? WindowStyle.None : WindowStyle.SingleBorderWindow;
        ResizeMode = full ? ResizeMode.NoResize : ResizeMode.CanResize;
        if (full) WindowState = WindowState.Maximized;
        ShowBar();
    }
    void KeyPressed(object s, KeyEventArgs e)
    {
        if (Audio.IsDropDownOpen || Subs.IsDropDownOpen || Speed.IsDropDownOpen) return;
        ShowBar();
        // Arrows keep adjusting the control they are on.
        if (Volume.IsKeyboardFocused && e.Key is Key.Left or Key.Right or Key.Up or Key.Down) return;
        if (Keyboard.FocusedElement is ComboBox && e.Key is Key.Up or Key.Down) return;
        switch (e.Key)
        {
            case Key.Escape: Close(); break;
            case Key.Home: RestartPlay(s, e); break;
            case Key.Space: PausePlay(s, e); break;
            case Key.M: ToggleMute(s, e); break;
            case Key.F: case Key.F11: Fullscreen(s, e); break;
            case Key.Up: Volume.Value += 5; break;
            case Key.Down: Volume.Value -= 5; break;
            case Key.Left: Jump(-10000); break;
            case Key.Right: Jump(10000); break;
            default: return;
        }
        e.Handled = true;
    }
    void ExitPlayer(object sender, EventArgs e)
    {
        closed = true; timer.Stop();
        if (player == null) { engine?.Dispose(); return; }
        if (!Finished && !failed && player.Time > 0) Position = player.Time;
        // Closing within the last three seconds leaves no resume point, as in the other clients.
        if (!Finished && player.Length > 0 && Position > player.Length - 3000) { Position = 0; Restarted = true; }
        Surface.MediaPlayer = null;
        player.Stop(); player.Dispose(); engine?.Dispose();
    }
}
