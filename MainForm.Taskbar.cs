using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;

namespace Skyvaint;

// NEXUS inside skyvaint: the windows that are really open, what is on your NEXUS bars, and how the PC stands (network, sound,
// battery), for the bars the page draws on the main menu (wwwroot/app/js/taskbar.js). Only looked at while the page asks.
//   taskbar {op watch, on}                 => taskbar {windows, bars, net, wifi, level, muted, battery, charging}
//   taskbar {op focus|min|close, h}        one of those windows, by the number it was sent with
//   taskbar {op open, id, bar}             something on a NEXUS bar
//   taskbar {op win, what}                 a part of Windows: start, search, quick, news, tray, tasks, desktop, settings
public sealed partial class MainForm
{
    System.Windows.Forms.Timer? tbTimer;
    string tbSent = "";
    bool tbBusy;
    readonly Dictionary<uint, (string name, string path)> tbProcs = [];

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll", EntryPoint = "GetWindow")] static extern IntPtr TbGetWindow(IntPtr h, uint what);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int TbGetLong(IntPtr h, int i);
    [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint TbPid(IntPtr h, out uint pid);
    [DllImport("user32.dll", EntryPoint = "PostMessageW")] static extern bool TbPost(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder s, ref int size);

    bool OnTaskbarMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "taskbar") return false;
        switch (m["op"]?.ToString())
        {
            case "watch":
                if (m["on"] is JsonValue v && v.TryGetValue<bool>(out var on) && on)
                {
                    tbTimer ??= TbMakeTimer();
                    tbSent = "";
                    tbTimer.Start();
                    TbRead();
                }
                else tbTimer?.Stop();
                break;
            case "focus" when TbHandle(m) is var h && h != IntPtr.Zero:
                if (IsIconic(h)) ShowWindow(h, 9);
                SetForegroundWindow(h);
                break;
            case "min" when TbHandle(m) is var h && h != IntPtr.Zero: ShowWindow(h, 6); break;
            case "close" when TbHandle(m) is var h && h != IntPtr.Zero: TbPost(h, 0x10, IntPtr.Zero, IntPtr.Zero); break; // WM_CLOSE: it may still ask to save
            case "open":
                OpenNexusItem(m["id"]?.ToString() ?? "", m["bar"]?.ToString() ?? "main");
                break;
            case "win": TbWindows(m["what"]?.ToString() ?? ""); break;
        }
        return true;
    }

    System.Windows.Forms.Timer TbMakeTimer() { var t = new System.Windows.Forms.Timer { Interval = 1200 }; t.Tick += (_, _) => TbRead(); return t; }

    // Only a window from the list: any other number is ignored.
    static IntPtr TbHandle(JsonObject m) => long.TryParse(m["h"]?.ToString(), out var n) && new IntPtr(n) is var h && IsWindow(h) && TbShown(h) ? h : IntPtr.Zero;

    /// <summary>What Windows itself would put on its taskbar.</summary>
    static bool TbShown(IntPtr h)
    {
        if (!IsWindowVisible(h)) return false;
        int ex = TbGetLong(h, -20);
        if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return false;                         // a tool window
        if (TbGetWindow(h, 4) != IntPtr.Zero && (ex & 0x40000) == 0) return false;         // belongs to another window
        return !(DwmGetWindowAttribute(h, 14, out int cloaked, 4) == 0 && cloaked != 0);  // on another desktop, or asleep
    }

    void TbRead()
    {
        if (tbBusy || quitting) return;
        if (!Visible || mode != "home" || !pageReady) return;
        tbBusy = true;
        var bars = TbBars();
        _ = Task.Run(() =>
        {
            var o = new JsonObject { ["type"] = "taskbar", ["windows"] = TbList(), ["bars"] = bars };
            try { var (level, muted) = PcAudio.Master(); o["level"] = Math.Round(level, 2); o["muted"] = muted; } catch { }
            try
            {
                var p = SystemInformation.PowerStatus;
                if (p.BatteryChargeStatus != BatteryChargeStatus.NoSystemBattery && p.BatteryLifePercent <= 1) { o["battery"] = Math.Round(p.BatteryLifePercent * 100); o["charging"] = p.PowerLineStatus == PowerLineStatus.Online; }
            }
            catch { }
            try
            {
                var up = System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == System.Net.NetworkInformation.OperationalStatus.Up && n.GetIPProperties().GatewayAddresses.Any(g => !g.Address.Equals(System.Net.IPAddress.Any))).ToList();
                o["net"] = up.Count > 0; o["wifi"] = up.Count > 0 && up[0].NetworkInterfaceType == System.Net.NetworkInformation.NetworkInterfaceType.Wireless80211;
            }
            catch { }
            return o;
        }).ContinueWith(t =>
        {
            try
            {
                BeginInvoke(() =>
                {
                    tbBusy = false;
                    if (t.Status != TaskStatus.RanToCompletion) return;
                    var s = t.Result.ToJsonString();
                    if (s == tbSent) return;
                    tbSent = s;
                    Send(t.Result);
                });
            }
            catch (InvalidOperationException) { } // the window is closing
        });
    }

    JsonArray TbBars()
    {
        var l = new JsonArray();
        foreach (var (id, bar) in Bars())
        {
            var items = new JsonArray();
            foreach (var i in ItemsOf(bar))
            {
                var kind = i["kind"]?.ToString();
                if (kind == "home") continue; // you are in it
                var icon = i["icon"]?.ToString() ?? "";
                if (icon == "" && kind == "app") icon = AutoIcon(i["target"]?.ToString() ?? "");
                items.Add(new JsonObject { ["id"] = i["id"]?.DeepClone(), ["name"] = i["name"]?.DeepClone(), ["icon"] = icon, ["process"] = i["process"]?.DeepClone(), ["running"] = kind == "game" && running.Contains(i["gameId"]?.ToString() ?? "") });
            }
            l.Add(new JsonObject { ["id"] = id, ["name"] = bar["name"]?.DeepClone(), ["on"] = BarOn(bar), ["items"] = items });
        }
        return l;
    }

    JsonArray TbList()
    {
        var l = new JsonArray(); var seen = new HashSet<uint>(); var text = new StringBuilder(300);
        EnumWindows((h, _) =>
        {
            if (l.Count >= 40 || !TbShown(h)) return true;
            TbPid(h, out uint pid);
            if (pid == Environment.ProcessId || pid == 0) return true;
            text.Clear(); GetWindowText(h, text, 300);
            if (text.Length == 0) return true;
            seen.Add(pid);
            if (!tbProcs.TryGetValue(pid, out var p)) tbProcs[pid] = p = TbProc(pid);
            if (p.name is "TextInputHost" or "ShellExperienceHost" or "SearchHost" or "StartMenuExperienceHost" || (p.name == "explorer" && text.ToString() == "Program Manager")) return true;
            l.Add(new JsonObject { ["h"] = h.ToInt64().ToString(), ["title"] = text.ToString(), ["process"] = p.name, ["icon"] = p.path == "" ? "" : AutoIcon(p.path), ["min"] = IsIconic(h) });
            return true;
        }, IntPtr.Zero);
        foreach (var gone in tbProcs.Keys.Where(k => !seen.Contains(k)).ToList()) tbProcs.Remove(gone);
        return l;
    }

    static (string, string) TbProc(uint pid)
    {
        var h = OpenProcess(0x1000, false, pid); // only its name may be asked for
        if (h == IntPtr.Zero) return ("", "");
        try { var s = new StringBuilder(1024); int n = 1024; return QueryFullProcessImageName(h, 0, s, ref n) ? (Path.GetFileNameWithoutExtension(s.ToString()), s.ToString()) : ("", ""); }
        finally { CloseHandle(h); }
    }

    /// <summary>The parts of Windows a program can only open with their own keys.</summary>
    static void TbWindows(string what)
    {
        if (what == "phone") // Windows' own link to your phone: calls, messages, notifications
        {
            try { Process.Start(new ProcessStartInfo("ms-phone:") { UseShellExecute = true })?.Dispose(); } catch (Exception ex) { StartupGuard.Log("Phone Link: " + ex.Message); }
            return;
        }
        byte? key = what switch { "start" => 0, "search" => (byte)'S', "quick" => (byte)'A', "news" => (byte)'N', "tray" => (byte)'B', "tasks" => 0x09, "desktop" => (byte)'D', "settings" => (byte)'I', _ => null };
        if (key is not { } k) return;
        keybd_event(0x5B, 0, 0, UIntPtr.Zero);
        if (k != 0) { keybd_event(k, 0, 0, UIntPtr.Zero); keybd_event(k, 0, 2, UIntPtr.Zero); }
        keybd_event(0x5B, 0, 2, UIntPtr.Zero);
    }
}
