using System.Text;

namespace Skyvaint;

/// <summary>
/// Keeps the launcher from ending up on a silent black screen. The window is near-black and the page stays invisible
/// until it has started, so anything that stops the start (a failing scan on someone's PC, a graphics driver that
/// can't draw with the GPU settings we ask for) used to look like "it's all pitch black" with nothing to go on.
///
///  - Everything that goes wrong is written to data\logs\launcher.log.
///  - A start that never reaches the page leaves a marker behind; the next start then uses safe graphics (no forced
///    GPU tricks, software drawing), and keeps doing so once that works. Settings → UPDATES can switch it back.
///  - <c>--safe-graphics</c> forces safe graphics for one start.
/// </summary>
static class StartupGuard
{
    static string LogDir => DataSafety.Logs;
    public static string LogFile => Path.Combine(LogDir, "launcher.log");
    static string PendingFlag => Path.Combine(DataSafety.Local, "start-pending.flag");
    static string SafeFlag => Path.Combine(DataSafety.Local, "safe-graphics.flag");
    static readonly object gate = new();

    /// <summary>Set by <c>--safe-graphics</c>.</summary>
    public static bool ForceSafe { get; set; }

    /// <summary>This start draws without the GPU tricks: asked for, chosen before, or the last start never loaded.</summary>
    public static bool SafeGraphics { get; private set; }
    /// <summary>Why safe graphics is on (shown in Settings → UPDATES).</summary>
    public static string SafeReason { get; private set; } = "";

    public static void Log(string what, Exception? ex = null)
    {
        try
        {
            lock (gate)
            {
                Directory.CreateDirectory(LogDir);
                var fi = new FileInfo(LogFile);
                if (fi.Exists && fi.Length > 1_000_000) File.Move(LogFile, LogFile + ".old", overwrite: true);
                var sb = new StringBuilder();
                sb.Append('[').Append(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")).Append("] ").Append(what);
                if (ex != null) sb.Append(Environment.NewLine).Append(ex);
                sb.Append(Environment.NewLine);
                File.AppendAllText(LogFile, sb.ToString());
            }
        }
        catch { }
    }

    /// <summary>Called before the page is created: decides the graphics mode and marks the start as pending.</summary>
    public static void BeginStart()
    {
        try
        {
            Directory.CreateDirectory(DataSafety.Local);
            if (ForceSafe) { SafeGraphics = true; SafeReason = "started with --safe-graphics"; }
            else if (File.Exists(SafeFlag)) { SafeGraphics = true; SafeReason = File.ReadAllText(SafeFlag).Trim(); }
            else if (File.Exists(PendingFlag))
            {
                // The previous start never got as far as showing the page: try again without the GPU tricks.
                SafeGraphics = true;
                SafeReason = "the last start didn't finish loading (" + File.ReadAllText(PendingFlag).Trim() + ")";
                Log("Previous start never reached the page; using safe graphics.");
            }
            File.WriteAllText(PendingFlag, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
        }
        catch { }
        Log($"Start {typeof(StartupGuard).Assembly.GetName().Version}, {Environment.OSVersion}, safe graphics: {(SafeGraphics ? "on (" + SafeReason + ")" : "off")}");
    }

    /// <summary>The page is up. A safe start that worked stays safe, so it doesn't go black again next time.</summary>
    public static void Reached()
    {
        try
        {
            if (File.Exists(PendingFlag)) File.Delete(PendingFlag);
            if (SafeGraphics && !ForceSafe && !File.Exists(SafeFlag)) File.WriteAllText(SafeFlag, SafeReason);
        }
        catch { }
    }

    /// <summary>Settings → UPDATES: use the normal (GPU) drawing again from the next start, or switch safe mode on.</summary>
    public static void SetSafe(bool on)
    {
        try
        {
            if (on) File.WriteAllText(SafeFlag, "switched on in Settings");
            else { if (File.Exists(SafeFlag)) File.Delete(SafeFlag); if (File.Exists(PendingFlag)) File.Delete(PendingFlag); }
        }
        catch { }
    }

    /// <summary>The WebView2 switches for this start. <paramref name="gpu"/> is Settings, Memory, Graphics: "saving"
    /// keeps the graphics process small, "fast" lets it hold more for smoother drawing, "auto" sits between.</summary>
    public static string BrowserArgs(bool dgpu, string gpu = "auto")
    {
        // Things a page of ours has no use for. Version 3 let the graphics process keep up to 1 GB of pictures and
        // four drawing threads, which is most of why it used 2 GB; the sky is drawn by the graphics card itself and
        // needs little of that.
        int gpuMb = gpu switch { "saving" => 192, "fast" => 768, _ => 384 };
        int threads = gpu == "fast" ? 4 : 2;
        string lean = " --disable-sync --disable-component-update --disable-default-apps --no-pings"
            + $" --disk-cache-size=67108864 --force-gpu-mem-available-mb={gpuMb} --num-raster-threads={threads}";
        string common = "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling" + lean;
        if (SafeGraphics) return common + " --disable-gpu --disable-gpu-compositing";
        var args = common + " --enable-gpu-rasterization --ignore-gpu-blocklist";
        // Version 3 could take the frame limit off here (perf.uncapped). That drew thousands of pictures a second that no
        // screen shows, web pages included, on several processor cores: the setting is no longer read.
        if (dgpu) args += " --force_high_performance_gpu";
        return args;
    }
}
