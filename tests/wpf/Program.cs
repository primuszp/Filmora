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
Check(title.Parts.Select(v => v.Id).SequenceEqual([8, 6]), "actual seasons, playable files and episode order");
var path = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
try
{
    var history = new History(path);
    var a = history.For("alpha");
    a.Favorites.Add(2);
    a.Mark(8, true);
    a.SortIndex = 2;
    a.Positions[6] = 12000;
    history.Language = "en";
    history.Volume = 35;
    history.Save();
    var next = new History(path);
    Check(next.For("alpha").Seen.Contains(8) && next.For("alpha").Favorites.Contains(2) && next.For("alpha").Positions[6] == 12000, "persist viewing state");
    Check(next.For("alpha").SortIndex == 2 && next.For("beta").SortIndex == 0, "library sort order");
    Check(next.Language == "en", "persist language");
    Check(next.Volume == 35, "persist volume");
    next.For("alpha").Mark(6, true);
    Check(!next.For("alpha").Positions.ContainsKey(6), "mark clears resume point");
    Check(!next.For("beta").Seen.Contains(8), "separate libraries");
}
finally { if (Directory.Exists(path)) Directory.Delete(path, true); }
if (args.Length != 0)
{
    var lib = new Library(Library.Address(args[0]));
    var entries = await lib.Fetch<Catalog>("api/catalog");
    Check(entries.Titles.Count > 0, "live catalog");
    var item = entries.Titles.Single(t => t.Name == "The Last of Us");
    var detail = await lib.Fetch<Movie>("api/title/" + item.Id);
    Check(detail.Parts.GroupBy(v => v.Season).Select(g => g.Count()).SequenceEqual([9, 7]), "live seasons");
}
