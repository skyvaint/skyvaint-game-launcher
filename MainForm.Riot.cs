using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>Riot accounts: saving the one signed in, adding another, and switching before a game (RiotAccounts.cs).</summary>
partial class MainForm
{
    bool riotAwaiting;
    static string RiotDir => Path.Combine(DataDir, "riot");

    bool OnRiotMessage(JsonObject m)
    {
        var id = m["id"]?.ToString() ?? "";
        switch (m["type"]?.ToString())
        {
            case "riotCapture": RiotCapture(id); return true;
            case "riotSignIn": _ = RiotSignInNew(); return true;
            case "riotRemove": RiotAccounts.Remove(RiotDir, id); return true;
            case "riotPrepare": _ = RiotSwitchOnly(id); return true;
        }
        return false;
    }

    List<JsonObject> RiotList() => (config?["riot"]?["accounts"] as JsonArray)?.OfType<JsonObject>().Where(a => a["id"]?.ToString() is { Length: > 0 }).ToList() ?? [];

    /// <summary>The saved account the Riot Client is signed in as. The sign-in's own player id decides; what was
    /// switched to last only counts when that id can't be read.</summary>
    string? RiotCurrent()
    {
        if (!RiotAccounts.HasRememberedLogin()) return null;
        var list = RiotList();
        if (RiotAccounts.CurrentId() is { } who) return list.FirstOrDefault(a => a["riotId"]?.ToString() == who)?["id"]?.ToString();
        var last = state["riotActive"]?.ToString();
        return list.Any(a => a["id"]?.ToString() == last) ? last : null;
    }

    JsonObject RiotState() => new()
    {
        ["installed"] = RiotAccounts.Installed,
        ["active"] = RiotCurrent(),
        ["remembered"] = RiotAccounts.HasRememberedLogin(),
        ["awaiting"] = riotAwaiting,
        ["usable"] = new JsonObject(RiotList().Select(a => a["id"]!.ToString()).Distinct().Select(i => KeyValuePair.Create(i, (JsonNode?)RiotAccounts.SnapshotUsable(RiotDir, i)))),
    };

    string RiotName(string? id) => RiotList().FirstOrDefault(a => a["id"]?.ToString() == id)?["name"]?.ToString() ?? "your account";

    void RiotCapture(string id)
    {
        var reply = new JsonObject { ["type"] = "riotCaptured", ["id"] = id };
        try
        {
            if (id == "") throw new Exception("That account could not be saved.");
            if (!RiotAccounts.Installed) throw new Exception("The Riot Client doesn't look installed.");
            var who = RiotAccounts.CurrentId() ?? "";
            var other = who == "" ? null : RiotList().FirstOrDefault(a => a["riotId"]?.ToString() == who && a["id"]?.ToString() != id);
            if (other != null) throw new Exception($"The Riot Client is signed in as {other["name"]}, which is saved already.");
            var mine = RiotList().FirstOrDefault(a => a["id"]?.ToString() == id)?["riotId"]?.ToString() ?? "";
            if (who != "" && mine != "" && mine != who) throw new Exception($"The Riot Client is signed in as someone else, not {RiotName(id)}.");
            RiotAccounts.Capture(RiotDir, id);
            state["riotActive"] = id;
            riotAwaiting = false;
            SaveState();
            reply["ok"] = true;
            reply["riotId"] = who;
            reply["riot"] = RiotState();
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; }
        Send(reply);
    }

    /// <summary>Closes the client and keeps the newest sign-in of the account that was on it.</summary>
    async Task RiotStepAside()
    {
        if (RiotAccounts.GameRunning() is { } busy) throw new Exception($"Close {busy} first. Riot can only be signed in to one account at a time.");
        var current = RiotCurrent();
        if (RiotAccounts.Running) { Step("Closing the Riot Client"); await RiotAccounts.Close(); }
        if (current == null || RiotCurrent() != current) return;
        try { RiotAccounts.Capture(RiotDir, current); } catch (Exception ex) { StartupGuard.Log("Riot sign-in not kept: " + ex.Message); }
    }

    async Task RiotSignInNew()
    {
        try
        {
            if (!RiotAccounts.Installed) throw new Exception("The Riot Client doesn't look installed.");
            await RiotStepAside();
            RiotAccounts.ClearLogin();
            state.Remove("riotActive");
            SaveState();
            riotAwaiting = true;
            RiotAccounts.Open();
            if (mode == "home") SetMode("mini");
            Send(new JsonObject { ["type"] = "riotState", ["riot"] = RiotState() });
        }
        catch (Exception ex) { Send(new JsonObject { ["type"] = "riotFailed", ["error"] = ex.Message }); }
    }

    void PollRiotSignIn()
    {
        if (!riotAwaiting || !RiotAccounts.HasRememberedLogin()) return;
        riotAwaiting = false;
        SetMode("home");
        Send(new JsonObject { ["type"] = "riotSignedIn", ["riot"] = RiotState() });
    }

    async Task RiotSwitchOnly(string id)
    {
        var error = await PrepareRiot(id);
        if (error == null && !RiotAccounts.Running) try { RiotAccounts.Open(); } catch (Exception ex) { error = ex.Message; }
        Send(new JsonObject { ["type"] = "riotPrepared", ["ok"] = error == null, ["error"] = error, ["riot"] = RiotState() });
    }

    /// <summary>Puts the chosen account on the Riot Client. Null when it is ready, or what went wrong. The game's own start
    /// opens the client, so it stays closed here unless somebody has to sign in.</summary>
    async Task<string?> PrepareRiot(string? id)
    {
        try
        {
            if (string.IsNullOrEmpty(id) || !RiotList().Any(a => a["id"]?.ToString() == id) || RiotCurrent() == id) return null;
            var usable = RiotAccounts.SnapshotUsable(RiotDir, id);
            await RiotStepAside();
            Step("Switching Riot to " + RiotName(id));
            if (usable) RiotAccounts.Restore(RiotDir, id); else RiotAccounts.ClearLogin();
            state["riotActive"] = id;
            SaveState();
            if (usable) return null;

            Step($"Sign in to Riot as {RiotName(id)}, with Stay signed in ticked");
            RiotAccounts.Open();
            if (mode == "home") SetMode("mini");
            for (var until = DateTime.Now.AddMinutes(5); !RiotAccounts.HasRememberedLogin(); await Task.Delay(1000))
                if (quitting || DateTime.Now > until) return "Riot never finished signing in, or \"Stay signed in\" was not ticked.";
            await Task.Delay(1500);
            var who = RiotAccounts.CurrentId();
            var mine = RiotList().FirstOrDefault(a => a["id"]?.ToString() == id)?["riotId"]?.ToString();
            if (who != null && !string.IsNullOrEmpty(mine) && who != mine) return $"That was a different Riot account, not {RiotName(id)}.";
            RiotAccounts.Capture(RiotDir, id);
            return null;
        }
        catch (Exception ex) { return ex.Message; }
    }
}
