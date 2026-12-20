using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Skyvaint;

// Desktop widgets (clock, music, performance, network, calendar, text, picture, app grid, icon, cards and Rainmeter
// skins): one WidgetForm each, fed fresh numbers every second (a skin runs at its own Update pace).
// The page owns their settings (config.widgets); moving or removing one on the desktop is sent back to it to save.
public sealed partial class MainForm
{
    readonly Dictionary<string, WidgetForm> widgetForms = new();
    System.Windows.Forms.Timer? widgetTimer;
    bool widgetBusy;

    IEnumerable<JsonObject> WidgetConfigs() => (config?["widgets"]?["items"] as JsonArray)?.OfType<JsonObject>() ?? [];
    internal JsonObject? WidgetConfig(string id) => WidgetConfigs().FirstOrDefault(w => w["id"]?.ToString() == id);
    bool WidgetsLocked() { try { return config?["widgets"]?["locked"]?.GetValue<bool>() ?? true; } catch { return true; } }
    int WidgetSnap() { try { return config?["widgets"]?["snap"] is JsonNode n && double.TryParse(n.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v) ? (int)v : 0; } catch { return 0; } }

    void EnsureWidgets()
    {
        // Rainmeter skins run inside the launcher reach the media player and the settings through these.
        RmShared.Media ??= cmd => _ = Task.Run(async () => { await TrackCommand(cmd); await Task.Delay(300); try { BeginInvoke(() => _ = FeedWidgets()); } catch { } });
        RmShared.OpenSettings ??= () => { SetMode("home"); Send(new JsonObject { ["type"] = "openWidgets" }); };
        var wanted = WidgetConfigs().Where(w => w["enabled"]?.GetValue<bool>() != false && w["id"] != null).ToDictionary(w => w["id"]!.ToString());
        foreach (var id in widgetForms.Keys.Where(id => !wanted.ContainsKey(id)).ToList())
        {
            widgetForms[id].Close();
            widgetForms[id].Dispose();
            widgetForms.Remove(id);
        }
        foreach (var (id, w) in wanted)
        {
            if (!widgetForms.TryGetValue(id, out var f)) widgetForms[id] = f = new WidgetForm(this, LocalImageFile, id);
            try { f.Configure(w, config?["theme"] as JsonObject, WidgetsLocked(), WidgetSnap()); }
            catch (Exception ex) { StartupGuard.Log("Widget " + id, ex); }
        }
        if (widgetForms.Count > 0)
        {
            WatchForeground();
            if (widgetTimer == null) { widgetTimer = new System.Windows.Forms.Timer { Interval = 1000 }; widgetTimer.Tick += (_, _) => _ = FeedWidgets(); }
            widgetTimer.Start();
            _ = FeedWidgets();
        }
        else widgetTimer?.Stop();
        UpdateBarVisibility();
    }

    async Task FeedWidgets()
    {
        if (widgetBusy || widgetForms.Count == 0) return;
        widgetBusy = true;
        try
        {
            var kinds = WidgetConfigs().Select(w => w["kind"]?.ToString()).ToHashSet();
            bool wantStats = kinds.Contains("perf") || kinds.Contains("net") || kinds.Contains("text");
            bool wantTrack = kinds.Contains("music") || kinds.Contains("text") || kinds.Contains("rainmeter");
            JsonObject? stats = wantStats ? SystemStats.Read() : null;
            JsonObject? track = null;
            if (wantTrack) track = await Task.Run(ReadTrack);
            RmShared.Track = track;
            RmShared.ArtFile = TrackArtFile;
            foreach (var w in WidgetConfigs())
            {
                if (!widgetForms.TryGetValue(w["id"]?.ToString() ?? "", out var f)) continue;
                var kind = w["kind"]?.ToString();
                // A skin keeps its own pace (its Update setting); the others get fresh numbers every second.
                if (kind == "rainmeter") continue;
                var d = stats != null && kind is "perf" or "net" or "text" ? (JsonObject)stats.DeepClone() : new JsonObject();
                if (kind is "music" or "text") { d["track"] = track?.DeepClone(); d["artFile"] = TrackArtFile ?? ""; }
                f.SetData(d);
            }
        }
        catch { }
        finally { widgetBusy = false; }
    }

    void EditWidget(string op, string id, JsonObject m)
    {
        if (config == null) return;
        var root = config["widgets"] as JsonObject ?? (JsonObject)(config["widgets"] = new JsonObject { ["items"] = new JsonArray(), ["locked"] = true });
        var items = root["items"] as JsonArray ?? (JsonArray)(root["items"] = new JsonArray());
        var w = items.OfType<JsonObject>().FirstOrDefault(x => x["id"]?.ToString() == id);
        switch (op)
        {
            case "moved" when w != null: w["x"] = m["x"]?.DeepClone(); w["y"] = m["y"]?.DeepClone(); break;
            case "scaled" when w != null && m["scale"] is JsonValue s && s.TryGetValue<double>(out var scale) && scale > 0: w["scale"] = scale; break;
            case "duplicate" when w != null:
                var copy = (JsonObject)w.DeepClone();
                copy["id"] = DateTimeOffset.Now.ToUnixTimeMilliseconds().ToString("x") + Guid.NewGuid().ToString("N")[..5];
                copy["x"] = (w["x"]?.GetValue<double>() ?? 0) + 30;
                copy["y"] = (w["y"]?.GetValue<double>() ?? 0) + 30;
                items.Add(copy);
                break;
            case "remove": if (w != null) items.Remove(w); break;
            case "lock": root["locked"] = !WidgetsLocked(); break;
            default: return;
        }
        WriteJson(ConfigPath, config);
        EnsureWidgets();
        Send(new JsonObject { ["type"] = "widgetsChanged", ["widgets"] = root.DeepClone() });
    }

    internal void OnWidgetMessage(JsonObject m)
    {
        var id = m["id"]?.ToString() ?? "";
        switch (m["type"]?.ToString())
        {
            case "moved":
            case "remove":
            case "lock":
            case "scaled":
            case "duplicate":
                // Done and saved here, then the page is told if it is open: it is never woken for this.
                EditWidget(m["type"]!.ToString(), id, m);
                break;
            case "manage":
                SetMode("home");
                Send(new JsonObject { ["type"] = "openWidgets", ["id"] = id });
                break;
            case "action":
                var action = m["action"]?.ToString() ?? "";
                if (action.StartsWith("media:")) _ = Task.Run(async () => { await TrackCommand(action[6..]); await Task.Delay(300); BeginInvoke(() => _ = FeedWidgets()); });
                else if (action.StartsWith("app:") && int.TryParse(action[4..], out var i))
                {
                    var app = (WidgetConfigs().FirstOrDefault(w => w["id"]?.ToString() == id)?["apps"] as JsonArray)?.OfType<JsonObject>().ElementAtOrDefault(i);
                    var target = app?["target"]?.ToString() ?? "";
                    try
                    {
                        if (app?["sound"]?.ToString() is { Length: > 0 } s) Send(new JsonObject { ["type"] = "playSound", ["url"] = s });
                        if (app?["kind"]?.ToString() == "game") TrayLaunch(app["gameId"]?.ToString() ?? "");
                        else if (app?["kind"]?.ToString() == "home") SetMode("home");
                        else if (target != "") Detached.Start(new ProcessStartInfo(target) { UseShellExecute = true, Arguments = app?["args"]?.ToString() ?? "" });
                        OpenedFromBar();
                    }
                    catch { }
                }
                break;
        }
    }
}
