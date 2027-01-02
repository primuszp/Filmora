using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text;
using System.Text.RegularExpressions;

namespace Filmora;

public sealed class Library(Uri address)
{
    private static readonly HttpClient Http = new(new Retry
    {
        InnerHandler = new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false, MaxConnectionsPerServer = 4 }
    })
    { Timeout = TimeSpan.FromSeconds(18), MaxResponseContentBufferSize = 12 * 1024 * 1024 };
    public Uri Base => address;
    public Uri Url(string path) => new(address, path);

    public static Uri Address(string input)
    {
        var s = input.Trim();
        if (!s.Contains("://")) s = "http://" + s;
        if (Regex.IsMatch(s, @"^http://(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?/?$", RegexOptions.IgnoreCase) &&
            Uri.TryCreate(s, UriKind.Absolute, out var u) && u.Scheme == "http" &&
            u.UserInfo == "" && u.PathAndQuery == "/" && u.Fragment == "" && u.Port > 0 &&
            IPAddress.TryParse(u.Host, out var ip) && ip.GetAddressBytes() is
                [10, _, _, _] or [192, 168, _, _] or [172, >= 16 and <= 31, _, _])
            return new UriBuilder("http", u.Host, s.LastIndexOf(':') > 5 ? u.Port : 8095).Uri;
        throw new ArgumentException(Ui.Text("invalidAddress"));
    }

    public async Task<T> Fetch<T>(string path, CancellationToken token = default)
    {
        var data = await Http.GetFromJsonAsync<T>(Url(path), token);
        return data ?? throw new InvalidDataException(Ui.Text("theServerReturnedAnEmptyResponse"));
    }
    public async Task<Removal> RemoveMovie(int id, string confirmation, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Url($"api/remove/{id}"));
        request.Headers.Add("X-Filmora-Remove", confirmation);
        using var response = await Http.SendAsync(request, token);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<Removal>(token)
            ?? throw new InvalidDataException(Ui.Text("emptyResponse"));
    }
    // reboot, poweroff, scan or add
    public async Task<Accepted?> Command(string action, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Url("api/remove/browser"));
        request.Headers.Add("X-Filmora-Pair", action);
        using var response = await Http.SendAsync(request, token);
        var reply = response.IsSuccessStatusCode ? await response.Content.ReadFromJsonAsync<Accepted>(token) : null;
        return reply?.State == "accepted" ? reply : null;
    }
    // Sends the changes, if there are any, and returns what is newer than the given revision. Null: not supported.
    public async Task<SharedState?> Exchange(long since, string changes, CancellationToken token)
    {
        using var request = new HttpRequestMessage(changes == "" ? HttpMethod.Get : HttpMethod.Post, Url("api/state?since=" + since));
        if (changes != "") { request.Headers.Add("X-Filmora-State", "1"); request.Content = new StringContent(changes); }
        using var response = await Http.SendAsync(request, token).ConfigureAwait(false);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.BadRequest) return null;
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<SharedState>(token).ConfigureAwait(false);
    }
    public Task<byte[]> Image(string path, CancellationToken token) => Http.GetByteArrayAsync(Url(path), token);
}

// The Popcorn has few HTTP workers and the network may drop a request. Reading twice is harmless, a command is never repeated.
sealed class Retry : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        if (request.Method != HttpMethod.Get) return await base.SendAsync(request, token).ConfigureAwait(false);
        try
        {
            var response = await base.SendAsync(request, token).ConfigureAwait(false);
            if (response.StatusCode != HttpStatusCode.ServiceUnavailable) return response;
            response.Dispose();
        }
        catch (HttpRequestException) { }
        await Task.Delay(700, token).ConfigureAwait(false);
        return await base.SendAsync(request, token).ConfigureAwait(false);
    }
}

public sealed record Accepted(string State, string? Id);
public sealed record SyncResult(string Id, string State, string[] Done, string[] Unsure, string Text);
public sealed record SharedState(long Now, long Rev, JsonElement[][] Entries);
public sealed record BoxStatus(long Free, long Total, long Uptime, bool? Healthy, int Celsius);
public sealed record Removal(int Id, string State, string? Title, string? Token, string[]? Paths, long Bytes, bool Shared);

public sealed class Catalog
{
    public List<Movie> Titles { get; set; } = [];
    public string Library { get; set; } = "legacy";
    public bool CanPower { get; set; }
}

