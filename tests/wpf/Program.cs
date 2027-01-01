using Filmora;
using System.Text.Json;

void Check(bool ok, string description)
{
    if (!ok) throw new Exception(description);
    Console.WriteLine("OK " + description);
}
Check(Library.Address("192.168.10.11").AbsoluteUri == "http://192.168.10.11:8095/", "LAN default port");
foreach (var bad in new[] { "https://example.com", "file:///C:/", "http://8.8.8.8", "http://guest:pass@192.168.1.3", "192.168.0.1/other" })
{
    try { Library.Address(bad); throw new Exception("accepted invalid address"); } catch (ArgumentException) { }
}
var movie = new Movie { Id = 2, Title = "Árvíztűrő &amp; társai", Genre = "Drama, Science Fiction", Year = "1985" };
Check(movie.Name == "Árvíztűrő & társai" && movie.Matches("arvizturo", "Sci-fi") && movie.Matches("drama", ""), "Hungarian search, decoded text and normalized genres");
Check(!movie.Matches("1985", "Krimi"), "combined filters");
Ui.Select("en");
Check(movie.Kind == "Movie" && movie.Genres.Contains("Drama") && movie.Name == "Árvíztűrő & társai", "English labels, original metadata");
Check(Ui.Text("season", 3) == "Season 3" && Ui.Count("track", 1) == "1 track" && Ui.Count("track", 2) == "2 tracks", "formats and plurals");
Ui.Select("unknown");
Check(Ui.Code == "hu" && Ui.Text("episode", 4) == "4. rész", "unknown locale fallback");
var title = new Movie { Type = "2", Videos = [new() { Id = 6, Season = 4, Episode = 8, Available = true }, new() { Id = 9, Season = 2, Episode = 7 }, new() { Id = 8, Season = 4, Episode = 2, Available = true }] };
var wide = new Video { Format = "mkv", Codec = "AVC", Resolution = "1920x804", Seconds = 9111 };
Check(wide.Info == "MKV · AVC · 1080p" && wide.Runtime == "2 óra 31 perc", "picture size and running time");
Check(new Video { Format = "avi", Resolution = "624x352" }.Info == "AVI · SD" && new Video { Format = "avi", Resolution = "?" }.Info == "AVI" &&
    new Video().Runtime == "", "missing or small picture data");
Check(Ui.Duration(200000) == "2 nap 7 óra" && Ui.Duration(1500) == "25 perc", "long and short durations");
Check(title.Parts.Select(v => v.Id).SequenceEqual([8, 6]), "actual seasons, playable files and episode order");
var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
try
{
    var history = new History(path);
    var a = history.For("alpha");
    a.Favorites.Add(2);
    a.Put("seen.1.1.1.8", "yes");
    a.SortIndex = 2;
    a.Positions[6] = 12000;
    history.Language = "en";
    history.Theme = "light";
    history.Volume = 35;
    history.Save();
    var next = new History(path);
    Check(next.For("alpha").Seen.Contains(8) && next.For("alpha").Favorites.Contains(2) && next.For("alpha").Positions[6] == 12000, "persist viewing state");
    Check(next.For("alpha").SortIndex == 2 && next.For("beta").SortIndex == 0, "library sort order");
    Check(next.Language == "en" && next.Theme == "light", "persist language and theme");
    Check(next.Volume == 35, "persist volume");
    next.For("alpha").Put("ms.seen.1.1.2.6", "0");
    Check(!next.For("alpha").Positions.ContainsKey(6), "mark clears resume point");
    Check(!next.For("beta").Seen.Contains(8), "separate libraries");
}
finally { if (Directory.Exists(path)) Directory.Delete(path, true); }
{
    // Sharing: old history fills gaps only, local changes win until they are sent, episodes follow each other.
    static JsonElement[] Entry(string key, string value, long at) => JsonSerializer.Deserialize<JsonElement[]>(JsonSerializer.Serialize(new object[] { key, value, at }))!;
    var show = new Movie { Id = 7, Type = "2", Title = "Sorozat", Playable = 3, Videos = [
        new() { Id = 71, Season = 1, Episode = 1, Available = true }, new() { Id = 72, Season = 1, Episode = 2, Available = true },
        new() { Id = 73, Season = 2, Episode = 1, Available = true }] };
    var view = new Viewing { Seen = [71], Positions = { [72] = 9000 } };
    view.Seed(show);
    Check(view.Dirty.Count == 2 && view.Time("seen.7.1.1.71") == 1 && view.Next(show)!.Id == 72, "old history is queued");
    var (sent, text) = view.Changes();
    Check(text.Split('\n')[0].EndsWith(" seen.7.1.1.71 yes") && long.Parse(text.Split(' ')[0]) > 10_000_000_000_000, "old history is sent as very old");
    view.Put("fav.7", "yes");
    bool news = view.Receive(new(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), 9, [Entry("ms.seen.7.1.2.72", "0", 50), Entry("seen.7.1.2.72", "yes", 60), Entry("fav.7", "no", 70)]), sent);
    Check(news && view.Favorites.Contains(7) && view.Dirty.Count == 1 && !view.Positions.ContainsKey(72) && view.Completed[7] == 2, "changes of another device");
    Check(view.Next(show)!.Id == 73 && view.Continuing([show]).Single().Label == "Következő rész", "next episode across seasons");
    view.Put("seen.7.2.1.73", "yes");
    Check(view.Next(show) == null && view.Continuing([show]).Count == 0, "finished series leaves the row");
    (sent, _) = view.Changes();
    view.Receive(new(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), 1, []), sent);
    Check(view.Dirty.Count == view.Shared.Count && view.Revision == 0, "a new Popcorn disk gets everything back and is read again");
    long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    view.Receive(new(now, 2, [Entry("seen.7.1.1.71", "no", now - 1000), Entry("fav.7", "no", 5)]), []);
    Check(!view.Seen.Contains(71) && !view.Dirty.ContainsKey("seen.7.1.1.71") && view.Favorites.Contains(7), "the later change wins over an unsent one");
    Check(view.Next(show)!.Id == 71, "skipped episode after the last one");
    Check(Viewing.Ended(7_150_000, 7_200_000) && !Viewing.Ended(2_400_000, 7_200_000) && Viewing.Ended(0, 0), "a lost connection is not the end");
}
if (args.Length != 0)
{
    var lib = new Library(Library.Address(args[0]));
    var entries = await lib.Fetch<Catalog>("api/catalog");
    Check(entries.Titles.Count > 0, "live catalog");
    var item = entries.Titles.Single(t => t.Name == "The Last of Us");
    var detail = await lib.Fetch<Movie>("api/title/" + item.Id);
    Check(detail.Parts.GroupBy(v => v.Season).Select(g => g.Count()).SequenceEqual([9, 7]), "live seasons");
}
