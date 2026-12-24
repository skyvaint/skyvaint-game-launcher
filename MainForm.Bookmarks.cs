using System.IO;
using System.Text.Json.Nodes;

namespace Skyvaint;

// Bookmarks that came from another browser look here as they did there: what was on its bar lies loose on this one, in the
// same order and with the same icons. Bookmarks and their icons are only read, in a copy of the other browser's files.
public sealed partial class MainForm
{
    int brTidied; // kept in browser.json: 1 once the bar was put in order

    async Task BrTidyMarks()
    {
        try
        {
            bool sort = brTidied < 1;
            var have = brBookmarks.Select(b => (url: b["url"]?.ToString() ?? "", folder: b["folder"]?.ToString() ?? "")).ToList();
            var bare = brBookmarks.Where(b => (b["icon"]?.ToString() ?? "") == "").Select(b => b["url"]?.ToString() ?? "").ToHashSet();
            if (have.Count == 0) { brTidied = 1; return; }
            var (lists, icons) = await Task.Run(() =>
            {
                var sources = BrSources().Where(s => !s.Firefox).ToList();
                var from = new List<List<(string url, string title, string folder)>>();
                if (sort) foreach (var s in sources) if (have.Any(b => b.folder == s.Name || b.folder.StartsWith(s.Name + " / "))) from.Add(BrChromiumBookmarks(s));
                foreach (var l in from) foreach (var b in l) if (b.folder == "") bare.Add(b.url);
                var found = new Dictionary<string, string>();
                foreach (var s in sources) BrForeignIcons(s, bare, found);
                return (from, found);
            });
            if (quitting || IsDisposed) return;
            bool changed = false;
            foreach (var list in lists)
            {
                var order = new List<JsonObject>();
                foreach (var (url, title, folder) in list)
                {
                    var b = brBookmarks.Find(x => x["url"]?.ToString() == url);
                    if (b == null && folder != "") continue; // only the bar is made whole again
                    b ??= new JsonObject { ["id"] = "b" + DateTimeOffset.Now.ToUnixTimeMilliseconds().ToString("x") + (++brSeq), ["title"] = title is { Length: > 0 } ? title : BrHost(url), ["url"] = url };
                    b["folder"] = folder;
                    if (!order.Contains(b)) order.Add(b);
                }
                brBookmarks.RemoveAll(order.Contains);
                brBookmarks.InsertRange(0, order);
                changed = true;
            }
            foreach (var b in brBookmarks)
                if ((b["icon"]?.ToString() ?? "") == "" && icons.TryGetValue(b["url"]?.ToString() ?? "", out var icon)) { b["icon"] = icon; changed = true; }
            if (sort) brTidied = 1;
            if (changed) BrPush();
            if (changed || sort) BrSaveSoon();
        }
        catch (Exception ex) { StartupGuard.Log("Bookmarks bar", ex); }
    }

    /// <summary>The icons another browser shows beside these addresses, as small pictures.</summary>
    static void BrForeignIcons(BrSource s, HashSet<string> urls, Dictionary<string, string> found)
    {
        if (urls.All(found.ContainsKey)) return;
        BrReadDb(Path.Combine(s.Dir, "Favicons"), db =>
        {
            foreach (var url in urls.Where(u => !found.ContainsKey(u)))
            {
                using var c = db.CreateCommand();
                c.CommandText = "SELECT b.image_data FROM icon_mapping m JOIN favicon_bitmaps b ON b.icon_id = m.icon_id WHERE m.page_url = $u AND b.image_data IS NOT NULL ORDER BY b.width >= 32 DESC, ABS(b.width - 32) LIMIT 1";
                c.Parameters.AddWithValue("$u", url);
                if (c.ExecuteScalar() is byte[] { Length: > 0 } data && BrIconData(new MemoryStream(data)) is { } icon) found[url] = icon;
            }
            return true;
        }, false);
    }
}
