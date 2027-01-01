using System.Windows;
using System.Windows.Media;

namespace Filmora;

// The same three themes as apps/shared/theme.css. XAML reads the brushes through DynamicResource.
static class Theme
{
    public static readonly string[] Names = ["dark", "oled", "light"];
    static readonly (string Key, string Dark, string Oled, string Light)[] Brushes =
    [
        ("Orange", "#FFBC61", "#FFBC61", "#D06E00"),
        ("OnOrange", "#101923", "#101923", "#0C131B"),
        ("Gold", "#FFCA84", "#FFCA84", "#874900"),
        ("Bg", "#0A111C", "#000000", "#F2F4F7"),
        ("Text", "#F4F7FA", "#F5F6F7", "#17212C"),
        ("Muted", "#B1C0CF", "#B4BAC1", "#4C5D6F"),
        ("Panel", "#1C2A3A", "#1A1D21", "#E1E7EE"),
        ("Hover", "#354961", "#2C3137", "#D0D9E3"),
        ("Chosen", "#344861", "#343A42", "#2F4357"),
        ("OnChosen", "#FFBC61", "#FFBC61", "#FFFFFF"),
        ("Field", "#182637", "#15181B", "#FFFFFF"),
        ("FieldLine", "#31445A", "#3A4047", "#8B9AAA"),
        ("Dialog", "#162335", "#101214", "#FFFFFF"),
        ("Veil", "#CD040A12", "#D9000000", "#A61B2836"),
        ("Glow", "#1C3044", "#000000", "#D9E6F2"),
        ("Groove", "#39495C", "#343A42", "#BAC5D1"),
        ("Danger", "#FFB6B4", "#FFB6B4", "#A81E2C"),
        ("Done", "#7FFFD4", "#7FFFD4", "#0B6B4C"),
    ];

    public static string Current { get; private set; } = "dark";

    public static void Fill(ResourceDictionary target, string name)
    {
        foreach (var (key, dark, oled, light) in Brushes)
        {
            var brush = new SolidColorBrush((Color)ColorConverter.ConvertFromString(name switch { "oled" => oled, "light" => light, _ => dark }));
            brush.Freeze();
            target[key] = brush;
            target[key + "Color"] = brush.Color;
        }
    }

    public static void Select(string? name)
    {
        Current = Names.Contains(name) ? name! : "dark";
        Fill(Application.Current.Resources, Current);
#pragma warning disable WPF0001 // The built-in scroll bars, menus and text boxes follow the theme too.
        Application.Current.ThemeMode = Current == "light" ? ThemeMode.Light : ThemeMode.Dark;
#pragma warning restore WPF0001
    }
}
