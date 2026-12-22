using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>The Riot Client's own sign-in, kept once per account so a game can start as whoever you choose. You sign in
/// in the Riot Client; what it leaves on this PC is copied, sealed to this Windows user (as EpicAccounts does), and put
/// back when you switch. skyvaint never sees a password and never sends any of it anywhere.</summary>
internal static class RiotAccounts
{
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Riot Games", "Riot Client", "Data");
    static readonly string Main = Path.Combine(Data, "RiotGamesPrivateSettings.yaml");
    // Everything that makes up a sign-in, relative to Data. RiotClientSettings.yaml (region, updates) is left alone.
    static readonly string[] Files = ["RiotGamesPrivateSettings.yaml", "RiotClientPrivateSettings.yaml"];
    static readonly string[] Folders = ["Cookies", "Sessions"];
    static readonly string[] Client = ["RiotClientServices", "RiotClientUx", "RiotClientUxRender", "RiotClientCrashHandler", "Riot Client"];
    static readonly Dictionary<string, string> Playing = new()
    {
        ["VALORANT-Win64-Shipping"] = "VALORANT", ["League of Legends"] = "League of Legends", ["LeagueClientUx"] = "League of Legends",
        ["LeagueClient"] = "League of Legends", ["LoR"] = "Legends of Runeterra", ["Lion-Win64-Shipping"] = "2XKO",
    };

    public static string? ClientPath() => GameScanner.RiotClient();
    public static bool Installed => ClientPath() != null;
    public static bool Running => Any("RiotClientServices");
    public static string? GameRunning() => Playing.FirstOrDefault(p => Any(p.Key)).Value;

    static bool Any(string name)
    {
        var l = Process.GetProcessesByName(name);
        foreach (var p in l) p.Dispose();
        return l.Length > 0;
    }

    static string Read(string file)
    {
        try
        {
            using var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var r = new StreamReader(fs);
            return r.ReadToEnd();
        }
        catch { return ""; }
    }

    // Signed out, the file says "riot-client: null" and has no session cookie.
    static bool IsRemembered(string yaml) =>
        Regex.IsMatch(yaml, @"^\s*id_token:\s*""?[\w-]{20,}\.", RegexOptions.Multiline) || Regex.IsMatch(yaml, @"name:\s*""?ssid""?\s*$", RegexOptions.Multiline);

    public static bool HasRememberedLogin() => IsRemembered(Read(Main));

    /// <summary>Which player is signed in: the "sub" of the sign-in, only used to tell the saved accounts apart.</summary>
    public static string? CurrentId() => IdOf(Read(Main));

    static string? IdOf(string yaml)
    {
        try
        {
            var token = Regex.Match(yaml, @"^\s*id_token:\s*""?[\w-]+\.([\w-]+)\.", RegexOptions.Multiline);
            if (token.Success)
            {
                var part = token.Groups[1].Value.Replace('-', '+').Replace('_', '/');
                var json = Encoding.UTF8.GetString(Convert.FromBase64String(part.PadRight((part.Length + 3) / 4 * 4, '=')));
                if (JsonNode.Parse(json)?["sub"]?.ToString() is { Length: > 0 } sub) return sub.ToLowerInvariant();
            }
            // The older shape: a list of cookies, one of them called "sub".
            foreach (var cookie in Regex.Split(yaml, @"^\s*-\s*$|^\s*-\s+(?=\w+:)", RegexOptions.Multiline))
                if (Regex.IsMatch(cookie, @"name:\s*""?sub""?\s*$", RegexOptions.Multiline) && Regex.Match(cookie, @"value:\s*""?([\w-]{8,})") is { Success: true } v)
                    return v.Groups[1].Value.ToLowerInvariant();
        }
        catch { }
        return null;
    }

    static string SnapshotPath(string dir, string id) => Path.Combine(dir, new string(id.Where(char.IsLetterOrDigit).Take(40).ToArray()) + ".bin");
    public static bool HasSnapshot(string dir, string id) => File.Exists(SnapshotPath(dir, id));

    static JsonObject? Open(string dir, string id)
    {
        try { return JsonNode.Parse(ProtectedData.Unprotect(File.ReadAllBytes(SnapshotPath(dir, id)), null, DataProtectionScope.CurrentUser)) as JsonObject; }
        catch { return null; }
    }

    public static bool SnapshotUsable(string dir, string id)
    {
        try { return HasSnapshot(dir, id) && Open(dir, id)?["files"]?[Files[0]]?.ToString() is { } b && IsRemembered(Encoding.UTF8.GetString(Convert.FromBase64String(b))); }
        catch { return false; }
    }

    static IEnumerable<string> Present()
    {
        foreach (var f in Files) if (File.Exists(Path.Combine(Data, f))) yield return f;
        foreach (var d in Folders)
            if (Directory.Exists(Path.Combine(Data, d)))
                foreach (var f in Directory.GetFiles(Path.Combine(Data, d), "*", SearchOption.AllDirectories)) yield return Path.GetRelativePath(Data, f);
    }

    public static void Capture(string dir, string id)
    {
        if (!HasRememberedLogin()) throw new Exception("The Riot Client isn't remembering a sign-in right now. Sign in there with \"Stay signed in\" ticked, then save again.");
        var files = new JsonObject();
        foreach (var f in Present())
        {
            using var fs = new FileStream(Path.Combine(Data, f), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (fs.Length > 2_000_000) continue;
            using var all = new MemoryStream();
            fs.CopyTo(all);
            files[f] = Convert.ToBase64String(all.ToArray());
        }
        Directory.CreateDirectory(dir);
        var snap = new JsonObject { ["v"] = 1, ["files"] = files };
        var path = SnapshotPath(dir, id);
        File.WriteAllBytes(path + ".new", ProtectedData.Protect(Encoding.UTF8.GetBytes(snap.ToJsonString()), null, DataProtectionScope.CurrentUser));
        File.Move(path + ".new", path, overwrite: true); // a full disk never costs the copy that was there
    }

    public static void Remove(string dir, string id) { try { File.Delete(SnapshotPath(dir, id)); } catch { } }

    /// <summary>The Riot Client must be closed: it writes these files when it quits.</summary>
    public static void Restore(string dir, string id)
    {
        if (Open(dir, id)?["files"] is not JsonObject files || files.Count == 0) throw new Exception("That account has no saved sign-in. Save it again in Settings, Accounts.");
        ClearLogin();
        var root = Path.GetFullPath(Data) + Path.DirectorySeparatorChar;
        foreach (var (name, body) in files)
        {
            var to = Path.GetFullPath(Path.Combine(Data, name));
            if (!to.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(to)!);
            File.WriteAllBytes(to, Convert.FromBase64String(body!.ToString()));
        }
    }

    public static void ClearLogin()
    {
        foreach (var f in Present().ToList()) File.Delete(Path.Combine(Data, f));
    }

    public static async Task Close()
    {
        var procs = Client.SelectMany(Process.GetProcessesByName).ToList();
        foreach (var p in procs) try { p.Kill(); } catch { }
        foreach (var p in procs)
        {
            try { using var t = new CancellationTokenSource(6000); await p.WaitForExitAsync(t.Token); } catch { }
            p.Dispose();
        }
        if (procs.Count > 0) await Task.Delay(500);
        if (Running) throw new Exception("The Riot Client did not close. Quit it from the tray, then try again.");
    }

    public static void Open()
    {
        var exe = ClientPath() ?? throw new Exception("The Riot Client doesn't look installed.");
        Detached.Start(new ProcessStartInfo(exe) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(exe) });
    }
}
