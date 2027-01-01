using System.Globalization;
using System.IO;
using System.Text.Json;

namespace Filmora;

// The same JSON files are bundled into the web page, the TV widget and this assembly.
internal static class Ui
{
    const string Prefix = "Filmora.Locales.";
    static readonly Dictionary<string, Dictionary<string, string>> Languages = new();
    static readonly Dictionary<string, string> GenreKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Science Fiction"] = "genre.Scifi", ["Science-Fiction"] = "genre.Scifi"
    };

    static Ui()
    {
        var assembly = typeof(Ui).Assembly;
        foreach (var path in assembly.GetManifestResourceNames().Order())
        {
            if (!path.StartsWith(Prefix, StringComparison.Ordinal) || !path.EndsWith(".json")) continue;
            using var stream = assembly.GetManifestResourceStream(path)!;
            var messages = JsonSerializer.Deserialize<Dictionary<string, string>>(stream)
                ?? throw new InvalidDataException(path);
            Languages.Add(path[Prefix.Length..^5], messages);
            foreach (var (key, name) in messages)
                if (key.StartsWith("genre.", StringComparison.Ordinal)) GenreKeys.TryAdd(name, key);
        }
    }

    public static string Code { get; private set; } = "hu";
    public static CultureInfo Culture => CultureInfo.GetCultureInfo(Code);
    public static Dictionary<string, string> Choices =>
        Languages.ToDictionary(pair => pair.Key, pair => pair.Value["languageName"]);
    public static IEnumerable<string> Keys => Languages["hu"].Keys;
    public static void Select(string? code) => Code = code != null && Languages.ContainsKey(code) ? code : "hu";
    public static string Text(string key, params object[] args)
    {
        var value = Languages[Code].GetValueOrDefault(key) ?? Languages["hu"].GetValueOrDefault(key, key);
        return args.Length == 0 ? value : string.Format(Culture, value, args);
    }
    public static string Count(string unit, int n) => Text($"count.{unit}." + (n == 1 ? "one" : "other"), n);
    public static string Duration(long seconds)
    {
        long minutes = seconds / 60, hours = minutes / 60;
        return hours >= 48 ? Text("durationDays", hours / 24, hours % 24) :
            hours > 0 ? Text("durationHours", hours, minutes % 60) : Text("durationMinutes", minutes);
    }
    public static string Genre(string name) => GenreKeys.TryGetValue(name, out var key) ? Text(key) : name;
}
