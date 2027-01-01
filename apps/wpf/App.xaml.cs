using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;

namespace Filmora;

public partial class App : Application
{
    Mutex? only;
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    // Two running copies would overwrite each other's history and playlists.
    protected override void OnStartup(StartupEventArgs e)
    {
#if DEBUG
        if (Environment.GetEnvironmentVariable("FILMORA_TEST_DIR") != null) { base.OnStartup(e); return; }
#endif
        only = new Mutex(true, "Filmora", out bool first);
        if (!first)
        {
            using var me = Process.GetCurrentProcess();
            var window = Process.GetProcessesByName(me.ProcessName).Where(p => p.Id != me.Id).Select(p => p.MainWindowHandle).FirstOrDefault(h => h != 0);
            if (IsIconic(window)) ShowWindow(window, 9);
            SetForegroundWindow(window);
            Environment.Exit(0);
        }
        base.OnStartup(e);
    }
}
