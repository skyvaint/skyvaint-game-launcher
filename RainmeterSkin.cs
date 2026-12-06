using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace Skyvaint;

/// <summary>Live numbers and hooks shared by every Rainmeter skin running inside the launcher.</summary>
static class RmShared
{
    /// <summary>The song playing on the PC (fed by the launcher every second while a skin is on).</summary>
    public static JsonObject? Track;
    public static string? ArtFile;
    /// <summary>prev / toggle / next for the media player.</summary>
    public static Action<string>? Media;
    /// <summary>Opens Settings → WIDGETS.</summary>
    public static Action? OpenSettings;
    public static readonly HttpClient Web = MakeWeb();
    static HttpClient MakeWeb()
    {
        var h = new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(20) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Rainmeter WebParser");
        return h;
    }

    // ---------- system numbers, read at most every 400 ms however many skins ask ----------

    [StructLayout(LayoutKind.Sequential)] struct FILETIME { public uint Low, High; public ulong Value => ((ulong)High << 32) | Low; }
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out FILETIME idle, out FILETIME kernel, out FILETIME user);
    [StructLayout(LayoutKind.Sequential)]
    struct MEMORYSTATUSEX { public uint Length, MemoryLoad; public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual; }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX status);

    static long readAt;
    static ulong lastIdle, lastTotal;
    static long netInPrev, netOutPrev, netAt;
    public static double Cpu { get; private set; }
    public static ulong RamTotal, RamAvail, PageTotal, PageAvail;
    public static double NetIn, NetOut;
    public static long NetInTotal, NetOutTotal;

    public static void Sample()
    {
        long now = Environment.TickCount64;
        if (now - readAt < 400) return;
        readAt = now;
        if (GetSystemTimes(out var idle, out var kernel, out var user))
        {
            ulong total = kernel.Value + user.Value, dT = total - lastTotal, dI = idle.Value - lastIdle;
            if (lastTotal != 0 && dT > 0) Cpu = Math.Clamp(100.0 * (dT - dI) / dT, 0, 100);
            lastTotal = total; lastIdle = idle.Value;
        }
        var mem = new MEMORYSTATUSEX { Length = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        if (GlobalMemoryStatusEx(ref mem)) { RamTotal = mem.TotalPhys; RamAvail = mem.AvailPhys; PageTotal = mem.TotalPageFile; PageAvail = mem.AvailPageFile; }
        try
        {
            long inB = 0, outB = 0;
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                var s = n.GetIPStatistics();
                inB += s.BytesReceived; outB += s.BytesSent;
            }
            if (netAt != 0)
            {
                double secs = Math.Max(0.05, (now - netAt) / 1000.0);
                NetIn = Math.Max(0, (inB - netInPrev) / secs);
                NetOut = Math.Max(0, (outB - netOutPrev) / secs);
            }
            netInPrev = inB; netOutPrev = outB; netAt = now;
            NetInTotal = inB; NetOutTotal = outB;
        }
        catch { }
    }
}

/// <summary>
/// A Rainmeter skin (.ini) run by the launcher itself: no Rainmeter needed, and its plugins (DLLs) are never loaded.
/// Reads @Include files, [Variables], MeterStyle, #variables# and [section variables], and draws String, Image,
/// Bar, Histogram, Line, Roundline, Rotator, Bitmap, Button and Shape meters. Measures: Time, CPU, Memory,
/// PhysicalMemory, SwapMemory, FreeDiskSpace, Uptime, Calc, String, Loop, NetIn/NetOut/NetTotal, Registry, and the
/// common plugins (NowPlaying, WebNowPlaying, Spotify, WebParser, UsageMonitor, SysInfo, PowerPlugin,
/// Win7AudioPlugin, QuotePlugin, Process, ActionTimer) done natively. Bangs: !SetVariable, !SetOption, show/hide/
/// toggle meters and groups, measure enable/disable, !Update*, !Redraw, !Refresh, !CommandMeasure, !WriteKeyValue
/// (only inside the skin's own folder), !SetClip, !Execute and running programs and links. What it can't do (Lua
/// scripts, other plugins) is listed in <see cref="Unsupported"/> and simply does nothing.
/// </summary>
sealed class RainmeterSkin : IDisposable
{
    public readonly string IniPath, IniDir, ConfigRoot, SkinsRoot, Config;
    readonly Dictionary<string, Dictionary<string, string>> sec = new(StringComparer.OrdinalIgnoreCase);
    readonly List<string> order = [];
    readonly Dictionary<string, string> vars = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, Dictionary<string, string>> setOpts = new(StringComparer.OrdinalIgnoreCase);
    readonly IReadOnlyDictionary<string, string>? userVars;
    public readonly List<(string name, string value, string file)> VariableList = [];
    public readonly List<Measure> Measures = [];
    public readonly List<Meter> Meters = [];
    readonly Dictionary<string, Measure> measureBy = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, Meter> meterBy = new(StringComparer.OrdinalIgnoreCase);
    public readonly SortedSet<string> Unsupported = new(StringComparer.OrdinalIgnoreCase);
    readonly PrivateFontCollection fonts = new();
    readonly Dictionary<string, Bitmap?> images = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, Font> fontCache = [];
    public int UpdateMs { get; private set; } = 1000;
    public bool NeedsRedraw = true, NeedsReload;
    public Size Size { get; private set; } = new(10, 10);
    int updates;
    bool started, disposed;
    /// <summary>Called (on any thread) when something finished in the background, e.g. a web page arrived.</summary>
    public Action? Wake;

    public RainmeterSkin(string iniPath, IReadOnlyDictionary<string, string>? userVars = null)
    {
        IniPath = Path.GetFullPath(iniPath);
        IniDir = Path.GetDirectoryName(IniPath)!;
        this.userVars = userVars;
        // The config root is the folder right under "Skins" (it holds @Resources); a loose .ini is its own root.
        string root = IniDir;
        for (var d = new DirectoryInfo(IniDir); d != null; d = d.Parent)
        {
            if (d.Parent != null && d.Parent.Name.Equals("Skins", StringComparison.OrdinalIgnoreCase)) { root = d.FullName; break; }
            if (Directory.Exists(Path.Combine(d.FullName, "@Resources"))) { root = d.FullName; }
            if (d.Parent == null) break;
        }
        ConfigRoot = root;
        SkinsRoot = Path.GetDirectoryName(ConfigRoot) ?? ConfigRoot;
        Config = Path.GetRelativePath(SkinsRoot, IniDir);
        Load();
    }

    // ================================================================ loading

    void Load()
    {
        var screen = Screen.PrimaryScreen ?? Screen.AllScreens[0];
        void Set(string k, string v) => vars[k] = v;
        Set("CURRENTPATH", IniDir + "\\");
        Set("CURRENTFILE", Path.GetFileName(IniPath));
        Set("CURRENTCONFIG", Config);
        Set("ROOTCONFIG", Path.GetFileName(ConfigRoot));
        Set("ROOTCONFIGPATH", ConfigRoot + "\\");
        Set("@", Path.Combine(ConfigRoot, "@Resources") + "\\");
        Set("SKINSPATH", SkinsRoot + "\\");
        Set("SETTINGSPATH", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Rainmeter") + "\\");
        Set("PROGRAMPATH", "");
        Set("ADDONSPATH", "");
        Set("PLUGINSPATH", "");
        Set("CRLF", "\r\n");
        Set("SCREENAREAX", screen.Bounds.X.ToString(CultureInfo.InvariantCulture));
        Set("SCREENAREAY", screen.Bounds.Y.ToString(CultureInfo.InvariantCulture));
        Set("SCREENAREAWIDTH", screen.Bounds.Width.ToString(CultureInfo.InvariantCulture));
        Set("SCREENAREAHEIGHT", screen.Bounds.Height.ToString(CultureInfo.InvariantCulture));
        Set("WORKAREAX", screen.WorkingArea.X.ToString(CultureInfo.InvariantCulture));
        Set("WORKAREAY", screen.WorkingArea.Y.ToString(CultureInfo.InvariantCulture));
        Set("WORKAREAWIDTH", screen.WorkingArea.Width.ToString(CultureInfo.InvariantCulture));
        Set("WORKAREAHEIGHT", screen.WorkingArea.Height.ToString(CultureInfo.InvariantCulture));
        foreach (var k in new[] { "SCREENAREAX", "SCREENAREAY", "SCREENAREAWIDTH", "SCREENAREAHEIGHT", "WORKAREAX", "WORKAREAY", "WORKAREAWIDTH", "WORKAREAHEIGHT" }) Set("P" + k, vars[k]);
        Set("CURRENTCONFIGX", "0"); Set("CURRENTCONFIGY", "0"); Set("CURRENTCONFIGWIDTH", "0"); Set("CURRENTCONFIGHEIGHT", "0");

        ParseFile(IniPath, 0, null);
        // Your own values from the launcher win over the skin's.
        if (userVars != null) foreach (var (k, v) in userVars) vars[k] = v;

        // Fonts the skin brings along.
        try
        {
            var fontDir = Path.Combine(ConfigRoot, "@Resources", "Fonts");
            if (Directory.Exists(fontDir))
                foreach (var f in Directory.EnumerateFiles(fontDir, "*.*", SearchOption.AllDirectories).Where(f => f.EndsWith(".ttf", StringComparison.OrdinalIgnoreCase) || f.EndsWith(".otf", StringComparison.OrdinalIgnoreCase)).Take(40))
                    try { fonts.AddFontFile(f); } catch { }
        }
        catch { }

        foreach (var name in order)
        {
            if (name.Equals("Rainmeter", StringComparison.OrdinalIgnoreCase) || name.Equals("Variables", StringComparison.OrdinalIgnoreCase) || name.Equals("Metadata", StringComparison.OrdinalIgnoreCase)) continue;
            var s = sec[name];
            if (s.TryGetValue("Measure", out var mt)) { var m = new Measure(name, ResolveVars(mt).Trim()); Measures.Add(m); measureBy[name] = m; }
            else if (s.TryGetValue("Meter", out var t) || Raw(name, "Meter") is string)
            {
                var type = ResolveVars(t ?? Raw(name, "Meter") ?? "").Trim();
                var m = new Meter(name, type);
                Meters.Add(m);
                meterBy[name] = m;
            }
        }
        foreach (var m in Measures) InitMeasure(m);
        foreach (var m in Meters) InitMeter(m);
        double up = N("Rainmeter", "Update", 1000);
        UpdateMs = up < 0 ? -1 : (int)Math.Clamp(up, 16, 600_000);
    }

    static string ReadText(string path)
    {
        var bytes = File.ReadAllBytes(path);
        if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE) return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
        if (bytes.Length >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
        if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF) return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        try { return new UTF8Encoding(false, true).GetString(bytes); } catch { return Encoding.Latin1.GetString(bytes); }
    }

