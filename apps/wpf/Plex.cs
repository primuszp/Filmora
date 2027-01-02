using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Filmora;

public sealed class PlexException(string key) : Exception(Ui.Text(key));

// The second source, with the same rules as apps/shared/plex.js. Signing in happens on Plex's code page,
// so no password is seen here. The key stays on this computer and goes only to plex.tv and that server.
public sealed class Plex
{
    // shortcut: one Plex server. Another server would reuse these numbers; then the server must be part of the key.
    public const int Shift = 1_000_000_000;
    internal static string Cloud = "https://plex.tv/api/v2/";
    public static readonly string[] Sources = ["all", "popcorn", "plex"];
    static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(20) };
    static readonly JsonSerializerOptions Json = new() { NumberHandling = JsonNumberHandling.AllowReadingFromString };

    public sealed class Session
    {
        public string Client { get; set; } = Guid.NewGuid().ToString("N");
        public string Token { get; set; } = "";
        public string Uri { get; set; } = "";
        public string Access { get; set; } = "";
    }
    // Plex uses names that differ only in case, such as rating and Rating, so every name is given exactly.
    sealed record Reply([property: JsonPropertyName("MediaContainer")] Box? Box);
    sealed record Box([property: JsonPropertyName("Directory")] Shelf[]? Shelves, [property: JsonPropertyName("Metadata")] Item[]? Items);
    sealed record Shelf([property: JsonPropertyName("key")] string Key, [property: JsonPropertyName("type")] string Type);
    sealed record Tag([property: JsonPropertyName("tag")] string Name);
    sealed record Item(
        [property: JsonPropertyName("ratingKey")] int Id, [property: JsonPropertyName("type")] string? Type,
        [property: JsonPropertyName("title")] string? Title, [property: JsonPropertyName("summary")] string? Summary,
        [property: JsonPropertyName("year")] int? Year, [property: JsonPropertyName("rating")] double? Rating,
        [property: JsonPropertyName("audienceRating")] double? Audience, [property: JsonPropertyName("addedAt")] long? Added,
        [property: JsonPropertyName("thumb")] string? Thumb, [property: JsonPropertyName("art")] string? Art,
        [property: JsonPropertyName("leafCount")] int? Leaves, [property: JsonPropertyName("parentIndex")] int? Season,
        [property: JsonPropertyName("index")] int? Episode, [property: JsonPropertyName("viewCount")] int? Views,
        [property: JsonPropertyName("viewOffset")] long? Offset, [property: JsonPropertyName("lastViewedAt")] long? Viewed,
        [property: JsonPropertyName("Genre")] Tag[]? Genres, [property: JsonPropertyName("Role")] Tag[]? Roles,
        [property: JsonPropertyName("Media")] Media[]? Media);
    sealed record Media(
        [property: JsonPropertyName("container")] string? Container, [property: JsonPropertyName("videoCodec")] string? Codec,
        [property: JsonPropertyName("width")] int? Width, [property: JsonPropertyName("height")] int? Height,
        [property: JsonPropertyName("duration")] long? Duration, [property: JsonPropertyName("Part")] Part[]? Parts);
    sealed record Part(
        [property: JsonPropertyName("id")] int Id, [property: JsonPropertyName("key")] string? Key,
        [property: JsonPropertyName("file")] string? File, [property: JsonPropertyName("container")] string? Container,
        [property: JsonPropertyName("duration")] long? Duration, [property: JsonPropertyName("exists")] JsonElement? Exists,
        [property: JsonPropertyName("accessible")] JsonElement? Accessible, [property: JsonPropertyName("Stream")] Stream[]? Streams);
    sealed record Stream([property: JsonPropertyName("streamType")] int Type, [property: JsonPropertyName("key")] string? Key);
    sealed record Device(
        [property: JsonPropertyName("provides")] string? Provides, [property: JsonPropertyName("accessToken")] string? Access,
        [property: JsonPropertyName("owned")] bool Owned, [property: JsonPropertyName("connections")] Connection[]? Connections);
    sealed record Connection(
        [property: JsonPropertyName("address")] string Address, [property: JsonPropertyName("port")] int Port,
        [property: JsonPropertyName("uri")] string Uri, [property: JsonPropertyName("relay")] bool Relay);
    public sealed record Pin(
        [property: JsonPropertyName("id")] long Id, [property: JsonPropertyName("code")] string Code,
        [property: JsonPropertyName("expiresIn")] int Seconds, [property: JsonPropertyName("authToken")] string? Token);

    readonly History history;
    readonly Session session;
    public List<Movie>? Titles { get; internal set; }
    readonly Dictionary<int, (Movie? Own, Movie? Plex)> pairs = [];
    public bool Linked => session.Token != "";

    public Plex(History history, Session? test = null)
    {
        this.history = history;
        session = test ?? Unlock(history.Plex) ?? new();
    }
    // Only this Windows user can read the stored key.
    static Session? Unlock(string stored)
    {
        if (stored == "") return null;
        try { return JsonSerializer.Deserialize<Session>(ProtectedData.Unprotect(Convert.FromBase64String(stored), null, DataProtectionScope.CurrentUser)); }
        catch (Exception e) when (e is CryptographicException or FormatException or JsonException) { return null; }
    }
    void Keep()
    {
        history.Plex = Convert.ToBase64String(ProtectedData.Protect(JsonSerializer.SerializeToUtf8Bytes(session), null, DataProtectionScope.CurrentUser));
        history.Save();
    }
    async Task<T> Ask<T>(string url, string token, CancellationToken stop, HttpMethod? method = null)
    {
        using var request = new HttpRequestMessage(method ?? HttpMethod.Get, url);
        request.Headers.Add("Accept", "application/json");
        request.Headers.Add("X-Plex-Client-Identifier", session.Client);
        request.Headers.Add("X-Plex-Product", "Filmora");
        request.Headers.Add("X-Plex-Device-Name", "Filmora");
        if (token != "") request.Headers.Add("X-Plex-Token", token);
        using var response = await Http.SendAsync(request, stop);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(Json, stop) ?? throw new InvalidDataException();
    }
    async Task<Item[]> Items(string path, CancellationToken stop) => (await Ask<Reply>(session.Uri + path, session.Access, stop)).Box?.Items ?? [];
    string Address(string path, string query = "") => $"{session.Uri}{path}?{query}X-Plex-Token={Uri.EscapeDataString(session.Access)}";
    string Picture(string? path, int width, int height) => string.IsNullOrEmpty(path) ? "" :
        Address("/photo/:/transcode", $"width={width}&height={height}&minSize=1&upscale=0&url={Uri.EscapeDataString(path)}&");
    public Task<byte[]> Image(string url, CancellationToken stop) => Http.GetByteArrayAsync(url, stop);

    static bool IsLan(string address) => IPAddress.TryParse(address, out var ip) &&
        ip.GetAddressBytes() is [10, _, _, _] or [192, 168, _, _] or [172, >= 16 and <= 31, _, _];
    async Task<Shelf[]> Shelves(string uri, string access, CancellationToken stop)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(stop);
        limit.CancelAfter(6000);
        var reply = await Ask<Reply>(uri + "/library/sections", access, limit.Token);
        if (uri != session.Uri || access != session.Access) { session.Uri = uri; session.Access = access; Keep(); }
        return reply.Box?.Shelves ?? [];
    }
    // The last address first. If the server has moved, plex.tv knows where it is now.
    async Task<Shelf[]> Reach(CancellationToken stop)
    {
        if (session.Uri != "")
            try { return await Shelves(session.Uri, session.Access, stop); } catch (Exception) when (!stop.IsCancellationRequested) { }
        var servers = (await Ask<Device[]>(Cloud + "resources?includeHttps=1", session.Token, stop))
            .Where(d => d.Provides?.Split(',').Contains("server") == true && !string.IsNullOrEmpty(d.Access)).OrderByDescending(d => d.Owned).ToArray();
        if (servers.Length == 0) throw new PlexException("plexNoServer");
        foreach (var server in servers)
        {
            var near = (server.Connections ?? []).Where(c => !c.Relay && IsLan(c.Address)).ToArray();
            // Plain HTTP as for the Popcorn. A server that insists on encryption is reached by its own name.
            foreach (var uri in near.Select(c => $"http://{c.Address}:{c.Port}").Concat(near.Select(c => c.Uri).Where(u => u.StartsWith("https:"))).Distinct())
                try { return await Shelves(uri, server.Access!, stop); } catch (Exception) when (!stop.IsCancellationRequested) { }
        }
        throw new PlexException("plexOffline");
    }
    Movie ToMovie(Item m, string type) => new()
    {
        Id = Shift + m.Id, OnPlex = true, Type = type, Title = m.Title ?? "", Year = m.Year?.ToString(CultureInfo.InvariantCulture) ?? "",
        Rating = m.Rating ?? m.Audience ?? 0, Genre = string.Join(", ", (m.Genres ?? []).Select(g => g.Name)), Summary = m.Summary ?? "",
        Added = m.Added is > 0 and var added ? DateTimeOffset.FromUnixTimeSeconds(added).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) : "",
        Playable = type == "2" ? m.Leaves ?? 0 : 1, People = (m.Roles ?? []).Select(r => r.Name).ToArray(),
        Poster = !string.IsNullOrEmpty(m.Thumb), PosterUrl = Picture(m.Thumb, 480, 720),
        Wallpaper = !string.IsNullOrEmpty(m.Art), WallpaperUrl = Picture(m.Art, 1920, 1080)
    };
    // True when something has changed. The old list stays in use until the new one is here.
    public async Task<bool> Load(CancellationToken stop)
    {
        if (!Linked) return false;
        var before = JsonSerializer.Serialize(Titles);
        try
        {
            var found = new List<Movie>();
            foreach (var shelf in (await Reach(stop)).Where(s => s.Type is "movie" or "show"))
            {
                var type = shelf.Type == "show" ? "2" : "1";
                found.AddRange((await Items($"/library/sections/{shelf.Key}/all?type={type}", stop)).Select(m => ToMovie(m, type)).Where(m => m.Playable > 0));
            }
            Titles = found;
            return JsonSerializer.Serialize(Titles) != before;
        }
        // The permission was withdrawn on the Plex site, so it has to be asked for again.
        catch (HttpRequestException e) when (e.StatusCode == HttpStatusCode.Unauthorized) { Forget(); throw new PlexException("plexOffline"); }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidDataException or OperationCanceledException && !stop.IsCancellationRequested) { Titles = null; throw new PlexException("plexOffline"); }
        catch (PlexException) { Titles = null; throw; }
    }
    static bool Missing(JsonElement? flag) => flag is { } f && (f.ValueKind == JsonValueKind.False || f.ToString() == "0");
    IEnumerable<Video> ToVideos(Item m, bool show)
    {
        var parts = (m.Media ?? []).SelectMany(x => (x.Parts ?? []).Select(p => (Media: x, Part: p))).ToList();
        // Another version of an episode would look like one more episode.
        return (show ? parts.Take(1) : parts).Select(x => new Video
        {
            Id = Shift + x.Part.Id, PlexKey = m.Id, PlexPart = x.Part.Id, Url = Address(x.Part.Key ?? ""),
            Season = show ? m.Season ?? 0 : 0, Episode = show ? m.Episode ?? 0 : 0,
            Title = !show && parts.Count > 1 ? Regex.Split(x.Part.File ?? "", @"[\\/]")[^1] : m.Title ?? "",
            Format = x.Part.Container ?? x.Media.Container ?? "", Codec = (x.Media.Codec ?? "").ToUpperInvariant(),
            Seconds = (int)((x.Part.Duration ?? x.Media.Duration ?? 0) / 1000),
            Resolution = x.Media.Width > 0 ? $"{x.Media.Width}x{x.Media.Height}" : "",
            Available = !Missing(x.Part.Exists) && !Missing(x.Part.Accessible)
        });
    }
    // A file that the Popcorn has too gets the number used there, so both share one mark and resume point.
    static Video Twin(Video v, int index, List<Video> mine)
    {
        var same = v.Episode > 0 ? mine.Where(x => x.Season == v.Season && x.Episode == v.Episode).ToList() : index > 0 ? [] : mine;
        return same.Count == 1 ? v with { Id = same[0].Id } : v;
    }
    // The title is known here by the given number, with the files that the Popcorn has of it.
    public async Task<Movie> Title(int id, List<Video> mine, Viewing state, CancellationToken stop)
    {
        try
        {
            var path = "/library/metadata/" + ((pairs.GetValueOrDefault(id).Plex?.Id ?? id) - Shift);
            var m = (await Items(path + "?checkFiles=1", stop)).First();
            bool show = m.Type == "show";
            var result = ToMovie(m, show ? "2" : "1").As(id);
            foreach (var row in show ? await Items(path + "/allLeaves?checkFiles=1", stop) : [m])
            {
                var own = ToVideos(row, show).Select((v, i) => Twin(v, i, mine)).ToList();
                result.Videos.AddRange(own);
                // Plex keeps one state for all files of a film. It belongs to the first one here.
                if (own.Count == 0 || !(row.Offset > 0 || row.Views > 0)) continue;
                long at = row.Viewed is > 0 and var seconds ? seconds * 1000 : 1;
                state.Adopt("ms." + Viewing.Key(id, own[0]), (row.Offset ?? 0).ToString(CultureInfo.InvariantCulture), at);
                if (row.Views > 0) state.Adopt(Viewing.Key(id, own[0]), "yes", at);
            }
            if (!result.Parts.Any()) throw new PlexException("plexFilesMissing");
            return result;
        }
        catch (HttpRequestException e) when (e.StatusCode == HttpStatusCode.NotFound) { throw new PlexException("plexGone"); }
        catch (Exception e) when (e is HttpRequestException or JsonException or InvalidOperationException or OperationCanceledException && !stop.IsCancellationRequested) { throw new PlexException("plexOffline"); }
    }
    public async Task<string[]> Subtitles(Video v, CancellationToken stop) =>
        (await Items("/library/metadata/" + v.PlexKey, stop)).SelectMany(m => m.Media ?? []).SelectMany(x => x.Parts ?? [])
            .Where(p => p.Id == v.PlexPart).SelectMany(p => p.Streams ?? [])
            .Where(s => s.Type == 3 && !string.IsNullOrEmpty(s.Key)).Select(s => Address(s.Key!, "encoding=utf-8&")).ToArray();

    // "Star Wars: Episode VIII - The Last Jedi" and "Star Wars: The Last Jedi" end with the same name.
    static string Word(string text) => Regex.Replace(Regex.Replace(Movie.Fold(text), @"\(\d{4}\)$", ""), @"[^\p{L}\p{N}]", "");
    public static bool Same(Movie a, Movie b)
    {
        bool dated = int.TryParse(a.Year, out var x) & int.TryParse(b.Year, out var y);
        if (a.Type != b.Type || dated && Math.Abs(x - y) > 1) return false;
        string End(Movie m) => Word(Regex.Split(m.Name, ": | [-–] ")[^1]);
        string Start(Movie m) => Word(Regex.Split(m.Name, ": | [-–] ")[0]);
        return Word(a.Name) == Word(b.Name) || dated && End(a).Length > 5 && End(a) == End(b) ||
            // "Star Wars" and "Star Wars: Episode IV - A New Hope", but only from the very same year.
            dated && x == y && (Word(a.Name) == Start(b) || Start(a) == Word(b.Name));
    }
    // A title of both places is one title under the number of the Popcorn: one card, one heart, one history.
    public List<Movie> Choose(string source, List<Movie> own)
    {
        pairs.Clear();
        foreach (var o in own) pairs[o.Id] = (o, null);
        foreach (var t in Titles ?? [])
        {
            var o = own.Find(o => pairs[o.Id].Plex == null && Same(o, t));
            pairs[o?.Id ?? t.Id] = (o, t);
        }
        return Titles == null || source == "popcorn" ? own : source == "plex" ?
            pairs.Where(p => p.Value.Plex != null).Select(p => p.Value.Plex!.As(p.Key)).ToList() :
            pairs.Values.Select(p => p.Own ?? p.Plex!).ToList();
    }
    public (Movie? Own, Movie? Plex) Pair(int id) => pairs.GetValueOrDefault(id);
    // Without a wish a title comes from the Popcorn, because the computer with Plex may be off.
    public bool Prefers(int id, string source) => Pair(id) is { Plex: not null } p && (p.Own == null || source == "plex");

    public Task<Pin> Request(CancellationToken stop) => Ask<Pin>(Cloud + "pins", "", stop, HttpMethod.Post);
    public async Task<bool> Approved(Pin pin, CancellationToken stop)
    {
        try
        {
            if ((await Ask<Pin>(Cloud + "pins/" + pin.Id, "", stop)).Token is not { Length: > 0 } token) return false;
            session.Token = token;
            Keep();
            return true;
        }
        catch (HttpRequestException) { return false; } // Asked again in a moment.
    }
    void Forget()
    {
        session.Token = session.Uri = session.Access = "";
        Titles = null;
        Keep();
    }
    public async Task Disconnect()
    {
        var token = session.Token;
        Forget();
        using var request = new HttpRequestMessage(HttpMethod.Delete, Cloud + "users/signout");
        request.Headers.Add("X-Plex-Client-Identifier", session.Client);
        request.Headers.Add("X-Plex-Token", token);
        try { using var _ = await Http.SendAsync(request); } catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { }
    }
}