// The original Jukebox movie model, mapped to the read-only NMJ service.
public sealed class Movie
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public string Year { get; set; } = "";
    public string Genre { get; set; } = "";
    public double Rating { get; set; }
    public string Type { get; set; } = "1";
    public bool CanDelete { get; set; }
    public bool Poster { get; set; }
    public bool Wallpaper { get; set; }
    // Full addresses of the pictures of a Plex title.
    public string PosterUrl { get; set; } = "";
    public string WallpaperUrl { get; set; } = "";
    public bool OnPlex { get; set; }
    // A title of both places has the number of the Popcorn on both sides.
    public Movie As(int id) { var m = (Movie)MemberwiseClone(); m.Id = id; return m; }
    public int Playable { get; set; }
    public string Added { get; set; } = "";
    public string Summary { get; set; } = "";
    public string[] People { get; set; } = [];
    public List<Video> Videos { get; set; } = [];
    public string Name => Clean(Title);
    public bool Series => Type == "2";
    public string Kind => Series ? Ui.Text("seriesKind") : Ui.Text("movie");
    public string Storyline => Clean(Summary);
    public string Actors => string.Join("  ·  ", People.Take(5).Select(Clean));
    public IEnumerable<Video> Parts => Videos.Where(v => v.Available && v.Id > 0).OrderBy(v => v.Season).ThenBy(v => v.Episode);
    public string[] Genres => Genre.Split([',', ';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(Ui.Genre).Distinct().ToArray();
    public string Metadata => string.Join("   ·   ", new[]{Year,Kind, string.Join(", ",Genres.Take(3)),
        Series ? Playable > 0 ? Ui.Count("part", Playable) : "" : Videos.Count == 1 ? Videos[0].Runtime : "", OnPlex ? "Plex" : ""}.Where(s => s.Length > 0));
    public string RatingText => Rating > 0 ? "★  " + Rating.ToString("0.0", CultureInfo.InvariantCulture) : "";
    public static string Fold(string input) => Regex.Replace(input.Normalize(NormalizationForm.FormD), @"\p{Mn}+", "").ToLowerInvariant();
    public bool Matches(string query, string genre) =>
        (genre.Length == 0 || Genres.Contains(genre)) &&
        (string.IsNullOrWhiteSpace(query) || Fold($"{Name} {Year} {Genre} {string.Join(" ", Genres)}").Contains(Fold(query.Trim())));
    public static string Clean(string value) => WebUtility.HtmlDecode(Regex.Replace(value ?? "", "<[^>]*>", " ")).Trim();

}

public sealed record Video
{
    public int Id { get; init; }
    public int Season { get; init; }
    public int Episode { get; init; }
    public bool Available { get; init; }
    public string Title { get; init; } = "";
    public string Format { get; init; } = "";
    public string Codec { get; init; } = "";
    public int Seconds { get; init; }
    public string Resolution { get; init; } = "";
    public string Url { get; init; } = ""; // Plex only
    public int PlexKey { get; init; }
    public int PlexPart { get; init; }
    public string Runtime => Seconds >= 60 ? Ui.Duration(Seconds) : "";
    // Wide films have fewer lines and old ones fewer columns, so either side is enough.
    public string Size => Resolution.Split('x') is [var x, var y] && int.TryParse(x, out var w) && int.TryParse(y, out var h) && w > 0 && h > 0
        ? w >= 3200 || h >= 1800 ? "4K" : w >= 1800 || h >= 1000 ? "1080p" : w >= 1200 || h >= 700 ? "720p" : "SD" : "";
    public string Info => string.Join(" · ", new[] { Format.ToUpperInvariant(), Codec.ToUpperInvariant(), Size }.Where(s => s.Length > 0));
}

public sealed record Subtitle(int Id, string Label, string Lang, bool Forced);
public sealed record SubtitleList(Subtitle[] Subtitles);

public sealed class Viewing
{
    public Dictionary<string,List<string>> MusicLists { get; set; } = [];
    public HashSet<int> Seen { get; set; } = [];
    public int SortIndex { get; set; }
    public string Source { get; set; } = "all";
    public HashSet<int> Favorites { get; set; } = [];
    public Dictionary<int, int> Seasons { get; set; } = [];
    public Dictionary<int, long> Positions { get; set; } = [];
    public Dictionary<int, int> LastVideo { get; set; } = []; // Only read: history from before sharing.
    public Dictionary<int, int> Completed { get; set; } = [];
    public double BookRate { get; set; } = 1;
    // The same keys and rules as in apps/shared/catalog.js.
    public sealed record Entry(string Value, long At);
    public sealed record Started(int Seen, long At, long Ms, int Season, int Episode);
    public Dictionary<string, Entry> Shared { get; set; } = [];
    public Dictionary<string, long> Dirty { get; set; } = [];
    public long Revision { get; set; }
    public long Offset { get; set; }
    public bool Seeded { get; set; }
    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    // VLC reports a lost connection as the end of the file. Files with a wrong length get some tolerance.
    public static bool Ended(long at, long length) => length <= 0 || length - at <= Math.Max(60_000, length / 20);
    public static string Key(int title, Video v) => $"seen.{title}.{v.Season}.{v.Episode}.{v.Id}";
    public string Read(string key) => Shared.GetValueOrDefault(key)?.Value ?? "";
    public long Time(string key) => Shared.GetValueOrDefault(key)?.At ?? 0;
    public void Put(string key, string value)
    {
        Shared[key] = new(value, Now + Offset);
        Dirty[key] = Now;
        Apply(key, value);
    }
    // Viewing history from Plex. The later change wins, as between the devices.
    public void Adopt(string key, string value, long time)
    {
        long at = Math.Min(time, Now + Offset);
        if (at <= Time(key)) return;
        Shared[key] = new(value, at);
        Dirty[key] = at - Offset;
        Apply(key, value);
    }
    // History from before sharing has no time. It may only fill gaps.
    public void PutOld(string key, string value)
    {
        if (Shared.TryAdd(key, new(value, 1))) Dirty[key] = -10_000_000_000_000;
    }
    public void Seed(Movie m)
    {
        foreach (var v in m.Parts)
        {
            if (Seen.Contains(v.Id)) PutOld(Key(m.Id, v), "yes");
            if (Positions.TryGetValue(v.Id, out var ms)) PutOld("ms." + Key(m.Id, v), ms.ToString(CultureInfo.InvariantCulture));
        }
        Count(m.Id);
    }
    void Count(int title) =>
        Completed[title] = Shared.Count(e => e.Value.Value == "yes" && e.Key.StartsWith($"seen.{title}.", StringComparison.Ordinal));
    void Apply(string key, string value)
    {
        var p = key.Split('.');
        if (p is ["fav", var title] && int.TryParse(title, out var id)) { if (value == "yes") Favorites.Add(id); else Favorites.Remove(id); }
        else if (p is ["ms", "seen", _, _, _, var part] && int.TryParse(part, out id))
        {
            if (long.TryParse(value, out var ms) && ms >= 5000) Positions[id] = ms; else Positions.Remove(id);
        }
        else if (p is ["seen", var show, _, _, var video] && int.TryParse(video, out id) && int.TryParse(show, out var owner))
        {
            if (value == "yes") Seen.Add(id); else Seen.Remove(id);
            Count(owner);
        }
    }
    public (Dictionary<string, long> Sent, string Text) Changes()
    {
        var sent = Dirty.Take(500).ToDictionary();
        return (sent, string.Concat(sent.Select(d => $"{Math.Max(0, Now - d.Value)} {d.Key} {Read(d.Key)}\n")));
    }
    public bool Receive(SharedState reply, Dictionary<string, long> sent)
    {
        foreach (var (key, at) in sent) if (Dirty.GetValueOrDefault(key) == at) Dirty.Remove(key);
        Offset = reply.Now - Now;
        // A replaced Popcorn disk starts empty. Give everything back with its own time.
        // Then read everything again.
        bool lost = reply.Rev < Revision;
        if (lost) foreach (var (key, e) in Shared) Dirty.TryAdd(key, e.At - Offset);
        Revision = lost ? 0 : reply.Rev;
        bool news = false;
        foreach (var e in reply.Entries)
        {
            string key = e[0].GetString()!, value = e[1].GetString()!;
            long time = e[2].GetInt64();
            // The later change wins, as on the Popcorn. A key that has just been sent comes back as an echo.
            if (Dirty.TryGetValue(key, out var mine) && (sent.ContainsKey(key) || time <= mine + Offset)) continue;
            Dirty.Remove(key);
            bool change = Read(key) != value;
            Shared[key] = new(value, time);
            if (!change) continue;
            news = true;
            Apply(key, value);
        }
        return news;
    }
    public Dictionary<int, Started> Progress()
    {
        var all = new Dictionary<int, Started>();
        foreach (var (key, e) in Shared)
        {
            var p = key.Split('.');
            bool resume = p[0] == "ms";
            if (resume) p = p[1..];
            if (p is not ["seen", var title, var season, var episode, _] || !int.TryParse(title, out var id) ||
                !int.TryParse(season, out var s) || !int.TryParse(episode, out var n)) continue;
            long ms = resume && long.TryParse(e.Value, out var x) ? x : 0;
            if (resume ? ms < 5000 : e.Value != "yes") continue;
            var old = all.GetValueOrDefault(id) ?? new(0, 0, 0, 0, 0);
            var next = e.At >= old.At ? new Started(old.Seen, e.At, ms, s, n) : old;
            all[id] = resume ? next : next with { Seen = old.Seen + 1 };
        }
        return all;
    }
    // Films stopped half-way and series with an episode left, the latest first.
    public List<(Movie Title, string Label)> Continuing(IEnumerable<Movie> titles)
    {
        var all = Progress();
        return titles.Where(m => all.ContainsKey(m.Id)).Select(m => (m, p: all[m.Id]))
            .Where(x => x.p.Ms > 0 || x.m.Series && x.p.Seen > 0 && x.p.Seen < x.m.Playable)
            .OrderByDescending(x => x.p.At).Take(6)
            .Select(x => (x.m, !x.m.Series ? Ui.Text("resume") + " " + TimeSpan.FromMilliseconds(x.p.Ms).ToString(@"h\:mm\:ss") :
                x.p.Ms > 0 ? $"{Ui.Text("resume")} · S{x.p.Season:00} E{x.p.Episode:00}" : Ui.Text("nextEpisode"))).ToList();
    }
    // The episode to go on with: the one stopped last, or the one after the last watched.
    public Video? Next(Movie m)
    {
        var parts = m.Parts.ToList();
        int last = -1; long at = 0;
        for (int i = 0; i < parts.Count; i++)
        {
            var key = Key(m.Id, parts[i]);
            if (Positions.ContainsKey(parts[i].Id)) key = "ms." + key; else if (!Seen.Contains(parts[i].Id)) continue;
            long time = Math.Max(1, Time(key));
            if (time >= at) (last, at) = (i, time);
        }
        return last < 0 ? null : Positions.ContainsKey(parts[last].Id) ? parts[last] : parts.Skip(last + 1).Concat(parts).FirstOrDefault(v => !Seen.Contains(v.Id)); // At last the ones skipped earlier.
    }
}

public sealed class History
{
    public sealed class Data
    {
        public string Server { get; set; } = "";
        public string Language { get; set; } = "hu";
        public string Theme { get; set; } = "dark";
        public int Volume { get; set; } = 80;
        public string Plex { get; set; } = ""; // encrypted
        public Dictionary<string, Viewing> Libraries { get; set; } = [];
    }
    private readonly string file;
    private readonly Data data = new();
    public string Server { get => data.Server; set => data.Server = value; }
    public string Language { get => data.Language; set => data.Language = value; }
    public string Theme { get => data.Theme; set => data.Theme = value; }
    public int Volume { get => data.Volume; set => data.Volume = value; }
    public string Plex { get => data.Plex; set => data.Plex = value; }
    public History(string directory)
    {
        Directory.CreateDirectory(directory);
        file = Path.Combine(directory, "history.json");
        if (!File.Exists(file)) return;
        try { data = JsonSerializer.Deserialize<Data>(File.ReadAllText(file)) ?? new(); }
        catch (JsonException) { File.Move(file, file + "." + DateTime.UtcNow.Ticks + ".bak"); }
    }
    public Viewing For(string key)
    {
        if (!data.Libraries.TryGetValue(key, out var state)) data.Libraries[key] = state = new();
        return state;
    }
    public void Save()
    {
        var tmp = file + ".new";
        File.WriteAllText(tmp, JsonSerializer.Serialize(data));
        File.Move(tmp, file, true);
    }
}
