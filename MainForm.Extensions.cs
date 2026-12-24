using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;

namespace Skyvaint;

// Browser extensions, unpacked in a folder on this PC (Browser → Extensions, Settings → Browser). They live in the
// "web" profile only, so they never touch Skyvaint's own page or the Roblox sign-ins. The engine remembers which are
// added and whether they are on; data\extensions.json only adds what the engine does not tell: the folder of each.
public sealed partial class MainForm
{
    /// <summary>A settings file as it is on the disk, for what has to be known before there is a window.</summary>
    internal static JsonObject? Peek(string name) => ReadJson(Path.Combine(DataDir, name));

    static string ExtensionsPath => Path.Combine(DataDir, "extensions.json");
    readonly SemaphoreSlim extGate = new(1, 1); // one change at a time, so two quick clicks cannot cross

    bool OnExtensionMessage(JsonObject m)
    {
        switch (m["type"]?.ToString())
        {
            case "webExtension":
                _ = ExtensionOp(m);
                return true;

            // Stats, This PC: the sampler's newest reading. Asking keeps it running; it stops when nobody looks.
            case "pcNow":
                var token = m["token"]?.DeepClone();
                _ = Task.Run(() => Sampler.ToJson(Sampler.Latest)).ContinueWith(t =>
                {
                    if (t.Status != TaskStatus.RanToCompletion) { StartupGuard.Log("This PC now", t.Exception!); return; } // the page says "no answer" by itself
                    var o = t.Result; o["type"] = "pc"; o["token"] = token;
                    try { BeginInvoke(() => Send(o)); } catch (InvalidOperationException) { } // the window is closing
                });
                return true;
        }
        return false;
    }

    /// <summary>What its manifest says: its picture, and the small page behind its button.</summary>
    static (string? icon, string? popup) ExtensionFace(string folder)
    {
        try
        {
            var j = JsonNode.Parse(File.ReadAllText(Path.Combine(folder, "manifest.json")), documentOptions: new System.Text.Json.JsonDocumentOptions { CommentHandling = System.Text.Json.JsonCommentHandling.Skip, AllowTrailingCommas = true });
            var act = j?["action"] ?? j?["browser_action"];
            string? icon = null;
            var best = (j?["icons"] as JsonObject)?.Where(i => int.TryParse(i.Key, out _)).OrderBy(i => Math.Abs(int.Parse(i.Key) - 32)).FirstOrDefault().Value?.ToString();
            if (best != null)
            {
                var root = Path.GetFullPath(folder) + Path.DirectorySeparatorChar;
                var file = Path.GetFullPath(Path.Combine(root, best.TrimStart('/')));
                if (file.StartsWith(root, StringComparison.OrdinalIgnoreCase) && File.Exists(file)) using (var s = File.OpenRead(file)) icon = BrIconData(s);
            }
            var popup = act?["default_popup"]?.ToString()?.TrimStart('/');
            return (icon, string.IsNullOrEmpty(popup) || popup.Contains(':') ? null : popup);
        }
        catch { return (null, null); }
    }

    async Task ExtensionOp(JsonObject m)
    {
        string op = m["op"]?.ToString() ?? "list", id = m["id"]?.ToString() ?? "", error = "";
        var items = new JsonArray();
        await extGate.WaitAsync();
        try
        {
            var folders = ReadJson(ExtensionsPath)?["folders"]?.DeepClone() as JsonObject ?? new JsonObject();
            bool answered = false;
            await BrWithCore(async core =>
            {
                var profile = core.Profile;
                try
                {
                    if (op == "add")
                    {
                        var folder = m["path"]?.ToString() ?? "";
                        if (!File.Exists(Path.Combine(folder, "manifest.json"))) error = "There is no manifest.json in that folder. Unpack the extension first, then choose the folder that holds it.";
                        else { var added = await profile.AddBrowserExtensionAsync(folder); folders[added.Id] = folder; }
                    }
                    else if (op is "on" or "remove")
                    {
                        var one = (await profile.GetBrowserExtensionsAsync()).FirstOrDefault(x => x.Id == id);
                        if (op == "on") { if (one != null) await one.EnableAsync(m["on"]?.GetValue<bool>() ?? true); else error = "That extension is not loaded."; }
                        else { if (one != null) await one.RemoveAsync(); folders.Remove(id); }
                    }
                }
                catch (Exception ex) { StartupGuard.Log("Extension: " + op, ex); error = "The extension was not accepted: " + ex.Message; }

                var loaded = await profile.GetBrowserExtensionsAsync();
                // The engine lists its own parts too (the PDF reader and such): only what was added here is shown.
                foreach (var x in loaded.Where(x => folders.ContainsKey(x.Id)))
                    {
                    var (icon, popup) = ExtensionFace(folders[x.Id]!.ToString());
                    items.Add(new JsonObject { ["id"] = x.Id, ["name"] = x.Name, ["path"] = folders[x.Id]!.ToString(), ["on"] = x.IsEnabled, ["icon"] = icon, ["popup"] = popup });
                }
                foreach (var (key, folder) in folders.Where(f => loaded.All(x => x.Id != f.Key)).ToList())
                    items.Add(new JsonObject { ["id"] = key, ["name"] = Path.GetFileName(folder?.ToString() ?? key), ["path"] = folder?.ToString(), ["on"] = false, ["error"] = Directory.Exists(folder?.ToString()) ? "Not loaded. Remove it and add its folder again." : "Its folder is gone: " + folder });
                answered = true;
            });
            if (!answered && error == "") error = "The browser could not start, so extensions can't be read.";
            if (error == "" && op is "add" or "remove") WriteJson(ExtensionsPath, new JsonObject { ["v"] = 1, ["folders"] = folders });
        }
        catch (Exception ex) { StartupGuard.Log("Extensions", ex); if (error == "") error = ex.Message; }
        finally { extGate.Release(); }

        var reply = new JsonObject { ["type"] = "webExtension", ["token"] = m["token"]?.DeepClone(), ["items"] = items };
        if (error != "") reply["error"] = error;
        Send(reply);
    }
}
