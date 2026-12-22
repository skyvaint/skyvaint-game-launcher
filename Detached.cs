using System.Diagnostics;

namespace Skyvaint;

/// <summary>
/// Starts games, apps, stores and links, through Windows itself.
///
/// This used to start them with Explorer as their parent (and links through rundll32), so that Task Manager wouldn't
/// file them under the launcher. A link handed to rundll32 counts as started even when nothing opens, and games
/// stopped launching, so it is a plain start again. Don't bring that back without launching real Steam, Epic and
/// Roblox games from the installed launcher.
/// </summary>
static class Detached
{
    /// <summary>Web addresses go into skyvaint's own Browser. Set by the window once it is there; false when it can't.</summary>
    public static Func<string, bool>? Inside;

    /// <summary>For "Open in my other browser": a web address that really is meant for another one.</summary>
    public static void Other(string url)
    {
        try { if (WebDefault.Outside(url)) return; } catch (Exception ex) { StartupGuard.Log("Opening a page outside", ex); }
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })?.Dispose();
    }

    public static bool Start(ProcessStartInfo psi)
    {
        // Every web address stays in skyvaint; steam://, roblox: and the like start their own programs.
        if (psi.UseShellExecute && (psi.FileName.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || psi.FileName.StartsWith("http://", StringComparison.OrdinalIgnoreCase)))
        {
            try { if (Inside?.Invoke(psi.FileName) == true || WebDefault.Outside(psi.FileName)) return true; } catch (Exception ex) { StartupGuard.Log("Opening a page outside", ex); }
        }
        Process.Start(psi)?.Dispose();
        return true;
    }
}
