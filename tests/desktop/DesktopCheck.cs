#if DEBUG
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Filmora;

public partial class MainWindow
{
    // Only compiled for developer builds. Launch with a temporary profile.
    async Task CheckUi(string dir)
    {
        string log = Path.Combine(dir, "desktop-check.txt");
        void Check(bool success, string what)
        {
            if (!success) throw new Exception(what);
            File.AppendAllText(log, "OK " + what + "\n");
        }
        void Snap(string file)
        {
            UpdateLayout();
            var img = new RenderTargetBitmap((int)ActualWidth, (int)ActualHeight, 96, 96, PixelFormats.Pbgra32);
            img.Render(this);
            var enc = new JpegBitmapEncoder { QualityLevel = 87 };
            enc.Frames.Add(BitmapFrame.Create(img));
            using var stream = File.Create(Path.Combine(dir, file + ".jpg")); enc.Save(stream);
        }
        try
        {
            File.WriteAllText(log, "UI check\n");
            await LoadServer(File.ReadAllText(Path.Combine(dir, "host.txt")).Trim());
            Check(movies.Count > 0, "catalog " + movies.Count);
            await Task.Delay(3200);
            Snap("desktop-shelf");
            Check(Backdrop.Source != null, "hero image");
            Check(Shelf.Children.OfType<Button>().Take(3).All(b => ((Image)((Grid)((StackPanel)b.Content).Children[0]).Children[0]).Source != null), "first posters");
            // A locally assigned selected color must not hide the focused caption.
            foreach (Button button in Tabs.Children)
            {
                button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                button.Focus();
                UpdateLayout();
                var box = (Border)button.Template.FindName("Box", button);
                var caption = (ContentPresenter)box.Child;
                var fg = (SolidColorBrush)caption.GetValue(System.Windows.Documents.TextElement.ForegroundProperty);
                if (button.Tag as string == "1") Snap("desktop-tab");
                Check(button.IsKeyboardFocused && box.Background == Orange &&
                      fg.Color == Color.FromRgb(16, 25, 35), $"tab {button.Tag}: {fg.Color} on {box.Background}");
            }
            ((Button)Tabs.Children[0]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            Genres.IsDropDownOpen = true;
            await Task.Delay(170); Check(Genres.IsDropDownOpen, "genre selector"); Genres.IsDropDownOpen = false;
            Genres.SelectedItem = "Sci-fi"; await Task.Delay(250);
            Check(Shelf.Children.Count > 0 && Shelf.Children.Count < movies.Count, "Sci-fi filter");
            Genres.SelectedIndex = 0;
            Sort.SelectedIndex = 2;
            Check(state.SortIndex == 2, "save sort order");
            Sort.SelectedIndex = 0;
            Search.Focus();
            UpdateLayout();
            Check(SearchBox.BorderBrush == Orange && Search.Template.FindName("PART_ContentHost", Search) is ScrollViewer, "focused search");
            Snap("desktop-search");
            Search.Text = "tudomany"; await Task.Delay(450);
            Check(Shelf.Children.Count > 0 && Shelf.Children.Count < movies.Count, "accentless search");
            Search.Clear(); await Task.Delay(300);
            var title = movies.Single(m => m.Name == "The Last of Us");
            await Open(title);
            Check(Seasons.Children.Count == 3 && Episodes.Children.Count == 9, "first season");
            ((Button)Seasons.Children[1]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            Check(Episodes.Children.Count == 7, "second season");
            ((Button)((DockPanel)Episodes.Children[0]).Children[0]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            ToggleFavorite(this, new RoutedEventArgs());
            Check(state.Favorites.Contains(title.Id) && state.Seen.Count == 1, "favorite and watched");
            await Task.Delay(500); Snap("desktop-details");
            Back(this, new RoutedEventArgs());
            await Open(title);
            Check(Episodes.Children.Count == 7, "restore season");
            var player = new PlayerWindow(server!, detail!.Parts.First(), "Filmora próba", 0)
            {
                TestFile = Path.Combine(dir, "desktop-test.mkv"),
                Owner = this,
                WindowState = WindowState.Normal,
                ShowInTaskbar = false,
                Width = 900,
                Height = 510,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Left = Left,
                Top = Top
            };
            player.Show();
            try
            {
                for (int i = 0; i < 30 && player.Position < 500; i++) await Task.Delay(250);
                Check(player.Position > 0, "play " + player.Position + " ms, " + player.Feedback.Text);
                Check(player.Audio.Items.Count >= 2, "audio tracks: " + player.Audio.Items.Count);
                File.AppendAllText(log, "Initial track: " + (player.Audio.SelectedItem as ComboBoxItem)?.Content + "\n");
                Check(player.Audio.SelectedIndex == 1, "default Hungarian audio");
                player.Audio.SelectedIndex = 0;
                Check(player.Subs.Items.Count >= 2, "subtitle tracks: " + player.Subs.Items.Count);
                Check(player.Subs.SelectedIndex == 1, "forced HU subtitle");
                player.Subs.SelectedIndex = 0;
                player.Pause.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                await Task.Delay(600);
                Check(player.Pause.ToolTip.ToString()!.Contains("Folytatás"), "pause");
                player.Speed.SelectedIndex = 3;
                Check(player.PlaybackRate == 1.5f, "1.5x");
                player.ForwardButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                await Task.Delay(650);
                Check(player.Position > 9500, "jump forward");
                player.Restart.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                await Task.Delay(750);
                Check(player.Restarted && player.Position < 4000 && player.Pause.ToolTip.ToString()!.Contains("Szünet"), "restart");
            }
            finally { player.Close(); }
            File.AppendAllText(log, "PASS\n");
        }
        catch (Exception ex) { File.AppendAllText(log, ex.ToString()); }
        Close();
    }
}
#endif
