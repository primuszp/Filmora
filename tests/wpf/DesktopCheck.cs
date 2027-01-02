#if DEBUG
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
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
        void Snap(string file, Window? window = null)
        {
            window ??= this;
            window.UpdateLayout();
            var img = new RenderTargetBitmap((int)window.ActualWidth, (int)window.ActualHeight, 96, 96, PixelFormats.Pbgra32);
            img.Render(window);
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
            Settings(this, new RoutedEventArgs());
            Power.Visibility = Visibility.Visible;
            status = new BoxStatus(1890588573696, 2950049939456, 35131, true, 34);
            ShowBoxState();
            Snap("desktop-settings");
            foreach (var look in new[] { 2, 1, 0 })
            {
                UiTheme.SelectedIndex = look;
                UpdateLayout();
                var back = ((SolidColorBrush)Background).Color;
                Check(Theme.Current == Theme.Names[look] && history.Theme == Theme.Current &&
                      back == (Color)FindResource("BgColor") && ((SolidColorBrush)Foreground).Color != back, "theme " + Theme.Current);
                Preferences.Visibility = Visibility.Collapsed;
                await Task.Delay(1300);
                Snap("desktop-shelf-" + Theme.Current);
                Preferences.Visibility = Visibility.Visible;
                Snap("desktop-settings-" + Theme.Current);
            }
            // Plex as a second source, without an account.
            int before = movies.Count;
            plex.Titles = [new Movie { Id = Plex.Shift + 1, Title = "Csak a Plexen", Year = "1999", Genre = "Comedy", Playable = 1 },
                new Movie { Id = Plex.Shift + 2, Title = popcorn[0].Title, Year = popcorn[0].Year, Type = popcorn[0].Type, Playable = 1 }];
            ShowPlex();
            Check(Source.Visibility == Visibility.Visible && movies.Count >= before + 1, "Plex titles join the list");
            Check(movies.Count == before + 1 && movies.Count(m => m.Name == popcorn[0].Name) == 1, "a title of both places is listed once");
            await Open(popcorn[0]);
            Check(detail?.Id == popcorn[0].Id && Sides.Visibility == Visibility.Visible && Sides.Children.Count == 2, "both places are offered under the title");
            Preferences.Visibility = Visibility.Collapsed;
            await Task.Delay(900);
            Snap("desktop-sides");
            Preferences.Visibility = Visibility.Visible;
            Render();
            Source.SelectedIndex = 2;
            Check(movies.Count == 2 && Cards.Count() == 2 && state.Source == "plex", "only Plex");
            Preferences.Visibility = Visibility.Collapsed;
            await Task.Delay(150);
            Snap("desktop-plex");
            Preferences.Visibility = Visibility.Visible;
            plex.Titles = null;
            ShowPlex();
            Check(movies.Count == before && Source.Visibility == Visibility.Collapsed, "without Plex the old list returns");
            state.Source = "all";
            UiLanguage.SelectedValue = "en";
            await Task.Delay(150);
            Check((string)MusicTab.Content == "♫  Music" && (string)Connect.Content == "Connect" &&
                  Count.Text.Contains("series") && (string)Genres.Items[0] == "All genres", "English UI and live language switch");
            UiLanguage.SelectedValue = "hu";
            CancelSettings(this, new RoutedEventArgs());
            await Task.Delay(350);
            Check((string)Connect.Content == "Kapcsolódás", "restore Hungarian");
            Check(Tabs.Children.OfType<Button>().All(b=>b.ActualHeight==40),"film menu heights");
            Check(Backdrop.Source != null, "hero image");
            Check(Shelf.Children.OfType<Button>().Take(3).All(b => ((Image)((Grid)((StackPanel)b.Content).Children[0]).Children[0]).Source != null), "first posters");
            if (Environment.GetEnvironmentVariable("FILMORA_TEST_MUSIC")=="1")
            {
                MusicTab.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                var music=(MusicView)MusicHost.Content;
                for (int i=0;i<100 && !music.Body.Children.OfType<WrapPanel>().Any();i++) await Task.Delay(150);
                var albums=music.Body.Children.OfType<WrapPanel>().Single();
                Check(albums.Children.Count>0,"music albums "+albums.Children.Count);
                await Task.Delay(1800);
                Check(music.Nav.Children.OfType<Button>().All(b=>b.ActualHeight==40) && music.SearchBox.ActualHeight==40,"music menu heights");
                Snap("desktop-music");
                var tile=(Button)albums.Children[0];
                Check(((Grid)((StackPanel)tile.Content).Children[0]).Children.OfType<Image>().First().Source!=null,"album artwork");
                tile.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                var layout=(DockPanel)music.Body.Children[0];
                var play=(Button)((WrapPanel)((StackPanel)layout.Children[1]).Children[0]).Children[0];
                play.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                for (int i=0;i<80 && music.Seek.Value<=0;i++) await Task.Delay(150);
                Check(music.Seek.Value>0 && music.SongTitle.Text.Length>0,"audio playback (dummy output)");
                Snap("desktop-songs");
                music.ReturnButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                ((Button)music.Nav.Children[1]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                int Books() => music.Body.Children.OfType<WrapPanel>().Single().Children.Count;
                int all=Books();
                await Task.Delay(150);
                Check(music.Categories.IsVisible && music.Categories.Items.Count>1 && music.Categories.ActualHeight==40,"audiobook categories "+(music.Categories.Items.Count-1));
                music.Categories.SelectedIndex=1;
                Check(Books()>0 && Books()<all && music.Categories.Items[1].ToString()!.EndsWith(" "+Books()),$"category filter {Books()} / {all}");
                await Task.Delay(1500); Snap("desktop-category");
                music.ReturnButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                Check(Books()==all && music.Categories.SelectedIndex==0,"back clears the category");
                ((Button)music.Body.Children.OfType<WrapPanel>().Single().Children[0]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                WrapPanel Actions() => (WrapPanel)((StackPanel)((DockPanel)music.Body.Children[0]).Children[1]).Children[0];
                ((Button)Actions().Children[0]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                music.RateButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                string Mark() => state.Shared.FirstOrDefault(e => e.Key.StartsWith("book.")).Value?.Value ?? "";
                for (int i=0;i<100 && Mark()=="";i++) await Task.Delay(150);
                Check(Mark().Contains('.') && state.BookRate==1.25 && music.RateButton.IsVisible,"audiobook bookmark "+Mark());
                Snap("desktop-book");
                music.ReturnButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                ((Button)music.Body.Children.OfType<WrapPanel>().Single().Children[0]).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                Check(((Button)Actions().Children[0]).Content.ToString()!.Contains("Folytatás"),"continue the audiobook");
                Theme.Select("light"); music.ReturnButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                await Task.Delay(1500); Snap("desktop-music-light");
                Theme.Select("dark");
                music.ReturnButton.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                await Task.Delay(50);
                Check(MusicHost.Content==null && Shell.IsVisible,"back to films");
            }
            // A locally assigned selected color must not hide the focused caption.
            foreach (Button button in Tabs.Children)
            {
                if (button==MusicTab) continue;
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
            UiTheme.SelectedIndex = 2;
            await Task.Delay(100); Snap("desktop-details-light");
            Check(((Button)Tabs.Children[0]).Background == Navy && Favorite.Foreground == Gold, "theme switch on an open title");
            UiTheme.SelectedIndex = 0;
            Back(this, new RoutedEventArgs());
            await Open(title);
            Check(Episodes.Children.Count == 7, "restore season");
            var film = movies.First(m => !m.Series);
            state.Put($"ms.seen.{film.Id}.0.0.1", "754000");
            Back(this, new RoutedEventArgs());
            Check(Continue.Children.Count == 2 && ((Button)Continue.Children[0]).Tag == film && Shelf.Children.Count == movies.Count - 2, "continue row");
            Scroll.ScrollToVerticalOffset(200); await Task.Delay(1200); Snap("desktop-continue");
            _ = Dispatcher.InvokeAsync(async () =>
            {
                await Task.Delay(1400);
                var box = OwnedWindows[0]; Snap("desktop-next", box); box.DialogResult = false;
            });
            Check(!Countdown(title.Parts.FirstOrDefault() ?? new Video { Season = 1, Episode = 2, Title = "Próba" }), "stop the countdown");
            await Open(title);
            var player = new PlayerWindow(server!, plex, detail!.Parts.First(), "Filmora próba", 0)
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
                void Press(Key key) => player.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice,
                    PresentationSource.FromVisual(player)!, 0, key) { RoutedEvent = Keyboard.PreviewKeyDownEvent });
                double volume = player.Volume.Value;
                object icon = player.Mute.Content;
                Press(Key.Down); Press(Key.M);
                Check(player.Volume.Value == volume - 5 && !icon.Equals(player.Mute.Content), "volume and mute keys");
                await Task.Delay(700);
                Check(!icon.Equals(player.Mute.Content), "mute icon follows the player");
                Snap("desktop-player", player);
                Press(Key.M); // The mute outlives this window.
                Press(Key.Right);
                for (int i = 0; i < 30 && player.Position < 11300; i++) await Task.Delay(100);
                player.Close();
                Check(!player.Finished && player.Position == 0, "no resume point in the last seconds");
            }
            finally { player.Close(); }
            File.AppendAllText(log, "PASS\n");
        }
        catch (Exception ex) { File.AppendAllText(log, ex.ToString()); }
        Close();
    }
}
#endif
