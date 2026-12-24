using System.Diagnostics;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace Skyvaint;

// What the version 4 page needs from the shell and nothing older answered: the window, starting again, saving before
// the page closes, the Work file, the facts in Settings, System, making an .ico, and bars and widgets shown live.
// The messages are listed in docs/SKYVAINT_HANDOFF.txt, section 7.
public sealed partial class MainForm
{
    /// <summary>Where the page was (place and view), so it opens there again after a page sleep.</summary>
    JsonObject? whereNow;

    /// <summary>The page answers "flush" with "flushed" once it has sent everything it held.</summary>
    TaskCompletionSource? flushWait;

    static string WorkPath => Path.Combine(DataDir, "work.json");
    static string ActivityPath => Path.Combine(DataDir, "activity.json");

    /// <summary>The files a backup covers, besides config.json and state.json.</summary>
    static IEnumerable<string> MoreBackedUp() => [WorkPath, ActivityPath, Path.Combine(DataDir, "browser.json")];

    JsonObject? ResumeAt() => whereNow?.DeepClone() as JsonObject;

    /// <summary>False until the menu is on screen: the bars, widgets and wallpaper start after Skyvaint itself is
    /// up in full screen, not during the startup.</summary>
    bool deskReady;

    void DeskReady()
    {
        if (deskReady || quitting) return;
        deskReady = true;
        SyncDesktop();
        EnsureDock();
    }

    /// <summary>What the shell can do for the page. A place or view whose shell side is not built yet stays out of
    /// the menu, the finder and Settings: no dead buttons (docs/MASTER_PROMPT.md, rule 8). Add a name here when its
    /// messages are answered: "browser" (part 6), "console" (part 8), "work.code", "work.agents", "work.games" (part 7).</summary>
    static readonly string[] Features = ["browser", "games", "work", "extras", "settings", "work.code", "work.games", "work.agents", "console", "stats", "stats.pc", "roblox", "friends", "media", "lab", "classes", "work.ai", "work.animating"];