    void ParseFile(string path, int depth, string? startSection)
    {
        if (depth > 10 || !File.Exists(path)) return;
        string text;
        try { text = ReadText(path); } catch { return; }
        string? cur = startSection;
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line[0] == ';') continue;
            if (line[0] == '[' && line.EndsWith(']'))
            {
                cur = line[1..^1].Trim();
                if (!sec.ContainsKey(cur)) { sec[cur] = new(StringComparer.OrdinalIgnoreCase); order.Add(cur); }
                continue;
            }
            int eq = line.IndexOf('=');
            if (eq <= 0 || cur == null) continue;
            var key = line[..eq].Trim();
            var val = line[(eq + 1)..].Trim();
            if (val.Length >= 2 && val[0] == '"' && val[^1] == '"') val = val[1..^1];
            if (key.StartsWith("@Include", StringComparison.OrdinalIgnoreCase))
            {
                var inc = ResolveVars(val);
                if (!Path.IsPathRooted(inc)) inc = Path.Combine(IniDir, inc);
                try { ParseFile(Path.GetFullPath(inc), depth + 1, cur); } catch { }
                continue;
            }
            sec[cur][key] = val;
            if (cur.Equals("Variables", StringComparison.OrdinalIgnoreCase))
            {
                vars[key] = val;
                int at = VariableList.FindIndex(v => v.name.Equals(key, StringComparison.OrdinalIgnoreCase));
                if (at >= 0) VariableList[at] = (key, val, path); else VariableList.Add((key, val, path));
            }
        }
    }

    /// <summary>[Metadata] Name, Author, Version, Information and License.</summary>
    public Dictionary<string, string> Metadata => sec.TryGetValue("Metadata", out var m) ? new(m, StringComparer.OrdinalIgnoreCase) : new(StringComparer.OrdinalIgnoreCase);

    // ================================================================ options and variables

    string? Raw(string section, string key)
    {
        if (setOpts.TryGetValue(section, out var o) && o.TryGetValue(key, out var v)) return v;
        if (sec.TryGetValue(section, out var s))
        {
            if (s.TryGetValue(key, out v)) return v;
            if (!key.Equals("MeterStyle", StringComparison.OrdinalIgnoreCase) && Raw(section, "MeterStyle") is { Length: > 0 } styles)
            {
                var list = ResolveVars(styles).Split('|');
                for (int i = list.Length - 1; i >= 0; i--)
                    if (sec.TryGetValue(list[i].Trim(), out var st) && st.TryGetValue(key, out v)) return v;
            }
        }
        return null;
    }

    bool Dynamic(string section) => Raw(section, "DynamicVariables") is string d && d.Trim() == "1";

    public string Opt(string section, string key, string def = "")
    {
        var raw = Raw(section, key);
        if (raw == null) return def;
        var v = ResolveVars(raw);
        if (v.IndexOf('[') >= 0 && Dynamic(section)) v = ResolveSection(v);
        return v;
    }
    bool Has(string section, string key) => Raw(section, key) != null;
    double N(string section, string key, double def) => RmMath.Num(Opt(section, key), def, Lookup);
    Color C(string section, string key, Color def) => ParseColor(Opt(section, key), def);

    static readonly Regex EscRx = new(@"#\*([^#\s\*]+)\*#"), VarRx = new(@"#([^#\s\[\]\(\),;""'|]+)#");
    public string ResolveVars(string s)
    {
        if (s.IndexOf('#') < 0) return s;
        bool esc = s.Contains("#*");
        if (esc) s = EscRx.Replace(s, m => "\u0001" + m.Groups[1].Value + "\u0002");
        for (int pass = 0; pass < 8 && s.IndexOf('#') >= 0; pass++)
        {
            var n = VarRx.Replace(s, m => vars.TryGetValue(m.Groups[1].Value, out var v) ? v : m.Value);
            if (n == s) break;
            s = n;
        }
        return esc ? s.Replace('\u0001', '#').Replace('\u0002', '#') : s;
    }

    static readonly Regex SecRx = new(@"\[([#&\\]?)([^\[\]\r\n""!][^\[\]\r\n""]*?)\]");
    public string ResolveSection(string s)
    {
        for (int pass = 0; pass < 6 && s.IndexOf('[') >= 0; pass++)
        {
            var n = SecRx.Replace(s, m => SectionValue(m.Groups[1].Value, m.Groups[2].Value) ?? m.Value);
            if (n == s) break;
            s = n;
        }
        return s;
    }

    string? SectionValue(string prefix, string body)
    {
        if (prefix == "#") return vars.TryGetValue(body, out var v) ? ResolveVars(v) : null;
        if (prefix == "\\")
        {
            try { int code = body.StartsWith("x", StringComparison.OrdinalIgnoreCase) ? Convert.ToInt32(body[1..], 16) : int.Parse(body, CultureInfo.InvariantCulture); return char.ConvertFromUtf32(code); } catch { return null; }
        }
        string name = body, param = "";
        bool hasParam = false;
        int colon = body.IndexOf(':');
        if (colon > 0) { name = body[..colon].Trim(); param = body[(colon + 1)..].Trim(); hasParam = true; }
        if (measureBy.TryGetValue(name, out var ms)) return SectionString(ms, hasParam ? param : null);
        if (hasParam && meterBy.TryGetValue(name, out var mt))
        {
            float x = mt.AnchorX, y = mt.AnchorY;
            double r = param.ToUpperInvariant() switch { "X" => x, "Y" => y, "W" => mt.W, "H" => mt.H, "XW" => x + mt.W, "YH" => y + mt.H, _ => double.NaN };
            return double.IsNaN(r) ? null : Num(r);
        }
        return null;
    }

    static string Num(double v) => v.ToString("0.#####", CultureInfo.InvariantCulture);

    string SectionString(Measure m, string? param)
    {
        if (param == null) return Sub(m, m.Str ?? Num(m.Value));
        if (param.Length == 0) return Num(m.Value);
        double v = m.Value;
        int dec = -1;
        bool str = false;
        foreach (var p in param.Split(','))
        {
            var t = p.Trim();
            if (t == "%") v = m.Percent * 100;
            else if (t.StartsWith('/') && double.TryParse(t[1..], NumberStyles.Float, CultureInfo.InvariantCulture, out var d) && d != 0) v /= d;
            else if (int.TryParse(t, out var n)) dec = Math.Clamp(n, 0, 12);
            else if (t.Equals("EscapeRegExp", StringComparison.OrdinalIgnoreCase) || t.Equals("EncodeUrl", StringComparison.OrdinalIgnoreCase)) str = true;
            else if (t.Equals("MaxValue", StringComparison.OrdinalIgnoreCase)) v = m.Max;
            else if (t.Equals("MinValue", StringComparison.OrdinalIgnoreCase)) v = m.Min;
        }
        if (str)
        {
            var s = Sub(m, m.Str ?? Num(m.Value));
            return param.Contains("EncodeUrl", StringComparison.OrdinalIgnoreCase) ? Uri.EscapeDataString(s) : Regex.Escape(s);
        }
        return dec >= 0 ? v.ToString("F" + dec, CultureInfo.InvariantCulture) : Num(v);
    }

    /// <summary>The number a formula sees for a name: a measure's value, Counter, Random.</summary>
    double? Lookup(string name)
    {
        if (measureBy.TryGetValue(name, out var m)) return m.Value;
        if (name.Equals("Counter", StringComparison.OrdinalIgnoreCase)) return updates;
        return null;
    }

    public static Color ParseColor(string s, Color def)
    {
        s = s.Trim();
        if (s.Length == 0) return def;
        try
        {
            if (!s.Contains(','))
            {
                var h = s.TrimStart('#');
                if (h.Length is 6 or 8 && h.All(Uri.IsHexDigit))
                    return Color.FromArgb(h.Length == 8 ? Convert.ToInt32(h[6..8], 16) : 255, Convert.ToInt32(h[0..2], 16), Convert.ToInt32(h[2..4], 16), Convert.ToInt32(h[4..6], 16));
                return def;
            }
            var p = SplitTop(s, ',').Select(x => (int)Math.Clamp(RmMath.Num(x, 0, _ => null), 0, 255)).ToArray();
            if (p.Length < 3) return def;
            return Color.FromArgb(p.Length > 3 ? p[3] : 255, p[0], p[1], p[2]);
        }
        catch { return def; }
    }

    /// <summary>Splits on a separator that isn't inside (brackets) or "quotes".</summary>
    static List<string> SplitTop(string s, char sep)
    {
        var list = new List<string>();
        int depth = 0, start = 0;
        bool q = false;
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (c == '"') q = !q;
            else if (!q && c is '(' or '[') depth++;
            else if (!q && c is ')' or ']') depth = Math.Max(0, depth - 1);
            else if (!q && depth == 0 && c == sep) { list.Add(s[start..i]); start = i + 1; }
        }
        list.Add(s[start..]);
        return list;
    }

    // ================================================================ measures

    public sealed class Measure(string name, string type)
    {
        public readonly string Name = name, Type = type.ToLowerInvariant();
        public string Plugin = "";
        public double Value, Min, Max = 1;
        public string? Str;
        public bool Disabled, Paused;
        public int Divider = 1;
        public string[] Groups = [];
        public double Percent => Max - Min == 0 ? 0 : Math.Clamp((Value - Min) / (Max - Min), 0, 1);
        public double? LastValue;
        public string? LastStr;
        public readonly Queue<double> Avg = new();
        public readonly Dictionary<string, bool> IfState = [];
        // per-kind state
        public double LoopAt = double.NaN, PeakMax;
        public List<string>? Captures;
        public string? WebRaw;
        public bool WebBusy;
        public int WebCountdown;
        public string? WebParent;
        public readonly Dictionary<int, CancellationTokenSource> Timers = [];
    }

    void InitMeasure(Measure m)
    {
        var s = m.Name;
        m.Disabled = N(s, "Disabled", 0) != 0;
        m.Paused = N(s, "Paused", 0) != 0;
        m.Divider = (int)N(s, "UpdateDivider", N("Rainmeter", "DefaultUpdateDivider", 1));
        m.Groups = Opt(s, "Group").Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var type = m.Type;
        if (type == "plugin")
        {
            m.Plugin = Path.GetFileNameWithoutExtension(Opt(s, "Plugin").Trim().Replace('/', '\\').Split('\\').Last()).ToLowerInvariant();
            type = m.Plugin;
        }
        m.Max = type switch
        {
            "cpu" => 100,
            "memory" => RamPage().total,
            "physicalmemory" => RmMem().total,
            "swapmemory" => Math.Max(1, RamPage().total - RmMem().total),
            "loop" => N(s, "EndValue", 100),
            "nowplaying" or "webnowplaying" or "spotifyplugin" or "win7audioplugin" or "powerplugin" => 100,
            "usagemonitor" => 100,
            _ => 1,
        };
        m.Min = type == "loop" ? N(s, "StartValue", 1) : 0;
        if (Has(s, "MaxValue")) m.Max = N(s, "MaxValue", m.Max);
        if (Has(s, "MinValue")) m.Min = N(s, "MinValue", m.Min);
        switch (type)
        {
            case "time": case "cpu": case "memory": case "physicalmemory": case "swapmemory": case "freediskspace": case "uptime":
            case "calc": case "string": case "loop": case "netin": case "netout": case "nettotal": case "registry":
            case "nowplaying": case "webnowplaying": case "spotifyplugin": case "sysinfo": case "powerplugin": case "win7audioplugin":
            case "quoteplugin": case "process": case "actiontimer": case "usagemonitor": case "webparser":
                break;
            case "script": Unsupported.Add("Lua scripts"); break;
            case "":
                break;
            default: Unsupported.Add(m.Type == "plugin" ? "Plugin " + Opt(s, "Plugin") : "Measure " + m.Type); break;
        }
        if (type == "webparser")
        {
            var raw = Raw(s, "URL") ?? "";
            var mm = Regex.Match(raw.Trim(), @"^\[([^\[\]]+)\]$");
            if (mm.Success) m.WebParent = mm.Groups[1].Value;
        }
    }

    static (double total, double avail) RmMem() { RmShared.Sample(); return (RmShared.RamTotal, RmShared.RamAvail); }
    static (double total, double avail) RamPage() { RmShared.Sample(); return (RmShared.PageTotal, RmShared.PageAvail); }

    void UpdateMeasure(Measure m)
    {
        var s = m.Name;
        string type = m.Type == "plugin" ? m.Plugin : m.Type;
        bool invert = N(s, "InvertMeasure", 0) != 0;
        string? str = null;
        double v = 0;
        switch (type)
        {
            case "time":
                {
                    var t = DateTime.Now;
                    var tz = Opt(s, "TimeZone").Trim();
                    if (tz.Length > 0 && !tz.Equals("local", StringComparison.OrdinalIgnoreCase) && double.TryParse(tz, NumberStyles.Float, CultureInfo.InvariantCulture, out var hours))
                        t = DateTime.UtcNow.AddHours(hours + (N(s, "DaylightSavingTime", 1) != 0 && TimeZoneInfo.Local.IsDaylightSavingTime(DateTime.Now) ? 1 : 0));
                    if (Opt(s, "TimeStamp") is { Length: > 0 } ts && double.TryParse(ts, NumberStyles.Float, CultureInfo.InvariantCulture, out var stamp))
                        t = new DateTime(1601, 1, 1).AddSeconds(stamp);
                    v = Math.Floor((t - new DateTime(1601, 1, 1)).TotalSeconds);
                    var fmt = Opt(s, "Format", "%H:%M:%S");
                    CultureInfo culture = CultureInfo.CurrentCulture;
                    if (Opt(s, "FormatLocale") is { Length: > 0 } loc && !loc.Equals("local", StringComparison.OrdinalIgnoreCase)) try { culture = CultureInfo.GetCultureInfo(loc); } catch { }
                    str = RmMath.Strftime(t, fmt, culture);
                    if (Has(s, "Format") && double.TryParse(str.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var asNum)) v = asNum;
                    break;
                }
            case "cpu": RmShared.Sample(); v = RmShared.Cpu; break;
            case "usagemonitor":
                {
                    RmShared.Sample();
                    var cat = (Opt(s, "Alias") + Opt(s, "Category")).ToLowerInvariant();
                    if (cat.Contains("memory") || cat.Contains("ram")) v = (1 - RmShared.RamAvail / (double)Math.Max(1, RmShared.RamTotal)) * 100;
                    else if (cat.Contains("processor") || cat.Contains("cpu") || cat.Length == 0) v = RmShared.Cpu;
                    else { Unsupported.Add("UsageMonitor " + cat); v = 0; }
                    break;
                }
            case "memory": { var (t, a) = RamPage(); v = N(s, "Total", 0) != 0 ? t : invert ? a : t - a; invert = false; break; }
            case "physicalmemory": { var (t, a) = RmMem(); v = N(s, "Total", 0) != 0 ? t : invert ? a : t - a; invert = false; break; }
            case "swapmemory": { var (pt, pa) = RamPage(); var (rt, ra) = RmMem(); double t = Math.Max(0, pt - rt), a = Math.Max(0, pa - ra); v = N(s, "Total", 0) != 0 ? t : invert ? a : t - a; invert = false; break; }
            case "freediskspace":
                {
                    var drive = Opt(s, "Drive", "C:").Trim().TrimEnd('\\');
                    try
                    {
                        var d = new DriveInfo(drive + "\\");
                        if (N(s, "Type", 0) != 0) { str = d.DriveType.ToString(); v = (int)d.DriveType; }
                        else if (!d.IsReady) v = 0;
                        else if (N(s, "Label", 0) != 0) { str = d.VolumeLabel; }
                        else
                        {
                            m.Max = Has(s, "MaxValue") ? m.Max : d.TotalSize;
                            v = N(s, "Total", 0) != 0 ? d.TotalSize : invert ? d.TotalSize - d.AvailableFreeSpace : d.AvailableFreeSpace;
                        }
                    }
                    catch { v = 0; }
                    invert = false;
                    break;
                }
            case "uptime":
                {
                    var up = TimeSpan.FromMilliseconds(Environment.TickCount64);
                    v = Math.Floor(up.TotalSeconds);
                    str = RmMath.Uptime(up, Opt(s, "Format", "%4!i!d %3!i!:%2!02i!"), N(s, "AddDaysToHours", 0) != 0);
                    break;
                }
            case "calc":
                {
                    var f = Opt(s, "Formula", "0");
                    if (f.Contains("Random", StringComparison.OrdinalIgnoreCase))
                    {
                        double lo = N(s, "LowBound", 0), hi = N(s, "HighBound", 100);
                        double r = Math.Floor(lo + Random.Shared.NextDouble() * (hi - lo + 1));
                        v = RmMath.Eval(f, n => n.Equals("Random", StringComparison.OrdinalIgnoreCase) ? r : Lookup(n));
                    }
                    else v = RmMath.Eval(f, Lookup);
                    break;
                }
            case "string":
                str = Opt(s, "String");
                double.TryParse(str.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out v);
                break;
            case "loop":
                {
                    double start = N(s, "StartValue", 1), end = N(s, "EndValue", 100), inc = N(s, "Increment", 1);
                    if (double.IsNaN(m.LoopAt)) m.LoopAt = start;
                    else
                    {
                        m.LoopAt += inc;
                        bool past = inc >= 0 ? m.LoopAt > end : m.LoopAt < end;
                        if (past)
                        {
                            int count = (int)N(s, "LoopCount", 0);
                            m.PeakMax++;
                            m.LoopAt = count > 0 && m.PeakMax >= count ? end : start;
                        }
                    }
                    v = m.LoopAt;
                    break;
                }
            case "netin": case "netout": case "nettotal":
                {
                    RmShared.Sample();
                    bool cum = N(s, "Cumulative", 0) != 0;
                    v = type == "netin" ? (cum ? RmShared.NetInTotal : RmShared.NetIn) : type == "netout" ? (cum ? RmShared.NetOutTotal : RmShared.NetOut) : (cum ? RmShared.NetInTotal + RmShared.NetOutTotal : RmShared.NetIn + RmShared.NetOut);
                    if (!Has(s, "MaxValue")) { m.PeakMax = Math.Max(m.PeakMax, v); m.Max = Math.Max(1, m.PeakMax); }
                    break;
                }
            case "registry":
                {
                    var hk = Opt(s, "RegHKey", "HKEY_CURRENT_USER").Trim();
                    try
                    {
                        var val = Registry.GetValue(hk + "\\" + Opt(s, "RegKey"), Opt(s, "RegValue"), null);
                        if (val is int i) v = i; else if (val is long l) v = l; else if (val != null) { str = val.ToString(); double.TryParse(str, NumberStyles.Float, CultureInfo.InvariantCulture, out v); }
                    }
                    catch { }
                    break;
                }
            case "nowplaying": case "webnowplaying": case "spotifyplugin":
                (v, str) = NowPlaying(s, type);
                break;
            case "sysinfo":
                (v, str) = SysInfo(Opt(s, "SysInfoType").Trim().ToUpperInvariant());
                break;
            case "powerplugin":
                {
                    var p = SystemInformation.PowerStatus;
                    switch (Opt(s, "PowerState").Trim().ToUpperInvariant())
                    {
                        case "ACLINE": v = p.PowerLineStatus == PowerLineStatus.Online ? 1 : 0; break;
                        case "STATUS": v = p.BatteryChargeStatus.HasFlag(BatteryChargeStatus.NoSystemBattery) ? 0 : p.BatteryChargeStatus.HasFlag(BatteryChargeStatus.Charging) ? 1 : p.BatteryChargeStatus.HasFlag(BatteryChargeStatus.Critical) ? 2 : p.BatteryChargeStatus.HasFlag(BatteryChargeStatus.Low) ? 3 : 4; break;
                        case "LIFETIME": v = Math.Max(0, p.BatteryLifeRemaining); str = v > 0 ? TimeSpan.FromSeconds(v).ToString(@"h\:mm") : "Unknown"; break;
                        default: v = Math.Round(p.BatteryLifePercent * 100); break;
                    }
                    break;
                }
            case "win7audioplugin":
                try { var (lv, mute) = SystemStats.Volume.Get(); v = mute ? -1 : Math.Round(lv * 100); } catch { v = 0; }
                break;
            case "quoteplugin":
                str = Quote(s);
                break;
            case "process":
                {
                    var name = Path.GetFileNameWithoutExtension(Opt(s, "ProcessName"));
                    try { var list = Process.GetProcessesByName(name); v = list.Length > 0 ? 1 : -1; foreach (var p in list) p.Dispose(); } catch { v = -1; }
                    break;
                }
            case "webparser":
                (v, str) = WebParser(m);
                break;
            default:
                v = 0;
                break;
        }
        if (invert && m.Max != m.Min) v = m.Max - (v - m.Min);
        int avg = (int)N(s, "AverageSize", 0);
        if (avg > 1 && str == null)
        {
            m.Avg.Enqueue(v);
            while (m.Avg.Count > avg) m.Avg.Dequeue();
            v = m.Avg.Average();
        }
        m.Value = v;
        m.Str = str;
    }

    (double, string?) NowPlaying(string s, string kind)
    {
        var t = RmShared.Track;
        bool none = t == null || t["none"] != null || string.IsNullOrEmpty(t["title"]?.ToString());
        double dur = J(t?["duration"]), pos = J(t?["position"]);
        bool playing = t?["playing"]?.GetValue<bool>() == true;
        if (playing && t?["updated"] != null) pos = Math.Min(dur, pos + (DateTimeOffset.Now.ToUnixTimeMilliseconds() - J(t["updated"])) / 1000);
        string what = (kind == "spotifyplugin" ? Opt(s, "Type") : Opt(s, "PlayerType")).Trim().ToUpperInvariant();
        static string Clock(double secs) => secs >= 3600 ? TimeSpan.FromSeconds(secs).ToString(@"h\:mm\:ss") : TimeSpan.FromSeconds(Math.Max(0, secs)).ToString(@"m\:ss");
        switch (what)
        {
            case "TITLE": case "TRACKNAME": return (0, none ? "" : t!["title"]?.ToString());
            case "ARTIST": case "ARTISTNAME": return (0, none ? "" : t!["artist"]?.ToString());
            case "ALBUM": case "ALBUMNAME": return (0, none ? "" : t!["album"]?.ToString());
            case "COVER": case "ALBUMART": return (0, none ? "" : RmShared.ArtFile ?? "");
            case "DURATION": case "LENGTH": return (dur, Clock(dur));
            case "POSITION": return (pos, Clock(pos));
            case "PROGRESS": return (dur > 0 ? pos / dur * 100 : 0, null);
            case "STATE": return (none ? 0 : playing ? 1 : 2, null);
            case "STATUS": return (none ? 0 : 1, null);
            case "VOLUME": try { return (Math.Round(SystemStats.Volume.Get().level * 100), null); } catch { return (0, null); }
            case "PLAYER": return (0, t?["app"]?.ToString() ?? "");
            default: return (0, "");
        }
    }
    static double J(JsonNode? n) { try { return n == null ? 0 : n.GetValue<double>(); } catch { return double.TryParse(n?.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : 0; } }

    static (double, string?) SysInfo(string type)
    {
        try
        {
            switch (type)
            {
                case "COMPUTER_NAME": case "HOST_NAME": return (0, Environment.MachineName);
                case "USER_NAME": return (0, Environment.UserName);
                case "OS_VERSION": return (0, RuntimeInformation.OSDescription);
                case "OS_BITS": return (Environment.Is64BitOperatingSystem ? 64 : 32, null);
                case "DOMAIN_NAME": return (0, Environment.UserDomainName);
                case "NUM_MONITORS": return (Screen.AllScreens.Length, null);
                case "SCREEN_SIZE": { var b = (Screen.PrimaryScreen ?? Screen.AllScreens[0]).Bounds; return (0, $"{b.Width}x{b.Height}"); }
                case "WORK_AREA_WIDTH": return ((Screen.PrimaryScreen ?? Screen.AllScreens[0]).WorkingArea.Width, null);
                case "WORK_AREA_HEIGHT": return ((Screen.PrimaryScreen ?? Screen.AllScreens[0]).WorkingArea.Height, null);
                case "LAN_CONNECTIVITY": case "INTERNET_CONNECTIVITY": return (NetworkInterface.GetIsNetworkAvailable() ? 1 : -1, null);
                case "IP_ADDRESS":
                    foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
                    {
                        if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                        var a = n.GetIPProperties().UnicastAddresses.FirstOrDefault(x => x.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork);
                        if (a != null) return (0, a.Address.ToString());
                    }
                    return (0, "");
            }
        }
        catch { }
        return (0, "");
    }

    string Quote(string s)
    {
        try
        {
            var path = Opt(s, "PathName").Trim().Trim('"');
            if (!Path.IsPathRooted(path)) path = Path.Combine(IniDir, path);
            if (File.Exists(path))
            {
                var sep = Opt(s, "Separator", "\n");
                var lines = ReadText(path).Split(sep == "\n" ? "\n" : sep).Select(l => l.Trim()).Where(l => l.Length > 0).ToArray();
                return lines.Length == 0 ? "" : lines[Random.Shared.Next(lines.Length)];
            }
            if (Directory.Exists(path))
            {
                var filters = Opt(s, "FileFilter", "*.*").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                var opt = N(s, "Subfolders", 0) != 0 ? SearchOption.AllDirectories : SearchOption.TopDirectoryOnly;
                var files = filters.SelectMany(f => Directory.EnumerateFiles(path, f, opt)).Take(5000).ToArray();
                return files.Length == 0 ? "" : files[Random.Shared.Next(files.Length)];
            }
        }
        catch { }
        return "";
    }

    // ---------- WebParser: fetched in the background, captures read on the next update ----------

    (double, string?) WebParser(Measure m)
    {
        var s = m.Name;
        string text;
        if (m.WebParent != null)
        {
            if (!measureBy.TryGetValue(m.WebParent, out var parent) || parent.Captures == null) return (0, "");
            int idx = (int)N(s, "StringIndex", 1);
            text = idx >= 1 && idx <= parent.Captures.Count ? parent.Captures[idx - 1] : "";
            if (Opt(s, "RegExp") is { Length: > 0 } rx)
            {
                var caps = Captures(rx, text);
                int idx2 = (int)N(s, "StringIndex2", 1);
                text = caps != null && idx2 >= 1 && idx2 <= caps.Count ? caps[idx2 - 1] : "";
            }
        }
        else
        {
            if (m.WebCountdown-- <= 0 && !m.WebBusy)
            {
                m.WebCountdown = (int)Math.Max(1, N(s, "UpdateRate", 600));
                Fetch(m, Opt(s, "URL"), Opt(s, "RegExp"));
            }
            if (m.Captures == null) return (0, "");
            int idx = (int)N(s, "StringIndex", 0);
            text = idx >= 1 && idx <= m.Captures.Count ? m.Captures[idx - 1] : "";
        }
        if (N(s, "DecodeCharacterReference", 0) != 0) text = WebUtility.HtmlDecode(text);
        if (N(s, "Download", 0) != 0 && Uri.TryCreate(text.Trim(), UriKind.Absolute, out var u) && u.Scheme is "http" or "https")
        {
            var file = Path.Combine(Path.GetTempPath(), "skyvaint-rm", Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(Encoding.UTF8.GetBytes(u.AbsoluteUri)))[..16] + (Path.GetExtension(u.AbsolutePath) is { Length: > 1 and < 6 } e ? e : ".png"));
            if (!File.Exists(file)) _ = Download(u, file);
            return (0, File.Exists(file) ? file : "");
        }
        double.TryParse(text.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var v);
        return (v, text);
    }

    async Task Download(Uri u, string file)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            var bytes = await RmShared.Web.GetByteArrayAsync(u);
            if (bytes.Length < 15_000_000) await File.WriteAllBytesAsync(file, bytes);
            NeedsRedraw = true;
            Wake?.Invoke();
        }
        catch { }
    }

    void Fetch(Measure m, string url, string regex)
    {
        m.WebBusy = true;
        _ = Task.Run(async () =>
        {
            string raw = "";
            try
            {
                if (url.StartsWith("file://", StringComparison.OrdinalIgnoreCase)) raw = ReadText(new Uri(url).LocalPath);
                else if (Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme is "http" or "https")
                {
                    using var r = await RmShared.Web.GetAsync(u, HttpCompletionOption.ResponseHeadersRead);
                    if ((r.Content.Headers.ContentLength ?? 0) < 4_000_000) raw = await r.Content.ReadAsStringAsync();
                }
                else if (File.Exists(url)) raw = ReadText(url);
            }
            catch { }
            var caps = regex.Length > 0 ? Captures(regex, raw) : [raw];
            m.WebRaw = raw;
            m.Captures = caps ?? [];
            m.WebBusy = false;
            m.WebCountdown = 0;
            pendingFinish.Enqueue(m.Name);
            Wake?.Invoke();
        });
    }
    readonly System.Collections.Concurrent.ConcurrentQueue<string> pendingFinish = new();

    /// <summary>PCRE (what Rainmeter uses) to .NET: the U (ungreedy) flag flips every quantifier.</summary>
    static List<string>? Captures(string pattern, string text)
    {
        try
        {
            bool ungreedy = false;
            pattern = Regex.Replace(pattern, @"^\(\?([a-zA-Z]+)\)", mm =>
            {
                var f = mm.Groups[1].Value;
                ungreedy = f.Contains('U');
                f = f.Replace("U", "");
                return f.Length > 0 ? $"(?{f})" : "";
            });
            if (ungreedy) pattern = Regex.Replace(pattern, @"(?<![\\(])(\*|\+|\?|\{\d+(?:,\d*)?\})(\?)?", mm => mm.Groups[2].Success ? mm.Groups[1].Value : mm.Groups[1].Value + "?");
            var match = new Regex(pattern, RegexOptions.None, TimeSpan.FromSeconds(2)).Match(text);
            if (!match.Success) return null;
            return match.Groups.Cast<Group>().Skip(1).Select(g => g.Value).ToList();
        }
        catch { return null; }
    }

    // ---------- the update ----------

    /// <summary>One Update tick: measures, then their actions, then the meters.</summary>
    public void Update()
    {
        if (disposed) return;
        updates++;
        while (pendingFinish.TryDequeue(out var name))
            if (measureBy.TryGetValue(name, out var pm)) Exec(Opt(pm.Name, "FinishAction"));
        foreach (var m in Measures)
        {
            if (m.Disabled || m.Paused) continue;
            if (m.Divider < 0 ? updates > 1 : m.Divider > 1 && (updates - 1) % m.Divider != 0) continue;
            try
            {
                UpdateMeasure(m);
                Substituted(m);
                MeasureActions(m);
            }
            catch { }
        }
        foreach (var mt in Meters)
        {
            if (mt.Divider < 0 ? updates > 1 : mt.Divider > 1 && (updates - 1) % mt.Divider != 0) continue;
            UpdateMeter(mt);
        }
        Layout();
        if (!started)
        {
            started = true;
            Exec(Opt("Rainmeter", "OnRefreshAction"));
        }
        Exec(Opt("Rainmeter", "OnUpdateAction"));
        NeedsRedraw = true;
    }

    void Substituted(Measure m)
    {
        // Measures read by name in formulas keep their numbers; the text versions are substituted when shown.
        if (m.Str != null && Opt(m.Name, "Substitute").Length > 0) m.Str = Sub(m, m.Str);
    }

    string Sub(Measure m, string text)
    {
        var sub = Opt(m.Name, "Substitute");
        if (sub.Length == 0) return text;
        bool rx = N(m.Name, "RegExpSubstitute", 0) != 0;
        foreach (Match p in Regex.Matches(sub, @"(""[^""]*""|'[^']*')\s*:\s*(""[^""]*""|'[^']*')"))
        {
            string from = p.Groups[1].Value[1..^1], to = p.Groups[2].Value[1..^1];
            if (from.Length == 0 && !rx) { if (text.Length == 0) text = to; continue; }
            try { text = rx ? Regex.Replace(text, from, Regex.Replace(to, @"\\(\d)", "$$$1"), RegexOptions.None, TimeSpan.FromMilliseconds(200)) : text.Replace(from, to); } catch { }
        }
        return text;
    }

    void MeasureActions(Measure m)
    {
        var s = m.Name;
        bool every = N(s, "IfConditionMode", 0) != 0;
        void Edge(string key, bool now, string actTrue, string actFalse)
        {
            m.IfState.TryGetValue(key, out var was);
            bool first = !m.IfState.ContainsKey(key);
            m.IfState[key] = now;
            if (now && (every || !was || first)) Exec(Opt(s, actTrue));
            else if (!now && actFalse.Length > 0 && (every || was || first)) Exec(Opt(s, actFalse));
        }
        if (Has(s, "IfAboveAction")) Edge("above", m.Value > N(s, "IfAboveValue", 0), "IfAboveAction", "");
        if (Has(s, "IfBelowAction")) Edge("below", m.Value < N(s, "IfBelowValue", 0), "IfBelowAction", "");
        if (Has(s, "IfEqualAction")) Edge("equal", m.Value == N(s, "IfEqualValue", 0), "IfEqualAction", "");
        for (int i = 1; i < 50; i++)
        {
            var suffix = i == 1 ? "" : i.ToString(CultureInfo.InvariantCulture);
            if (!Has(s, "IfCondition" + suffix)) { if (i > 1) break; continue; }
            var cond = RmMath.Eval(Opt(s, "IfCondition" + suffix), Lookup) != 0;
            Edge("cond" + i, cond, "IfTrueAction" + suffix, Has(s, "IfFalseAction" + suffix) ? "IfFalseAction" + suffix : "");
        }
        for (int i = 1; i < 50; i++)
        {
            var suffix = i == 1 ? "" : i.ToString(CultureInfo.InvariantCulture);
            if (!Has(s, "IfMatch" + suffix)) { if (i > 1) break; continue; }
            bool ok;
            try { ok = Regex.IsMatch(m.Str ?? Num(m.Value), Opt(s, "IfMatch" + suffix), RegexOptions.None, TimeSpan.FromMilliseconds(200)); } catch { ok = false; }
            Edge("match" + i, ok, "IfMatchAction" + suffix, Has(s, "IfNotMatchAction" + suffix) ? "IfNotMatchAction" + suffix : "");
        }
        Exec(Opt(s, "OnUpdateAction"));
        bool changed = m.LastValue != null && (m.LastValue != m.Value || m.LastStr != m.Str);
        m.LastValue = m.Value;
        m.LastStr = m.Str;
        if (changed) Exec(Opt(s, "OnChangeAction"));
    }

    // ================================================================ meters

    public sealed class Meter(string name, string type)
    {
        public readonly string Name = name, Type = type.ToLowerInvariant();
        public float AnchorX, AnchorY, W, H;
        public RectangleF Box;
        public bool? HiddenBang;
        public bool Hidden;
        public string[] Groups = [];
        public int Divider = 1;
        public readonly List<List<double>> Hist = [];
        public bool Hover, Down;
    }

    void InitMeter(Meter m)
    {
        m.Divider = (int)N(m.Name, "UpdateDivider", N("Rainmeter", "DefaultUpdateDivider", 1));
        m.Groups = Opt(m.Name, "Group").Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        switch (m.Type)
        {
            case "string": case "image": case "bar": case "histogram": case "line": case "roundline": case "rotator": case "bitmap": case "button": case "shape": break;
            default: Unsupported.Add("Meter " + m.Type); break;
        }
    }

    Measure? Bound(string meter, int i)
    {
        var key = i == 0 ? "MeasureName" : "MeasureName" + (i + 1).ToString(CultureInfo.InvariantCulture);
        var n = Opt(meter, key).Trim();
        return n.Length > 0 && measureBy.TryGetValue(n, out var m) ? m : null;
    }

    void UpdateMeter(Meter m)
    {
        if (m.Type is not ("histogram" or "line")) return;
        int lines = m.Type == "line" ? Math.Max(1, (int)N(m.Name, "LineCount", 1)) : 2;
        int keep = Math.Max(2, (int)N(m.Name, "W", 100) + 2);
        while (m.Hist.Count < lines) m.Hist.Add([]);
        for (int i = 0; i < lines; i++)
        {
            var ms = Bound(m.Name, i);
            if (ms == null) continue;
            var h = m.Hist[i];
            h.Add(N(m.Name, "AutoScale", 0) != 0 ? ms.Value : ms.Percent);
            if (h.Count > keep) h.RemoveRange(0, h.Count - keep);
        }
    }

    static readonly Bitmap measureBmp = new(1, 1);
    static readonly Graphics measureG = MakeMeasureG();
    static Graphics MakeMeasureG() { var g = Graphics.FromImage(measureBmp); g.TextRenderingHint = TextRenderingHint.AntiAlias; return g; }

    void Layout()
    {
        float px = 0, py = 0, pw = 0, ph = 0;
        float right = 0, bottom = 0;
        foreach (var m in Meters)
        {
            var s = m.Name;
            m.Hidden = m.HiddenBang ?? N(s, "Hidden", 0) != 0;
            var pad = Padding(s);
            var (aw, ah) = AutoSize(m);
            float w = Has(s, "W") ? (float)N(s, "W", 0) : aw, h = Has(s, "H") ? (float)N(s, "H", 0) : ah;
            if (m.Type == "image" && (Has(s, "W") ^ Has(s, "H")) && aw > 0 && ah > 0 && N(s, "PreserveAspectRatio", 0) != 0)
            {
                if (Has(s, "W")) h = w * ah / aw; else w = h * aw / ah;
            }
            if (m.Type == "string" && Has(s, "W") && !Has(s, "H") && N(s, "ClipString", 0) == 2) h = TextSize(s, MeterText(m), w).Height;
            w += pad.Left + pad.Right; h += pad.Top + pad.Bottom;
            float x = Pos(Opt(s, "X", "0"), px, pw), y = Pos(Opt(s, "Y", "0"), py, ph);
            m.AnchorX = x; m.AnchorY = y; m.W = Math.Max(0, w); m.H = Math.Max(0, h);
            float bx = x, by = y;
            if (m.Type == "string")
            {
                var align = Opt(s, "StringAlign", "Left").ToUpperInvariant();
                if (align.StartsWith("RIGHT")) bx -= m.W; else if (align.StartsWith("CENTER")) bx -= m.W / 2;
                if (align.EndsWith("BOTTOM")) by -= m.H; else if (align.Length > 6 && align.EndsWith("CENTER")) by -= m.H / 2;
            }
            m.Box = new RectangleF(bx, by, m.W, m.H);
            px = x; py = y; pw = m.W; ph = m.H;
            if (!m.Hidden) { right = Math.Max(right, m.Box.Right); bottom = Math.Max(bottom, m.Box.Bottom); }
        }
        var bg = BackgroundImage();
        int mode = (int)N("Rainmeter", "BackgroundMode", bg != null ? 0 : 1);
        if (bg != null && mode is 0 or 3 or 4)
        {
            // Like Rainmeter: the right and bottom background margins are added to the meters, and a skin is never
            // smaller than its background picture.
            var bm = Margins(Opt("Rainmeter", "BackgroundMargins"));
            right = Math.Max(Math.Max(right, bm[0]) + bm[2], bg.Width);
            bottom = Math.Max(Math.Max(bottom, bm[1]) + bm[3], bg.Height);
        }
        if (Has("Rainmeter", "SkinWidth")) right = (float)N("Rainmeter", "SkinWidth", right);
        if (Has("Rainmeter", "SkinHeight")) bottom = (float)N("Rainmeter", "SkinHeight", bottom);
        var size = new Size(Math.Clamp((int)Math.Ceiling(right), 1, 4000), Math.Clamp((int)Math.Ceiling(bottom), 1, 4000));
        if (size != Size) { Size = size; vars["CURRENTCONFIGWIDTH"] = size.Width.ToString(CultureInfo.InvariantCulture); vars["CURRENTCONFIGHEIGHT"] = size.Height.ToString(CultureInfo.InvariantCulture); }
    }

    float Pos(string v, float prev, float prevSize)
    {
        v = v.Trim();
        if (v.Length == 0) return 0;
        char last = v[^1];
        if (last is 'r' or 'R')
        {
            float n = (float)RmMath.Num(v[..^1], 0, Lookup);
            return last == 'r' ? prev + n : prev + prevSize + n;
        }
        return (float)RmMath.Num(v, 0, Lookup);
    }

    (float l, float t, float r, float b) PaddingT(string s) { var p = Padding(s); return (p.Left, p.Top, p.Right, p.Bottom); }
    Padding Padding(string s)
    {
        var p = Opt(s, "Padding");
        if (p.Length == 0) return System.Windows.Forms.Padding.Empty;
        var n = SplitTop(p, ',').Select(x => (int)RmMath.Num(x, 0, Lookup)).ToArray();
        return n.Length >= 4 ? new Padding(n[0], n[1], n[2], n[3]) : System.Windows.Forms.Padding.Empty;
    }

    (float w, float h) AutoSize(Meter m)
    {
        var s = m.Name;
        switch (m.Type)
        {
            case "string":
                {
                    var sz = TextSize(s, MeterText(m), Has(s, "W") ? (float)N(s, "W", 0) : 0);
                    return (sz.Width, sz.Height);
                }
            case "image":
                {
                    var img = ImageFor(m);
                    if (img == null) return (0, 0);
                    var crop = Opt(s, "ImageCrop");
                    if (crop.Length > 0) { var c = SplitTop(crop, ',').Select(x => (float)RmMath.Num(x, 0, Lookup)).ToArray(); if (c.Length >= 4) return (c[2], c[3]); }
                    return (img.Width, img.Height);
                }
            case "button":
                {
                    var img = Img(Opt(s, "ButtonImage"), s);
                    if (img == null) return (0, 0);
                    return img.Width > img.Height ? (img.Width / 3f, img.Height) : (img.Width, img.Height / 3f);
                }
            case "bitmap":
                {
                    var img = Img(Opt(s, "BitmapImage"), s);
                    int frames = Math.Max(1, (int)N(s, "BitmapFrames", 1));
                    if (img == null) return (0, 0);
                    return img.Width > img.Height ? (img.Width / (float)frames, img.Height) : (img.Width, img.Height / (float)frames);
                }
            case "bar":
                {
                    var img = Img(Opt(s, "BarImage"), s);
                    return img != null ? (img.Width, img.Height) : (0, 0);
                }
            case "rotator":
                {
                    var img = Img(Opt(s, "ImageName"), s);
                    return img != null ? (img.Width, img.Height) : (0, 0);
                }
            case "shape":
                {
                    using var shapes = BuildShapes(m);
                    float w = 0, h = 0;
                    foreach (var sh in shapes.List)
                    {
                        var b = sh.Path.GetBounds();
                        w = Math.Max(w, b.Right + sh.StrokeWidth / 2);
                        h = Math.Max(h, b.Bottom + sh.StrokeWidth / 2);
                    }
                    return (w, h);
                }
            default: return (0, 0);
        }
    }

    // ---------- text ----------

    string MeterText(Meter m)
    {
        var s = m.Name;
        bool any = Bound(s, 0) != null;
        var text = Opt(s, "Text", any ? "%1" : "");
        if (text.Contains('%'))
        {
            for (int i = 9; i >= 0; i--)
            {
                var token = "%" + (i + 1).ToString(CultureInfo.InvariantCulture);
                if (text.Contains(token)) text = text.Replace(token, MeasureText(Bound(s, i), s));
            }
        }
        text = Opt(s, "Prefix") + text + Opt(s, "Postfix");
        switch (Opt(s, "StringCase").Trim().ToUpperInvariant())
        {
            case "UPPER": text = text.ToUpper(CultureInfo.CurrentCulture); break;
            case "LOWER": text = text.ToLower(CultureInfo.CurrentCulture); break;
            case "PROPER": text = CultureInfo.CurrentCulture.TextInfo.ToTitleCase(text.ToLower(CultureInfo.CurrentCulture)); break;
        }
        return text;
    }

    string MeasureText(Measure? ms, string meter)
    {
        if (ms == null) return "";
        bool pct = N(meter, "Percentual", 0) != 0;
        if (ms.Str != null && !pct) return ms.Str;
        var autoOpt = Opt(meter, "AutoScale", "0").Trim();
        int auto = autoOpt.Length > 0 && char.IsDigit(autoOpt[0]) ? autoOpt[0] - '0' : 0;
        double scale = N(meter, "Scale", 1);
        double v = pct ? ms.Percent * 100 : ms.Value / (scale == 0 ? 1 : scale);
        int dec = Math.Clamp((int)N(meter, "NumOfDecimals", auto != 0 && !pct ? 1 : 0), 0, 10);
        string suffix = "";
        if (auto != 0 && !pct)
        {
            double b = auto == 2 ? 1000 : 1024;
            string[] u = ["", "k", "M", "G", "T"];
            int k = 0;
            while (Math.Abs(v) >= b && k < 4) { v /= b; k++; }
            suffix = " " + u[k];
        }
        return Sub(ms, v.ToString("F" + dec, CultureInfo.InvariantCulture) + suffix);
    }

    Font FontFor(string s)
    {
        var face = Opt(s, "FontFace", "Arial").Trim();
        float size = (float)Math.Clamp(N(s, "FontSize", 10), 1, 400) * 96f / 72f;
        var style = FontStyle.Regular;
        var st = Opt(s, "StringStyle").ToUpperInvariant();
        if (st.Contains("BOLD") || N(s, "FontWeight", 400) >= 600) style |= FontStyle.Bold;
        if (st.Contains("ITALIC")) style |= FontStyle.Italic;
        var key = $"{face}|{size:0.##}|{(int)style}";
        if (fontCache.TryGetValue(key, out var f)) return f;
        FontFamily? fam = fonts.Families.FirstOrDefault(x => x.Name.Equals(face, StringComparison.OrdinalIgnoreCase));
        if (fam == null) try { fam = new FontFamily(face); } catch { fam = new FontFamily("Arial"); }
        if (!fam.IsStyleAvailable(style)) style = fam.IsStyleAvailable(FontStyle.Regular) ? FontStyle.Regular : FontStyle.Bold;
        f = new Font(fam, size, style, GraphicsUnit.Pixel);
        if (fontCache.Count > 80) { foreach (var x in fontCache.Values) x.Dispose(); fontCache.Clear(); }
        fontCache[key] = f;
        return f;
    }

    StringFormat Format(string s, bool forMeasure)
    {
        var f = new StringFormat(StringFormat.GenericTypographic);
        f.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
        var align = Opt(s, "StringAlign", "Left").ToUpperInvariant();
        f.Alignment = align.StartsWith("RIGHT") ? StringAlignment.Far : align.StartsWith("CENTER") ? StringAlignment.Center : StringAlignment.Near;
        f.LineAlignment = align.EndsWith("BOTTOM") ? StringAlignment.Far : align.Length > 6 && align.EndsWith("CENTER") ? StringAlignment.Center : StringAlignment.Near;
        int clip = (int)N(s, "ClipString", 0);
        if (clip == 2) f.Trimming = StringTrimming.EllipsisCharacter;
        else if (clip == 1 && !forMeasure) { f.Trimming = StringTrimming.EllipsisCharacter; f.FormatFlags |= StringFormatFlags.NoWrap; }
        else f.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.NoClip;
        return f;
    }

    SizeF TextSize(string s, string text, float width)
    {
        if (text.Length == 0) return SizeF.Empty;
        using var fmt = Format(s, true);
        var font = FontFor(s);
        var sz = width > 0 && N(s, "ClipString", 0) == 2 ? measureG.MeasureString(text, font, (int)width, fmt) : measureG.MeasureString(text, font, new PointF(0, 0), fmt);
        return new SizeF((float)Math.Ceiling(sz.Width + 1), (float)Math.Ceiling(sz.Height));
    }

    // ---------- images ----------

    Bitmap? BackgroundImage() => Opt("Rainmeter", "Background") is { Length: > 0 } b ? Img(b, "Rainmeter") : null;

    Bitmap? ImageFor(Meter m)
    {
        var name = Opt(m.Name, "ImageName");
        var ms = Bound(m.Name, 0);
        if (ms != null && (name.Length == 0 || name.Contains("%1"))) name = name.Length == 0 ? ms.Str ?? "" : name.Replace("%1", ms.Str ?? "");
        return Img(name, m.Name);
    }

    Bitmap? Img(string name, string section)
    {
        name = name.Trim().Trim('"');
        if (name.Length == 0) return null;
        var dir = Opt(section, "ImagePath").Trim().Trim('"');
        string path = name;
        if (!Path.IsPathRooted(path)) path = Path.Combine(dir.Length > 0 ? (Path.IsPathRooted(dir) ? dir : Path.Combine(IniDir, dir)) : IniDir, name);
        if (Path.GetExtension(path).Length == 0) path += ".png";
        try { path = Path.GetFullPath(path); } catch { return null; }
        if (images.TryGetValue(path, out var b)) return b;
        Bitmap? img = null;
        try
        {
            if (File.Exists(path) && new FileInfo(path).Length < 30_000_000)
            {
                using var stream = new MemoryStream(File.ReadAllBytes(path));
                using var i = Image.FromStream(stream);
                img = new Bitmap(i);
            }
        }
        catch { }
        if (images.Count > 200) { foreach (var v in images.Values) v?.Dispose(); images.Clear(); }
        // A picture that isn't there yet (a download in progress) is looked for again later.
        if (img != null || !path.Contains("skyvaint-rm")) images[path] = img;
        return img;
    }

    // ================================================================ drawing

    /// <summary>Draws the whole skin at its own size (the caller scales it).</summary>
    public void Draw(Graphics g)
    {
        NeedsRedraw = false;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        DrawBackground(g);
        foreach (var m in Meters)
        {
            if (m.Hidden) continue;
            var state = g.Save();
            try
            {
                var tm = Opt(m.Name, "TransformationMatrix");
                if (tm.Length > 0)
                {
                    var v = tm.Split(';').Select(x => (float)RmMath.Num(x, 0, Lookup)).ToArray();
                    if (v.Length == 6) using (var mx = new Matrix(v[0], v[1], v[2], v[3], v[4], v[5])) g.MultiplyTransform(mx);
                }
                DrawMeterBack(g, m);
                var p = Padding(m.Name);
                var r = new RectangleF(m.Box.X + p.Left, m.Box.Y + p.Top, Math.Max(0, m.Box.Width - p.Left - p.Right), Math.Max(0, m.Box.Height - p.Top - p.Bottom));
                switch (m.Type)
                {
                    case "string": DrawString(g, m, r); break;
                    case "image": DrawImage(g, m, r); break;
                    case "bar": DrawBar(g, m, r); break;
                    case "histogram": DrawHistogram(g, m, r); break;
                    case "line": DrawLine(g, m, r); break;
                    case "roundline": DrawRoundline(g, m, r); break;
                    case "rotator": DrawRotator(g, m, r); break;
                    case "bitmap": DrawBitmap(g, m, r); break;
                    case "button": DrawButton(g, m, r); break;
                    case "shape": DrawShapes(g, m, r); break;
                }
            }
            catch { }
            finally { g.Restore(state); }
        }
    }

    void DrawBackground(Graphics g)
    {
        var bg = BackgroundImage();
        int mode = (int)N("Rainmeter", "BackgroundMode", bg != null ? 0 : 1);
        var all = new Rectangle(0, 0, Size.Width, Size.Height);
        if (mode == 2) Fill(g, all, C("Rainmeter", "SolidColor", Color.FromArgb(255, 128, 128, 128)), Has("Rainmeter", "SolidColor2") ? C("Rainmeter", "SolidColor2", Color.Empty) : null, (float)N("Rainmeter", "GradientAngle", 0));
        else if (bg != null && mode == 0) g.DrawImage(bg, 0, 0, bg.Width, bg.Height);
        else if (bg != null && mode == 3) Nine(g, bg, all, Margins(Opt("Rainmeter", "BackgroundMargins")));
        else if (bg != null && mode == 4) { using var tb = new TextureBrush(bg, WrapMode.Tile); g.FillRectangle(tb, all); }
    }

    int[] Margins(string v)
    {
        var n = v.Length == 0 ? [] : SplitTop(v, ',').Select(x => (int)Math.Max(0, RmMath.Num(x, 0, Lookup))).ToArray();
        return n.Length >= 4 ? n[..4] : [0, 0, 0, 0];
    }

    /// <summary>Scales a picture without stretching its edges (BackgroundMargins / ScaleMargins = left, top, right, bottom).</summary>
    static void Nine(Graphics g, Bitmap img, RectangleF d, int[] m)
    {
        int l = m[0], t = m[1], r = m[2], b = m[3];
        if (l + r == 0 && t + b == 0) { g.DrawImage(img, d); return; }
        l = Math.Min(l, img.Width / 2); r = Math.Min(r, img.Width - l); t = Math.Min(t, img.Height / 2); b = Math.Min(b, img.Height - t);
        float dl = Math.Min(l, d.Width / 2), dr = Math.Min(r, d.Width - dl), dt = Math.Min(t, d.Height / 2), db = Math.Min(b, d.Height - dt);
        float[] sx = [0, l, img.Width - r, img.Width], sy = [0, t, img.Height - b, img.Height];
        float[] dx = [d.X, d.X + dl, d.Right - dr, d.Right], dy = [d.Y, d.Y + dt, d.Bottom - db, d.Bottom];
        var pm = g.PixelOffsetMode;
        g.PixelOffsetMode = PixelOffsetMode.Half;
        using var ia = new ImageAttributes();
        ia.SetWrapMode(WrapMode.TileFlipXY);
        for (int i = 0; i < 3; i++)
            for (int j = 0; j < 3; j++)
            {
                float sw = sx[i + 1] - sx[i], sh = sy[j + 1] - sy[j], dw = dx[i + 1] - dx[i], dh = dy[j + 1] - dy[j];
                if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) continue;
                g.DrawImage(img, Rectangle.Round(new RectangleF(dx[i], dy[j], dw, dh)), sx[i], sy[j], sw, sh, GraphicsUnit.Pixel, ia);
            }
        g.PixelOffsetMode = pm;
    }

    static void Fill(Graphics g, RectangleF r, Color c1, Color? c2, float angle)
    {
        if (r.Width <= 0 || r.Height <= 0) return;
        if (c2 is Color b && b != Color.Empty) { using var br = new LinearGradientBrush(r, c1, b, angle); g.FillRectangle(br, r); }
        else if (c1.A > 0) { using var br = new SolidBrush(c1); g.FillRectangle(br, r); }
    }

    void DrawMeterBack(Graphics g, Meter m)
    {
        if (!Has(m.Name, "SolidColor")) return;
        Fill(g, m.Box, C(m.Name, "SolidColor", Color.Transparent), Has(m.Name, "SolidColor2") ? C(m.Name, "SolidColor2", Color.Empty) : null, (float)N(m.Name, "GradientAngle", 0));
    }

    void DrawString(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var text = MeterText(m);
        if (text.Length == 0) return;
        var font = FontFor(s);
        using var fmt = Format(s, false);
        var color = C(s, "FontColor", Color.Black);
        var angle = (float)N(s, "Angle", 0);
        if (angle != 0)
        {
            g.TranslateTransform(r.X, r.Y);
            g.RotateTransform(angle * 180f / MathF.PI);
            g.TranslateTransform(-r.X, -r.Y);
        }
        var effect = Opt(s, "StringEffect").Trim().ToUpperInvariant();
        if (effect is "SHADOW" or "BORDER")
        {
            using var eb = new SolidBrush(C(s, "FontEffectColor", Color.Black));
            if (effect == "SHADOW") g.DrawString(text, font, eb, new RectangleF(r.X + 1, r.Y + 1, r.Width, r.Height), fmt);
            else foreach (var (dx, dy) in new[] { (-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1) })
                    g.DrawString(text, font, eb, new RectangleF(r.X + dx, r.Y + dy, r.Width, r.Height), fmt);
        }
        using var br = new SolidBrush(color);
        g.DrawString(text, font, br, r, fmt);
    }

    static ImageAttributes? Attrs(int alpha, Color? tint, bool grey)
    {
        if (alpha >= 255 && tint == null && !grey) return null;
        float a = alpha / 255f, tr = 1, tg = 1, tb = 1;
        if (tint is Color t) { tr = t.R / 255f; tg = t.G / 255f; tb = t.B / 255f; a *= t.A / 255f; }
        float[][] m = grey
            ? [[0.299f * tr, 0.299f * tg, 0.299f * tb, 0, 0], [0.587f * tr, 0.587f * tg, 0.587f * tb, 0, 0], [0.114f * tr, 0.114f * tg, 0.114f * tb, 0, 0], [0, 0, 0, a, 0], [0, 0, 0, 0, 1]]
            : [[tr, 0, 0, 0, 0], [0, tg, 0, 0, 0], [0, 0, tb, 0, 0], [0, 0, 0, a, 0], [0, 0, 0, 0, 1]];
        var ia = new ImageAttributes();
        ia.SetColorMatrix(new ColorMatrix(m));
        return ia;
    }

    void DrawImage(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var img = ImageFor(m);
        if (img == null || r.Width <= 0 || r.Height <= 0) return;
        var src = new RectangleF(0, 0, img.Width, img.Height);
        var crop = Opt(s, "ImageCrop");
        if (crop.Length > 0) { var c = SplitTop(crop, ',').Select(x => (float)RmMath.Num(x, 0, Lookup)).ToArray(); if (c.Length >= 4) src = new RectangleF(c[0], c[1], c[2], c[3]); }
        var dst = r;
        int keep = (int)N(s, "PreserveAspectRatio", 0);
        if (keep == 1)
        {
            float k = Math.Min(r.Width / src.Width, r.Height / src.Height);
            dst = new RectangleF(r.X + (r.Width - src.Width * k) / 2, r.Y + (r.Height - src.Height * k) / 2, src.Width * k, src.Height * k);
        }
        else if (keep == 2)
        {
            float k = Math.Max(r.Width / src.Width, r.Height / src.Height);
            float sw = r.Width / k, sh = r.Height / k;
            src = new RectangleF(src.X + (src.Width - sw) / 2, src.Y + (src.Height - sh) / 2, sw, sh);
        }
        using var ia = Attrs((int)N(s, "ImageAlpha", 255), Has(s, "ImageTint") ? C(s, "ImageTint", Color.White) : null, N(s, "Greyscale", 0) != 0);
        var rot = (float)N(s, "ImageRotate", 0);
        var flip = Opt(s, "ImageFlip").Trim().ToUpperInvariant();
        if (rot != 0 || flip is "HORIZONTAL" or "VERTICAL" or "BOTH")
        {
            g.TranslateTransform(dst.X + dst.Width / 2, dst.Y + dst.Height / 2);
            if (rot != 0) g.RotateTransform(rot);
            g.ScaleTransform(flip is "HORIZONTAL" or "BOTH" ? -1 : 1, flip is "VERTICAL" or "BOTH" ? -1 : 1);
            g.TranslateTransform(-(dst.X + dst.Width / 2), -(dst.Y + dst.Height / 2));
        }
        if (N(s, "Tile", 0) != 0) { using var tb = new TextureBrush(img, WrapMode.Tile); g.FillRectangle(tb, r); return; }
        if (Opt(s, "ScaleMargins") is { Length: > 0 } sm && ia == null && keep == 0 && crop.Length == 0) { Nine(g, img, dst, Margins(sm)); return; }
        var pts = new[] { dst.Location, new PointF(dst.Right, dst.Y), new PointF(dst.X, dst.Bottom) };
        if (ia == null) g.DrawImage(img, pts, src, GraphicsUnit.Pixel);
        else g.DrawImage(img, pts, src, GraphicsUnit.Pixel, ia);
    }

    void DrawBar(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var ms = Bound(s, 0);
        double p = ms?.Percent ?? 0;
        bool vertical = !Opt(s, "BarOrientation", "Vertical").Trim().Equals("Horizontal", StringComparison.OrdinalIgnoreCase);
        bool flip = N(s, "Flip", 0) != 0;
        RectangleF part = vertical
            ? (flip ? new RectangleF(r.X, r.Y, r.Width, (float)(r.Height * p)) : new RectangleF(r.X, r.Bottom - (float)(r.Height * p), r.Width, (float)(r.Height * p)))
            : (flip ? new RectangleF(r.Right - (float)(r.Width * p), r.Y, (float)(r.Width * p), r.Height) : new RectangleF(r.X, r.Y, (float)(r.Width * p), r.Height));
        var img = Img(Opt(s, "BarImage"), s);
        if (img != null)
        {
            var src = new RectangleF((part.X - r.X) / Math.Max(1, r.Width) * img.Width, (part.Y - r.Y) / Math.Max(1, r.Height) * img.Height, part.Width / Math.Max(1, r.Width) * img.Width, part.Height / Math.Max(1, r.Height) * img.Height);
            g.DrawImage(img, part, src, GraphicsUnit.Pixel);
            return;
        }
        using var br = new SolidBrush(C(s, "BarColor", Color.FromArgb(255, 0, 255, 0)));
        g.FillRectangle(br, part);
    }

    double HistMax(Meter m, int i) => m.Hist.Count > i && m.Hist[i].Count > 0 ? Math.Max(1e-9, m.Hist[i].Max()) : 1;

    void DrawHistogram(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        if (m.Hist.Count == 0) return;
        bool auto = N(s, "AutoScale", 0) != 0, left = Opt(s, "GraphStart", "Right").Trim().Equals("Left", StringComparison.OrdinalIgnoreCase), flip = N(s, "Flip", 0) != 0;
        using var p1 = new Pen(C(s, "PrimaryColor", Color.FromArgb(255, 0, 255, 0)));
        using var p2 = new Pen(C(s, "SecondaryColor", Color.FromArgb(255, 255, 0, 0)));
        using var pb = new Pen(C(s, "BothColor", Color.FromArgb(255, 255, 255, 0)));
        var h1 = m.Hist[0];
        var h2 = m.Hist.Count > 1 && Bound(s, 1) != null ? m.Hist[1] : null;
        double max1 = auto ? HistMax(m, 0) : 1, max2 = auto ? HistMax(m, 1) : 1;
        int cols = (int)r.Width;
        for (int c = 0; c < cols; c++)
        {
            int i1 = h1.Count - 1 - c, i2 = h2 == null ? -1 : h2.Count - 1 - c;
            if (i1 < 0 && i2 < 0) break;
            float x = left ? r.X + c + 0.5f : r.Right - c - 0.5f;
            float a = i1 >= 0 ? (float)(Math.Clamp(h1[i1] / max1, 0, 1) * r.Height) : 0;
            float b = i2 >= 0 ? (float)(Math.Clamp(h2![i2] / max2, 0, 1) * r.Height) : 0;
            void V(Pen pen, float from, float to) { if (to <= from) return; if (flip) g.DrawLine(pen, x, r.Y + from, x, r.Y + to); else g.DrawLine(pen, x, r.Bottom - from, x, r.Bottom - to); }
            float both = Math.Min(a, b);
            V(pb, 0, both);
            if (a > b) V(p1, both, a); else V(p2, both, b);
        }
    }

    void DrawLine(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        if (N(s, "HorizontalLines", 0) != 0)
        {
            using var hp = new Pen(C(s, "HorizontalColor", Color.Black));
            for (int i = 1; i < 4; i++) g.DrawLine(hp, r.X, r.Y + r.Height * i / 4, r.Right, r.Y + r.Height * i / 4);
        }
        bool auto = N(s, "AutoScale", 0) != 0, left = Opt(s, "GraphStart", "Right").Trim().Equals("Left", StringComparison.OrdinalIgnoreCase), flip = N(s, "Flip", 0) != 0;
        for (int li = 0; li < m.Hist.Count; li++)
        {
            var h = m.Hist[li];
            if (h.Count < 2) continue;
            var suffix = li == 0 ? "" : (li + 1).ToString(CultureInfo.InvariantCulture);
            double scale = N(s, "Scale" + suffix, 1), max = auto ? HistMax(m, li) : 1;
            using var pen = new Pen(C(s, "LineColor" + suffix, Color.White), (float)N(s, "LineWidth", 1));
            int n = Math.Min(h.Count, (int)r.Width + 1);
            var pts = new PointF[n];
            for (int c = 0; c < n; c++)
            {
                double v = Math.Clamp(h[h.Count - 1 - c] * scale / max, 0, 1);
                float x = left ? r.X + c : r.Right - c;
                float y = flip ? r.Y + (float)(v * r.Height) : r.Bottom - (float)(v * r.Height);
                pts[c] = new PointF(x, y);
            }
            g.DrawLines(pen, pts);
        }
    }

    void DrawRoundline(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var ms = Bound(s, 0);
        double p = ms?.Percent ?? 0;
        float cx = m.Box.X + m.Box.Width / 2, cy = m.Box.Y + m.Box.Height / 2;
        double start = N(s, "StartAngle", 0), rot = N(s, "RotationAngle", Math.PI * 2);
        float l0 = (float)N(s, "LineStart", 0), l1 = (float)N(s, "LineLength", 20);
        var color = C(s, "LineColor", Color.White);
        float a0 = (float)(start * 180 / Math.PI), sweep = (float)(rot * p * 180 / Math.PI);
        if (N(s, "Solid", 0) != 0)
        {
            if (Math.Abs(sweep) < 0.01f) return;
            using var path = new GraphicsPath();
            path.AddArc(cx - l1, cy - l1, l1 * 2, l1 * 2, a0, sweep);
            if (l0 > 0.5f) path.AddArc(cx - l0, cy - l0, l0 * 2, l0 * 2, a0 + sweep, -sweep);
            else path.AddLine(cx + l1 * MathF.Cos((a0 + sweep) * MathF.PI / 180), cy + l1 * MathF.Sin((a0 + sweep) * MathF.PI / 180), cx, cy);
            path.CloseFigure();
            using var br = new SolidBrush(color);
            g.FillPath(br, path);
            return;
        }
        double ang = start + rot * p;
        using var pen = new Pen(color, (float)N(s, "LineWidth", 1)) { StartCap = LineCap.Round, EndCap = LineCap.Round };
        g.DrawLine(pen, cx + l0 * (float)Math.Cos(ang), cy + l0 * (float)Math.Sin(ang), cx + l1 * (float)Math.Cos(ang), cy + l1 * (float)Math.Sin(ang));
    }

    void DrawRotator(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var img = Img(Opt(s, "ImageName"), s);
        if (img == null) return;
        var ms = Bound(s, 0);
        double rem = N(s, "ValueRemainder", 0), p;
        if (ms == null) p = 0;
        else if (rem > 0) p = (ms.Value % rem) / rem;
        else p = ms.Percent;
        double ang = N(s, "StartAngle", 0) + N(s, "RotationAngle", Math.PI * 2) * p;
        float ox = (float)N(s, "OffsetX", 0), oy = (float)N(s, "OffsetY", 0);
        g.TranslateTransform(m.Box.X + m.Box.Width / 2, m.Box.Y + m.Box.Height / 2);
        g.RotateTransform((float)(ang * 180 / Math.PI));
        g.DrawImage(img, -ox, -oy, img.Width, img.Height);
    }

    void DrawBitmap(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var img = Img(Opt(s, "BitmapImage"), s);
        if (img == null) return;
        int frames = Math.Max(1, (int)N(s, "BitmapFrames", 1));
        var ms = Bound(s, 0);
        int f = ms == null ? 0 : (int)Math.Round(ms.Percent * (frames - 1));
        if (N(s, "BitmapZeroFrame", 0) != 0 && ms != null && ms.Value > ms.Min) f = Math.Max(1, f);
        bool horizontal = img.Width > img.Height;
        float fw = horizontal ? img.Width / (float)frames : img.Width, fh = horizontal ? img.Height : img.Height / (float)frames;
        g.DrawImage(img, r, new RectangleF(horizontal ? f * fw : 0, horizontal ? 0 : f * fh, fw, fh), GraphicsUnit.Pixel);
    }

    void DrawButton(Graphics g, Meter m, RectangleF r)
    {
        var s = m.Name;
        var img = Img(Opt(s, "ButtonImage"), s);
        if (img == null) return;
        int f = m.Down ? 1 : m.Hover ? 2 : 0;
        bool horizontal = img.Width > img.Height;
        float fw = horizontal ? img.Width / 3f : img.Width, fh = horizontal ? img.Height : img.Height / 3f;
        g.DrawImage(img, r, new RectangleF(horizontal ? f * fw : 0, horizontal ? 0 : f * fh, fw, fh), GraphicsUnit.Pixel);
    }

    // ---------- Shape meter ----------

    sealed class ShapeItem : IDisposable
    {
        public GraphicsPath Path = new();
        public Brush? Fill;
        public Pen? Stroke;
        public float StrokeWidth = 1;
        public bool Open;
        public void Dispose() { Path.Dispose(); Fill?.Dispose(); Stroke?.Dispose(); }
    }
    sealed class ShapeList : IDisposable
    {
        public readonly List<ShapeItem> List = [];
        public void Dispose() { foreach (var s in List) s.Dispose(); }
    }

    float[] Nums(string args) => SplitTop(args, ',').Select(x => (float)RmMath.Num(x, 0, Lookup)).ToArray();

    ShapeList BuildShapes(Meter m)
    {
        var list = new ShapeList();
        for (int i = 1; i < 100; i++)
        {
            var key = i == 1 ? "Shape" : "Shape" + i.ToString(CultureInfo.InvariantCulture);
            var def = Opt(m.Name, key);
            if (def.Length == 0) { if (i == 1) continue; break; }
            try { if (BuildShape(m, def) is ShapeItem it) list.List.Add(it); } catch { }
        }
        return list;
    }

    ShapeItem? BuildShape(Meter m, string def)
    {
        var parts = SplitTop(def, '|').Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
        if (parts.Count == 0) return null;
        // Extend pulls modifiers from other options of the meter.
        for (int i = 1; i < parts.Count; i++)
        {
            if (!parts[i].StartsWith("Extend ", StringComparison.OrdinalIgnoreCase)) continue;
            var more = parts[i][7..].Split(',').SelectMany(n => SplitTop(Opt(m.Name, n.Trim()), '|').Select(x => x.Trim()).Where(x => x.Length > 0)).ToList();
            parts.RemoveAt(i);
            parts.InsertRange(i, more);
            i += more.Count - 1;
        }
        var head = parts[0];
        int sp = head.IndexOf(' ');
        string kind = (sp < 0 ? head : head[..sp]).ToLowerInvariant(), args = sp < 0 ? "" : head[(sp + 1)..];
        var it = new ShapeItem();
        var a = Nums(args);
        float A(int n) => n < a.Length ? a[n] : 0;
        switch (kind)
        {
            case "rectangle":
                {
                    float rx = A(4), ry = a.Length > 5 ? A(5) : rx;
                    var r = new RectangleF(A(0), A(1), A(2), A(3));
                    if (rx <= 0) it.Path.AddRectangle(r);
                    else
                    {
                        float dx = Math.Min(rx * 2, r.Width), dy = Math.Min(ry * 2, r.Height);
                        it.Path.AddArc(r.X, r.Y, dx, dy, 180, 90); it.Path.AddArc(r.Right - dx, r.Y, dx, dy, 270, 90);
                        it.Path.AddArc(r.Right - dx, r.Bottom - dy, dx, dy, 0, 90); it.Path.AddArc(r.X, r.Bottom - dy, dx, dy, 90, 90);
                        it.Path.CloseFigure();
                    }
                    break;
                }
            case "ellipse":
                {
                    float rx = A(2), ry = a.Length > 3 ? A(3) : rx;
                    it.Path.AddEllipse(A(0) - rx, A(1) - ry, rx * 2, ry * 2);
                    break;
                }
            case "line":
                it.Path.AddLine(A(0), A(1), A(2), A(3));
                it.Open = true;
                break;
            case "arc":
                {
                    float angle = A(4);
                    bool sweep = a.Length <= 5 || A(5) != 0, large = A(6) != 0;
                    float rx = a.Length > 7 ? A(7) : Math.Abs(A(2) - A(0)) / 2, ry = a.Length > 8 ? A(8) : rx;
                    // Arc x1,y1,x2,y2,angle,sweep,size: the radius is half the distance unless the arc gives more.
                    if (rx == 0) rx = ry = MathF.Sqrt((A(2) - A(0)) * (A(2) - A(0)) + (A(3) - A(1)) * (A(3) - A(1))) / 2;
                    SvgArc(it.Path, A(0), A(1), A(2), A(3), rx, ry, angle, large, sweep);
                    it.Open = true;
                    break;
                }
            case "curve":
                {
                    if (a.Length >= 8) it.Path.AddBezier(A(0), A(1), A(4), A(5), A(6), A(7), A(2), A(3));
                    else { var (c1, c2) = Quad(A(0), A(1), A(4), A(5), A(2), A(3)); it.Path.AddBezier(new PointF(A(0), A(1)), c1, c2, new PointF(A(2), A(3))); }
                    it.Open = true;
                    break;
                }
            case "path":
                {
                    var segs = SplitTop(Opt(m.Name, args.Trim()), '|').Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
                    if (segs.Count == 0) return null;
                    var p0 = Nums(segs[0]);
                    PointF at = new(p0.ElementAtOrDefault(0), p0.ElementAtOrDefault(1));
                    it.Open = true;
                    foreach (var seg in segs.Skip(1))
                    {
                        int s2 = seg.IndexOf(' ');
                        string op = (s2 < 0 ? seg : seg[..s2]).ToLowerInvariant();
                        var n = Nums(s2 < 0 ? "" : seg[(s2 + 1)..]);
                        float Nn(int k) => k < n.Length ? n[k] : 0;
                        switch (op)
                        {
                            case "lineto": { var to = new PointF(Nn(0), Nn(1)); it.Path.AddLine(at, to); at = to; break; }
                            case "curveto":
                                {
                                    var to = new PointF(Nn(0), Nn(1));
                                    if (n.Length >= 6) it.Path.AddBezier(at, new PointF(Nn(2), Nn(3)), new PointF(Nn(4), Nn(5)), to);
                                    else { var (c1, c2) = Quad(at.X, at.Y, Nn(2), Nn(3), to.X, to.Y); it.Path.AddBezier(at, c1, c2, to); }
                                    at = to;
                                    break;
                                }
                            case "arcto":
                                {
                                    var to = new PointF(Nn(0), Nn(1));
                                    float rx = n.Length > 2 ? Nn(2) : MathF.Sqrt((to.X - at.X) * (to.X - at.X) + (to.Y - at.Y) * (to.Y - at.Y)) / 2, ry = n.Length > 3 ? Nn(3) : rx;
                                    SvgArc(it.Path, at.X, at.Y, to.X, to.Y, rx, ry, Nn(4), Nn(6) != 0, n.Length <= 5 || Nn(5) != 0);
                                    at = to;
                                    break;
                                }
                            case "closepath": if (n.Length == 0 || Nn(0) != 0) { it.Path.CloseFigure(); it.Open = false; } break;
                        }
                    }
                    break;
                }
            default:
                Unsupported.Add("Shape " + kind);
                it.Dispose();
                return null;
        }

        Color fill = Color.White, stroke = Color.Black;
        string? fillGrad = null, strokeGrad = null;
        float width = 1;
        bool roundCap = false;
        using var tf = new Matrix();
        foreach (var mod in parts.Skip(1))
        {
            int s3 = mod.IndexOf(' ');
            string op = (s3 < 0 ? mod : mod[..s3]).ToLowerInvariant(), rest = s3 < 0 ? "" : mod[(s3 + 1)..].Trim();
            switch (op)
            {
                case "fill":
                    if (rest.StartsWith("Color", StringComparison.OrdinalIgnoreCase)) fill = ParseColor(rest[5..], fill);
                    else if (rest.StartsWith("LinearGradient", StringComparison.OrdinalIgnoreCase)) fillGrad = rest[14..].Trim();
                    else if (rest.StartsWith("RadialGradient", StringComparison.OrdinalIgnoreCase)) fillGrad = "radial:" + rest[14..].Trim();
                    break;
                case "stroke":
                    if (rest.StartsWith("Color", StringComparison.OrdinalIgnoreCase)) stroke = ParseColor(rest[5..], stroke);
                    else if (rest.StartsWith("LinearGradient", StringComparison.OrdinalIgnoreCase)) strokeGrad = rest[14..].Trim();
                    break;
                case "strokewidth": width = (float)RmMath.Num(rest, 1, Lookup); break;
                case "strokestartcap": case "strokeendcap": if (rest.Equals("Round", StringComparison.OrdinalIgnoreCase)) roundCap = true; break;
                case "offset": { var o = Nums(rest); tf.Translate(o.ElementAtOrDefault(0), o.ElementAtOrDefault(1), MatrixOrder.Append); break; }
                case "rotate":
                    {
                        var o = Nums(rest);
                        var b = it.Path.GetBounds();
                        var c = o.Length >= 3 ? new PointF(b.X + o[1], b.Y + o[2]) : new PointF(b.X + b.Width / 2, b.Y + b.Height / 2);
                        tf.RotateAt(o.ElementAtOrDefault(0), c, MatrixOrder.Append);
                        break;
                    }
                case "scale":
                    {
                        var o = Nums(rest);
                        var b = it.Path.GetBounds();
                        float ax = o.Length >= 4 ? b.X + o[2] : b.X + b.Width / 2, ay = o.Length >= 4 ? b.Y + o[3] : b.Y + b.Height / 2;
                        tf.Translate(-ax, -ay, MatrixOrder.Append);
                        tf.Scale(o.ElementAtOrDefault(0) == 0 ? 1 : o[0], o.Length > 1 && o[1] != 0 ? o[1] : (o.ElementAtOrDefault(0) == 0 ? 1 : o[0]), MatrixOrder.Append);
                        tf.Translate(ax, ay, MatrixOrder.Append);
                        break;
                    }
                case "skew":
                    {
                        var o = Nums(rest);
                        tf.Shear(MathF.Tan(o.ElementAtOrDefault(0) * MathF.PI / 180), MathF.Tan(o.ElementAtOrDefault(1) * MathF.PI / 180), MatrixOrder.Append);
                        break;
                    }
            }
        }
        if (!tf.IsIdentity) it.Path.Transform(tf);
        var bounds = it.Path.GetBounds();
        it.StrokeWidth = width;
        if (!it.Open) it.Fill = fillGrad != null ? Gradient(m, fillGrad, bounds) ?? new SolidBrush(fill) : new SolidBrush(fill);
        if (width > 0)
        {
            Brush? sb = strokeGrad != null ? Gradient(m, strokeGrad, bounds) : null;
            it.Stroke = sb != null ? new Pen(sb, width) : new Pen(stroke, width);
            sb?.Dispose();
            if (roundCap) { it.Stroke.StartCap = LineCap.Round; it.Stroke.EndCap = LineCap.Round; }
            it.Stroke.LineJoin = LineJoin.Round;
        }
        return it;
    }

    /// <summary>LinearGradient = angle | color ; offset | color ; offset …</summary>
    Brush? Gradient(Meter m, string name, RectangleF b)
    {
        bool radial = name.StartsWith("radial:");
        if (radial) name = name[7..];
        var parts = SplitTop(Opt(m.Name, name), '|').Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
        if (parts.Count < 2 || b.Width <= 0 || b.Height <= 0) return null;
        var stops = parts.Skip(radial ? 2 : 1).Select(p => { var i = p.LastIndexOf(';'); return (c: ParseColor(i < 0 ? p : p[..i], Color.White), o: i < 0 ? 0 : (float)RmMath.Num(p[(i + 1)..], 0, Lookup)); }).OrderBy(x => x.o).ToList();
        if (stops.Count == 0) return null;
        if (stops.Count == 1) return new SolidBrush(stops[0].c);
        if (radial)
        {
            using var path = new GraphicsPath();
            path.AddEllipse(b);
            var pg = new PathGradientBrush(path) { CenterColor = stops[0].c, SurroundColors = [stops[^1].c] };
            return pg;
        }
        var lb = new LinearGradientBrush(RectangleF.Inflate(b, 1, 1), stops[0].c, stops[^1].c, (float)RmMath.Num(parts[0], 0, Lookup));
        var blend = new ColorBlend(stops.Count + 2);
        var cols = new List<Color> { stops[0].c };
        var pos = new List<float> { 0 };
        foreach (var st in stops) { cols.Add(st.c); pos.Add(Math.Clamp(st.o, 0, 1)); }
        cols.Add(stops[^1].c); pos.Add(1);
        for (int i = 1; i < pos.Count; i++) if (pos[i] < pos[i - 1]) pos[i] = pos[i - 1];
        blend.Colors = [.. cols];
        blend.Positions = [.. pos];
        lb.InterpolationColors = blend;
        return lb;
    }

    static (PointF, PointF) Quad(float x0, float y0, float cx, float cy, float x1, float y1) =>
        (new PointF(x0 + 2f / 3 * (cx - x0), y0 + 2f / 3 * (cy - y0)), new PointF(x1 + 2f / 3 * (cx - x1), y1 + 2f / 3 * (cy - y1)));

    /// <summary>An SVG-style arc (from one point to another) added to a path as Bézier pieces.</summary>
    static void SvgArc(GraphicsPath path, float x1, float y1, float x2, float y2, float rx, float ry, float angleDeg, bool large, bool sweep)
    {
        if (rx == 0 || ry == 0 || (x1 == x2 && y1 == y2)) { path.AddLine(x1, y1, x2, y2); return; }
        double phi = angleDeg * Math.PI / 180, cos = Math.Cos(phi), sin = Math.Sin(phi);
        double dx = (x1 - x2) / 2.0, dy = (y1 - y2) / 2.0;
        double xp = cos * dx + sin * dy, yp = -sin * dx + cos * dy;
        double rxs = Math.Abs(rx), rys = Math.Abs(ry);
        double lambda = xp * xp / (rxs * rxs) + yp * yp / (rys * rys);
        if (lambda > 1) { rxs *= Math.Sqrt(lambda); rys *= Math.Sqrt(lambda); }
        double num = rxs * rxs * rys * rys - rxs * rxs * yp * yp - rys * rys * xp * xp, den = rxs * rxs * yp * yp + rys * rys * xp * xp;
        double co = Math.Sqrt(Math.Max(0, num / den)) * (large == sweep ? -1 : 1);
        double cxp = co * rxs * yp / rys, cyp = -co * rys * xp / rxs;
        double cx = cos * cxp - sin * cyp + (x1 + x2) / 2.0, cy = sin * cxp + cos * cyp + (y1 + y2) / 2.0;
        static double Ang(double ux, double uy, double vx, double vy) { double a = Math.Atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; }
        double t1 = Ang(1, 0, (xp - cxp) / rxs, (yp - cyp) / rys);
        double dt = Ang((xp - cxp) / rxs, (yp - cyp) / rys, (-xp - cxp) / rxs, (-yp - cyp) / rys);
        if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
        int segs = (int)Math.Ceiling(Math.Abs(dt) / (Math.PI / 2));
        double step = dt / segs, k = 4.0 / 3 * Math.Tan(step / 4);
        PointF P(double t) => new((float)(cx + rxs * Math.Cos(t) * cos - rys * Math.Sin(t) * sin), (float)(cy + rxs * Math.Cos(t) * sin + rys * Math.Sin(t) * cos));
        PointF D(double t) => new((float)(-rxs * Math.Sin(t) * cos - rys * Math.Cos(t) * sin), (float)(-rxs * Math.Sin(t) * sin + rys * Math.Cos(t) * cos));
        for (int i = 0; i < segs; i++)
        {
            double a = t1 + i * step, b = a + step;
            PointF p0 = P(a), p3 = P(b), d0 = D(a), d3 = D(b);
            path.AddBezier(p0, new PointF(p0.X + (float)k * d0.X, p0.Y + (float)k * d0.Y), new PointF(p3.X - (float)k * d3.X, p3.Y - (float)k * d3.Y), p3);
        }
    }

    void DrawShapes(Graphics g, Meter m, RectangleF r)
    {
        using var shapes = BuildShapes(m);
        g.TranslateTransform(r.X, r.Y);
        foreach (var it in shapes.List)
        {
            if (it.Fill != null) g.FillPath(it.Fill, it.Path);
            if (it.Stroke != null) g.DrawPath(it.Stroke, it.Path);
        }
    }

    // ================================================================ the mouse

    static readonly string[] MouseKeys = ["LeftMouseUpAction", "LeftMouseDownAction", "LeftMouseDoubleClickAction", "RightMouseUpAction", "RightMouseDownAction", "MiddleMouseUpAction", "MouseScrollUpAction", "MouseScrollDownAction", "MouseOverAction", "MouseLeaveAction"];
    bool Clickable(Meter m) => m.Type == "button" || MouseKeys.Any(k => Has(m.Name, k));

    Meter? At(PointF p, string? key)
    {
        for (int i = Meters.Count - 1; i >= 0; i--)
        {
            var m = Meters[i];
            if (m.Hidden || !m.Box.Contains(p)) continue;
            if (key == null ? Clickable(m) : (Has(m.Name, key) || (m.Type == "button" && key == "LeftMouseUpAction"))) return m;
        }
        return null;
    }

    /// <summary>Something under the pointer that reacts to a click (for the hand cursor).</summary>
    public bool ClickableAt(PointF p) => At(p, null) is Meter m && (m.Type == "button" || Has(m.Name, "LeftMouseUpAction") || Has(m.Name, "LeftMouseDownAction") || Has(m.Name, "LeftMouseDoubleClickAction")) || Has("Rainmeter", "LeftMouseUpAction");

    bool inside;
    public void MouseMove(PointF? p)
    {
        if (p != null && !inside) { inside = true; Exec(Opt("Rainmeter", "MouseOverAction")); }
        if (p == null && inside) { inside = false; Exec(Opt("Rainmeter", "MouseLeaveAction")); }
        foreach (var m in Meters)
        {
            bool over = p is PointF q && !m.Hidden && m.Box.Contains(q);
            if (over == m.Hover) continue;
            m.Hover = over;
            if (!over) m.Down = false;
            if (m.Type == "button") NeedsRedraw = true;
            Exec(Opt(m.Name, over ? "MouseOverAction" : "MouseLeaveAction"));
        }
    }

    /// <summary>A mouse button or the wheel: "LeftMouseUp", "LeftMouseDown", "LeftMouseDoubleClick", "RightMouseUp",
    /// "MiddleMouseUp", "MouseScrollUp", "MouseScrollDown". True when the skin did something with it.</summary>
    public bool Mouse(string what, PointF p)
    {
        var key = what + "Action";
        var m = At(p, key);
        if (m != null && m.Type == "button")
        {
            if (what == "LeftMouseDown") { m.Down = true; NeedsRedraw = true; return true; }
            if (what == "LeftMouseUp" && m.Down) { m.Down = false; NeedsRedraw = true; Exec(Opt(m.Name, "ButtonCommand")); if (Has(m.Name, key)) Exec(Opt(m.Name, key)); return true; }
        }
        if (m != null && Has(m.Name, key)) { Exec(Opt(m.Name, key)); return true; }
        if (Has("Rainmeter", key)) { Exec(Opt("Rainmeter", key)); return true; }
        return false;
    }

    /// <summary>The skin's own lines for the right-click menu (ContextTitle / ContextAction).</summary>
    public List<(string title, string action)> ContextItems()
    {
        var list = new List<(string, string)>();
        for (int i = 1; i < 30; i++)
        {
            var suffix = i == 1 ? "" : i.ToString(CultureInfo.InvariantCulture);
            if (!Has("Rainmeter", "ContextTitle" + suffix)) break;
            list.Add((Opt("Rainmeter", "ContextTitle" + suffix), Opt("Rainmeter", "ContextAction" + suffix)));
        }
        return list;
    }

    // ================================================================ actions and bangs

    /// <summary>Runs an action: one or more [!Bang …] / [program] / [link] in a row.</summary>
    public void Exec(string action)
    {
        if (disposed || string.IsNullOrWhiteSpace(action)) return;
        action = ResolveSection(action.Trim());
        foreach (var cmd in Commands(action))
        {
            try
            {
                var c = cmd.Trim();
                if (c.Length == 0) continue;
                if (c[0] == '!') Bang(c[1..]);
                else Run(c);
            }
            catch (Exception ex) { StartupGuard.Log("Rainmeter skin action", ex); }
        }
    }

    static List<string> Commands(string action)
    {
        var list = new List<string>();
        if (action.Length == 0 || action[0] != '[') { list.Add(action); return list; }
        int depth = 0, start = -1;
        bool q = false;
        for (int i = 0; i < action.Length; i++)
        {
            char c = action[i];
            if (c == '"') q = !q;
            if (q) continue;
            if (c == '[') { if (depth++ == 0) start = i + 1; }
            else if (c == ']' && depth > 0 && --depth == 0 && start >= 0) { list.Add(action[start..i]); start = -1; }
        }
        return list;
    }

    static List<string> Args(string s)
    {
        var list = new List<string>();
        int i = 0;
        while (i < s.Length)
        {
            while (i < s.Length && char.IsWhiteSpace(s[i])) i++;
            if (i >= s.Length) break;
            if (string.CompareOrdinal(s, i, "\"\"\"", 0, 3) == 0)
            {
                int end = s.IndexOf("\"\"\"", i + 3, StringComparison.Ordinal);
                if (end < 0) end = s.Length;
                list.Add(s[(i + 3)..end]);
                i = Math.Min(s.Length, end + 3);
            }
            else if (s[i] == '"')
            {
                int end = s.IndexOf('"', i + 1);
                if (end < 0) end = s.Length;
                list.Add(s[(i + 1)..end]);
                i = Math.Min(s.Length, end + 1);
            }
            else
            {
                int st = i;
                while (i < s.Length && !char.IsWhiteSpace(s[i])) i++;
                list.Add(s[st..i]);
            }
        }
        return list;
    }

    IEnumerable<Meter> MetersNamed(string name) => name == "*" ? Meters : meterBy.TryGetValue(name, out var m) ? [m] : [];
    IEnumerable<Meter> MeterGroup(string g) => Meters.Where(m => m.Groups.Contains(g, StringComparer.OrdinalIgnoreCase));
    IEnumerable<Measure> MeasuresNamed(string name) => name == "*" ? Measures : measureBy.TryGetValue(name, out var m) ? [m] : [];
    IEnumerable<Measure> MeasureGroup(string g) => Measures.Where(m => m.Groups.Contains(g, StringComparer.OrdinalIgnoreCase));

    void Bang(string text)
    {
        var a = Args(text);
        if (a.Count == 0) return;
        string bang = a[0].ToLowerInvariant();
        string A(int i) => i < a.Count ? a[i] : "";
        switch (bang)
        {
            case "setvariable": vars[A(1)] = A(2); break;
            case "setoption":
                if (!setOpts.TryGetValue(A(1), out var o)) setOpts[A(1)] = o = new(StringComparer.OrdinalIgnoreCase);
                o[A(2)] = A(3);
                break;
            case "setoptiongroup":
                foreach (var name in Meters.Where(m => m.Groups.Contains(A(1), StringComparer.OrdinalIgnoreCase)).Select(m => m.Name).Concat(MeasureGroup(A(1)).Select(m => m.Name)))
                {
                    if (!setOpts.TryGetValue(name, out var og)) setOpts[name] = og = new(StringComparer.OrdinalIgnoreCase);
                    og[A(2)] = A(3);
                }
                break;
            case "showmeter": foreach (var m in MetersNamed(A(1))) m.HiddenBang = false; break;
            case "hidemeter": foreach (var m in MetersNamed(A(1))) m.HiddenBang = true; break;
            case "togglemeter": foreach (var m in MetersNamed(A(1))) m.HiddenBang = !m.Hidden; break;
            case "showmetergroup": foreach (var m in MeterGroup(A(1))) m.HiddenBang = false; break;
            case "hidemetergroup": foreach (var m in MeterGroup(A(1))) m.HiddenBang = true; break;
            case "togglemetergroup": foreach (var m in MeterGroup(A(1))) m.HiddenBang = !m.Hidden; break;
            case "enablemeasure": foreach (var m in MeasuresNamed(A(1))) m.Disabled = false; break;
            case "disablemeasure": foreach (var m in MeasuresNamed(A(1))) m.Disabled = true; break;
            case "togglemeasure": foreach (var m in MeasuresNamed(A(1))) m.Disabled = !m.Disabled; break;
            case "enablemeasuregroup": foreach (var m in MeasureGroup(A(1))) m.Disabled = false; break;
            case "disablemeasuregroup": foreach (var m in MeasureGroup(A(1))) m.Disabled = true; break;
            case "togglemeasuregroup": foreach (var m in MeasureGroup(A(1))) m.Disabled = !m.Disabled; break;
            case "pausemeasure": foreach (var m in MeasuresNamed(A(1))) m.Paused = true; break;
            case "unpausemeasure": foreach (var m in MeasuresNamed(A(1))) m.Paused = false; break;
            case "togglepausemeasure": foreach (var m in MeasuresNamed(A(1))) m.Paused = !m.Paused; break;
            case "updatemeasure":
                foreach (var m in MeasuresNamed(A(1))) { try { UpdateMeasure(m); Substituted(m); } catch { } }
                break;
            case "updatemeasuregroup":
                foreach (var m in MeasureGroup(A(1))) { try { UpdateMeasure(m); Substituted(m); } catch { } }
                break;
            case "updatemeter": case "updatemetergroup": Layout(); break;
            case "update": Update(); break;
            case "redraw": Layout(); NeedsRedraw = true; break;
            case "refresh": case "refreshapp": NeedsReload = true; break;
            case "commandmeasure": CommandMeasure(A(1), A(2)); break;
            case "writekeyvalue": WriteKeyValue(A(1), A(2), A(3), A(4)); break;
            case "setclip": try { Clipboard.SetText(A(1)); } catch { } break;
            case "execute": foreach (var c in Commands(string.Join(' ', a.Skip(1)))) { var t = c.Trim(); if (t.StartsWith('!')) Bang(t[1..]); else Run(t); } break;
            case "manage": case "about": case "skinmenu": RmShared.OpenSettings?.Invoke(); break;
            // Moving, fading, z-order and the like belong to the launcher's widget settings: ignored here.
            default: break;
        }
        NeedsRedraw = true;
    }

    void CommandMeasure(string name, string args)
    {
        if (!measureBy.TryGetValue(name, out var m)) return;
        string type = m.Type == "plugin" ? m.Plugin : m.Type;
        var a = Args(args);
        string cmd = a.Count > 0 ? a[0].ToLowerInvariant() : "";
        switch (type)
        {
            case "nowplaying": case "webnowplaying": case "spotifyplugin":
                bool playing = RmShared.Track?["playing"]?.GetValue<bool>() == true;
                switch (cmd)
                {
                    case "playpause": case "toggleplay": RmShared.Media?.Invoke("toggle"); break;
                    case "play": if (!playing) RmShared.Media?.Invoke("toggle"); break;
                    case "pause": case "stop": if (playing) RmShared.Media?.Invoke("toggle"); break;
                    case "next": RmShared.Media?.Invoke("next"); break;
                    case "previous": case "prev": RmShared.Media?.Invoke("prev"); break;
                }
                break;
            case "win7audioplugin":
                try
                {
                    var (lv, muted) = SystemStats.Volume.Get();
                    double n = a.Count > 1 && double.TryParse(a[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var x) ? x : 0;
                    switch (cmd)
                    {
                        case "togglemute": SystemStats.Volume.Mute(!muted); break;
                        case "mute": SystemStats.Volume.Mute(true); break;
                        case "unmute": SystemStats.Volume.Mute(false); break;
                        case "changevolume": SystemStats.Volume.Set((float)(lv + n / 100)); break;
                        case "setvolume": SystemStats.Volume.Set((float)(n / 100)); break;
                    }
                }
                catch { }
                break;
            case "webparser":
                if (cmd is "update" or "reset") { m.WebCountdown = 0; Fetch(m, Opt(m.Name, "URL"), Opt(m.Name, "RegExp")); }
                break;
            case "loop":
                if (cmd == "reset") m.LoopAt = double.NaN;
                break;
            case "actiontimer":
                ActionTimer(m, cmd, a.Count > 1 ? a[1] : "");
                break;
            case "quoteplugin":
                Substituted(m);
                break;
        }
    }

    /// <summary>ActionTimer: ActionListN = Item | Wait ms | Repeat Item, ms, count — each Item is an option holding bangs.</summary>
    async void ActionTimer(Measure m, string cmd, string arg)
    {
        if (!int.TryParse(arg.Trim(), out int n)) return;
        if (cmd == "stop") { if (m.Timers.Remove(n, out var old)) old.Cancel(); return; }
        if (cmd != "execute") return;
        if (m.Timers.Remove(n, out var prev)) prev.Cancel();
        var cts = new CancellationTokenSource();
        m.Timers[n] = cts;
        var list = SplitTop(Opt(m.Name, "ActionList" + n.ToString(CultureInfo.InvariantCulture)), '|').Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
        try
        {
            foreach (var item in list)
            {
                if (cts.IsCancellationRequested || disposed) return;
                if (item.StartsWith("Wait ", StringComparison.OrdinalIgnoreCase)) { await Task.Delay(Math.Clamp((int)RmMath.Num(item[5..], 0, Lookup), 0, 60_000), cts.Token); continue; }
                if (item.StartsWith("Repeat ", StringComparison.OrdinalIgnoreCase))
                {
                    var p = item[7..].Split(',').Select(x => x.Trim()).ToArray();
                    int wait = p.Length > 1 ? (int)RmMath.Num(p[1], 16, Lookup) : 16, times = p.Length > 2 ? (int)RmMath.Num(p[2], 1, Lookup) : 1;
                    for (int i = 0; i < Math.Min(times, 2000); i++)
                    {
                        if (cts.IsCancellationRequested || disposed) return;
                        Exec(Opt(m.Name, p[0]));
                        Redrawn?.Invoke();
                        await Task.Delay(Math.Clamp(wait, 1, 60_000), cts.Token);
                    }
                    continue;
                }
                Exec(Opt(m.Name, item));
                Redrawn?.Invoke();
            }
        }
        catch (TaskCanceledException) { }
        finally { if (m.Timers.TryGetValue(n, out var c) && c == cts) m.Timers.Remove(n); }
    }

    /// <summary>Asks the window to draw again now (used while an ActionTimer animates).</summary>
    public Action? Redrawn;

    void Run(string c)
    {
        c = c.Trim();
        if (c.Length == 0) return;
        string prog, args = "";
        var bare = c.Trim('"');
        if (File.Exists(bare) || Directory.Exists(bare) || Regex.IsMatch(bare, @"^[a-z][a-z0-9+.\-]*:(//)?\S", RegexOptions.IgnoreCase) && !bare.Contains(' ')) prog = bare;
        else if (c[0] == '"') { int end = c.IndexOf('"', 1); prog = end < 0 ? c[1..] : c[1..end]; args = end < 0 ? "" : c[(end + 1)..].Trim(); }
        else { int sp = c.IndexOf(' '); prog = sp < 0 ? c : c[..sp]; args = sp < 0 ? "" : c[(sp + 1)..].Trim(); }
        if (!Path.IsPathRooted(prog) && File.Exists(Path.Combine(IniDir, prog))) prog = Path.Combine(IniDir, prog);
        Detached.Start(new ProcessStartInfo(prog) { UseShellExecute = true, Arguments = args, WorkingDirectory = IniDir });
    }

    /// <summary>!WriteKeyValue: how skins save their settings. Only files inside the skin's own folder, and only text ones.</summary>
    void WriteKeyValue(string section, string key, string value, string file)
    {
        if (section.Length == 0 || key.Length == 0) return;
        var path = file.Length == 0 ? IniPath : Path.IsPathRooted(file) ? file : Path.Combine(IniDir, file);
        try { path = Path.GetFullPath(path); } catch { return; }
        if (!path.StartsWith(ConfigRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return;
        if (Path.GetExtension(path).ToLowerInvariant() is not (".ini" or ".inc" or ".txt" or ".cfg")) return;
        try
        {
            Encoding enc = new UTF8Encoding(false);
            string text = "";
            if (File.Exists(path))
            {
                var bytes = File.ReadAllBytes(path);
                if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE) enc = Encoding.Unicode;
                else if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF) enc = new UTF8Encoding(true);
                text = ReadText(path);
            }
            var lines = text.Replace("\r\n", "\n").Split('\n').ToList();
            int head = lines.FindIndex(l => l.Trim().Equals("[" + section + "]", StringComparison.OrdinalIgnoreCase));
            if (head < 0)
            {
                if (lines.Count > 0 && lines[^1].Trim().Length > 0) lines.Add("");
                lines.Add("[" + section + "]");
                lines.Add(key + "=" + value);
            }
            else
            {
                int end = lines.FindIndex(head + 1, l => l.TrimStart().StartsWith('[') && l.Trim().EndsWith(']'));
                if (end < 0) end = lines.Count;
                int at = -1;
                for (int i = head + 1; i < end; i++)
                {
                    var l = lines[i];
                    int eq = l.IndexOf('=');
                    if (eq > 0 && !l.TrimStart().StartsWith(';') && l[..eq].Trim().Equals(key, StringComparison.OrdinalIgnoreCase)) { at = i; break; }
                }
                if (at >= 0) lines[at] = key + "=" + value;
                else
                {
                    int ins = end;
                    while (ins > head + 1 && lines[ins - 1].Trim().Length == 0) ins--;
                    lines.Insert(ins, key + "=" + value);
                }
            }
            File.WriteAllText(path, string.Join("\r\n", lines), enc);
        }
        catch (Exception ex) { StartupGuard.Log("Rainmeter WriteKeyValue", ex); }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        foreach (var m in Measures) foreach (var t in m.Timers.Values) t.Cancel();
        foreach (var b in images.Values) b?.Dispose();
        images.Clear();
        foreach (var f in fontCache.Values) f.Dispose();
        fontCache.Clear();
        fonts.Dispose();
    }

    // ================================================================ skins on this PC

    /// <summary>Where the launcher keeps skins it imported itself (no Rainmeter needed).</summary>
    public static string OwnSkinsDir => Path.Combine(DataSafety.Roaming, "rainmeter", "Skins");

    /// <summary>
    /// Puts a .rmskin package's skins into the launcher's own skin folder. Its plugins (DLLs) and anything outside
    /// Skins\ are left out: the launcher never runs code from a skin. Returns the skin folders added.
    /// </summary>
    public static List<string> Import(string rmskin)
    {
        var added = new List<string>();
        var dest = OwnSkinsDir;
        Directory.CreateDirectory(dest);
        System.IO.Compression.ZipArchive zip;
        var bytes = File.ReadAllBytes(rmskin);
        try { zip = new System.IO.Compression.ZipArchive(new MemoryStream(bytes)); }
        catch
        {
            // The newer .rmskin files carry a 16-byte footer after the zip.
            zip = new System.IO.Compression.ZipArchive(new MemoryStream(bytes, 0, Math.Max(0, bytes.Length - 16)));
        }
        using (zip)
        {
            foreach (var e in zip.Entries)
            {
                var name = e.FullName.Replace('\\', '/');
                if (!name.StartsWith("Skins/", StringComparison.OrdinalIgnoreCase) || name.EndsWith('/')) continue;
                var rel = name[6..];
                var ext = Path.GetExtension(rel).ToLowerInvariant();
                if (ext is ".dll" or ".exe" or ".bat" or ".cmd" or ".ps1" or ".vbs" or ".js" or ".scr" or ".com" or ".msi") continue;
                var target = Path.GetFullPath(Path.Combine(dest, rel));
                if (!target.StartsWith(dest + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) continue; // no ../ tricks
                if (e.Length > 50_000_000) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(target)!);
                e.ExtractToFile(target, overwrite: true);
                var root = rel.Split('/')[0];
                if (!added.Contains(root, StringComparer.OrdinalIgnoreCase)) added.Add(root);
            }
        }
        return added;
    }
}
