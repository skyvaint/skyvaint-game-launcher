namespace Skyvaint;

// A click on the tray icon (or Stats in its menu, or a right-click on the logo of a NEXUS bar) brings up StatsFlyout:
// how busy the PC is, Open and Quit. Never by hovering. It stays until you click somewhere else, or on the icon again.
public sealed partial class MainForm
{
    StatsFlyout? flyout;

    /// <summary>Shows the panel at <paramref name="cursor"/>; <paramref name="near"/> is what was clicked, and
    /// <paramref name="edge"/> the screen edge that sits on (the panel opens away from it). A second call hides it.</summary>
    internal void LauncherStats(Rectangle near, Point cursor, string edge)
    {
        if (quitting) return;
        if (flyout is { Visible: true }) { HideFlyout(); return; }
        flyout ??= new StatsFlyout(() => SetMode("home"), Quit, () => Curtain.Colours(config));
        flyout.ShowAt(near, cursor, edge);
    }

    void HideFlyout() { try { flyout?.HideNow(); } catch { } }

    /// <summary>The tray: Windows doesn't say where its icon is, so the panel goes by the pointer and the taskbar.</summary>
    void TrayStats()
    {
        var p = Cursor.Position;
        var s = Screen.FromPoint(p);
        var wa = s.WorkingArea;
        string edge = wa.Bottom < s.Bounds.Bottom ? "bottom" : wa.Top > s.Bounds.Top ? "top" : wa.Left > s.Bounds.Left ? "left" : wa.Right < s.Bounds.Right ? "right" : "bottom";
        int r = (int)(16 * DeviceDpi / 96f);
        LauncherStats(new Rectangle(p.X - r, p.Y - r, r * 2, r * 2), p, edge);
    }
}

/// <summary>Windows only closes a menu on a click elsewhere when its window is in front, and the bars never come to
/// the front (they would take the focus from your game). So this watches the mouse while the menu is open.</summary>
static class ClickAway
{
    public static void Watch(ToolStripDropDown menu)
    {
        var t = new System.Windows.Forms.Timer { Interval = 40 };
        bool wasDown = Control.MouseButtons != MouseButtons.None;
        t.Tick += (_, _) =>
        {
            if (menu.IsDisposed || !menu.Visible) { t.Stop(); t.Dispose(); return; }
            bool down = Control.MouseButtons != MouseButtons.None;
            if (down && !wasDown && !menu.Bounds.Contains(Cursor.Position)) menu.Close(ToolStripDropDownCloseReason.AppClicked);
            wasDown = down;
        };
        menu.Closed += (_, _) => { t.Stop(); t.Dispose(); };
        t.Start();
    }
}
