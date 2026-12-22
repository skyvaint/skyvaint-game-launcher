using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>Console, Controllers: what each button does in PCSX2 (PlayStation 2) and Dolphin (GameCube), read from and written to the
/// emulators' own settings. Only while the emulator is closed, since it writes its settings again when it ends. The file is
/// copied to backups\pads before the first change of a run, and "Put it back" takes the player's part from there.</summary>
partial class MainForm
{
    static readonly HashSet<string> Ps2Keys = ["Up", "Right", "Down", "Left", "Triangle", "Circle", "Cross", "Square", "Select", "Start", "L1", "L2", "R1", "R2", "L3", "R3", "LUp", "LRight", "LDown", "LLeft", "RUp", "RRight", "RDown", "RLeft"];
    static readonly (string Key, string Input)[] GcMap =
    [
        ("Buttons/A", "Button A"), ("Buttons/B", "Button B"), ("Buttons/X", "Button X"), ("Buttons/Y", "Button Y"), ("Buttons/Z", "Shoulder R"), ("Buttons/Start", "Start"),
        ("Main Stick/Up", "Left Y+"), ("Main Stick/Down", "Left Y-"), ("Main Stick/Left", "Left X-"), ("Main Stick/Right", "Left X+"),
        ("C-Stick/Up", "Right Y+"), ("C-Stick/Down", "Right Y-"), ("C-Stick/Left", "Right X-"), ("C-Stick/Right", "Right X+"),
        ("Triggers/L", "Trigger L"), ("Triggers/R", "Trigger R"), ("Triggers/L-Analog", "Trigger L"), ("Triggers/R-Analog", "Trigger R"),
        ("D-Pad/Up", "Pad N"), ("D-Pad/Down", "Pad S"), ("D-Pad/Left", "Pad W"), ("D-Pad/Right", "Pad E"),
    ];
    static readonly Dictionary<string, string> padCopies = new(); // settings file -> the copy made before this run's first change
    static readonly object padGate = new();

    async Task Pads(JsonObject m)
    {
        var ask = (JsonObject)m.DeepClone();
        JsonObject reply;
        try { reply = await Task.Run(() => { lock (padGate) return PadsDo(ask); }); }
        catch (Exception ex) { reply = new JsonObject { ["ok"] = false, ["error"] = ex.Message }; StartupGuard.Log("Controllers: " + ex.Message); }
        reply["type"] = "pads";
        reply["token"] = m["token"]?.ToString() ?? "";
        Send(reply);
    }

    static bool Runs(string start) => Process.GetProcesses().Any(p => { using (p) try { return p.ProcessName.StartsWith(start, StringComparison.OrdinalIgnoreCase); } catch { return false; } });

