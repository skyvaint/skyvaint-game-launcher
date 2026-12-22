using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Skyvaint;

/// <summary>
/// Timers and alarms ring here, so they also ring while a game is in front or the page is asleep. The page keeps the list
/// (js/alarms.js) and sends the times that are coming. Also watches for a program that streams, for streamer mode.
/// </summary>
partial class MainForm
{
    sealed record Alarm(string Id, string Name, long At, string Kind);
    List<Alarm> alarms = [];
    bool alarmSound = true, streamSeen;
    System.Windows.Forms.Timer? alarmTick, streamTick;
    static readonly string[] Streamers = ["obs64", "obs32", "Streamlabs OBS", "Streamlabs Desktop", "XSplit.Core", "TikTok LIVE Studio", "PRISMLiveStudio"];

    bool OnAlarmMessage(JsonObject m)
    {
        switch (m["type"]?.ToString())
        {
            case "alarms":
                alarmSound = m["sound"]?.GetValue<bool>() != false;
                alarms = (m["list"] as JsonArray ?? []).OfType<JsonObject>().Take(200)
                    .Select(a => new Alarm(a["id"]?.ToString() ?? "", a["name"]?.ToString() ?? "", (long)(a["at"]?.GetValue<double>() ?? 0), a["kind"]?.ToString() ?? "")).ToList();
                alarmTick ??= NewTick(1000, CheckAlarms);
                alarmTick.Enabled = alarms.Count > 0;
                return true;
            case "streamWatch":
                streamTick ??= NewTick(8000, () => _ = CheckStream());
                streamTick.Enabled = m["on"]?.GetValue<bool>() == true;
                streamSeen = false;
                if (streamTick.Enabled) _ = CheckStream();
                return true;
        }
        return false;
    }

    static System.Windows.Forms.Timer NewTick(int ms, Action run)
    {
        var t = new System.Windows.Forms.Timer { Interval = ms };
        t.Tick += (_, _) => run();
        return t;
    }

    void CheckAlarms()
    {
        long now = DateTimeOffset.Now.ToUnixTimeMilliseconds();
        foreach (var a in alarms.Where(a => a.At <= now).ToArray())
        {
            alarms.Remove(a);
            if (now - a.At > 10 * 60_000) continue; // the PC was asleep when it was due
            Send(new JsonObject { ["type"] = "alarm", ["id"] = a.Id, ["name"] = a.Name });
            if (mode == "home" && ContainsFocus && !pageAsleep) continue; // the page shows it
            try { if (alarmSound) System.Media.SystemSounds.Exclamation.Play(); } catch { }
            tray.ShowBalloonTip(10000, a.Name == "" ? "Timer" : a.Name, a.Kind == "alarm" ? "It is " + DateTime.Now.ToString("HH:mm") + "." : "Time is up.", ToolTipIcon.Info);
        }
        if (alarms.Count == 0 && alarmTick != null) alarmTick.Enabled = false;
    }

    async Task CheckStream()
    {
        bool on = await Task.Run(() => Streamers.Any(n => { var l = Process.GetProcessesByName(n); foreach (var p in l) p.Dispose(); return l.Length > 0; }));
        if (on == streamSeen || IsDisposed) return;
        streamSeen = on;
        Send(new JsonObject { ["type"] = "streaming", ["on"] = on });
    }
}
