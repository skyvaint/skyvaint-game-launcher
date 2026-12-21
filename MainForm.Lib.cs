using System.Collections.Concurrent;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;

namespace Skyvaint;

// Media: the sounds, videos and pictures in the folders you choose. Files are only read. The page never names a path to
// get at a file: it gets a key for each file a listing found, and only those keys are answered.
//
//   lib {op places}                    => lib {places [{id, name, path}]}
//   lib {op pick}                      => lib {path}              the folder window
//   lib {op list, folder, kind}        => lib {items [{k, name, dir, size, at}], more, error}   kind: sound | video | picture
//   lib {op reveal|open|copyPath|copyFile, k}
//   lib {op save, name, data, filter}  => lib {ok, name, k}       data: a data: address made by the page (a picture, a sound)
//
//   https://lib.skyvaint.example/f/<k>/<name>   the file         /t/<k>   a small picture of it      /c/<file>   previews
public sealed partial class MainForm
{
    const string LibHost = "lib.skyvaint.example";
    const int LibMost = 5000;

    static readonly Dictionary<string, string[]> LibKinds = new()
    {
        ["sound"] = [".mp3", ".ogg", ".wav", ".flac", ".m4a", ".aac", ".opus"],
        ["video"] = [".mp4", ".webm", ".mov", ".m4v", ".mkv"],
        ["picture"] = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".avif", ".ico"],
    };

    static readonly ConcurrentDictionary<string, string> libFiles = new();
    static readonly HashSet<string> libPicked = new(StringComparer.OrdinalIgnoreCase);

    static List<(string Id, string Name, string Path)> LibPlaces()
    {
        string f(Environment.SpecialFolder x) => Environment.GetFolderPath(x);
        var l = new List<(string, string, string)>
        {
            ("music", "Music", f(Environment.SpecialFolder.MyMusic)), ("videos", "Videos", f(Environment.SpecialFolder.MyVideos)), ("pictures", "Pictures", f(Environment.SpecialFolder.MyPictures)),
            ("downloads", "Downloads", WindowsDownloads()), ("desktop", "Desktop", f(Environment.SpecialFolder.DesktopDirectory)),
            ("windows", "Windows sounds", Path.Combine(f(Environment.SpecialFolder.Windows), "Media")),
        };
        return l.Where(x => x.Item3 != "" && Directory.Exists(x.Item3)).ToList();
    }

    /// <summary>The folder itself or anything in it, if it is one you chose, one of Windows' own media folders, or in the settings.</summary>
    bool LibMay(string folder)
    {
        string full; try { full = Path.GetFullPath(folder).TrimEnd('\\'); } catch { return false; }
        if (full.Length <= 3 || full.StartsWith(@"\\")) return false;
        var roots = LibPlaces().Select(p => p.Path).Concat(libPicked)
            .Concat((config?["skyvaint"]?["media"]?["folders"] as JsonArray)?.Select(x => (x as JsonObject)?["path"]?.ToString() ?? "").Where(x => x.Length > 3) ?? []);
        return Inside(full, roots.Select(r => { try { return Path.GetFullPath(r).TrimEnd('\\'); } catch { return "?"; } }));
    }

    static string LibKey(string path)
    {
        var k = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(path.ToLowerInvariant())), 0, 9).ToLowerInvariant();
        libFiles[k] = path; return k;
    }

    bool OnLibMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "lib") return false;
        string Str(string key) => m[key]?.ToString() ?? "";
        void Reply(JsonObject o) { o["type"] = "lib"; o["token"] = m["token"]?.DeepClone(); Send(o); }
        string file = libFiles.TryGetValue(Str("k"), out var p) ? p : "";
        try
        {
            switch (Str("op"))
            {
                case "places":
                    Reply(new JsonObject { ["places"] = new JsonArray(LibPlaces().Select(x => (JsonNode)new JsonObject { ["id"] = x.Id, ["name"] = x.Name, ["path"] = x.Path }).ToArray()) });
                    break;
                case "pick":
                {
                    using var dlg = new FolderBrowserDialog { Description = "Choose a folder with sounds, videos or pictures", UseDescriptionForTitle = true };
                    if (dlg.ShowDialog(this) != DialogResult.OK) { Reply(new JsonObject { ["path"] = "" }); break; }
                    var full = Path.GetFullPath(dlg.SelectedPath).TrimEnd('\\');
                    if (full.Length <= 3) { Reply(new JsonObject { ["path"] = "", ["error"] = "A whole drive is too much. Choose a folder on it." }); break; }
                    libPicked.Add(full);
                    Reply(new JsonObject { ["path"] = full, ["name"] = Path.GetFileName(full) });
                    break;
                }
                case "list":
                    _ = LibList(Str("folder"), Str("kind"), Reply);
                    break;
                case "reveal":
                    if (File.Exists(file)) Process.Start("explorer.exe", $"/select,\"{file}\"")?.Dispose();
                    break;
                case "open":
                    if (File.Exists(file)) Detached.Start(new ProcessStartInfo(file) { UseShellExecute = true });
                    break;
                case "copyPath":
                    if (file != "") Clipboard.SetText(file);
                    break;
                case "copyFile":
                    if (File.Exists(file)) Clipboard.SetFileDropList(new StringCollection { file });
                    break;
                case "save":
                    LibSave(Str("name"), Str("data"), Reply);
                    break;
            }
        }
        catch (Exception ex) { StartupGuard.Log("Media: " + Str("op"), ex); Reply(new JsonObject { ["ok"] = false, ["error"] = ex.Message }); }
        return true;
    }

    async Task LibList(string folder, string kind, Action<JsonObject> reply)
    {
        if (!LibKinds.TryGetValue(kind, out var exts)) { reply(new JsonObject { ["items"] = new JsonArray(), ["error"] = "Unknown kind" }); return; }
        if (!LibMay(folder)) { reply(new JsonObject { ["items"] = new JsonArray(), ["error"] = "That folder is not one you chose." }); return; }
        if (!Directory.Exists(folder)) { reply(new JsonObject { ["items"] = new JsonArray(), ["error"] = "That folder is gone, or its drive is not connected." }); return; }
        var result = await Task.Run(() =>
        {
            var set = exts.ToHashSet(StringComparer.OrdinalIgnoreCase); var found = new List<FileInfo>(); bool more = false; var end = Stopwatch.StartNew();
            var how = new EnumerationOptions { IgnoreInaccessible = true, RecurseSubdirectories = true, MaxRecursionDepth = 7, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint };
            try
            {
                foreach (var f in new DirectoryInfo(folder).EnumerateFiles("*", how))
                {
                    if (set.Contains(f.Extension)) found.Add(f);
                    if (found.Count >= LibMost || end.ElapsedMilliseconds > 12000) { more = true; break; }
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { more = true; }
            var items = new JsonArray(); int root = Path.GetFullPath(folder).TrimEnd('\\').Length;
            foreach (var f in found.OrderByDescending(f => f.LastWriteTimeUtc))
                items.Add(new JsonObject { ["k"] = LibKey(f.FullName), ["name"] = f.Name, ["dir"] = (f.DirectoryName ?? "").Length > root ? f.DirectoryName![(root + 1)..] : "", ["size"] = f.Length, ["at"] = new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds() });
            return new JsonObject { ["items"] = items, ["more"] = more };
        });
        reply(result);
    }

    static readonly Dictionary<string, (string Ext, string Filter, Environment.SpecialFolder Where)> LibSaves = new()
    {
        ["image/png"] = (".png", "Picture|*.png", Environment.SpecialFolder.MyPictures), ["image/jpeg"] = (".jpg", "Picture|*.jpg", Environment.SpecialFolder.MyPictures), ["image/webp"] = (".webp", "Picture|*.webp", Environment.SpecialFolder.MyPictures),
        ["audio/wav"] = (".wav", "Sound|*.wav", Environment.SpecialFolder.MyMusic), ["video/webm"] = (".webm", "Video|*.webm", Environment.SpecialFolder.MyVideos),
        ["application/json"] = (".json", "JSON|*.json", Environment.SpecialFolder.MyDocuments), ["text/plain"] = (".txt", "Text|*.txt;*.luau;*.lua|All files|*.*", Environment.SpecialFolder.MyDocuments),
    };

    void LibSave(string name, string data, Action<JsonObject> reply)
    {
        var m = Regex.Match(data[..Math.Min(data.Length, 80)], @"^data:([a-z]+/[a-z0-9.+-]+)(;[a-z0-9=-]+)*;base64,");
        if (!m.Success || !LibSaves.TryGetValue(m.Groups[1].Value, out var how)) throw new InvalidDataException("There is nothing to save.");
        if (data.Length > 160_000_000) throw new InvalidDataException("That is too big to save from here.");
        var bytes = Convert.FromBase64String(data[m.Length..]);
        var clean = string.Concat(name.Split(Path.GetInvalidFileNameChars())).Trim(); if (clean == "") clean = "skyvaint";
        using var dlg = new SaveFileDialog { FileName = Path.HasExtension(clean) ? clean : clean + how.Ext, Filter = how.Filter, InitialDirectory = Environment.GetFolderPath(how.Where), OverwritePrompt = true };
        if (dlg.ShowDialog(this) != DialogResult.OK) { reply(new JsonObject { ["ok"] = false }); return; }
        File.WriteAllBytes(dlg.FileName, bytes);
        reply(new JsonObject { ["ok"] = true, ["name"] = Path.GetFileName(dlg.FileName), ["k"] = LibKey(dlg.FileName) });
    }

    // ---------- the files themselves ----------

    static string LibMime(string file) => Path.GetExtension(file).ToLowerInvariant() switch
    {
        ".mp3" => "audio/mpeg", ".ogg" or ".opus" => "audio/ogg", ".wav" => "audio/wav", ".flac" => "audio/flac", ".m4a" or ".aac" => "audio/mp4",
        ".mp4" or ".m4v" => "video/mp4", ".webm" => "video/webm", ".mov" => "video/quicktime", ".mkv" => "video/x-matroska",
        ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", ".webp" => "image/webp", ".gif" => "image/gif", ".bmp" => "image/bmp", ".svg" => "image/svg+xml", ".avif" => "image/avif", ".ico" => "image/x-icon",
        ".json" => "application/json", _ => "application/octet-stream",
    };

    async void ServeLib(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        Uri uri; try { uri = new Uri(e.Request.Uri); } catch { return; }
        if (!uri.Host.Equals(LibHost, StringComparison.OrdinalIgnoreCase)) return;
        var env = (sender as CoreWebView2)?.Environment ?? web.CoreWebView2.Environment; var deferral = e.GetDeferral();
        try
        {
            string range = ""; try { range = e.Request.Headers.Contains("Range") ? e.Request.Headers.GetHeader("Range") : ""; } catch { }
            var parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
            var (stream, mime, status, contentRange, length) = await Task.Run(() => LibOpen(parts, range));
            if (stream == null) { e.Response = env.CreateWebResourceResponse(null, status, status == 416 ? "Range Not Satisfiable" : "Not Found", "Access-Control-Allow-Origin: *" + (contentRange != "" ? "\r\nContent-Range: " + contentRange : "")); return; }
            var res = env.CreateWebResourceResponse(stream, status, status == 206 ? "Partial Content" : "OK", "");
            res.Headers.AppendHeader("Content-Type", mime);
            res.Headers.AppendHeader("Content-Length", length.ToString());
            res.Headers.AppendHeader("Accept-Ranges", "bytes");
            if (contentRange != "") res.Headers.AppendHeader("Content-Range", contentRange);
            res.Headers.AppendHeader("Access-Control-Allow-Origin", "*");
            // A picture from the PC may be an SVG: shown as a picture it runs nothing, opened by itself it must not either.
            res.Headers.AppendHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
            res.Headers.AppendHeader("Cache-Control", parts[0] == "t" ? "max-age=600" : "max-age=60");
            e.Response = res;
        }
        catch (Exception ex) { StartupGuard.Log("Media file", ex); }
        finally { deferral.Complete(); }
    }

    static (Stream? Body, string Mime, int Status, string Range, long Length) LibOpen(string[] parts, string range)
    {
        if (parts.Length < 2) return (null, "", 404, "", 0);
        string file = parts[0] switch
        {
            "f" or "t" => libFiles.TryGetValue(parts[1], out var p) ? p : "",
            "c" when Regex.IsMatch(parts[1], @"^[A-Za-z0-9-]+\.[a-z0-9]{2,5}$") => Path.Combine(PreviewDir, parts[1]),
            _ => "",
        };
        if (file == "" || !File.Exists(file)) return (null, "", 404, "", 0);
        if (parts[0] == "t")
        {
            if (Path.GetExtension(file).ToLowerInvariant() is not ".svg" && ShellImage.Small(file, 480) is { } small) return (new MemoryStream(small), "image/png", 200, "", small.Length);
            if (LibMime(file) is var kind && !kind.StartsWith("image/")) return (null, "", 404, "", 0);
        }
        var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16, FileOptions.Asynchronous);
        long size = fs.Length; var mime = LibMime(file); var m = Regex.Match(range, @"^bytes=(\d*)-(\d*)");
        if (!m.Success || size == 0 || (m.Groups[1].Value == "" && m.Groups[2].Value == "")) return (fs, mime, 200, "", size);
        long start = m.Groups[1].Value == "" ? Math.Max(0, size - long.Parse(m.Groups[2].Value)) : long.Parse(m.Groups[1].Value);
        long end = m.Groups[1].Value != "" && m.Groups[2].Value != "" ? Math.Min(size - 1, long.Parse(m.Groups[2].Value)) : size - 1;
        if (start >= size) { fs.Dispose(); return (null, mime, 416, $"bytes */{size}", 0); }
        end = Math.Min(end, start + 8 * 1024 * 1024 - 1); // at most 8 MB at a time, so a jump never waits for the rest
        return (new RangeStream(fs, start, end - start + 1), mime, 206, $"bytes {start}-{end}/{size}", end - start + 1);
    }
}
