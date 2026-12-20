using System.Drawing;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// Fix Skyvaint without the page: from the tray menu, or <c>Skyvaint.exe --fix</c> when the page does not start at
/// all. The same versions and repairs as Extras, Fix, in a plain window that needs nothing but Windows.
/// </summary>
sealed class FixWindow : Form
{
    readonly bool inApp;
    readonly ListView list = new() { View = View.Details, FullRowSelect = true, HeaderStyle = ColumnHeaderStyle.Nonclickable, Dock = DockStyle.Fill, MultiSelect = false, BorderStyle = BorderStyle.None };
    readonly Label state = new() { Dock = DockStyle.Bottom, Height = 30, TextAlign = ContentAlignment.MiddleLeft, Padding = new Padding(12, 0, 0, 0) };
    readonly Button change = new() { Text = "Use this version", AutoSize = true, Enabled = false };
    readonly Button stop = new() { Text = "Stop", AutoSize = true, Visible = false };
    CancellationTokenSource? working;
    JsonObject? data;

    /// <summary>In the running program: put a backup back by restarting (the page must not save over it).</summary>
    public Action<string>? Restore;
    /// <summary>In the running program: the script is ready; save, start it and quit.</summary>
    public Action<string>? Ready;

    public FixWindow(bool inApp)
    {
        this.inApp = inApp;
        Text = "Fix Skyvaint";
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(760, 520);
        MinimumSize = new Size(560, 380);
        Font = new Font("Segoe UI", 10f);
        BackColor = Color.FromArgb(7, 17, 32);
        ForeColor = Color.FromArgb(232, 239, 247);
        list.BackColor = Color.FromArgb(2, 3, 7);
        list.ForeColor = ForeColor;
        list.Columns.Add("Version", 110);
        list.Columns.Add("Published", 120);
        list.Columns.Add("What changed", 480);
        list.SelectedIndexChanged += (_, _) => Pick();
        list.DoubleClick += (_, _) => { if (change.Enabled) _ = Use(); };
        change.Click += (_, _) => _ = Use();
        stop.Click += (_, _) => working?.Cancel();

        var top = new Label
        {
            Dock = DockStyle.Top, Height = 58, Padding = new Padding(12, 10, 12, 0),
            Text = $"This is Skyvaint {Fixer.Text(Fixer.Current)}. Choose a version to go to: the one you use now is kept on this PC, and your settings stay as they are.",
        };
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 46, Padding = new Padding(8), FlowDirection = FlowDirection.LeftToRight, WrapContents = false };
        Button B(string text, Action run) { var b = new Button { Text = text, AutoSize = true, FlatStyle = FlatStyle.System }; b.Click += (_, _) => run(); return b; }
        buttons.Controls.AddRange([change, stop,
            B("Repair", () => _ = Use("v" + Fixer.Text(Fixer.Current), fresh: true)),
            B("Clear caches", () => { var (n, b) = Fixer.ClearCaches(); Say(n > 0 ? $"Cleared {n} files ({b / 1048576.0:0.#} MB)." : "The caches were already empty."); }),
            B("Put a backup back", PickBackup),
            B(StartupGuard.SafeGraphics ? "Normal graphics" : "Safe graphics", () => { bool on = !StartupGuard.SafeGraphics; StartupGuard.SetSafe(on); Say(on ? "Safe graphics from the next start." : "Normal graphics from the next start."); }),
            B("Open the log", Fixer.OpenLog)]);
        Controls.Add(list);
        Controls.Add(top);
        Controls.Add(buttons);
        Controls.Add(state);
        Shown += async (_, _) => await Load();
        FormClosing += (_, _) => working?.Cancel();
    }

    void Say(string text) { if (!IsDisposed) state.Text = text; }

    async Task Load()
    {
        Say("Looking at the published versions…");
        data = await Fixer.List(fresh: true);
        list.Items.Clear();
        var kept = (data["kept"] as JsonArray)?.OfType<JsonObject>().Select(k => k["tag"]?.ToString()).ToHashSet() ?? [];
        foreach (var r in (data["items"] as JsonArray)?.OfType<JsonObject>() ?? [])
        {
            var tag = r["tag"]?.ToString() ?? "";
            var v = Fixer.Parse(tag);
            var date = DateTime.TryParse(r["date"]?.ToString(), out var d) ? d.ToString("d MMM yyyy") : "";
            var notes = (r["notes"]?.ToString() ?? "").Split('\n').FirstOrDefault(l => l.Trim() != "")?.Trim() ?? "";
            if (kept.Contains(tag)) notes = "Kept on this PC. " + notes;
            var item = new ListViewItem([v != null ? Fixer.Text(v) : tag, date, notes]) { Tag = tag };
            if (v == Fixer.Current) item.ForeColor = Color.FromArgb(40, 200, 255);
            list.Items.Add(item);
        }
        Say(data["error"]?.ToString() ?? (list.Items.Count == 0 ? "No versions were found." : "Choose a version."));
    }

    void Pick()
    {
        var tag = list.SelectedItems.Count > 0 ? list.SelectedItems[0].Tag as string : null;
        var v = Fixer.Parse(tag);
        change.Enabled = v != null && v != Fixer.Current && working == null;
        change.Text = v == null ? "Use this version" : v > Fixer.Current ? $"Update to {Fixer.Text(v)}" : $"Go back to {Fixer.Text(v)}";
    }

    async Task Use(string? tag = null, bool fresh = false)
    {
        tag ??= list.SelectedItems.Count > 0 ? list.SelectedItems[0].Tag as string : null;
        var v = Fixer.Parse(tag);
        if (tag == null || v == null || working != null) return;
        var words = fresh ? $"Download the published files of {Fixer.Text(v)} again and put them over the program files?"
            : $"{(v > Fixer.Current ? "Update to" : "Go back to")} {Fixer.Text(v)}?\n\nThe version you use now is kept on this PC. Your settings stay as they are."
              + (v.Major < 4 ? "\n\nVersions before 4 keep their settings in AppData and start on the copy that was left there." : "");
        if (MessageBox.Show(this, words, Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        working = new CancellationTokenSource();
        change.Enabled = false;
        stop.Visible = true;
        try
        {
            var (script, exe) = await Fixer.Prepare(tag, p => BeginInvoke(() => Say(p.Text + (p.Total > 0 ? $"  {p.Done * 100 / p.Total}%" : ""))), working.Token, fresh);
            if (exe.Equals("SkyvaintGameLauncher.exe", StringComparison.OrdinalIgnoreCase) && !DataSafety.IsTest)
                try { AppIcon.ReaimShortcuts(Path.Combine(Fixer.ProgramDir, "Skyvaint.exe"), Path.Combine(Fixer.ProgramDir, exe)); } catch { }
            StartupGuard.Log($"Fix application (window): {(fresh ? "repairing" : "changing to")} {tag}");
            if (inApp && Ready != null) { Close(); Ready(script); return; }
            Fixer.Run(script);
            Application.Exit();
        }
        catch (OperationCanceledException) { Say("Stopped. Nothing was changed."); }
        catch (Exception ex) { Say(ex.Message + " Nothing was changed."); StartupGuard.Log("Fix application (window) failed", ex); }
        finally { working = null; stop.Visible = false; Pick(); }
    }

    void PickBackup()
    {
        var backups = DataSafety.Describe(Path.Combine(DataSafety.Root, "config.json")).OfType<JsonObject>().ToList();
        if (backups.Count == 0) { Say("No backups yet. One is made each time Skyvaint closes."); return; }
        var menu = new ContextMenuStrip();
        foreach (var b in backups.Take(20))
        {
            var at = DateTimeOffset.FromUnixTimeMilliseconds(b["at"]?.GetValue<long>() ?? 0).LocalDateTime;
            var file = b["file"]?.ToString() ?? "";
            menu.Items.Add($"{at:d MMM HH:mm}: {b["games"]} games, {b["accounts"]} Roblox accounts", null, (_, _) =>
            {
                if (MessageBox.Show(this, $"Put the backup of {at:d MMM HH:mm} back?\n\nWhat you have now is kept as a backup first.", Text, MessageBoxButtons.OKCancel) != DialogResult.OK) return;
                if (inApp && Restore != null) { Close(); Restore(file); return; }
                bool ok = DataSafety.Restore(file, Path.Combine(DataSafety.Root, "config.json"), Path.Combine(DataSafety.Root, "state.json"));
                Say(ok ? "The backup is back. Start Skyvaint." : "That backup could not be read.");
            });
        }
        menu.Show(Cursor.Position);
    }
}