    static JsonObject PadsDo(JsonObject m)
    {
        string op = m["op"]?.ToString() ?? "state", emu = m["emu"]?.ToString() ?? "";
        var own = ReadJson(DiscsPath)?["emulators"];
        string? ps2 = Emulators.FindPcsx2(own?["ps2"]?.ToString()), gc = Emulators.FindDolphin(own?["gc"]?.ToString());
        string ps2Ini = ps2 == null ? "" : Path.Combine(Emulators.Pcsx2Dir(ps2), "inis", "PCSX2.ini"), gcDir = gc == null ? "" : Path.Combine(Emulators.DolphinUserDir(gc), "Config"), gcIni = gc == null ? "" : Path.Combine(gcDir, "GCPadNew.ini");
        bool ps2Runs = Runs("pcsx2"), gcRuns = Runs("dolphin");

        if (op != "state")
        {
            bool isPs2 = emu == "pcsx2";
            if (!isPs2 && emu != "dolphin") throw new Exception("Not something this page does.");
            var name = isPs2 ? "PCSX2" : "Dolphin";
            if ((isPs2 ? ps2 : gc) == null) throw new Exception($"{name} was not found. Choose where it is under Discs, Folders and emulators.");
            if (isPs2 ? ps2Runs : gcRuns) throw new Exception($"Close {name} first: it would write its old settings back when it ends.");
            var ini = isPs2 ? ps2Ini : gcIni;
            if (isPs2 && !File.Exists(ini)) throw new Exception("Open PCSX2 once first, so it makes its settings.");
            int player = (int)Long(m["player"]), device = (int)Long(m["device"]);
            if (player < 1 || player > (isPs2 ? 2 : 4) || device is < 0 or > 7) throw new Exception("There is no such player.");
            string section = (isPs2 ? "Pad" : "GCPad") + player, dev = "SDL-" + device + "/", key = m["key"]?.ToString() ?? "", value = m["value"]?.ToString() ?? "";
            var lines = Emulators.SectionLines(ini, section);
            static string KeyOf(string l) => l.Split('=')[0].Trim();
            static string ValueOf(string l) => l.Contains('=') ? l[(l.IndexOf('=') + 1)..].Trim() : "";
            bool FromPad(string l) => Regex.IsMatch(ValueOf(l), @"^(SDL|XInput|DInput)-");
            void Put(string k, string v, bool same) // same: takes the place of the lines of its own kind (controller or keyboard) only
            {
                int at = lines.FindIndex(l => KeyOf(l).Equals(k, StringComparison.OrdinalIgnoreCase));
                bool pad = m["keyboard"]?.GetValue<bool>() != true;
                lines.RemoveAll(l => KeyOf(l).Equals(k, StringComparison.OrdinalIgnoreCase) && (!same || FromPad(l) == pad));
                if (v != "") lines.Insert(at < 0 || at > lines.Count ? lines.Count : at, $"{k} = {v}");
            }
            switch (op)
            {
                case "use" when isPs2:
                    lines.RemoveAll(l => Emulators.PadMap.Any(p => p.key == KeyOf(l)) && FromPad(l));
                    Put("Type", "DualShock2", false);
                    lines.AddRange(Emulators.PadMap.Select(p => $"{p.key} = {dev}{p.input}"));
                    break;
                case "use":
                    if (device > 3) throw new Exception("Dolphin takes controllers 1 to 4.");
                    lines.RemoveAll(l => !KeyOf(l).StartsWith("Triforce/"));
                    lines.InsertRange(0, new[] { $"Device = XInput/{device}/Gamepad" }.Concat(GcMap.Select(g => $"{g.Key} = `{g.Input}`")).Concat(["Main Stick/Dead Zone = 12.", "C-Stick/Dead Zone = 12.", "Rumble/Motor = `Motor L` | `Motor R`"]));
                    break;
                case "off":
                    if (isPs2) { lines.RemoveAll(l => Emulators.PadMap.Any(p => p.key == KeyOf(l)) && FromPad(l)); if (player > 1) Put("Type", "None", false); }
                    break;
                case "bind" when isPs2:
                    if (!Ps2Keys.Contains(key) || !Regex.IsMatch(value, m["keyboard"]?.GetValue<bool>() == true ? @"^(Keyboard/[A-Za-z0-9]{1,16})?$" : @"^([+-]?[A-Za-z]{2,16})?$")) throw new Exception("That button cannot be used.");
                    Put(key, value == "" || m["keyboard"]?.GetValue<bool>() == true ? value : dev + value, true);
                    if (value != "" && !lines.Any(l => KeyOf(l) == "Type" && ValueOf(l) == "DualShock2")) Put("Type", "DualShock2", false);
                    break;
                case "bind":
                    if (!GcMap.Any(g => g.Key == key) || !Regex.IsMatch(value, @"^[A-Za-z]{0,8}( [A-Za-z][+-]?)?$")) throw new Exception("That button cannot be used.");
                    if (!lines.Any(l => KeyOf(l) == "Device" && ValueOf(l).StartsWith("XInput/"))) throw new Exception("Press Use this controller first.");
                    Put(key, value == "" ? "" : $"`{value}`", false);
                    if (key is "Triggers/L" or "Triggers/R") Put(key + "-Analog", value == "" ? "" : $"`{value}`", false);
                    break;
                case "undo":
                    if (!padCopies.TryGetValue(ini, out var copy) || !File.Exists(copy)) throw new Exception("Nothing was changed since skyvaint started.");
                    lines = Emulators.SectionLines(copy, section);
                    break;
                default: throw new Exception("Not something this page does.");
            }
            if (op != "undo" && !padCopies.ContainsKey(ini) && File.Exists(ini))
            {
                var dir = Path.Combine(DataSafety.BackupDir, "pads");
                Directory.CreateDirectory(dir);
                var copy = Path.Combine(dir, $"{DateTime.Now:yyyyMMdd-HHmmss}-{Path.GetFileName(ini)}");
                File.Copy(ini, copy, true);
                padCopies[ini] = copy;
            }
            Emulators.WriteSection(ini, section, lines);
            if (isPs2 && op is "use" or "bind") Emulators.SetIni(ps2Ini, "InputSources", new Dictionary<string, string> { ["SDL"] = "true" });
            // The socket the pad is plugged into: 6 is a GameCube controller, 0 nothing.
            if (!isPs2 && (op == "use" || (op == "off" && player > 1))) Emulators.SetDolphinIni(gc!, "Core", new Dictionary<string, string> { ["SIDevice" + (player - 1)] = op == "use" ? "6" : "0" });
        }

        JsonObject Players(string ini, string section, int count, Func<int, bool> on)
        {
            var o = new JsonObject();
            for (int i = 1; i <= count; i++)
            {
                var keys = new JsonObject();
                foreach (var l in Emulators.SectionLines(ini, section + i))
                {
                    int e = l.IndexOf('=');
                    if (e < 1) continue;
                    var k = l[..e].Trim();
                    if (keys[k] is JsonArray a) a.Add(l[(e + 1)..].Trim()); else keys[k] = new JsonArray(l[(e + 1)..].Trim());
                }
                o[i.ToString()] = new JsonObject { ["on"] = on(i), ["keys"] = keys };
            }
            return o;
        }
        return new JsonObject
        {
            ["ok"] = true,
            ["pcsx2"] = new JsonObject { ["found"] = ps2 != null, ["runs"] = ps2Runs, ["undo"] = padCopies.ContainsKey(ps2Ini), ["players"] = Players(ps2Ini, "Pad", 2, i => ps2 != null && (Emulators.GetIni(ps2Ini, "Pad" + i, "Type") ?? (i == 1 ? "DualShock2" : "None")) != "None") },
            ["dolphin"] = new JsonObject { ["found"] = gc != null, ["runs"] = gcRuns, ["undo"] = padCopies.ContainsKey(gcIni), ["players"] = Players(gcIni, "GCPad", 4, i => gc != null && (Emulators.GetIni(Path.Combine(gcDir, "Dolphin.ini"), "Core", "SIDevice" + (i - 1)) ?? (i == 1 ? "6" : "0")) != "0") },
            ["parsec"] = new JsonObject { ["found"] = Emulators.FindParsec() != null, ["runs"] = Runs("parsecd") },
        };
    }
}