    bool OnSkyvaintMessage(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        switch (Str("type"))
        {
            case "menuShown":
                menuUp = true;
                ShowLinks();
                DeskReady();
                return true;

            case "where":
                whereNow = Str("place") is { Length: > 0 } place ? new JsonObject { ["place"] = place, ["view"] = Str("view") } : null;
                return true;

            case "window":
                SetWindowKind(Str("op"));
                return true;

            case "restart":
                Restart();
                return true;

            case "flushed":
                flushWait?.TrySetResult();
                return true;

            case "workLoad":
                Send(new JsonObject { ["type"] = "work", ["token"] = m["token"]?.DeepClone(), ["work"] = ReadJson(WorkPath), ["activity"] = ReadJson(ActivityPath)?["days"]?.DeepClone() ?? new JsonObject() });
                return true;

            case "workSave":
                if (restoring) return true;
                if (m["work"] is JsonObject work) WriteJson(WorkPath, work);
                return true;

            case "nexusLive":
                // Shown on the desktop at once while a slider moves; the page saves the file a moment later.
                if (config != null && m["nexus"] is JsonObject nexus)
                {
                    config["nexus"] = nexus.DeepClone();
                    EnsureDock();
                    PushDock(force: true);
                }
                return true;

            case "widgetsLive":
                if (config != null && m["widgets"] is JsonObject widgets)
                {
                    config["widgets"] = widgets.DeepClone();
                    EnsureWidgets();
                }
                return true;

            case "aboutInfo":
                _ = Task.Run(AboutInfo).ContinueWith(t => { if (t.Result is { } r) BeginInvoke(() => Send(r)); });
                return true;

            case "dropOld":
                _ = Task.Run(DropOld);
                return true;

            case "importAgain":
                // Settings, System: copy version 3 in again on the next start (FirstStart.PrepareAgain).
                if (DataSafety.IsTest) { Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "A test run never copies from 3.x again." }); return true; }
                try { FirstStart.AskAgain(); } catch (Exception ex) { Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "Could not ask for the copy: " + ex.Message }); return true; }
                Restart();
                return true;

            case "iconFrom":
                MakeAppIcon(m);
                return true;

            case "audio":
                OnAudio(m);
                return true;

            case "web" or "webImport":
                return OnBrowserMessage(m);

            case "memoryNow":
                bool detail = m["detail"]?.GetValue<bool>() == true;
                _ = Task.Run(() => MemoryFigure(detail)).ContinueWith(t => { if (t.Status == TaskStatus.RanToCompletion) BeginInvoke(() => Send(t.Result)); });
                return true;
        }
        return false;
    }

    // ---------- memory ----------

    /// <summary>Megabytes Skyvaint uses: the private working set (Task Manager's Memory column) of this program and
    /// every browser engine process under it. With <paramref name="detail"/>, the same figure split by part.</summary>
    JsonObject MemoryFigure(bool detail)
    {
        var own = Sampler.Own();
        long total = own.Sum(p => p.PrivateWorkingSet);
        var reply = new JsonObject { ["type"] = "memory", ["mb"] = total / 1048576, ["limit"] = MemoryLimit(), ["governor"] = governorLast };
        if (own.Count == 0)
        {
            // Windows did not answer: say so rather than show a made-up figure.
            reply["mb"] = null;
            reply["why"] = "Windows did not report the memory in use.";
            return reply;
        }
        if (!detail) return reply;
        var kinds = new Dictionary<int, string>();
        try
        {
            // The page's own engine names its processes; the others (Roblox sign-ins, the wallpaper, the side
            // browser) run in engines of their own.
            if (mainEnv != null)
                foreach (var info in Invoke(() => mainEnv.GetProcessInfos()))
                    kinds[info.ProcessId] = info.Kind switch
                    {
                        CoreWebView2ProcessKind.Browser or CoreWebView2ProcessKind.Utility => "Engine, network and storage",
                        CoreWebView2ProcessKind.Gpu => "Graphics process",
                        CoreWebView2ProcessKind.Renderer => "Page",
                        _ => "Engine, network and storage",
                    };
        }
        catch { }
        var parts = new Dictionary<string, long>();
        foreach (var p in own)
        {
            string name = p.Pid == Environment.ProcessId ? "Shell" : kinds.TryGetValue(p.Pid, out var k) ? k : "Other engines (sign-ins, wallpaper, side browser)";
            parts[name] = parts.GetValueOrDefault(name) + p.PrivateWorkingSet;
        }
        reply["parts"] = new JsonArray(parts.OrderByDescending(x => x.Value).Select(x => (JsonNode)new JsonObject { ["name"] = x.Key, ["mb"] = x.Value / 1048576 }).ToArray());
        return reply;
    }

    /// <summary>What the memory governor did last, shown in Settings, Memory.</summary>
    string governorLast = "";

    // ---------- the PC's sound ----------

    CancellationTokenSource? audioWatch, meterWatch;

    void OnAudio(JsonObject m)
    {
        string op = m["op"]?.ToString() ?? "";
        float Value() => (float)(m["value"]?.GetValue<double>() ?? 0);
        bool On() => m["on"]?.GetValue<bool>() == true;
        switch (op)
        {
            case "watch":
                audioWatch?.Cancel();
                audioWatch = null;
                if (On()) { audioWatch = new CancellationTokenSource(); _ = WatchAudio(audioWatch.Token); }
                return;
            // Your own microphone, played back to you (HearMe.cs). Only while it is on; the page asks how it goes.
            case "hear":
                if (m["level"] is JsonValue hl && hl.TryGetValue<double>(out var loud)) HearMe.Level = (float)loud;
                if (m["on"] is JsonValue) { if (On()) HearMe.Start(m["id"]?.ToString() ?? ""); else HearMe.Stop(); }
                Send(new JsonObject { ["type"] = "hear", ["on"] = HearMe.On, ["error"] = HearMe.Error, ["mic"] = HearMe.Mic });
                return;
            case "meter":
                meterWatch?.Cancel();
                meterWatch = null;
                if (On()) { meterWatch = new CancellationTokenSource(); _ = WatchMeter(meterWatch.Token); }
                return;
        }
        // Changes run off the window's thread: Windows' audio calls can take a moment with Bluetooth devices.
        float value = Value();
        bool on = On();
        string id = m["id"]?.ToString() ?? "", key = m["key"]?.ToString() ?? "";
        float? appLevel = m["level"] is JsonValue lv && lv.TryGetValue<double>(out var l) ? (float)l : null;
        bool? appMute = m["mute"] is JsonValue mv && mv.TryGetValue<bool>(out var mu) ? mu : null;
        _ = Task.Run(() =>
        {
            try
            {
                switch (op)
                {
                    case "level": PcAudio.SetLevel(value); break;
                    case "mute": PcAudio.SetMute(on); break;
                    case "device": PcAudio.SetDefault(id, capture: false); break;
                    case "micLevel": PcAudio.SetLevel(value, capture: true); break;
                    case "micMute": PcAudio.SetMute(on, capture: true); break;
                    case "micDevice": PcAudio.SetDefault(id, capture: true); break;
                    case "app": NowPlaying.AppVolume.SetApp(key, appLevel, appMute); break;
                }
                var state = PcAudio.State(op == "app" ? PcAudio.Apps() : null);
                BeginInvoke(() => Send(state));
            }
            catch (Exception ex) { StartupGuard.Log("Sound: " + op, ex); }
        });
    }

    /// <summary>While the sound settings are open: the PC's sound, sent again whenever it changed, wherever it was
    /// changed (the taskbar, a keyboard's volume wheel, another program).</summary>
    async Task WatchAudio(CancellationToken stop)
    {
        string last = "";
        JsonArray? apps = null;
        for (int tick = 0; !stop.IsCancellationRequested; tick++)
        {
            try
            {
                var state = await Task.Run(() =>
                {
                    if (tick % 4 == 0) apps = PcAudio.Apps();
                    return PcAudio.State(apps?.DeepClone() as JsonArray);
                });
                var sig = state.ToJsonString();
                if (sig != last && !stop.IsCancellationRequested) { last = sig; Send(state); }
            }
            catch (Exception ex) { StartupGuard.Log("Sound watch", ex); }
            if (!pageReady) break;
            try { await Task.Delay(300, stop); } catch { break; }
        }
    }

    /// <summary>While the sky follows the music: how loud the PC plays, twenty times a second, only while the window
    /// is in front.</summary>
    async Task WatchMeter(CancellationToken stop)
    {
        float sent = -1;
        while (!stop.IsCancellationRequested && pageReady)
        {
            if (mode == "home" && Visible && WindowState != FormWindowState.Minimized)
            {
                float v = 0;
                try { v = await Task.Run(PcAudio.Peak); } catch { }
                if (Math.Abs(v - sent) > 0.01f) { sent = v; Send(new JsonObject { ["type"] = "level", ["v"] = Math.Round(v, 3) }); }
            }
            try { await Task.Delay(50, stop); } catch { break; }
        }
    }

    // ---------- the window ----------

    /// <summary>full: the whole screen. max: the screen without the taskbar. window: a window you can move.</summary>
    string? windowKind;

    string WindowKind()
    {
        // Skyvaint always opens on the whole screen; the window buttons and F11 change it only until it closes.
        return windowKind ??= "full";
    }

    void SetWindowKind(string op)
    {
        if (op == "min")
        {
            WindowState = FormWindowState.Minimized;
            return;
        }
        var now = WindowKind();
        // The two buttons each switch between two sizes: F11 between the whole screen and the screen without the
        // taskbar, the other one between that and a window.
        windowKind = op switch
        {
            "full" => now == "full" ? "max" : "full",
            "max" => now == "window" ? "max" : "window",
            _ => now,
        };
        state["windowKind"] = windowKind;
        stateDirty = true;
        if (mode == "home" && Visible)
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            suppressMove = true;
            SetRoundCorners(windowKind == "window");
            Bounds = HomeBounds(Screen.FromControl(this));
            suppressMove = false;
        }
        SendWindowKind();
    }

    void SendWindowKind() => Send(new JsonObject { ["type"] = "window", ["full"] = WindowKind() == "full", ["max"] = WindowKind() == "max" });

    // ---------- before the page closes ----------

    /// <summary>Asks the page to send what it still holds (settings, the Work file) and waits for it, at most a
    /// second and a half.</summary>
    async Task FlushPage()
    {
        if (!pageReady || web.CoreWebView2 == null) return;
        flushWait = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Send(new JsonObject { ["type"] = "flush" });
        await Task.WhenAny(flushWait.Task, Task.Delay(1500));
        flushWait = null;
    }

    // ---------- Settings, System ----------

    JsonObject? AboutInfo()
    {
        try
        {
            var newest = DataSafety.List("config").FirstOrDefault();
            var old = new JsonArray();
            if (!DataSafety.IsTest)
                foreach (var dir in FirstStart.OldFolders.Where(Directory.Exists))
                    old.Add(new JsonObject { ["path"] = dir, ["size"] = FolderBytes(dir) });
            string engine = "";
            try { engine = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch { }
            return new JsonObject
            {
                ["type"] = "aboutInfo",
                ["folder"] = DataSafety.Root,
                ["backup"] = newest != null ? new DateTimeOffset(File.GetLastWriteTime(newest)).ToUnixTimeMilliseconds() : 0,
                ["old"] = old,
                ["engine"] = engine,
                ["dotnet"] = Environment.Version.ToString(),
                ["gpus"] = new JsonArray(GraphicsCards().Select(g => (JsonNode)g).ToArray()),
                ["os"] = WindowsName(),
            };
        }
        catch (Exception ex) { StartupGuard.Log("aboutInfo", ex); return null; }
    }

    /// <summary>The graphics cards Windows has drivers for, without the virtual ones.</summary>
    internal static List<string> GraphicsCards()
    {
        var list = new List<string>();
        try
        {
            using var cls = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}");
            if (cls == null) return list;
            foreach (var sub in cls.GetSubKeyNames().Where(n => n.Length == 4 && n.All(char.IsDigit)))
            {
                try
                {
                    using var k = cls.OpenSubKey(sub);
                    var name = k?.GetValue("DriverDesc")?.ToString();
                    if (string.IsNullOrWhiteSpace(name)) continue;
                    if (name.Contains("Basic Display", StringComparison.OrdinalIgnoreCase) || name.Contains("Remote Display", StringComparison.OrdinalIgnoreCase)
                        || name.Contains("Virtual", StringComparison.OrdinalIgnoreCase) || name.Contains("Indirect", StringComparison.OrdinalIgnoreCase)) continue;
                    if (!list.Contains(name)) list.Add(name);
                }
                catch { }
            }
        }
        catch { }
        return list;
    }

    static string WindowsName()
    {
        try
        {
            using var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            int build = int.TryParse(k?.GetValue("CurrentBuild")?.ToString(), out var b) ? b : Environment.OSVersion.Version.Build;
            var edition = k?.GetValue("EditionID")?.ToString() ?? "";
            edition = edition switch { "Professional" => "Pro", "Core" => "Home", "Enterprise" => "Enterprise", "Education" => "Education", _ => edition };
            var display = k?.GetValue("DisplayVersion")?.ToString() ?? "";
            return $"{(build >= 22000 ? "11" : "10")} {edition} {display} ({build})".Replace("  ", " ").Trim();
        }
        catch { return Environment.OSVersion.VersionString; }
    }

    /// <summary>Moves version 3's AppData folders to the Recycle Bin. Only after the page asked the person, and only
    /// when the copy in the data folder was made and can be read.</summary>
    void DropOld()
    {
        string Fail(string why) { BeginInvoke(() => Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = why })); return why; }
        if (DataSafety.IsTest) { Fail("A test run never touches the old copies."); return; }
        var marker = ReadJson(Path.Combine(DataSafety.Root, "imported.json"));
        if (marker == null || (marker["files"]?.GetValue<int>() ?? 0) == 0) { Fail("The old copies were not copied in here, so they stay."); return; }
        if (ReadJson(ConfigPath) == null) { Fail("The settings here cannot be read, so the old copies stay."); return; }
        int moved = 0;
        var failed = new List<string>();
        foreach (var dir in FirstStart.OldFolders.Where(Directory.Exists))
        {
            try
            {
                Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory(dir, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
                moved++;
                StartupGuard.Log("Old copy moved to the Recycle Bin: " + dir);
            }
            catch (Exception ex) { failed.Add(dir + ": " + ex.Message); StartupGuard.Log("Old copy not moved: " + dir, ex); }
        }
        var info = AboutInfo();
        BeginInvoke(() =>
        {
            Send(new JsonObject
            {
                ["type"] = "notice",
                ["ok"] = failed.Count == 0,
                ["text"] = failed.Count == 0 ? $"Moved {moved} old {(moved == 1 ? "copy" : "copies")} to the Recycle Bin" : "Some could not be moved: " + string.Join("; ", failed),
            });
            if (info != null) Send(info);
        });
    }

    // ---------- the icon ----------

    /// <summary>Makes a real .ico (16 to 256 pixels) and makes it Skyvaint's icon. The page draws the sizes itself,
    /// because it reads every kind of picture (SVG and WebP too) and sharpens the small ones; a file path works as
    /// well, for pictures Windows can read.</summary>
    void MakeAppIcon(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "appIcon", ["token"] = m["token"]?.DeepClone() };
        try
        {
            var frames = new SortedDictionary<int, byte[]>();
            if (m["frames"] is JsonArray list)
                foreach (var f in list.OfType<JsonObject>())
                {
                    int size = f["size"]?.GetValue<int>() ?? 0;
                    var data = f["png"]?.ToString() ?? "";
                    int comma = data.IndexOf(',');
                    if (comma >= 0) data = data[(comma + 1)..];
                    if (size is >= 16 and <= 256 && data.Length > 0) frames[size] = Convert.FromBase64String(data);
                }
            if (frames.Count == 0)
            {
                // A file: a path, or a picture the page already has in the media folder.
                string? file = m["path"]?.ToString() is { Length: > 0 } p && File.Exists(p) ? p : LocalImageFile(m["url"]?.ToString() ?? "") is { Length: > 0 } l ? l : null;
                if (file == null) throw new Exception("That picture could not be found.");
                using var picture = AppIcon.LoadAnyPicture(file);
                foreach (int s in AppIcon.IcoSizes) frames[s] = AppIcon.Frame(picture, s);
            }
            if (!frames.ContainsKey(256) && !frames.ContainsKey(128)) throw new Exception("The picture is too small for an icon.");
            var bytes = AppIcon.IcoBytes(frames);
            var hash = Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(bytes), 0, 6).ToLowerInvariant();
            // Kept in data\icons, and in the media folder too, which is where the icon setting looks for it.
            var icons = Path.Combine(DataDir, "icons");
            Directory.CreateDirectory(icons);
            File.WriteAllBytes(Path.Combine(icons, $"appicon-{hash}.ico"), bytes);
            var name = $"ico_{hash}.ico";
            File.WriteAllBytes(Path.Combine(MediaDir, name), bytes);
            var url = $"https://{MediaHost}/{name}";
            var icon = (config?["appIcon"] as JsonObject)?.DeepClone() as JsonObject ?? new JsonObject();
            icon["style"] = "ico";
            icon["ico"] = url;
            if (config != null) { config["appIcon"] = icon; WriteJson(ConfigPath, config); }
            UpdateIcons();
            reply["url"] = appIconUrl;
            reply["set"] = new JsonObject { ["style"] = "ico", ["ico"] = url };
        }
        catch (Exception ex)
        {
            reply["url"] = appIconUrl;
            reply["error"] = "The icon was not made: " + ex.Message;
        }
        Send(reply);
    }

    // ---------- covers at the size they are shown ----------

    const string ThumbHost = "thumb.skyvaint.example";
    static string ThumbDir => Path.Combine(DataSafety.Cache, "thumbs");

    /// <summary>https://thumb.skyvaint.example/&lt;width&gt;/&lt;file&gt;: a picture from the media folder, made
    /// <c>width</c> pixels wide once and kept in data\cache\thumbs. A cover drawn 300 pixels wide no longer holds a
    /// 2000-pixel picture in memory, which is how fifty covers stay under 30 MB.</summary>
    async void ServeThumb(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        Uri uri;
        try { uri = new Uri(e.Request.Uri); } catch { return; }
        if (!uri.Host.Equals(ThumbHost, StringComparison.OrdinalIgnoreCase)) return;
        CoreWebView2Environment env = (sender as CoreWebView2)?.Environment ?? web.CoreWebView2.Environment;
        var deferral = e.GetDeferral();
        try
        {
            var parts = Uri.UnescapeDataString(uri.AbsolutePath).Trim('/').Split('/', 2);
            int width = parts.Length == 2 && int.TryParse(parts[0], out var w) ? w : 0;
            string name = parts.Length == 2 ? Path.GetFileName(parts[1]) : "";
            // Widths come in steps of 64, so a few sizes serve every place a picture is shown.
            width = Math.Clamp((width + 63) / 64 * 64, 64, 1920);
            var (bytes, mime) = await Task.Run(() => Thumb(name, width));
            if (bytes == null) { e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", ""); return; }
            var response = env.CreateWebResourceResponse(new MemoryStream(bytes), 200, "OK", "");
            response.Headers.AppendHeader("Content-Type", mime);
            response.Headers.AppendHeader("Access-Control-Allow-Origin", "*");
            response.Headers.AppendHeader("Cache-Control", "max-age=3600");
            e.Response = response;
        }
        catch (Exception ex) { StartupGuard.Log("Thumbnail " + e.Request.Uri, ex); }
        finally { deferral.Complete(); }
    }

    static readonly object thumbGate = new();

    static (byte[]? bytes, string mime) Thumb(string name, int width)
    {
        var source = Path.Combine(MediaDir, name);
        if (name == "" || !File.Exists(source)) return (null, "");
        var ext = Path.GetExtension(name).ToLowerInvariant();
        bool keepAlpha = ext is ".png" or ".ico" or ".webp" or ".gif" or ".avif";
        var cached = Path.Combine(ThumbDir, width.ToString(), Path.GetFileNameWithoutExtension(name) + (keepAlpha ? ".png" : ".jpg"));
        try
        {
            if (File.Exists(cached) && File.GetLastWriteTimeUtc(cached) >= File.GetLastWriteTimeUtc(source))
                return (File.ReadAllBytes(cached), keepAlpha ? "image/png" : "image/jpeg");
        }
        catch { }
        lock (thumbGate)
        {
            try
            {
                using var picture = AppIcon.LoadAnyPicture(source);
                // Already small enough: the file itself.
                if (picture.Width <= width) return (File.ReadAllBytes(source), MimeOf(name, File.ReadAllBytes(source)));
                int height = Math.Max(1, (int)Math.Round(picture.Height * (double)width / picture.Width));
                using var small = new Bitmap(width, height, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
                using (var g = Graphics.FromImage(small))
                {
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                    g.CompositingQuality = System.Drawing.Drawing2D.CompositingQuality.HighQuality;
                    using var attrs = new System.Drawing.Imaging.ImageAttributes();
                    attrs.SetWrapMode(System.Drawing.Drawing2D.WrapMode.TileFlipXY); // no dark seam along the edges
                    g.DrawImage(picture, new Rectangle(0, 0, width, height), 0, 0, picture.Width, picture.Height, GraphicsUnit.Pixel, attrs);
                }
                using var ms = new MemoryStream();
                if (keepAlpha) small.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
                else
                {
                    var jpeg = System.Drawing.Imaging.ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == System.Drawing.Imaging.ImageFormat.Jpeg.Guid);
                    using var p = new System.Drawing.Imaging.EncoderParameters(1);
                    p.Param[0] = new System.Drawing.Imaging.EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);
                    small.Save(ms, jpeg, p);
                }
                var bytes = ms.ToArray();
                try { Directory.CreateDirectory(Path.GetDirectoryName(cached)!); File.WriteAllBytes(cached, bytes); } catch { }
                return (bytes, keepAlpha ? "image/png" : "image/jpeg");
            }
            catch
            {
                // A picture Windows cannot read (an animated one, a rare format): the file itself.
                var raw = File.ReadAllBytes(source);
                return (raw, MimeOf(name, raw));
            }
        }
    }

    // ---------- the games, at once ----------

    static string ScanCache => Path.Combine(DataSafety.Cache, "scan.json");

    /// <summary>What the last scan found, so the page can show the games at once. Null on a first start, or after
    /// the cache was emptied.</summary>
    static JsonArray? LastScan()
    {
        try { return File.Exists(ScanCache) ? JsonNode.Parse(File.ReadAllText(ScanCache)) as JsonArray : null; }
        catch { return null; }
    }

    /// <summary>Epic writes an account's list of games a little after that account is in.</summary>
    async Task ScanLater()
    {
        await Task.Delay(20000);
        if (!quitting && IsHandleCreated) ScanSoon();
    }

    /// <summary>Looks for games off the window's thread and sends what it found.</summary>
    void ScanSoon()
    {
        var wanted = new List<WantedArt>();
        _ = Task.Run(() => GameScanner.Scan(MediaDir, MediaHost, wanted)).ContinueWith(t =>
        {
            if (t.Status != TaskStatus.RanToCompletion || quitting || !IsHandleCreated) return;
            BeginInvoke(() =>
            {
                var found = t.Result;
                RememberSteamOwners(found);
                SaveScan(found);
                Send(new JsonObject { ["type"] = "scan", ["scan"] = found.DeepClone() });
                if (wanted.Count > 0) ScanGames(); // fetches the missing art and sends the scan again when it arrives
            });
        });
    }

    static void SaveScan(JsonArray found)
    {
        try { DataSafety.WriteAllText(ScanCache, found.ToJsonString()); } catch { }
    }

    // ---------- version 3's shortcuts ----------

    /// <summary>Once, on the first start of version 4: shortcuts that start version 3's program from this folder
    /// start this one instead. Nothing else about them changes.</summary>
    void MoveOldShortcuts()
    {
        if (DataSafety.IsTest || state["shortcutsV4"] != null) return;
        state["shortcutsV4"] = DateTimeOffset.Now.ToUnixTimeMilliseconds();
        stateDirty = true;
        _ = Task.Run(() =>
        {
            try
            {
                int n = AppIcon.ReaimShortcuts(Path.Combine(AppContext.BaseDirectory, "SkyvaintGameLauncher.exe"), Environment.ProcessPath ?? "");
                if (n > 0) StartupGuard.Log($"{n} shortcut{(n == 1 ? "" : "s")} to version 3 now start skyvaint.");
            }
            catch (Exception ex) { StartupGuard.Log("Old shortcuts", ex); }
        });
    }
}
