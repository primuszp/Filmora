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
    private static readonly HttpClient Http = new(new HttpClientHandler
    {
        AllowAutoRedirect = false,
        UseProxy = false,
        MaxConnectionsPerServer = 4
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
        throw new ArgumentException("Adj meg egy helyi IPv4-címet, szükség esetén porttal.");
    }

    public async Task<T> Fetch<T>(string path, CancellationToken token = default)
    {
        var data = await Http.GetFromJsonAsync<T>(Url(path), token);
        return data ?? throw new InvalidDataException("A szerver üres választ adott.");
    }
    public async Task<Removal> RemoveMovie(int id, string confirmation, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, Url($"api/remove/{id}"));
        request.Headers.Add("X-Filmora-Remove", confirmation);
        using var response = await Http.SendAsync(request, token);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<Removal>(token)
            ?? throw new InvalidDataException("Üres válasz.");
    }
    public Task<byte[]> Image(string path, CancellationToken token) => Http.GetByteArrayAsync(Url(path), token);
}

public sealed record Removal(int Id, string State, string? Title, string? Token, string[]? Paths, long Bytes, bool Shared);

public sealed class Catalog
{
    public List<Movie> Titles { get; set; } = [];
    public string Library { get; set; } = "legacy";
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
    public int Playable { get; set; }
    public string Summary { get; set; } = "";
    public string[] People { get; set; } = [];
    public List<Video> Videos { get; set; } = [];
    public string Name => Clean(Title);
    public bool Series => Type == "2";
    public string Kind => Series ? "Sorozat" : "Film";
    public string Storyline => Clean(Summary);
    public string Actors => string.Join("  ·  ", People.Take(5).Select(Clean));
    public IEnumerable<Video> Parts => Videos.Where(v => v.Available && v.Id > 0).OrderBy(v => v.Season).ThenBy(v => v.Episode);
    public string[] Genres => Genre.Split([',', ';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(g => Hungarian.GetValueOrDefault(g, g)).Distinct().ToArray();
    public string Metadata => string.Join("   ·   ", new[]{Year,Kind, string.Join(", ",Genres.Take(3)),
        Series && Playable > 0 ? Playable+" rész" : ""}.Where(s => s.Length > 0));
    public string RatingText => Rating > 0 ? "★  " + Rating.ToString("0.0", CultureInfo.InvariantCulture) : "";
    static string Fold(string input) => Regex.Replace(input.Normalize(NormalizationForm.FormD), @"\p{Mn}+", "").ToLowerInvariant();
    public bool Matches(string query, string genre) =>
        (genre.Length == 0 || Genres.Contains(genre)) &&
        (string.IsNullOrWhiteSpace(query) || Fold($"{Name} {Year} {Genre} {string.Join(" ", Genres)}").Contains(Fold(query.Trim())));
    public static string Clean(string value) => WebUtility.HtmlDecode(Regex.Replace(value ?? "", "<[^>]*>", " ")).Trim();
    static readonly Dictionary<string, string> Hungarian = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Science Fiction"] = "Sci-fi",
        ["Science-Fiction"] = "Sci-fi",
        ["Sci-Fi"] = "Sci-fi",
        ["Drama"] = "Dráma",
        ["Comedy"] = "Vígjáték",
        ["Action"] = "Akció",
        ["Adventure"] = "Kaland",
        ["Action and Adventure"] = "Akció és kaland",
        ["Romance"] = "Romantikus",
        ["Family"] = "Családi",
        ["Crime"] = "Krimi",
        ["Animation"] = "Animáció",
        ["Documentary"] = "Dokumentumfilm",
        ["History"] = "Történelmi",
        ["Mini-Series"] = "Minisorozat",
        ["Mystery"] = "Rejtély",
        ["War"] = "Háborús",
        ["TV Movie"] = "Tévéfilm"
    };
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
    public string Info => string.Join(" · ", new[] { Format, Codec }.Where(s => s.Length > 0)).ToUpperInvariant();
}

public sealed record Subtitle(int Id, string Label, string Lang, bool Forced);
public sealed record SubtitleList(Subtitle[] Subtitles);

public sealed class Viewing
{
    public Dictionary<string,List<string>> MusicLists { get; set; } = [];
    public HashSet<int> Seen { get; set; } = [];
    public int SortIndex { get; set; }
    public HashSet<int> Favorites { get; set; } = [];
    public Dictionary<int, int> Seasons { get; set; } = [];
    public Dictionary<int, long> Positions { get; set; } = [];
    public Dictionary<int, int> LastVideo { get; set; } = [];
    public Dictionary<int, int> Completed { get; set; } = [];
    public void Mark(int video, bool seen)
    {
        if (seen) Seen.Add(video); else Seen.Remove(video);
        Positions.Remove(video);
    }
}

public sealed class History
{
    public sealed class Data
    {
        public string Server { get; set; } = "";
        public int Volume { get; set; } = 80;
        public Dictionary<string, Viewing> Libraries { get; set; } = [];
    }
    private readonly string file;
    private readonly Data data = new();
    public string Server { get => data.Server; set => data.Server = value; }
    public int Volume { get => data.Volume; set => data.Volume = value; }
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
