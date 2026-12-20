using System.Diagnostics;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;

namespace Skyvaint;

// Extras in the shell: Fix application (see Fixer), the repairs, the classic launcher of version 3, and the state of
// Discord. The same versions and repairs are in the tray menu and behind --fix (FixWindow), for when the page itself
// does not start.
public sealed partial class MainForm
{
    CancellationTokenSource? fixing;

    bool OnFixMessage(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        switch (Str("type"))
        {
            case "releases":
                switch (Str("op"))
                {
                    case "install": _ = ChangeVersion(Str("tag"), fresh: false); break;
                    case "cancel": fixing?.Cancel(); break;
                    default: _ = Fixer.List(fresh: m["fresh"]?.GetValue<bool>() == true).ContinueWith(t => { if (t.Status == TaskStatus.RanToCompletion) BeginInvoke(() => Send(t.Result)); }); break;
                }
                return true;

            case "fix":
                switch (Str("op"))
                {
                    case "cache":
                        _ = ClearCaches();
                        break;
                    case "repair":
                        _ = ChangeVersion("v" + Fixer.Text(Fixer.Current), fresh: true);
                        break;
                    case "safe":
                        StartupGuard.SetSafe(m["on"]?.GetValue<bool>() == true);
                        break;
                    case "log":
                        Fixer.OpenLog();
                        break;
                    case "backup":
                        OnUpdateMessage(new JsonObject { ["type"] = "backupNow" });
                        break;
                    case "restore":
                        RestoreBackup(Str("file"));
                        break;
                }
                return true;

            case "classic":
                OpenClassic();
                return true;

            case "classicBack":
                quietReload = true; // back without the startup
                try { web.CoreWebView2?.Navigate(PageUrl); } catch { }
                return true;

            case "discordState":
                Send(new JsonObject { ["type"] = "discordStatus", ["status"] = discord.Status });
                return true;
        }
        return false;
    }

    void FixState(string stage, long done, long total, string text, string? error = null)
    {
        var msg = new JsonObject { ["type"] = "fixState", ["stage"] = stage, ["done"] = done, ["total"] = total, ["text"] = text };
        if (error != null) msg["error"] = error;
        BeginInvoke(() => Send(msg));
    }

    /// <summary>Changes to another version, or repairs this one (<paramref name="fresh"/>: the published files).</summary>
    async Task ChangeVersion(string tag, bool fresh)
    {
        if (fixing != null) { Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "A change of version is already under way." }); return; }
        fixing = new CancellationTokenSource();
        try
        {
            var (script, exe) = await Fixer.Prepare(tag, p => FixState(p.Stage, p.Done, p.Total, p.Text), fixing.Token, fresh);
            // Going back before version 4: shortcuts point at version 3's program name again.
            if (exe.Equals("SkyvaintGameLauncher.exe", StringComparison.OrdinalIgnoreCase) && !DataSafety.IsTest)
                try { AppIcon.ReaimShortcuts(Environment.ProcessPath ?? "", Path.Combine(Fixer.ProgramDir, exe)); } catch { }
            StartupGuard.Log($"Fix application: {(fresh ? "repairing" : "changing to")} {tag}");
            await FlushPage();
            Fixer.Run(script);
            Quit();
        }
        catch (OperationCanceledException) { FixState("idle", 0, 0, "Stopped"); }
        catch (Exception ex)
        {
            StartupGuard.Log("Fix application failed", ex);
            FixState("error", 0, 0, "", ex.Message + " Nothing was changed.");
        }
        finally { fixing = null; }
    }

    async Task ClearCaches()
    {
        var (files, bytes) = await Task.Run(Fixer.ClearCaches);
        try { if (web?.CoreWebView2 != null) await web.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache); } catch { }
        Send(new JsonObject { ["type"] = "notice", ["ok"] = true, ["text"] = files > 0 ? $"Cleared {files} files ({bytes / 1048576.0:0.#} MB). They come back when needed." : "The caches were already empty." });
    }

    /// <summary>The launcher of version 3, in the same window, with a button in its corner that brings Skyvaint back.
    /// It stays until everything in it has a home in Skyvaint.</summary>
    async void OpenClassic()
    {
        var core = web.CoreWebView2;
        if (core == null) return;
        try
        {
            if (classicScript == null)
            {
                // Added to that page only (it checks the address), drawn above everything, and it sends one message.
                classicScript = await core.AddScriptToExecuteOnDocumentCreatedAsync("""
                    (() => {
                      if (!/^\/index\.html/.test(location.pathname) || location.host !== 'skyvaint.example') return;
                      addEventListener('DOMContentLoaded', () => {
                        const b = document.createElement('button');
                        b.textContent = 'Back to Skyvaint';
                        b.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;padding:9px 16px;border:0;border-radius:4px;background:#28c8ff;color:#00131c;font:600 14px Bahnschrift,Segoe UI,sans-serif;cursor:pointer;box-shadow:0 0 24px rgba(40,200,255,.45)';
                        b.onclick = () => chrome.webview.postMessage({ type: 'classicBack' });
                        document.body.append(b);
                      });
                    })();
                    """);
            }
            core.Navigate("https://skyvaint.example/index.html?from=skyvaint");
        }
        catch (Exception ex) { StartupGuard.Log("Classic launcher", ex); }
    }

    string? classicScript;

    /// <summary>Tray, Fix Skyvaint: the versions and repairs in a plain window, without the page.</summary>
    void OpenFixWindow()
    {
        var open = Application.OpenForms.OfType<FixWindow>().FirstOrDefault();
        if (open != null) { open.Activate(); return; }
        var w = new FixWindow(inApp: true);
        w.Restore = file => RestoreBackup(file);
        w.Ready = script => { _ = FlushPage().ContinueWith(_ => BeginInvoke(() => { Fixer.Run(script); Quit(); })); };
        w.Show();
    }
}
