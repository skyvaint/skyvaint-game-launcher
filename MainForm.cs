using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.VisualBasic.FileIO;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using OpenFileDialog = System.Windows.Forms.OpenFileDialog;

namespace Skyvaint;

public sealed partial class MainForm : Form
{
	private sealed class DarkColors : ProfessionalColorTable
	{
		private static readonly Color Bg = Color.FromArgb(18, 12, 12);

		private static readonly Color Hot = Color.FromArgb(138, 0, 0);

		public override Color ToolStripDropDownBackground => Bg;

		public override Color ImageMarginGradientBegin => Bg;

		public override Color ImageMarginGradientMiddle => Bg;

		public override Color ImageMarginGradientEnd => Bg;

		public override Color MenuBorder => Color.FromArgb(70, 20, 20);

		public override Color MenuItemBorder => Hot;

		public override Color MenuItemSelected => Hot;

		public override Color SeparatorDark => Color.FromArgb(60, 40, 40);

		public override Color SeparatorLight => Bg;
	}

	private sealed class DarkRenderer : ToolStripProfessionalRenderer
	{
		public DarkRenderer()
			: base(new DarkColors())
		{
		}
	}

	private struct RECT
	{
		public int Left;

		public int Top;

		public int Right;

		public int Bottom;
	}

	private static readonly string RobloxOldData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "SkyvaintRobloxManager");

	private static readonly string RobloxCacheDir = DataSafety.RobloxLocal;

	private CoreWebView2Environment? robloxEnv;

	private int robloxClients;

	private bool robloxPlaying;

	private bool epicAwaiting;

	private Mutex? singletonMutex;

	private Mutex? singletonEvent; // a mutex on purpose, see ApplyMultiInstance

	private Dictionary<string, List<string>> steamOwners = new Dictionary<string, List<string>>();

	private bool steamAwaiting;

	private string? steamBefore;

	private string? steamSeen;

	private const string LaunchScript = "(async (share) => {\n  const post = (o) => chrome.webview.postMessage(o);\n  try {\n    const me = await fetch('https://users.roblox.com/v1/users/authenticated', { credentials: 'include' });\n    if (!me.ok) return post({ ok: false, error: 'signed-out' });\n    const user = await me.json();\n    let csrf = '';\n    const call = async (url, body) => {\n      let r = null;\n      for (let i = 0; i < 3; i++) {\n        r = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf }, body: JSON.stringify(body) });\n        const next = r.headers.get('x-csrf-token');\n        if (r.status === 403 && next && next !== csrf) { csrf = next; continue; }\n        break;\n      }\n      return r;\n    };\n    let link = null;\n    if (share) {\n      const r = await call('https://apis.roblox.com/sharelinks/v1/resolve-link', { linkId: share, linkType: 'Server' });\n      if (r && r.ok) link = (await r.json()).privateServerInviteData || null;\n    }\n    const t = await call('https://auth.roblox.com/v1/authentication-ticket', {});\n    post({ ok: !!(t && t.ok), status: t ? t.status : 0, userId: user.id, name: user.name, link });\n  } catch (e) { post({ ok: false, error: String(e) }); }\n})(__SHARE__)";

	private readonly Clips clips;

	private bool clipsScanning;

	private List<string> mappedRoots = new List<string>();

	private JsonArray? clipCache;

	private const string AppHost = "skyvaint.example";

	private const string MediaHost = "media.skyvaint.example";

	private const string RunKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

	private const string RunName = "Skyvaint";

	/// <summary>The name version 3 used for starting with Windows. Cleared when the switch is set, so only one copy starts.</summary>
	private const string LegacyRunName = "SkyvaintGameLauncher";

	/// <summary>The page. The classic page of version 3 stays at /index.html and opens from Extras.</summary>
	private const string PageUrl = "https://skyvaint.example/app/index.html";

	private const int PollSeconds = 3;
	private double playedPart;
	private DateTime lastCount = DateTime.UtcNow;

	// All of these follow DataSafety: the real folders normally, a throw-away folder for a --data test run.
	private static readonly string DataDir = DataSafety.Roaming;

	private static readonly string MediaDir = Path.Combine(DataDir, "media");

	private static readonly string ConfigPath = Path.Combine(DataDir, "config.json");

	private static readonly string StatePath = Path.Combine(DataDir, "state.json");

	private static readonly string CacheDir = DataSafety.PageEngine;

	private WebView2 web = NewPageView();

	private readonly NotifyIcon tray = new NotifyIcon();

	private readonly System.Windows.Forms.Timer poll = new System.Windows.Forms.Timer
	{
		Interval = 3000
	};

	private readonly EventWaitHandle wake;

	private readonly bool background;

	private readonly bool dev;

	private JsonObject? config;

	private JsonObject state = new JsonObject();

	private string mode = "home";

	private Size miniSize = new Size(420, 220);

	private HashSet<string> running = new HashSet<string>();

	private readonly HashSet<string> launchedByUs = new HashSet<string>();

	private bool quitting;

	private bool pageReady;

	private bool suppressMove;

	private bool stateDirty;

	private bool launchBusy;

	private bool launchSkip;

	private DateTime lastStateSave = DateTime.Now;

	private bool artBusy;

	/// <summary>The backup the settings were put back from at start (null when nothing was wrong).</summary>
	private string? recoveredFrom;

	/// <summary>Set while a backup is being put back: the page's old settings must not be saved over it.</summary>
	private bool restoring;

	private static readonly HashSet<string> NotGames = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
	{
		"Skyvaint", "SkyvaintGameLauncher", "steam", "steamwebhelper", "EpicGamesLauncher", "EpicWebHelper", "Bloxstrap", "explorer", "SearchHost", "ShellExperienceHost", "StartMenuExperienceHost",
		"msedgewebview2", "ApplicationFrameHost"
	};

	private readonly Dictionary<int, string> robloxPids = new Dictionary<int, string>();

	private readonly Queue<(string id, DateTime at)> robloxPending = new Queue<(string, DateTime)>();

	private string robloxSignature = "";

	private static readonly HashSet<string> Protected = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
	{
		"System", "Idle", "Registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "svchost",
		"dwm", "fontdrvhost", "explorer", "sihost", "ctfmon", "taskhostw", "RuntimeBroker", "SearchHost", "StartMenuExperienceHost", "ShellExperienceHost",
		"TextInputHost", "SecurityHealthSystray", "conhost", "dllhost", "LockApp", "ApplicationFrameHost", "SystemSettings", "MemCompression", "audiodg", "spoolsv",
		"WUDFHost", "Skyvaint", "SkyvaintGameLauncher", "msedgewebview2"
	};

	private static string EpicDir => Path.Combine(DataDir, "epic");

	public static int DebugPort { get; set; }

	private bool OnAccountMessage(JsonObject m)
	{
		switch (Str("type"))
		{
		case "epicCapture":
			EpicCapture(Str("id"));
			return true;
		case "epicSignIn":
			EpicSignInNew();
			return true;
		case "epicRemove":
			EpicAccounts.Remove(EpicDir, Str("id"));
			return true;
		case "epicState":
			Send(new JsonObject
			{
				["type"] = "epicState",
				["epic"] = EpicState()
			});
			return true;
		case "epicPrepare":
			EpicSwitchOnly(Str("id"));
			return true;
		case "steamState":
			Send(new JsonObject
			{
				["type"] = "steamState",
				["steam"] = SteamState()
			});
			return true;
		case "steamSwitch":
			SteamSwitchOnly(Str("id"));
			return true;
		case "steamAddAccount":
			SteamSignInNew();
			return true;
		case "robloxAddAccount":
			RobloxSignIn(Str("id"));
			return true;
		case "robloxRemoveAccount":
			RobloxForget(Str("id"));
			return true;
		case "robloxResolvePlace":
			RobloxResolvePlace(Str("token"), Str("input"));
			return true;
		case "robloxCheck":
			RobloxCheck(Str("id"));
			return true;
		case "robloxPlay":
		{
			List<string> ids = (from text in (m["ids"] as JsonArray)?.Select((JsonNode jsonNode) => jsonNode?.ToString() ?? "")
				where text != ""
				select text).ToList() ?? new List<string>();
			RobloxPlay(ids, Long(m["placeId"]), OwnServer(m["server"]) ?? PrivateServer.From(m["server"]), Str("game"), mode == "home", Long(m["followUserId"]), Str("jobId"), m["closeOthers"]?.GetValueKind() == System.Text.Json.JsonValueKind.True);
			return true;
		}
		case "robloxMulti":
			_ = RobloxMulti(Str("op"), m["token"]?.DeepClone());
			return true;
		case "robloxCloseClients":
		{
			Process[] processesByName = Process.GetProcessesByName("RobloxPlayerBeta");
			foreach (Process p in processesByName)
			{
				try
				{
					p.Kill();
				}
				catch
				{
				}
				p.Dispose();
			}
			return true;
		}
		default:
			return false;
		}
		string Str(string key)
		{
			return m[key]?.ToString() ?? "";
		}
	}

	private List<(string id, string epicId)> EpicList()
	{
		return (from a in (config?["epic"]?["accounts"] as JsonArray)?.OfType<JsonObject>() ?? []
			select (a["id"]?.ToString() ?? "", (a["epicId"]?.ToString() ?? "").ToLowerInvariant()) into a
			where a.Item1 != ""
			select a).ToList() ?? new List<(string, string)>();
	}

	private string? EpicCurrent()
	{
		if (!EpicAccounts.HasRememberedLogin())
		{
			return null;
		}
		string active = state["epicActive"]?.ToString();
		if (!EpicList().Any<(string, string)>(((string id, string epicId) a) => a.id == active))
		{
			return null;
		}
		return active;
	}

	private JsonObject EpicState()
	{
		return new JsonObject
		{
			["installed"] = EpicAccounts.Installed,
			["active"] = EpicCurrent(),
			["epicId"] = EpicAccounts.CurrentEpicId().id,
			["seen"] = new JsonArray(Libraries.EpicSeen().Select(s => (JsonNode?)new JsonObject { ["epicId"] = s.id, ["at"] = s.at }).ToArray()),
			["awaiting"] = epicAwaiting,
			["remembered"] = EpicAccounts.HasRememberedLogin(),
			["usable"] = new JsonObject(from a in EpicList()
				select KeyValuePair.Create(a.id, (JsonNode)EpicAccounts.SnapshotUsable(EpicDir, a.id)))
		};
	}

	private void EpicCapture(string id)
	{
		JsonObject reply = new JsonObject
		{
			["type"] = "epicCaptured",
			["id"] = id
		};
		try
		{
			if (!EpicAccounts.Installed)
			{
				throw new Exception("The Epic Games Launcher doesn't look installed.");
			}
			if (!EpicAccounts.HasRememberedLogin())
			{
				throw new Exception("Epic isn't remembering a sign-in right now. Sign in to the Epic launcher with \"Remember me\" ticked, then save again.");
			}
			string epicId = EpicAccounts.CurrentEpicId().id ?? "";
			EpicAccounts.Capture(EpicDir, id);
			state["epicActive"] = id;
			epicAwaiting = false;
			SaveState();
			reply["id"] = id;
			reply["ok"] = true;
			reply["epicId"] = epicId;
			reply["warn"] = false;
		}
		catch (Exception ex)
		{
			reply["ok"] = false;
			reply["error"] = ex.Message;
		}
		Send(reply);
	}

	private async Task EpicSignInNew()
	{
		try
		{
			string busy = EpicGameRunning();
			if (busy != null)
			{
				throw new Exception("Close " + busy + " before switching Epic accounts.");
			}
			string current = EpicCurrent();
			await EpicAccounts.Close();
			if (current != null)
			{
				try
				{
					EpicAccounts.Capture(EpicDir, current);
				}
				catch
				{
				}
			}
			EpicAccounts.ClearLogin();
			state.Remove("epicActive");
			SaveState();
			epicAwaiting = true;
			EpicAccounts.Open();
			if (mode == "home")
			{
				SetMode("mini");
			}
			Send(new JsonObject
			{
				["type"] = "epicState",
				["epic"] = EpicState()
			});
		}
		catch (Exception ex)
		{
			Send(new JsonObject
			{
				["type"] = "epicFailed",
				["error"] = ex.Message
			});
		}
	}

	private async Task EpicSwitchOnly(string id)
	{
		string error = await PrepareEpic(id);
		Send(new JsonObject
		{
			["type"] = "epicPrepared",
			["ok"] = error == null,
			["error"] = error,
			["epic"] = EpicState()
		});
		if (error == null)
		{
			_ = ScanLater();
		}
	}

	private void PollEpicSignIn()
	{
		if (epicAwaiting && EpicAccounts.HasRememberedLogin())
		{
			epicAwaiting = false;
			SetMode("home");
			Send(new JsonObject
			{
				["type"] = "epicSignedIn",
				["epic"] = EpicState()
			});
			_ = ScanLater();
		}
	}

	private string? EpicGameRunning()
	{
		return Games().FirstOrDefault((JsonObject g) => g["platform"]?.ToString() == "epic" && running.Contains(g["id"]?.ToString() ?? ""))?["name"]?.ToString();
	}

	private async Task<string?> PrepareEpic(string? accountId)
	{
		try
		{
			List<JsonObject> accounts = (config?["epic"]?["accounts"] as JsonArray)?.OfType<JsonObject>().ToList() ?? new List<JsonObject>();
			string current = EpicCurrent();
			bool num = !string.IsNullOrEmpty(accountId) && accounts.Any((JsonObject a) => a["id"]?.ToString() == accountId) && current != accountId;
			bool usable = true;
			if (num)
			{
				if (!EpicAccounts.HasSnapshot(EpicDir, accountId))
				{
					return "That account has no saved sign-in — save it again from Accounts.";
				}
				usable = EpicAccounts.SnapshotUsable(EpicDir, accountId);
				string busy = EpicGameRunning();
				if (busy != null)
				{
					return "Close " + busy + " first — Epic can only be signed in to one account at a time.";
				}
				if (EpicAccounts.Running)
				{
					Step("Closing the Epic Games Launcher");
					await EpicAccounts.Close();
				}
				if (current != null)
				{
					Step("Saving " + NameOf(current) + "'s sign-in");
					try
					{
						EpicAccounts.Capture(EpicDir, current);
					}
					catch
					{
					}
				}
				Step("Switching Epic to " + NameOf(accountId));
				EpicAccounts.Restore(EpicDir, accountId);
				state["epicActive"] = accountId;
				SaveState();
			}
			if (EpicAccounts.Running)
			{
				return null;
			}
			Step("Starting the Epic Games Launcher");
			string head = EpicAccounts.LogHead();
			EpicAccounts.Open(usable);
			string who = ((!string.IsNullOrEmpty(accountId)) ? accountId : current);
			Step((who != null) ? ("Signing in as " + NameOf(who)) : "Signing in to Epic");
			bool flag = usable;
			if (flag)
			{
				flag = await EpicAccounts.WaitForSignIn(head, 12, () => quitting);
			}
			bool signedIn = flag;
			if (!signedIn)
			{
				EpicAccounts.Open();
				flag = usable;
				if (flag)
				{
					flag = await EpicAccounts.WaitForSignIn(head, 8, () => quitting);
				}
				signedIn = flag;
			}
			if (!signedIn)
			{
				Step("Sign in to Epic" + ((who != null) ? (" as " + NameOf(who)) : "") + " — tick Remember me");
				if (mode == "home")
				{
					SetMode("mini");
				}
				if (!(await EpicAccounts.WaitForSignIn(head, 300, () => quitting)))
				{
					return "Epic never finished signing in.";
				}
				await Task.Delay(1500);
				if (who != null && EpicAccounts.HasRememberedLogin())
				{
					try
					{
						EpicAccounts.Capture(EpicDir, who);
						state["epicActive"] = who;
						SaveState();
					}
					catch
					{
					}
				}
				else if (who != null)
				{
					tray.ShowBalloonTip(6000, "Epic sign-in not remembered", "Tick \"Remember me\" when signing in to Epic, or this account will ask you to sign in every time.", ToolTipIcon.Warning);
				}
			}
			await Task.Delay(2000);
			return null;
			string NameOf(string? id)
			{
				return accounts.FirstOrDefault((JsonObject a) => a["id"]?.ToString() == id)?["name"]?.ToString() ?? "your account";
			}
		}
		catch (Exception ex)
		{
			return ex.Message;
		}
	}

	private void RememberSteamOwners(JsonArray scan)
	{
		steamOwners = (from g in scan.OfType<JsonObject>()
			where g["owners"] is JsonArray
			select g).ToDictionary((JsonObject g) => g["scanId"]?.ToString() ?? "", (JsonObject g) => ((JsonArray)g["owners"]).Select((JsonNode o) => o?.ToString() ?? "").ToList());
	}

	private JsonObject SteamState()
	{
		return new JsonObject
		{
			["installed"] = SteamAccounts.Installed,
			["active"] = SteamAccounts.Current(),
			["signedIn"] = SteamAccounts.SignedIn(),
			["awaiting"] = steamAwaiting,
			["accounts"] = new JsonArray(((IEnumerable<SteamAccounts.Account>)SteamAccounts.List()).Select((Func<SteamAccounts.Account, JsonNode>)((SteamAccounts.Account a) => new JsonObject
			{
				["steamId"] = a.SteamId,
				["name"] = a.Name,
				["persona"] = a.Persona,
				["remembered"] = a.Remembered
			})).ToArray())
		};
	}

	private string? SteamAccountFor(JsonObject game, string? asked)
	{
		if (!string.IsNullOrEmpty(asked))
		{
			return asked;
		}
		HashSet<string> known = (from a in SteamAccounts.List()
			select a.SteamId).ToHashSet();
		string chosen = game["steamAccount"]?.ToString();
		if (!string.IsNullOrEmpty(chosen) && known.Contains(chosen))
		{
			return chosen;
		}
		if (!steamOwners.TryGetValue(game["scanId"]?.ToString() ?? "", out List<string> owners) || owners.Count == 0)
		{
			return null;
		}
		string current = SteamAccounts.Current();
		if (current != null && owners.Contains(current))
		{
			return null;
		}
		return owners.FirstOrDefault(known.Contains);
	}

	private string? SteamGameRunning()
	{
		return Games().FirstOrDefault((JsonObject g) => g["platform"]?.ToString() == "steam" && running.Contains(g["id"]?.ToString() ?? ""))?["name"]?.ToString();
	}

	private async Task<string?> PrepareSteam(string steamId)
	{
		try
		{
			SteamAccounts.Account account = SteamAccounts.List().FirstOrDefault((SteamAccounts.Account a) => a.SteamId == steamId);
			if (account == null)
			{
				return "That Steam account isn't saved on this PC any more. Add it again from Accounts.";
			}
			if (SteamAccounts.Current() == steamId)
			{
				return null;
			}
			string busy = SteamGameRunning();
			if (busy != null)
			{
				return "Close " + busy + " first. Steam can only be signed in to one account at a time.";
			}
			if (SteamAccounts.Running)
			{
				Step("Closing Steam");
				await SteamAccounts.Close();
			}
			Step("Switching Steam to " + account.Persona);
			SteamAccounts.Select(account.Name);
			Step("Starting Steam");
			SteamAccounts.Open(silent: true);
			Step("Signing in as " + account.Persona);
			if (!(await SteamAccounts.WaitForSignIn(steamId, 45, () => quitting)))
			{
				SteamAccounts.Open(silent: false);
				Step("Sign in to Steam as " + account.Name + " and tick Remember me");
				if (mode == "home")
				{
					SetMode("mini");
				}
				if (!(await SteamAccounts.WaitForSignIn(steamId, 300, () => quitting)))
				{
					return "Steam never finished signing in.";
				}
			}
			Send(new JsonObject
			{
				["type"] = "steamState",
				["steam"] = SteamState()
			});
			await Task.Delay(2500);
			return null;
		}
		catch (Exception ex)
		{
			return ex.Message;
		}
	}

	private async Task SteamSwitchOnly(string steamId)
	{
		string error = await PrepareSteam(steamId);
		Send(new JsonObject
		{
			["type"] = "steamPrepared",
			["ok"] = error == null,
			["error"] = error,
			["steam"] = SteamState()
		});
	}

	private async Task SteamSignInNew()
	{
		try
		{
			if (!SteamAccounts.Installed)
			{
				throw new Exception("Steam doesn't look installed.");
			}
			string busy = SteamGameRunning();
			if (busy != null)
			{
				throw new Exception("Close " + busy + " before adding a Steam account.");
			}
			steamBefore = SteamAccounts.SignedIn();
			await SteamAccounts.Close();
			SteamAccounts.Select(null);
			steamAwaiting = true;
			SteamAccounts.Open(silent: false);
			if (mode == "home")
			{
				SetMode("mini");
			}
			Send(new JsonObject
			{
				["type"] = "steamState",
				["steam"] = SteamState()
			});
		}
		catch (Exception ex)
		{
			Send(new JsonObject
			{
				["type"] = "steamFailed",
				["error"] = ex.Message
			});
		}
	}

	private void PollSteamSignIn()
	{
		string now = SteamAccounts.SignedIn();
		if (now == steamSeen)
		{
			return;
		}
		steamSeen = now;
		Send(new JsonObject
		{
			["type"] = "steamState",
			["steam"] = SteamState()
		});
		if (now != null)
		{
			if (steamAwaiting && now != steamBefore)
			{
				steamAwaiting = false;
				SetMode("home");
				Send(new JsonObject
				{
					["type"] = "steamSignedIn",
					["steam"] = SteamState()
				});
			}
			Send(new JsonObject
			{
				["type"] = "scan",
				["scan"] = ScanGames(),
				["art"] = true
			});
		}
	}

	private JsonObject? RobloxImport()
	{
		try
		{
			JsonObject old = ReadJson(Path.Combine(RobloxOldData, "config.json"));
			if (old == null)
			{
				return null;
			}
			string media = Path.Combine(RobloxOldData, "media");
			if (Directory.Exists(media))
			{
				string[] files = Directory.GetFiles(media);
				foreach (string file in files)
				{
					string dest = Path.Combine(MediaDir, Path.GetFileName(file));
					if (!File.Exists(dest))
					{
						File.Copy(file, dest);
					}
				}
			}
			return new JsonObject
			{
				["accounts"] = old["accounts"]?.DeepClone(),
				["places"] = old["places"]?.DeepClone(),
				["selected"] = old["selected"]?.DeepClone(),
				["placeIdx"] = old["placeIdx"]?.DeepClone(),
				["multiInstance"] = old["behavior"]?["multiInstance"]?.DeepClone(),
				["launchDelay"] = old["behavior"]?["launchDelay"]?.DeepClone()
			};
		}
		catch
		{
			return null;
		}
	}

	private async Task<CoreWebView2Environment> RobloxEnv()
	{
		if (robloxEnv == null)
		{
			Directory.CreateDirectory(RobloxCacheDir);
			robloxEnv = await CoreWebView2Environment.CreateAsync(null, RobloxCacheDir, WebOptions());
		}
		return robloxEnv;
	}

	private static string ProfileFor(string id)
	{
		return "acct_" + new string(id.Where(char.IsLetterOrDigit).Take(40).ToArray());
	}

	private async Task RobloxSignIn(string id)
	{
		if (id == "")
		{
			return;
		}
		JsonObject user = null;
		try
		{
			TaskCompletionSource done = new TaskCompletionSource();
			LoginForm form = new LoginForm(await RobloxEnv(), ProfileFor(id), base.Icon);
			form.FormClosed += delegate
			{
				done.TrySetResult();
			};
			form.Show(this);
			await done.Task;
			user = form.User;
			form.Dispose();
			Activate();
			web.Focus();
		}
		catch (Exception)
		{
		}
		if (user == null)
		{
			Send(new JsonObject
			{
				["type"] = "robloxAccountCancelled",
				["id"] = id
			});
			return;
		}
		long userId = user["id"].GetValue<long>();
		string head = null;
		string body = null;
		try
		{
			(head, body) = await RobloxApi.Avatar(userId, MediaDir, "media.skyvaint.example");
		}
		catch
		{
		}
		Send(new JsonObject
		{
			["type"] = "robloxAccountReady",
			["id"] = id,
			["userId"] = userId,
			["username"] = user["name"]?.ToString(),
			["displayName"] = user["displayName"]?.ToString(),
			["head"] = head ?? "",
			["body"] = body ?? ""
		});
	}

	private async Task<WebView2> Worker(string id)
	{
		CoreWebView2Environment env = await RobloxEnv();
		WebView2 view = new WebView2
		{
			Location = new Point(-4000, -4000),
			Size = new Size(1000, 700)
		};
		base.Controls.Add(view);
		CoreWebView2ControllerOptions options = env.CreateCoreWebView2ControllerOptions();
		options.ProfileName = ProfileFor(id);
		await view.EnsureCoreWebView2Async(env, options);
		view.CoreWebView2.IsMuted = true;
		view.CoreWebView2.Settings.AreDefaultScriptDialogsEnabled = false;
		view.CoreWebView2.NewWindowRequested += delegate(object? _, CoreWebView2NewWindowRequestedEventArgs e)
		{
			e.Handled = true;
		};
		return view;
	}

	private void Retire(WebView2 view)
	{
		view.Visible = false;
		BeginInvoke(delegate
		{
			try
			{
				base.Controls.Remove(view);
				view.Dispose();
			}
			catch
			{
			}
		});
	}

	private async Task RobloxForget(string id)
	{
		if (id == "")
		{
			return;
		}
		WebView2 view = null;
		try
		{
			view = await Worker(id);
			await view.CoreWebView2.Profile.ClearBrowsingDataAsync();
		}
		catch (Exception)
		{
		}
		finally
		{
			if (view != null)
			{
				Retire(view);
			}
		}
	}

	private async Task RobloxPlay(List<string> ids, long placeId, PrivateServer? server, string gameId, bool applyAfterLaunch, long followUserId = 0, string jobId = "", bool closeOthers = false)
	{
		// Never without an answer: the page is waiting, and a button that does nothing looks broken.
		if (robloxPlaying || ids.Count == 0 || (placeId <= 0 && followUserId <= 0))
		{
			Send(new JsonObject { ["type"] = "robloxPlayDone", ["ok"] = false, ["error"] = robloxPlaying ? "Roblox is still starting. One moment." : ids.Count == 0 ? "Choose an account first." : "This place has no id." });
			return;
		}
		robloxPlaying = true;
		try
		{
			if (!await RoomForRoblox(closeOthers))
			{
				Send(new JsonObject { ["type"] = "robloxPlayDone", ["ok"] = false, ["blocked"] = true });
				return;
			}
			await RobloxPlayAll(ids, placeId, server, gameId, applyAfterLaunch, followUserId, jobId);
		}
		catch (Exception ex)
		{
			StartupGuard.Log("Starting Roblox", ex);
			Send(new JsonObject { ["type"] = "robloxPlayDone", ["ok"] = false, ["error"] = "Roblox didn't start: " + ex.Message });
		}
		finally { robloxPlaying = false; }
	}

	private async Task RobloxPlayAll(List<string> ids, long placeId, PrivateServer? server, string gameId, bool applyAfterLaunch, long followUserId, string jobId)
	{
		bool any = false;
		int delay = 5;
		int started = 0;
		DateTime since = DateTime.Now;
		try
		{
			delay = Math.Clamp(config?["roblox"]?["launchDelay"]?.GetValue<int>() ?? 5, 1, 30);
		}
		catch
		{
		}
		foreach (string id in ids)
		{
			if (any)
			{
				await Task.Delay(delay * 1000);
			}
			Send(new JsonObject
			{
				["type"] = "robloxPlayStatus",
				["id"] = id,
				["status"] = "launching"
			});
			DateTime at = DateTime.Now;
			var (ok, error) = await LaunchAccount(id, placeId, server, start: true, followUserId, jobId);
			// A page that didn't load or answer is usually a blip: one more go before giving up.
			if (!ok && error != null && (error.Contains("didn't load") || error.Contains("didn't respond") || error.Contains("didn't hand over")))
			{
				await Task.Delay(1500);
				(ok, error) = await LaunchAccount(id, placeId, server, start: true, followUserId, jobId);
			}
			if (ok)
			{
				robloxPending.Enqueue((id, at));
			}
			Send(new JsonObject
			{
				["type"] = "robloxPlayStatus",
				["id"] = id,
				["status"] = (ok ? "launched" : "failed"),
				["error"] = error
			});
			any = any || ok;
			if (ok)
			{
				started++;
			}
		}
		if (any && gameId != "")
		{
			MarkLaunched(gameId);
		}
		Send(new JsonObject
		{
			["type"] = "robloxPlayDone",
			["ok"] = any
		});
		robloxPlaying = false; // from here it only waits for the window, another account may start meanwhile
		if (any && applyAfterLaunch)
		{
			nint window = IntPtr.Zero;
			if (!BehaviorFlag("waitForGame", fallback: true))
			{
				await Task.Delay(1400);
			}
			else
			{
				window = await WaitForRoblox(since, started);
			}
			await AfterLaunch(window);
		}
	}

	private async Task<nint> WaitForRoblox(DateTime since, int need)
	{
		int limit = 120;
		int settle = 1500;
		try
		{
			limit = Math.Clamp(config?["behavior"]?["launchWait"]?.GetValue<int>() ?? 120, 10, 600);
		}
		catch
		{
		}
		try
		{
			settle = Math.Clamp((int)((config?["behavior"]?["launchSettle"]?.GetValue<double>() ?? 1.5) * 1000.0), 0, 15000);
		}
		catch
		{
		}
		string logs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Roblox", "logs");
		launchSkip = false;
		var release = HoldInFront(30000);
		try { return await WaitForRobloxInner(since, need, limit, settle, logs); } finally { release(); }
	}

	private async Task<nint> WaitForRobloxInner(DateTime since, int need, int limit, int settle, string logs)
	{
		Send(new JsonObject
		{
			["type"] = "launchWaiting",
			["seconds"] = limit,
			["text"] = "Waiting until Roblox is in the game"
		});
		DateTime until = DateTime.Now.AddSeconds(limit);
		bool joined = false;
		while (DateTime.Now < until && !launchSkip && !quitting && !joined)
		{
			await Task.Delay(800);
			try
			{
				int count = 0;
				FileInfo[] files = new DirectoryInfo(logs).GetFiles("*_Player_*.log");
				foreach (FileInfo file in files)
				{
					if (file.LastWriteTime < since || file.Name.Contains("Crash"))
					{
						continue;
					}
					using FileStream fs = new FileStream(file.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
					using StreamReader reader = new StreamReader(fs);
					if (reader.ReadToEnd().Contains("game_join_loadtime"))
					{
						count++;
					}
				}
				joined = count >= need;
			}
			catch
			{
			}
		}
		nint window = IntPtr.Zero;
		foreach (Process p in Process.GetProcessesByName("RobloxPlayerBeta").OrderByDescending(delegate(Process process)
		{
			try
			{
				return process.StartTime;
			}
			catch
			{
				return DateTime.MinValue;
			}
		}))
		{
			try
			{
				if (window == IntPtr.Zero && IsGameWindow(p.MainWindowHandle))
				{
					window = p.MainWindowHandle;
				}
			}
			catch
			{
			}
			p.Dispose();
		}
		if (joined && window != IntPtr.Zero && !launchSkip)
		{
			await HandOver(window, settle);
		}
		return window;
	}

	private long RobloxUserId(string id)
	{
		try
		{
			return ((config?["roblox"]?["accounts"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault((JsonObject a) => a["id"]?.ToString() == id)?["userId"]?.GetValue<long>()).GetValueOrDefault();
		}
		catch
		{
			return 0L;
		}
	}

	private static bool IsRobloxPage(string url)
	{
		if (Uri.TryCreate(url, UriKind.Absolute, out Uri u) && u.Scheme == "https")
		{
			if (!(u.Host == "roblox.com"))
			{
				return u.Host.EndsWith(".roblox.com");
			}
			return true;
		}
		return false;
	}

	private async Task<(bool ok, string? error)> LaunchAccount(string id, long placeId, PrivateServer? server, bool start = true, long followUserId = 0, string jobId = "")
	{
		WebView2 view = null;
		try
		{
			view = await Worker(id);
			CoreWebView2 core = view.CoreWebView2;
			TaskCompletionSource loaded = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
			TaskCompletionSource<JsonObject?> result = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
			TaskCompletionSource<string> ticket = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
			core.LaunchingExternalUriScheme += delegate(object? _, CoreWebView2LaunchingExternalUriSchemeEventArgs e)
			{
				e.Cancel = true;
			};
			core.DOMContentLoaded += delegate
			{
				loaded.TrySetResult();
			};
			core.WebMessageReceived += delegate(object? _, CoreWebView2WebMessageReceivedEventArgs e)
			{
				if (!IsRobloxPage(e.Source))
				{
					return;
				}
				try
				{
					result.TrySetResult(JsonNode.Parse(e.WebMessageAsJson) as JsonObject);
				}
				catch
				{
				}
			};
			core.WebResourceResponseReceived += delegate(object? _, CoreWebView2WebResourceResponseReceivedEventArgs e)
			{
				if (e.Request.Uri.Contains("/v1/authentication-ticket") && e.Response.StatusCode == 200 && e.Response.Headers.Contains("rbx-authentication-ticket"))
				{
					ticket.TrySetResult(e.Response.Headers.GetHeader("rbx-authentication-ticket"));
				}
			};
			core.Navigate($"https://www.roblox.com/games/{((placeId > 0) ? placeId : 920587237)}");
			await Task.WhenAny(loaded.Task, Task.Delay(25000));
			if (!loaded.Task.IsCompleted)
			{
				return (ok: false, error: "Roblox's site didn't load — check your connection");
			}
			string url = core.Source.ToLowerInvariant();
			if (url.Contains("/login") || url.Contains("/newlogin"))
			{
				return (ok: false, error: "Signed out — sign in again");
			}
			string share = ((server?.ShareUrl != null) ? Regex.Match(server.ShareUrl, "[?&]code=([^&#]+)").Groups[1].Value : "");
			await core.ExecuteScriptAsync("(async (share) => {\n  const post = (o) => chrome.webview.postMessage(o);\n  try {\n    const me = await fetch('https://users.roblox.com/v1/users/authenticated', { credentials: 'include' });\n    if (!me.ok) return post({ ok: false, error: 'signed-out' });\n    const user = await me.json();\n    let csrf = '';\n    const call = async (url, body) => {\n      let r = null;\n      for (let i = 0; i < 3; i++) {\n        r = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf }, body: JSON.stringify(body) });\n        const next = r.headers.get('x-csrf-token');\n        if (r.status === 403 && next && next !== csrf) { csrf = next; continue; }\n        break;\n      }\n      return r;\n    };\n    let link = null;\n    if (share) {\n      const r = await call('https://apis.roblox.com/sharelinks/v1/resolve-link', { linkId: share, linkType: 'Server' });\n      if (r && r.ok) link = (await r.json()).privateServerInviteData || null;\n    }\n    const t = await call('https://auth.roblox.com/v1/authentication-ticket', {});\n    post({ ok: !!(t && t.ok), status: t ? t.status : 0, userId: user.id, name: user.name, link });\n  } catch (e) { post({ ok: false, error: String(e) }); }\n})(__SHARE__)".Replace("__SHARE__", (share == "") ? "null" : JsonValue.Create(share).ToJsonString()));
			await Task.WhenAny(result.Task, Task.Delay(25000));
			JsonObject info = (result.Task.IsCompleted ? result.Task.Result : null);
			if (info == null)
			{
				return (ok: false, error: "Roblox didn't respond — try again");
			}
			if (info["error"]?.ToString() == "signed-out")
			{
				return (ok: false, error: "Signed out — sign in again");
			}
			if (info["error"] != null)
			{
				return (ok: false, error: "Roblox didn't respond — try again");
			}
			long expected = RobloxUserId(id);
			long actual = info["userId"]?.GetValue<long>() ?? 0;
			if (expected != 0L && actual != 0L && actual != expected)
			{
				return (ok: false, error: $"This profile is signed in as @{info["name"]} — use Sign in again");
			}
			JsonNode? jsonNode = info["ok"];
			if (jsonNode == null || !jsonNode.GetValue<bool>())
			{
				return (ok: false, error: $"Roblox refused a launch ticket (error {info["status"]}) — sign in again");
			}
			await Task.WhenAny(ticket.Task, Task.Delay(5000));
			if (!ticket.Task.IsCompleted)
			{
				return (ok: false, error: "Roblox didn't hand over a launch ticket — try again");
			}
			if (!start)
			{
				return (ok: true, error: info["name"]?.ToString());
			}
			string code = server?.Code;
			if (server?.ShareUrl != null)
			{
				code = info["link"]?["linkCode"]?.ToString();
				if (string.IsNullOrEmpty(code))
				{
					return (ok: false, error: "Roblox couldn't open that private server link — check it");
				}
				long linked = 0L;
				try
				{
					linked = (info["link"]?["placeId"]?.GetValue<long>()).GetValueOrDefault();
				}
				catch
				{
				}
				if (linked > 0)
				{
					placeId = linked;
				}
			}
			long tracker = Random.Shared.NextInt64(100000000000L, 999999999999L);
			// Joining a friend: straight into their server when Roblox says which one, otherwise follow them in.
			string request = (server?.Access != null) ? $"request=RequestPrivateGame&browserTrackerId={tracker}&placeId={placeId}&accessCode={Uri.EscapeDataString(server.Access)}&linkCode="
				: (code != null) ? $"request=RequestPrivateGame&browserTrackerId={tracker}&placeId={placeId}&accessCode=&linkCode={Uri.EscapeDataString(code)}"
				: (jobId != "" && placeId > 0) ? $"request=RequestGameJob&browserTrackerId={tracker}&placeId={placeId}&gameId={Uri.EscapeDataString(jobId)}&isPlayTogetherGame=false"
				: followUserId > 0 ? $"request=RequestFollowUser&browserTrackerId={tracker}&userId={followUserId}"
				: $"request=RequestGame&browserTrackerId={tracker}&placeId={placeId}&isPlayTogetherGame=false";
			string join = Uri.EscapeDataString("https://assetgame.roblox.com/game/PlaceLauncher.ashx?" + request);
			Detached.Start(new ProcessStartInfo($"roblox-player:1+launchmode:play+gameinfo:{ticket.Task.Result}+launchtime:{DateTimeOffset.Now.ToUnixTimeMilliseconds()}+placelauncherurl:{join}+browsertrackerid:{tracker}+robloxLocale:en_us+gameLocale:en_us+channel:+LaunchExp:InGame")
			{
				UseShellExecute = true
			});
			return (ok: true, error: null);
		}
		catch (Exception ex)
		{
			return (ok: false, error: ex.Message);
		}
		finally
		{
			if (view != null)
			{
				Retire(view);
			}
		}
	}

	private async Task RobloxCheck(string id)
	{
		var (ok, detail) = await LaunchAccount(id, 0L, null, start: false);
		Send(new JsonObject
		{
			["type"] = "robloxChecked",
			["id"] = id,
			["ok"] = ok,
			["name"] = (ok ? detail : null),
			["error"] = (ok ? null : detail)
		});
	}

	private async Task RobloxResolvePlace(string token, string input)
	{
		JsonObject reply = new JsonObject
		{
			["type"] = "robloxPlaceResolved",
			["token"] = token
		};
		try
		{
			JsonObject jsonObject = reply;
			jsonObject["place"] = await RobloxApi.ResolvePlace(input, MediaDir, "media.skyvaint.example");
		}
		catch (HttpRequestException)
		{
			reply["error"] = "Couldn't reach Roblox, or no place has that ID.";
		}
		catch (Exception ex2)
		{
			reply["error"] = ex2.Message;
		}
		Send(reply);
	}

	// Two Roblox windows at once: a new Roblox tells the one before it to close, through a named event that both open
	// ("ROBLOX_singletonEvent"). While something else than an event has that name, there is nothing to signal, so both stay.
	// It has to be taken before the first Roblox starts, also the one that waits in the tray.
	private bool MultiWanted()
	{
		try { return (config?["roblox"]?["multiInstance"]?.GetValue<bool>() ?? true) && ((config?["roblox"]?["accounts"] as JsonArray)?.Count ?? 0) > 1; }
		catch { return false; }
	}

	private static Mutex? TakeName(string name)
	{
		try
		{
			var m = new Mutex(initiallyOwned: true, name, out bool created);
			if (created) return m;
			m.Dispose();
		}
		catch (Exception ex) when (ex is WaitHandleCannotBeOpenedException or UnauthorizedAccessException or IOException) { }
		return null; // a running Roblox has it
	}

	/// <summary>True when several Roblox windows can stay open together.</summary>
	private bool ApplyMultiInstance()
	{
		if (!MultiWanted())
		{
			singletonMutex?.Dispose();
			singletonEvent?.Dispose();
			singletonMutex = singletonEvent = null;
			return false;
		}
		singletonMutex ??= TakeName("ROBLOX_singletonMutex");
		singletonEvent ??= TakeName("ROBLOX_singletonEvent");
		return singletonEvent != null;
	}

	/// <summary>Tells the page how several Roblox at once stands. "free" closes the Roblox that is open first (the page asked).</summary>
	private async Task RobloxMulti(string op, JsonNode? token)
	{
		try { if (op == "free") await RoomForRoblox(true); } catch (Exception ex) { StartupGuard.Log("Several Roblox at once", ex); }
		var open = Process.GetProcessesByName("RobloxPlayerBeta");
		foreach (var p in open) p.Dispose();
		Send(new JsonObject { ["type"] = "robloxMulti", ["token"] = token, ["want"] = MultiWanted(), ["ready"] = ApplyMultiInstance(), ["open"] = open.Length });
	}

	/// <summary>Makes room for one more Roblox. False when a Roblox window from before is in the way and may not be closed.</summary>
	private async Task<bool> RoomForRoblox(bool closeOthers)
	{
		if (!MultiWanted() || ApplyMultiInstance()) return true;
		var open = Process.GetProcessesByName("RobloxPlayerBeta");
		try
		{
			// Roblox waiting in the tray has no window and no game in it: that one is closed without a question.
			bool Waiting(Process p) { try { return p.MainWindowHandle == IntPtr.Zero && (DateTime.Now - p.StartTime).TotalSeconds > 60; } catch { return false; } }
			if (!closeOthers && !open.All(Waiting)) return false;
			foreach (var p in open) { try { p.Kill(); } catch { } }
		}
		finally { foreach (var p in open) p.Dispose(); }
		for (int i = 0; i < 20 && !ApplyMultiInstance(); i++) await Task.Delay(200);
		StartupGuard.Log("Several Roblox at once: " + (singletonEvent != null ? "ready, after closing the Roblox that was open" : "not possible, another program holds Roblox's name"));
		return true;
	}

	private (string? medal, List<string> folders) ClipSources()
	{
		JsonNode settings = config?["clips"];
		List<string> folders = (from f in (settings?["folders"] as JsonArray)?.Select((JsonNode f) => f?.ToString() ?? "")
			where f != ""
			select f).ToList() ?? new List<string>();
		bool videos = true;
		try
		{
			videos = settings?["videos"]?.GetValue<bool>() ?? true;
		}
		catch
		{
		}
		if (videos)
		{
			folders.Add(Clips.DefaultFolder);
		}
		return (medal: settings?["medal"]?.ToString(), folders: folders);
	}

	private void PrepareClips()
	{
		try
		{
			(string? medal, List<string> folders) tuple = ClipSources();
			string medal = tuple.medal;
			List<string> folders = tuple.folders;
			clipCache = clips.Scan(medal, folders);
			MapClipHosts();
		}
		catch (Exception)
		{
		}
	}

	private void MapClipHosts()
	{
		CoreWebView2 core = web.CoreWebView2;
		if (core == null) return; // the page is asleep; the folders are mapped when it loads again
		for (int i = 0; i < Math.Max(mappedRoots.Count, clips.Roots.Count); i++)
		{
			if (i < mappedRoots.Count)
			{
				try
				{
					core.ClearVirtualHostNameToFolderMapping(Clips.HostFor(i));
				}
				catch
				{
				}
			}
			if (i < clips.Roots.Count)
			{
				core.SetVirtualHostNameToFolderMapping(Clips.HostFor(i), clips.Roots[i], CoreWebView2HostResourceAccessKind.Allow);
			}
		}
		mappedRoots = clips.Roots.ToList();
	}

	private void SendClips(JsonArray list)
	{
		Send(new JsonObject
		{
			["type"] = "clips",
			["clips"] = list,
			["medal"] = Clips.FindMedal(ClipSources().medal)
		});
	}

	private void OnClipMessage(JsonObject m)
	{
		string path = clips.PathOf(Str("id"));
		switch (Str("type"))
		{
		case "clipsScan":
			ScanClips(m["fresh"]?.GetValue<bool>() ?? false);
			break;
		case "clipReveal":
			if (path != null && File.Exists(path))
			{
				Process.Start("explorer.exe", "/select,\"" + path + "\"")?.Dispose();
			}
			break;
		case "clipOpen":
			if (path != null && File.Exists(path))
			{
				Detached.Start(new ProcessStartInfo(path)
				{
					UseShellExecute = true
				});
			}
			break;
		case "clipCopyPath":
			if (path != null)
			{
				try
				{
					Clipboard.SetText(path);
					break;
				}
				catch
				{
					break;
				}
			}
			break;
		case "clipDelete":
			if (path != null)
			{
				try
				{
					FileSystem.DeleteFile(path, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
					clips.Forget(Str("id"));
					Send(new JsonObject
					{
						["type"] = "clipDeleted",
						["id"] = Str("id")
					});
					break;
				}
				catch (Exception ex)
				{
					Send(new JsonObject
					{
						["type"] = "clipFailed",
						["error"] = ex.Message
					});
					break;
				}
			}
			break;
		}
		string Str(string key)
		{
			return m[key]?.ToString() ?? "";
		}
	}

	private void ScanClips(bool fresh)
	{
		if (clipCache != null && !fresh)
		{
			JsonArray ready = clipCache;
			clipCache = null;
			SendClips(ready);
		}
		else
		{
			if (clipsScanning)
			{
				return;
			}
			clipsScanning = true;
			clipCache = null;
			string medal;
			List<string> folders;
			(medal, folders) = ClipSources();
			Task.Run(delegate
			{
				try
				{
					return clips.Scan(medal, folders);
				}
				catch
				{
					return new JsonArray();
				}
			}).ContinueWith(delegate(Task<JsonArray> t)
			{
				if (!quitting && base.IsHandleCreated)
				{
					BeginInvoke(delegate
					{
						clipsScanning = false;
						if (web.CoreWebView2 != null)
						{
							if (clips.Roots.SequenceEqual<string>(mappedRoots, StringComparer.OrdinalIgnoreCase))
							{
								SendClips(t.Result);
							}
							else
							{
								MapClipHosts();
								clipCache = t.Result;
								pageReady = false;
								quietReload = true;
								web.CoreWebView2.Reload();
							}
						}
					});
				}
			});
		}
	}

	private void OnClipThumb(string id, string url)
	{
		if (quitting || !base.IsHandleCreated)
		{
			return;
		}
		try
		{
			BeginInvoke(delegate
			{
				JsonObject jsonObject = clipCache?.OfType<JsonObject>().FirstOrDefault((JsonObject c) => c["id"]?.ToString() == id);
				if (jsonObject != null)
				{
					jsonObject["thumb"] = url;
				}
				Send(new JsonObject
				{
					["type"] = "clipThumb",
					["id"] = id,
					["url"] = url
				});
			});
		}
		catch
		{
		}
	}

	public MainForm(EventWaitHandle wake, bool background, bool dev)
	{
		MainForm mainForm = this;
		this.wake = wake;
		this.background = background;
		this.dev = dev;
		Text = "skyvaint utility";
		base.FormBorderStyle = FormBorderStyle.None;
		base.StartPosition = FormStartPosition.Manual;
		BackColor = Color.FromArgb(7, 5, 5);
		base.Bounds = Screen.PrimaryScreen.Bounds;
		base.Icon = MakeIcon(64);
		if (background)
		{
			base.Opacity = 0.0;
		}
		base.Controls.Add(web);
		Directory.CreateDirectory(MediaDir);
		Directory.CreateDirectory(CacheDir);
		// Before anything reads the data: put back a config or stats that went missing, broke, or were replaced by
		// something else (a fresh start, a test file), and any custom pictures that disappeared. See DataSafety.
		recoveredFrom = DataSafety.RecoverOnStart(ConfigPath, StatePath, MediaDir);
		config = ReadJson(ConfigPath);
		// No settings at all when it started: a fresh install. The page is told so even after it reloads.
		startedFresh = config == null;
		if (config != null)
		{
			bool marked = config[DataSafety.MarkKey] != null;
			DataSafety.Stamp(config);
			if (!marked) WriteJson(ConfigPath, config);
		}
		state = ReadJson(StatePath) ?? new JsonObject();
		// Backups are made when the launcher turns off (see OnFormClosing), not on every start or save.
		Task.Run(() => DataSafety.MirrorMedia(MediaDir));
		if (background)
		{
			mode = Behavior("autostartMode", "hidden");
		}
		clips = new Clips(MediaDir, "media.skyvaint.example", OnClipThumb);
		ApplyMultiInstance();
		BuildTray();
		UpdateIcons();
		poll.Tick += delegate
		{
			mainForm.PollGames();
			mainForm.PollEpicSignIn();
			mainForm.PollRiotSignIn();
			mainForm.PollSteamSignIn();
			mainForm.PollExtras();
		};
		// Losing and regaining the focus (alt-tabbing to a game and back) gets its own small transition.
		// The page gets the keyboard right away, so keys and the controller work without a click first.
		base.Activated += delegate { if (mode == "home") { Send(new JsonObject { ["type"] = "focus", ["on"] = true }); try { if (sidePanel?.ContainsFocus != true) web?.Focus(); } catch { } } };
		base.Deactivate += delegate { if (mode == "home") Send(new JsonObject { ["type"] = "focus", ["on"] = false }); };
		base.Load += async delegate
		{
			await mainForm.InitWebView();
		};
		Thread thread = new Thread((ThreadStart)delegate
		{
			while (wake.WaitOne())
			{
				if (!mainForm.quitting && mainForm.IsHandleCreated)
				{
					mainForm.BeginInvoke(delegate
					{
						if (mainForm.TakeLinks()) mainForm.ComeForLinks(); else mainForm.SetMode("home");
					});
				}
			}
		});
		thread.IsBackground = true;
		thread.Start();
	}

	/// <summary>Chromium switches: GPU rasterization on regardless of the driver blocklist, and the graphics card and
	/// memory chosen in the settings (read from the saved config, so it applies from the next start).</summary>
	private static string BrowserArgs()
	{
		// Safe graphics (see StartupGuard) leaves out the GPU tricks, which some drivers draw as a black window.
		bool dgpu = false;
		string gpu = "auto";
		try
		{
			var saved = ReadJson(ConfigPath);
			dgpu = saved?["perf"]?["dgpu"]?.GetValue<bool>() == true;
			gpu = saved?["skyvaint"]?["mem"]?["gpu"]?.ToString() ?? "auto";
		}
		catch { }
		return StartupGuard.BrowserArgs(dgpu, gpu);
	}

	/// <summary>Runs one part of the start and logs it if it fails, handing back <paramref name="fallback"/>.</summary>
	private static T Guarded<T>(string what, Func<T> get, T fallback)
	{
		try { return get(); }
		catch (Exception ex) { StartupGuard.Log("Start: " + what + " failed", ex); return fallback; }
	}

	/// <summary>If the page hasn't come up after a while, say so instead of leaving a black window, and offer a
	/// restart in safe graphics.</summary>
	private void WatchStart()
	{
		// Right after signing in the PC is busy, so a start from there gets longer.
		var watch = new System.Windows.Forms.Timer { Interval = background ? 90000 : 25000 };
		watch.Tick += (_, _) =>
		{
			watch.Stop();
			watch.Dispose();
			if (pageReady || quitting) return;
			StartupGuard.Log("The page didn't load within 25 seconds.");
			base.Opacity = 1.0;
			if (!StartupGuard.SafeGraphics)
			{
				var answer = MessageBox.Show(this, "The launcher's screen didn't load. This usually comes from the graphics driver.\n\nRestart in safe graphics mode?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
				if (answer == DialogResult.Yes) Restart(); // the start is still marked unfinished, so the next one uses safe graphics
			}
			else
			{
				MessageBox.Show(this, "The launcher's screen didn't load, even in safe graphics mode.\n\nPlease send this file to the developer:\n" + StartupGuard.LogFile, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
			}
		};
		watch.Start();
	}

	private static CoreWebView2EnvironmentOptions WebOptions()
	{
		// Extensions are for the Browser's tabs (MainForm.Extensions.cs). Every window that shares an engine folder must ask
		// for the same, or it cannot start.
		return new CoreWebView2EnvironmentOptions(BrowserArgs() + (DebugPort > 0 ? $" --remote-debugging-port={DebugPort}" : "")) { AreBrowserExtensionsEnabled = true };
	}

	private async Task InitWebView()
	{
		// No WebView2 runtime: nothing could be drawn, so offer Microsoft's download page instead of a cryptic error.
		if (!EnsureWebView2(this, Text))
		{
			quitting = true;
			Close();
			return;
		}
		StartupGuard.BeginStart();
		try
		{
			await StartPage("");
		}
		catch (Exception ex)
		{
			StartupGuard.Log("WebView2 failed to start", ex);
			MessageBox.Show("Could not start the WebView2 runtime:\n\n" + ex.Message + "\n\nDetails: " + StartupGuard.LogFile, Text);
			quitting = true;
			Close();
			return;
		}
		StartMemoryCare();
		WatchStart();
		shellStarted = true;
		EnsureDock();
		RegisterHotkeys();
		poll.Start();
		Task.Run(WebDefault.Follow);
		Detached.Inside = OpenInside;
		RefreshAutostart();
		MoveOldShortcuts();
		ResumeAutoTrack();
	}

	private bool shellStarted;

	/// <summary>Set while the page was given the last scan instead of a new one.</summary>
	private JsonArray? scanCached;

	/// <summary>Makes the WebView2 and loads the page into it: at start, and again after a page sleep.</summary>
	private async Task StartPage(string query)
	{
		CoreWebView2EnvironmentOptions options = WebOptions();
		CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, CacheDir, options);
		await web.EnsureCoreWebView2Async(env);
		mainEnv = env;
		CoreWebView2 coreWebView = web.CoreWebView2;
		WatchPageCrashes(coreWebView);
		CoreWebView2Settings settings = coreWebView.Settings;
		settings.AreDefaultContextMenusEnabled = dev;
		settings.AreDevToolsEnabled = dev;
		settings.AreBrowserAcceleratorKeysEnabled = dev;
		settings.IsStatusBarEnabled = false;
		settings.IsZoomControlEnabled = false;
		settings.IsNonClientRegionSupportEnabled = true;
		coreWebView.SetVirtualHostNameToFolderMapping("skyvaint.example", Path.Combine(AppContext.BaseDirectory, "wwwroot"), CoreWebView2HostResourceAccessKind.Allow);
		coreWebView.AddWebResourceRequestedFilter("https://media.skyvaint.example/*", CoreWebView2WebResourceContext.All);
		coreWebView.AddWebResourceRequestedFilter("https://" + ThumbHost + "/*", CoreWebView2WebResourceContext.All);
		coreWebView.WebResourceRequested += ServeMedia;
		coreWebView.WebResourceRequested += ServeThumb;
		coreWebView.AddWebResourceRequestedFilter("https://" + LibHost + "/*", CoreWebView2WebResourceContext.All);
		coreWebView.WebResourceRequested += ServeLib;
		coreWebView.WebMessageReceived += delegate(object? _, CoreWebView2WebMessageReceivedEventArgs e)
		{
			try
			{
				OnMessage(JsonNode.Parse(e.WebMessageAsJson).AsObject());
			}
			catch (Exception ex)
			{
				// Used to vanish silently; a failure while answering "ready" left the screen black for good.
				StartupGuard.Log("Message from the page failed: " + (e.WebMessageAsJson.Length > 200 ? e.WebMessageAsJson[..200] : e.WebMessageAsJson), ex);
			}
		};
		coreWebView.ProcessFailed += delegate(object? _, CoreWebView2ProcessFailedEventArgs e)
		{
			StartupGuard.Log($"WebView2 process failed: {e.ProcessFailedKind} ({e.Reason}, exit {e.ExitCode})");
		};
		coreWebView.NewWindowRequested += delegate(object? _, CoreWebView2NewWindowRequestedEventArgs e)
		{
			e.Handled = true;
			OpenInside(e.Uri);
		};
		PrepareClips();
		// A new build: the page files changed, but WebView2 can keep serving its cached copies of them, so an update
		// looked like nothing had changed. Only the file cache goes; sign-ins and saved page data stay.
		try
		{
			// The newest of the page's files: a change to any one stylesheet or module counts, not only main.js.
			var appDir = Path.Combine(AppContext.BaseDirectory, "wwwroot", "app");
			long newest = Directory.Exists(appDir) ? Directory.EnumerateFiles(appDir, "*", System.IO.SearchOption.AllDirectories).Select(f => File.GetLastWriteTimeUtc(f).Ticks).DefaultIfEmpty(0).Max() : 0;
			string build = newest.ToString() + "/" + Application.ProductVersion;
			if (state["pageBuild"]?.ToString() != build)
			{
				await coreWebView.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache);
				state["pageBuild"] = build;
				stateDirty = true;
				StartupGuard.Log("New page files: cache cleared");
			}
		}
		catch (Exception ex) { StartupGuard.Log("Page cache", ex); }
		coreWebView.Navigate(PageUrl + query);
	}

	// Pictures and videos the page shows (art, icons, clips, your own files). Reading them happens off the window's
	// thread (a big GIF or video used to freeze the whole launcher while it loaded), and files you picked yourself
	// never change, so the page keeps them cached instead of asking again on every redraw.
	private async void ServeMedia(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
	{
		Uri uri;
		try { uri = new Uri(e.Request.Uri); } catch { return; }
		if (!uri.Host.Equals("media.skyvaint.example", StringComparison.OrdinalIgnoreCase)) return;
		CoreWebView2Environment env = (sender as CoreWebView2)?.Environment ?? web.CoreWebView2.Environment;
		CoreWebView2Deferral deferral = e.GetDeferral();
		try
		{
			string name = Path.GetFileName(Uri.UnescapeDataString(uri.AbsolutePath));
			string file = Path.Combine(MediaDir, name);
			string video = Path.GetExtension(name).ToLowerInvariant() switch { ".mp4" or ".m4v" => "video/mp4", ".webm" => "video/webm", ".mov" => "video/quicktime", _ => "" };
			// Video players ask for the file in pieces (Range: bytes=start-end) to seek and loop; answer with that piece.
			string range = "";
			try { range = e.Request.Headers.Contains("Range") ? e.Request.Headers.GetHeader("Range") : ""; } catch { }
			var (stream, mime, status, contentRange, length) = await Task.Run<(Stream?, string, int, string, long)>(() =>
			{
				if (name == "" || !File.Exists(file)) return (null, "", 404, "", 0);
				if (video != "")
				{
					var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16, FileOptions.Asynchronous);
					long size = fs.Length;
					var m = System.Text.RegularExpressions.Regex.Match(range, @"bytes=(\d*)-(\d*)");
					if (m.Success && size > 0)
					{
						long start = m.Groups[1].Value == "" ? Math.Max(0, size - long.Parse(m.Groups[2].Value)) : long.Parse(m.Groups[1].Value);
						long end = m.Groups[1].Value != "" && m.Groups[2].Value != "" ? Math.Min(size - 1, long.Parse(m.Groups[2].Value)) : size - 1;
						// Pieces of at most 8 MB, so a seek never has to wait for the rest of a huge file.
						end = Math.Min(end, start + 8 * 1024 * 1024 - 1);
						if (start >= size) { fs.Dispose(); return (null, video, 416, $"bytes */{size}", 0); }
						return (new RangeStream(fs, start, end - start + 1), video, 206, $"bytes {start}-{end}/{size}", end - start + 1);
					}
					return (fs, video, 200, "", size);
				}
				byte[] bytes = File.ReadAllBytes(file);
				return (new MemoryStream(bytes), MimeOf(name, bytes), 200, "", bytes.Length);
			});
			if (stream == null)
			{
				e.Response = env.CreateWebResourceResponse(null, status, status == 416 ? "Range Not Satisfiable" : "Not Found", status == 416 ? "Content-Range: " + contentRange : "");
				return;
			}
			CoreWebView2WebResourceResponse response = env.CreateWebResourceResponse(stream, status, status == 206 ? "Partial Content" : "OK", "");
			response.Headers.AppendHeader("Content-Type", mime);
			if (video != "") { response.Headers.AppendHeader("Accept-Ranges", "bytes"); response.Headers.AppendHeader("Content-Length", length.ToString()); }
			if (contentRange != "") response.Headers.AppendHeader("Content-Range", contentRange);
			response.Headers.AppendHeader("Access-Control-Allow-Origin", "*");
			// Files you picked are saved under a unique name, so they can be cached for good.
			bool picked = System.Text.RegularExpressions.Regex.IsMatch(name, @"^(image|media|video|audio|icon)_[0-9a-f]{32}\.", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
			response.Headers.AppendHeader("Cache-Control", picked ? "max-age=31536000, immutable" : "max-age=300");
			e.Response = response;
		}
		catch (Exception)
		{
		}
		finally
		{
			deferral.Complete();
		}
	}

	private static string MimeOf(string name, byte[] b)
	{
		string text = Path.GetExtension(name).ToLowerInvariant();
		if (text != null)
		{
			int length = text.Length;
			if (length != 4)
			{
				if (length == 5)
				{
					char c = text[1];
					if ((uint)c <= 102u)
					{
						switch (c)
						{
						case 'a':
							if (!(text == ".avif"))
							{
								break;
							}
							return "image/avif";
						case 'f':
							if (!(text == ".flac"))
							{
								break;
							}
							return "audio/flac";
						}
					}
					else if (c != 'j')
					{
						if (c == 'w' && text == ".webp")
						{
							return "image/webp";
						}
					}
					else if (text == ".jpeg")
					{
						goto IL_018d;
					}
				}
			}
			else
			{
				switch (text[1])
				{
				case 'p':
					if (!(text == ".png"))
					{
						goto IL_01c9;
					}
					return "image/png";
				case 'j':
					break;
				case 'g':
					if (!(text == ".gif"))
					{
						goto IL_01c9;
					}
					return "image/gif";
				case 'b':
					if (!(text == ".bmp"))
					{
						goto IL_01c9;
					}
					return "image/bmp";
				case 'm':
					goto IL_0105;
				case 'w':
					if (!(text == ".wav"))
					{
						goto IL_01c9;
					}
					return "audio/wav";
				case 'o':
					if (!(text == ".ogg"))
					{
						goto IL_01c9;
					}
					return "audio/ogg";
				default:
					goto IL_01c9;
				}
				if (text == ".jpg")
				{
					goto IL_018d;
				}
			}
		}
		goto IL_01c9;
		IL_0105:
		if (!(text == ".mp3"))
		{
			if (!(text == ".m4a"))
			{
				goto IL_01c9;
			}
			return "audio/mp4";
		}
		return "audio/mpeg";
		IL_01c9:
		if (b.Length > 12)
		{
			if (b[0] == 137 && b[1] == 80)
			{
				return "image/png";
			}
			if (b[0] == byte.MaxValue && b[1] == 216)
			{
				return "image/jpeg";
			}
			if (b[0] == 71 && b[1] == 73)
			{
				return "image/gif";
			}
			if (b[0] == 82 && b[1] == 73 && b[8] == 87 && b[9] == 69)
			{
				return "image/webp";
			}
		}
		return "application/octet-stream";
		IL_018d:
		return "image/jpeg";
	}

	private JsonArray ScanGames()
	{
		List<WantedArt> wanted = new List<WantedArt>();
		JsonArray found = GameScanner.Scan(MediaDir, "media.skyvaint.example", wanted);
		RememberSteamOwners(found);
		SaveScan(found);
		if (wanted.Count == 0 || artBusy)
		{
			return found;
		}
		artBusy = true;
		Task.Run(() => ArtFinder.Download(wanted)).ContinueWith(delegate(Task<bool> t)
		{
			if (!quitting && base.IsHandleCreated)
			{
				BeginInvoke(delegate
				{
					artBusy = false;
					if (t.Status == TaskStatus.RanToCompletion && t.Result)
					{
						JsonArray jsonArray = GameScanner.Scan(MediaDir, "media.skyvaint.example", new List<WantedArt>());
						RememberSteamOwners(jsonArray);
						Send(new JsonObject
						{
							["type"] = "scan",
							["scan"] = jsonArray,
							["art"] = true
						});
					}
				});
			}
		});
		return found;
	}

	private async Task FindArt(string token, string name)
	{
		JsonObject reply = new JsonObject
		{
			["type"] = "artFound",
			["token"] = token
		};
		try
		{
			(string cover, string hero)? art = await ArtFinder.SteamArt(name);
			if (art.HasValue)
			{
				string id = Guid.NewGuid().ToString("N");
				if (await ArtFinder.Save(art.Value.cover, Path.Combine(MediaDir, "art_" + id + "_cover.jpg")))
				{
					reply["cover"] = $"https://{"media.skyvaint.example"}/art_{id}_cover.jpg";
				}
				if (await ArtFinder.Save(art.Value.hero, Path.Combine(MediaDir, "art_" + id + "_hero.jpg")))
				{
					reply["hero"] = $"https://{"media.skyvaint.example"}/art_{id}_hero.jpg";
				}
			}
		}
		catch
		{
		}
		Send(reply);
	}

	private void Send(JsonObject msg)
	{
		if (pageReady && web.CoreWebView2 != null)
		{
			web.CoreWebView2.PostWebMessageAsJson(msg.ToJsonString());
		}
		else if (pageAsleep && NeedsPage.Contains(msg["type"]?.ToString() ?? ""))
		{
			wakeQueue.Enqueue(msg);
			_ = WakePage();
		}
	}

	private void OnMessage(JsonObject m)
	{
		switch (Str("type"))
		{
		case "ready":
		{
			bool woke = pageAsleep;
			bool quiet = quietReload;
			quietReload = false;
			pageReady = true;
			menuUp = false;
			if (!woke && !quiet) TakeLinks();
			PhoneStart();
			StartupGuard.Reached();
			// Each part is fetched on its own: one failing (a scan, a store that isn't installed the way we expect on
			// someone else's PC) must not stop the page from starting, or the screen stays black.
			steamSeen = Guarded("Steam sign-in", () => SteamAccounts.SignedIn(), null);
			var curtain = woke || quiet ? null : Curtain.Current;
			Send(new JsonObject
			{
				["type"] = "init",
				["config"] = config?.DeepClone(),
				["fresh"] = startedFresh,
				["link"] = linksWaiting.Count > 0, // started by a link: straight to it, without the opening
				["wake"] = woke || quiet, // no opening or profile question: this isn't a new start
				["curtain"] = curtain != null, // the page's own startup waits for "curtain", sent as it lifts (Curtain.cs)
				["stats"] = Guarded("stats", () => Stats().DeepClone(), new JsonObject()),
				// The games from the last scan, at once; the new scan follows as soon as it is done.
				["scan"] = Guarded<JsonNode?>("game scan", () => (scanCached = LastScan()) ?? ScanGames(), new JsonArray()),
				["mode"] = mode,
				["autostart"] = Guarded("autostart", () => IsAutostart(), false),
				["epic"] = Guarded<JsonNode?>("Epic", () => EpicState(), null),
				["riot"] = Guarded<JsonNode?>("Riot", () => RiotState(), null),
				["steam"] = Guarded<JsonNode?>("Steam", () => SteamState(), null),
				["robloxImport"] = Guarded<JsonNode?>("Roblox import", () => RobloxImport(), null),
				["safeGraphics"] = StartupGuard.SafeGraphics,
				["version"] = VersionText(CurrentVersion),
				["features"] = new JsonArray(Features.Select(f => (JsonNode)f).ToArray()),
				["open"] = woke || quiet ? ResumeAt() : null
			});
			if (scanCached != null) { scanCached = null; ScanSoon(); }
			if (woke)
			{
				PageAwake();
				Guarded("update checks", () => { OnPageReadyUpdates(); return true; }, false);
				break;
			}
			Guarded("show HOME", () => { SetMode(mode, notify: false); return true; }, false);
			curtain?.Finish(() => { try { BeginInvoke(() => Send(new JsonObject { ["type"] = "curtain" })); } catch (InvalidOperationException) { } });
			SendWindowKind();
			if (mode == "hidden") DeskReady();
			else { var late = new System.Windows.Forms.Timer { Interval = 15000 }; late.Tick += (_, _) => { late.Stop(); late.Dispose(); DeskReady(); }; late.Start(); }
			// A version put in place by Fix application counts its good starts (see Fixer).
			_ = Task.Run(Fixer.GoodStart);
			base.Opacity = 1.0;
			Guarded("first game poll", () => { PollGames(); return true; }, false);
			Guarded("update checks", () => { OnPageReadyUpdates(); return true; }, false);
			break;
		}
		case "statsNow": // pointed at a game: its playtime as it is now
			Send(new JsonObject { ["type"] = "stats", ["quiet"] = true, ["stats"] = Stats().DeepClone() });
			break;
		case "clientError":
			StartupGuard.Log("Page error: " + Str("text"));
			break;
		case "saveConfig":
		{
			// While a backup is being put back the page still holds the old settings; don't let it write them.
			if (restoring) break;
			var incoming = m["config"]?.DeepClone() as JsonObject;
			bool wasWindowed = HomeWindowed;
			if (incoming != null) DataSafety.Stamp(incoming, config);
			// The file keeps its shape for every version: a key the page did not send back (one it does not know)
			// stays as it was.
			if (incoming != null && config != null)
				foreach (var (key, value) in config)
					if (!incoming.ContainsKey(key) && value != null) incoming[key] = value.DeepClone();
			RememberBeforeChange(config);
			config = incoming;
			if (config != null)
			{
				WriteJson(ConfigPath, config);
			}
			SyncDesktop();
			if (mode == "home" && base.Visible && wasWindowed != HomeWindowed)
			{
				suppressMove = true;
				SetRoundCorners(HomeWindowed);
				base.Bounds = HomeBounds(Screen.FromControl(this));
				suppressMove = false;
			}
			if (mode == "mini")
			{
				base.TopMost = BehaviorFlag("miniOnTop", fallback: true);
			}
			ApplyMultiInstance();
			UpdateIcons();
			EnsureDock();
			PushDock();
			UpdatePresence();
			RegisterHotkeys();
			break;
		}
		case "launch":
			Launch(Str("id"), m["account"]?.ToString(), applyAfterLaunch: true, m["wait"]?.GetValue<bool>() ?? true);
			break;
		case "setMode":
			SetMode(m["mode"]?.ToString() ?? "home");
			break;
		case "miniSize":
			miniSize = new Size(m["w"].GetValue<int>(), m["h"].GetValue<int>());
			if (mode == "mini" && base.Visible)
			{
				SetMode("mini", notify: false);
			}
			break;
		case "pickFile":
			PickFile(m["kind"]?.ToString() ?? "image", Str("token"));
			break;
		case "setAutostart":
			{ bool on = m["on"]?.GetValue<bool>() ?? false; _ = Task.Run(() => SetAutostart(on)); }
			break;
		case "rescan":
			Send(new JsonObject
			{
				["type"] = "scan",
				["scan"] = ScanGames()
			});
			break;
		case "launchSkip":
			launchSkip = true;
			endingDone?.TrySetResult();
			if (launchBusy)
			{
				AfterLaunch();
			}
			break;
		case "findArt":
			FindArt(Str("token"), Str("name"));
			break;
		case "copyText":
			try
			{
				Clipboard.SetText(Str("text"));
				break;
			}
			catch
			{
				break;
			}
		case "quit":
			Quit();
			break;
		default:
			if (!OnNetMessage(m) && !OnLibMessage(m) && !OnCodeMessage(m) && !OnAnimatingMessage(m) && !OnMcpMessage(m) && !OnLinkMessage(m) && !OnTaskbarMessage(m) && !OnPhoneMessage(m) && !OnFriendMessage(m) && !OnExtensionMessage(m) && !OnSkyvaintMessage(m) && !OnFixMessage(m) && !OnWorkMessage(m) && !OnConsoleMessage(m) && !OnAccountMessage(m) && !OnRiotMessage(m) && !OnPeopleMessage(m) && !OnAlarmMessage(m) && !OnInstallMessage(m) && !OnRainmeterMessage(m) && !OnLedMessage(m) && !OnDesktopMessage(m) && !OnLaunchSeqMessage(m) && !OnLibraryMessage(m) && !OnAssetMessage(m) && !OnScreenMessage(m) && !OnTaskMessage(m) && !OnExtraMessage(m) && !OnFeedsMessage(m) && !OnSocialMessage(m) && !OnUpdateMessage(m) && !OnSetupMessage(m) && !OnBudokaiMessage(m) && !OnCareMessage(m))
			{
				OnClipMessage(m);
			}
			break;
		}
		string Str(string key)
		{
			return m[key]?.ToString() ?? "";
		}
	}

	private void SetMode(string m, bool notify = true)
	{
		bool cold = pageAsleep;
		mode = m;
		if (pageAsleep && m != "hidden") _ = WakePage();
		SideForMode();
		if (notify)
		{
			Send(new JsonObject
			{
				["type"] = "mode",
				["mode"] = m
			});
		}
		bool appearing = !base.Visible;
		if (m == "hidden")
		{
			FadeAway();
			return;
		}
		fadeToken++;
		if (appearing && FadeOn()) base.Opacity = 0.0;
		else if (base.Opacity < 1.0 && !holdOpacity) base.Opacity = 1.0;
		if (m == "mini")
		{
			SetRoundCorners(round: true);
			float scale = (float)base.DeviceDpi / 96f;
			Size size = new Size((int)((float)miniSize.Width * scale), (int)((float)miniSize.Height * scale));
			Rectangle area = Screen.FromPoint(base.Visible ? base.Location : System.Windows.Forms.Cursor.Position).WorkingArea;
			int x = state["miniX"]?.GetValue<int>() ?? (area.Right - size.Width - 24);
			int y = state["miniY"]?.GetValue<int>() ?? (area.Bottom - size.Height - 24);
			Rectangle target = Screen.FromPoint(new Point(x + size.Width / 2, y + size.Height / 2)).WorkingArea;
			x = Math.Clamp(x, target.Left, Math.Max(target.Left, target.Right - size.Width));
			y = Math.Clamp(y, target.Top, Math.Max(target.Top, target.Bottom - size.Height));
			suppressMove = true;
			base.Bounds = new Rectangle(x, y, size.Width, size.Height);
			suppressMove = false;
			base.TopMost = BehaviorFlag("miniOnTop", fallback: true);
			Show();
			if (appearing && FadeOn()) _ = FadeTo(1.0, 220);
		}
		else
		{
			// Already on screen: stays where it is. Appearing: on the screen chosen in Settings → SYSTEM → Screen.
			Screen screen = (base.Visible ? Screen.FromControl(this) : TargetScreen());
			// Always the whole screen when it comes back: a smaller size chosen with the window buttons lasts until it is put away.
			if (appearing && windowKind != "full") { windowKind = "full"; SendWindowKind(); }
			SetRoundCorners(HomeWindowed);
			base.TopMost = false;
			suppressMove = true;
			base.Bounds = HomeBounds(screen);
			suppressMove = false;
			Show();
			Activate();
			web.Focus();
			if (appearing && FadeOn()) ComeBack(screen, cold);
		}
	}

	int fadeToken;
	bool holdOpacity;

	/// <summary>Back from the tray: the screen goes black, the page takes its place behind it, and the black lifts where
	/// you left off. A page that was asleep gets its time behind the black.</summary>
	private void ComeBack(Screen screen, bool cold)
	{
		var black = Curtain.Return(screen, config);
		if (black == null) { _ = FadeTo(1.0, 260); return; }
		int token = ++fadeToken;
		DateTime ready = DateTime.MaxValue;
		var look = new System.Windows.Forms.Timer { Interval = 30 };
		look.Tick += (_, _) =>
		{
			bool over = token != fadeToken || quitting || IsDisposed || mode == "hidden";
			if (!over && !black.Black) return;
			if (!over && base.Opacity < 1.0) base.Opacity = 1.0;
			if (pageReady && ready == DateTime.MaxValue) ready = DateTime.Now;
			if (!over && (ready == DateTime.MaxValue || (cold && (DateTime.Now - ready).TotalMilliseconds < 350)) && Curtain.Current == black) return;
			look.Stop();
			look.Dispose();
			black.Finish(() => { });
		};
		look.Start();
	}

	bool FadeOn()
	{
		try { return config?["fx"]?["fadeWindow"]?.GetValue<bool>() ?? true; } catch { return true; }
	}

	/// <summary>Eases the whole window's opacity to the target, so it melts away instead of vanishing.</summary>
	private async Task FadeTo(double target, int ms)
	{
		int token = ++fadeToken;
		double from = base.Opacity;
		int steps = Math.Max(1, ms / 15);
		for (int i = 1; i <= steps; i++)
		{
			await Task.Delay(15);
			if (token != fadeToken || quitting || IsDisposed) return;
			double t = (double)i / steps;
			t = 1 - (1 - t) * (1 - t) * (1 - t); // ease out
			base.Opacity = Math.Clamp(from + (target - from) * t, 0.0, 1.0);
		}
	}

	/// <summary>Hides to the tray by fading the window into transparency first.</summary>
	private async void FadeAway()
	{
		if (!base.Visible) return;
		if (base.Opacity <= 0.05 || !FadeOn())
		{
			Hide();
			base.Opacity = 1.0;
			return;
		}
		int ms = mode == "home" ? 420 : 300;
		await FadeTo(0.0, ms);
		if (mode != "hidden") return; // shown again meanwhile
		Hide();
		base.Opacity = 1.0;
	}

	private void ToggleHome()
	{
		if (mode == "home" && base.Visible) LeaveTo("mini");
		else SetMode("home");
	}

	/// <summary>Leaves HOME with the page's warp-out first, when space transitions are on.</summary>
	private async void LeaveTo(string m)
	{
		bool animate = true;
		try { animate = config?["fx"]?["space"]?.GetValue<bool>() ?? true; } catch { }
		if (animate && mode == "home" && base.Visible && m != "home")
		{
			// The page drifts back and blurs while the window itself fades out.
			Send(new JsonObject { ["type"] = "leave", ["to"] = m });
			if (m == "mini" && FadeOn())
			{
				await FadeTo(0.0, 380);
				if (mode != "home") return;
				holdOpacity = true;
				try { SetMode(m); } finally { holdOpacity = false; }
				await FadeTo(1.0, 220);
				return;
			}
		}
		SetMode(m);
	}

	protected override void OnMove(EventArgs e)
	{
		base.OnMove(e);
		if (!(mode != "mini") && !suppressMove && base.Visible)
		{
			state["miniX"] = base.Left;
			state["miniY"] = base.Top;
			stateDirty = true;
		}
		else if (mode == "home" && HomeWindowed && !suppressMove && base.Visible && base.WindowState == FormWindowState.Normal)
		{
			state["winX"] = base.Left;
			state["winY"] = base.Top;
			stateDirty = true;
		}
	}

	protected override void WndProc(ref Message m)
	{
		if (m.Msg == 786)
		{
			if ((int)m.WParam == 2) OpenMenuHotkey(); else ToggleHome();
		}
		base.WndProc(ref m);
	}

	protected override void OnFormClosing(FormClosingEventArgs e)
	{
		if (!quitting && e.CloseReason == CloseReason.UserClosing)
		{
			e.Cancel = true;
			LeaveTo(Behavior("closeAction", "hidden"));
			return;
		}
		UnregisterHotKey(base.Handle, 1);
		UnregisterHotKey(base.Handle, 2);
		tray.Visible = false;
		try { discord.SetActivity(null); discord.Close(); } catch { }
		foreach (var d in docks.Values) d.Close();
		foreach (var w in widgetForms.Values) w.Close();
		SaveState();
		// One dated backup of the settings and stats each time the launcher turns off (Quit, Windows shutting down,
		// an update restart). Nothing is copied while it runs.
		DataSafety.Snapshot(ConfigPath, force: true);
		DataSafety.Snapshot(StatePath, force: true);
		SaveActivity();
		CloseTerminals();
		SaveBrowser();
		foreach (var more in MoreBackedUp()) DataSafety.Snapshot(more, force: true);
		base.OnFormClosing(e);
	}

	/// <summary>Another copy started with --quit: close exactly like tray -> Quit.</summary>
	internal void QuitFromOutside() => Quit();

	private void Quit()
	{
		quitting = true;
		HearMe.Stop();
		QuietOthers(false);
		CloseWalls(true);
		Close();
	}

	private void SetRoundCorners(bool round)
	{
		int pref = ((!round) ? 1 : 2);
		try
		{
			DwmSetWindowAttribute(base.Handle, 33, ref pref, 4);
		}
		catch
		{
		}
	}

	private IEnumerable<JsonObject> Games()
	{
		return (config?["games"] as JsonArray)?.OfType<JsonObject>() ?? Array.Empty<JsonObject>();
	}

	private JsonObject? FindGame(string id)
	{
		return Games().FirstOrDefault((JsonObject g) => g["id"]?.ToString() == id);
	}

	private void LaunchFailed(string id, string error, JsonObject? game = null)
	{
		if (seqActive) { EndSequence(); DesktopPause(running.Count > 0); }
		StartupGuard.Log("Launch failed: " + error);
		Send(new JsonObject
		{
			["type"] = "launchFailed",
			["id"] = id,
			["error"] = error
		});
		if (mode == "hidden")
		{
			tray.ShowBalloonTip(4000, "Couldn't start " + (game?["name"] ?? ((JsonNode?)"the game")), error, ToolTipIcon.Error);
		}
	}

	private void Step(string text)
	{
		Send(new JsonObject
		{
			["type"] = "launchStep",
			["text"] = text
		});
	}

	private async Task Launch(string id, string? account, bool applyAfterLaunch, bool wait = true)
	{
		if (launchBusy)
		{
			StartupGuard.Log("Launch ignored: another launch is still starting");
			return;
		}
		JsonObject game = FindGame(id);
		StartupGuard.Log($"Launch asked for: {game?["name"]} ({game?["platform"]})");
		string target = game?["target"]?.ToString();
		if (string.IsNullOrWhiteSpace(target))
		{
			LaunchFailed(id, "This game has no launch target set.");
			return;
		}
		launchBusy = true;
		LedGameStarted();
		launchSkip = false;
		string[] names = Array.Empty<string>();
		HashSet<int> before = new HashSet<int>();
		string name = game["name"]?.ToString() ?? "the game";
		try
		{
			bool epic = target.StartsWith("com.epicgames.launcher://", StringComparison.OrdinalIgnoreCase);
			if (epic)
			{
				string error = await PrepareEpic(account);
				if (error != null)
				{
					LaunchFailed(id, error, game);
					return;
				}
			}
			else if (game["platform"]?.ToString() == "riot")
			{
				string riotError = await PrepareRiot(account);
				if (riotError != null)
				{
					LaunchFailed(id, riotError, game);
					return;
				}
			}
			else if (target.StartsWith("steam://", StringComparison.OrdinalIgnoreCase))
			{
				string steamId = SteamAccountFor(game, account);
				if (steamId != null)
				{
					string error2 = await PrepareSteam(steamId);
					if (error2 != null)
					{
						LaunchFailed(id, error2, game);
						return;
					}
				}
			}
			names = ProcessNames(game);
			before = PidsOf(names);
			Step("Starting " + name);
			StartupGuard.Log("Launch: starting " + name);
			if (epic)
			{
				Match missing = Regex.Match(target, "/apps/([^?/]+)\\?action=launch");
				if (missing.Success && !GameScanner.EpicInstalled(Uri.UnescapeDataString(missing.Groups[1].Value).Split(':')[^1]))
				{
					target = "com.epicgames.launcher://apps/" + missing.Groups[1].Value + "?action=install";
				}
				if (!await EpicAccounts.LaunchUri(target, () => PidsOf(names).Except(before).Any()))
				{
					LaunchFailed(id, "Epic didn't react. Open the Epic Games Launcher once and try again.", game);
					return;
				}
			}
			else
			{
				ProcessStartInfo psi;
				if (target.StartsWith("sv:roblox"))
				{
					(string, string) command = GameScanner.ProtocolCommand((target == "sv:roblox") ? "roblox-player" : "roblox-studio") ?? throw new Exception(name + " doesn't look installed.");
					psi = new ProcessStartInfo(command.Item1, command.Item2)
					{
						UseShellExecute = true
					};
				}
				else
				{
					psi = new ProcessStartInfo(target)
					{
						UseShellExecute = true
					};
					string args = game["args"]?.ToString();
					if (!string.IsNullOrWhiteSpace(args))
					{
						psi.Arguments = args;
					}
					if (File.Exists(target))
					{
						psi.WorkingDirectory = Path.GetDirectoryName(target);
					}
				}
				Detached.Start(psi);
			}
		}
		catch (Exception ex)
		{
			LaunchFailed(id, ex.Message, game);
			return;
		}
		finally
		{
			launchBusy = false;
		}
		MarkLaunched(id);
		if (game["platform"]?.ToString() == "epic")
		{
			Send(new JsonObject
			{
				["type"] = "epicState",
				["epic"] = EpicState()
			});
		}
		else if (game["platform"]?.ToString() == "riot")
		{
			Send(new JsonObject
			{
				["type"] = "riotState",
				["riot"] = RiotState()
			});
		}
		if (applyAfterLaunch)
		{
			nint num = ((!(mode == "home" && wait) || !BehaviorFlag("waitForGame", fallback: true)) ? IntPtr.Zero : (await WaitForGame(names, before, 1)));
			nint window = num;
			StartupGuard.Log(window != IntPtr.Zero ? "Launch: " + name + " is up" : "Launch: no window of " + name + " seen" + (launchSkip ? " (sent to the background)" : ""));
			await AfterLaunch(window);
		}
	}

	private static string[] ProcessNames(JsonObject game)
	{
		return (from p in (game["process"]?.ToString() ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
			select (!p.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) ? p : p.Substring(0, p.Length - 4)).ToArray();
	}

	private static HashSet<int> PidsOf(string[] names)
	{
		HashSet<int> pids = new HashSet<int>();
		for (int i = 0; i < names.Length; i++)
		{
			Process[] processesByName = Process.GetProcessesByName(names[i]);
			foreach (Process p in processesByName)
			{
				pids.Add(p.Id);
				p.Dispose();
			}
		}
		return pids;
	}

	private static bool IsGameWindow(nint handle)
	{
		if (handle == IntPtr.Zero || !IsWindowVisible(handle) || !GetWindowRect(handle, out var r))
		{
			return false;
		}
		if (r.Right - r.Left >= 480)
		{
			return r.Bottom - r.Top >= 300;
		}
		return false;
	}

	private async Task<nint> WaitForGame(string[] names, HashSet<int> before, int need)
	{
		int limit = 120;
		int settle = 1500;
		try
		{
			limit = Math.Clamp(config?["behavior"]?["launchWait"]?.GetValue<int>() ?? 120, 10, 600);
		}
		catch
		{
		}
		try
		{
			settle = Math.Clamp((int)((config?["behavior"]?["launchSettle"]?.GetValue<double>() ?? 1.5) * 1000.0), 0, 15000);
		}
		catch
		{
		}
		if (names.Length == 0)
		{
			limit = Math.Min(limit, 45);
		}
		launchSkip = false;
		// While the launch screen shows, the launcher stays on top: splash screens, updaters and half-drawn game
		// windows open underneath it instead of flashing over it. It steps aside once the game is fully up.
		// It never stays on top for more than 20 seconds: a game it can't find (another process name, a launcher in
		// between) would otherwise sit under a black launch screen.
		bool hold = mode == "home" && base.Visible && BehaviorFlag("holdFront", fallback: true);
		bool wasTop = base.TopMost;
		int holdId = ++holdSerial;
		if (hold)
		{
			base.TopMost = true;
			_ = Task.Delay(20000).ContinueWith(_ => { try { BeginInvoke(() => { if (holdSerial == holdId) base.TopMost = wasTop; }); } catch { } }, TaskScheduler.Default);
		}
		try
		{
			return await WaitForGameInner(names, before, need, limit, settle);
		}
		finally
		{
			holdSerial++;
			if (hold) base.TopMost = wasTop;
		}
	}

	private int holdSerial;

	[DllImport("user32.dll")] private static extern bool IsHungAppWindow(nint hWnd);

	private static bool CoversScreen(nint hwnd)
	{
		if (!GetWindowRect(hwnd, out var r)) return false;
		var s = Screen.FromHandle(hwnd).Bounds;
		return r.Left <= s.Left && r.Top <= s.Top && r.Right >= s.Right && r.Bottom >= s.Bottom;
	}

	/// <summary>A game window counts as ready when it covers the screen, or has kept the same size and answered
	/// for a moment (not still being created or showing a loading splash that resizes).</summary>
	private async Task<bool> SettledWindow(nint hwnd, int maxMs)
	{
		var screen = Screen.FromHandle(hwnd).Bounds;
		RECT last = default;
		int same = 0;
		var until = DateTime.Now.AddMilliseconds(maxMs);
		while (DateTime.Now < until && !launchSkip)
		{
			if (!GetWindowRect(hwnd, out var r)) return false;
			bool full = r.Left <= screen.Left && r.Top <= screen.Top && r.Right >= screen.Right && r.Bottom >= screen.Bottom;
			if (full && !IsHungAppWindow(hwnd)) return true;
			if (r.Left == last.Left && r.Top == last.Top && r.Right == last.Right && r.Bottom == last.Bottom && !IsHungAppWindow(hwnd)) { if (++same >= 6) return true; }
			else same = 0;
			last = r;
			await Task.Delay(250);
		}
		return true;
	}

	private async Task<nint> WaitForGameInner(string[] names, HashSet<int> before, int need, int limit, int settle)
	{
		Send(new JsonObject
		{
			["type"] = "launchWaiting",
			["seconds"] = limit
		});
		DateTime until = DateTime.Now.AddSeconds(limit);
		nint found = IntPtr.Zero;
		while (DateTime.Now < until && !launchSkip && !quitting && found == IntPtr.Zero)
		{
			await Task.Delay(600);
			if (seqActive && !seqPlain && names.Length == 0 && DateTime.Now > seqStart.AddMilliseconds(seqTextAt + seqHold + 2500)) break;
			int count = 0;
			nint first = IntPtr.Zero;
			for (int i = 0; i < names.Length; i++)
			{
				Process[] processesByName = Process.GetProcessesByName(names[i]);
				foreach (Process p in processesByName)
				{
					try
					{
						nint handle = p.MainWindowHandle;
						if (IsGameWindow(handle))
						{
							count += ((!before.Contains(p.Id)) ? 1 : need);
							if (first == IntPtr.Zero)
							{
								first = handle;
							}
						}
					}
					catch
					{
					}
					p.Dispose();
				}
			}
			if (count >= need)
			{
				found = first;
			}
			if (names.Length != 0)
			{
				continue;
			}
			nint front = GetForegroundWindow();
			GetWindowThreadProcessId(front, out var pid);
			try
			{
				using Process owner = Process.GetProcessById((int)pid);
				if (!NotGames.Contains(owner.ProcessName) && IsGameWindow(front))
				{
					found = front;
				}
			}
			catch
			{
			}
		}
		if (found != IntPtr.Zero && !launchSkip)
		{
			await SettledWindow(found, 10000);
			await HandOver(found, settle);
		}
		return found;
	}

	private void MarkLaunched(string id)
	{
		launchedByUs.Add(id);
		StatFor(id)["lastPlayed"] = DateTimeOffset.Now.ToUnixTimeMilliseconds();
		SaveState();
		Send(new JsonObject
		{
			["type"] = "stats",
			["stats"] = Stats().DeepClone()
		});
	}

	private async Task AfterLaunch(nint gameWindow = 0)
	{
		try { await AfterLaunchInner(gameWindow); } finally { if (seqActive) EndSequence(); }
	}

	private async Task AfterLaunchInner(nint gameWindow)
	{
		string after = Behavior("afterLaunch", "hidden");
		if (after != "stay" && after != mode)
		{
			if (gameWindow != IntPtr.Zero && mode == "home" && base.Visible && base.Opacity > 0.05)
			{
				if (seqActive) await SeqFadeOut(); else await FadeOut();
			}
			SetMode(after);
			base.Opacity = 1.0;
		}
		else
		{
			base.Opacity = 1.0; // it stays open, behind the game
			Send(new JsonObject
			{
				["type"] = "mode",
				["mode"] = mode
			});
		}
		if (gameWindow != IntPtr.Zero)
		{
			SetForegroundWindow(gameWindow);
		}
	}

	private async Task FadeOut()
	{
		try
		{
			for (int i = 1; i <= 12; i++)
			{
				if (quitting)
				{
					break;
				}
				base.Opacity = 1.0 - (double)i / 12.0;
				await Task.Delay(35);
			}
		}
		catch
		{
		}
	}

	/// <summary>The page is reloading only to pick up a new clips folder.</summary>
	private bool quietReload;

	private bool polling;

	// Listing every process takes long enough to be felt, so it happens off the window's thread.
	private async void PollGames()
	{
		if (polling) return;
		polling = true;
		try { await PollGamesNow(); }
		catch (Exception ex) { StartupGuard.Log("Game poll", ex); }
		finally { polling = false; }
	}

	private async Task PollGamesNow()
	{
		if (stateDirty && (DateTime.Now - lastStateSave).TotalSeconds > 5.0)
		{
			SaveState();
		}
		List<(string, string[])> wanted = new List<(string, string[])>();
		foreach (JsonObject g in Games())
		{
			string[] procs = (from text in (g["process"]?.ToString() ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
				select (!text.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) ? text : text.Substring(0, text.Length - 4)).ToArray();
			if (procs.Length != 0)
			{
				wanted.Add((g["id"]?.ToString() ?? "", procs));
			}
		}
		if (wanted.Count == 0 && running.Count == 0)
		{
			return;
		}
		HashSet<string> live = await Task.Run(LiveProcessNames);
		lastLive = live;
		PublishRoblox();
		HashSet<string> now = (from w in wanted
			where w.Item2.Any(live.Contains)
			select w.Item1).ToHashSet();
		TrackRunningSince(now);
		// The time that really passed: a look can take longer than the 3 seconds between two of them. After a gap (the PC slept) only a little counts.
		playedPart += Math.Clamp((DateTime.UtcNow - lastCount).TotalSeconds, 0, 12);
		lastCount = DateTime.UtcNow;
		long passed = (long)playedPart;
		playedPart -= passed;
		foreach (string id in now)
		{
			JsonObject stat = StatFor(id);
			stat["seconds"] = (stat["seconds"]?.GetValue<long>() ?? 0) + passed;
			stateDirty = true;
		}
		if (now.SetEquals(running))
		{
			if (now.Count > 0 && (DateTime.Now - lastStateSave).TotalSeconds > 60.0)
			{
				SaveState();
				Send(new JsonObject
				{
					["type"] = "stats",
					["stats"] = Stats().DeepClone()
				});
			}
			return;
		}
		List<string> list = running.Except(now).ToList();
		bool started = now.Except(running).Any();
		running = now;
		LedPlaying(now.Count > 0);
		DesktopPause(now.Count > 0);
		// A game started while the window is away: the page closes now instead of after the usual wait.
		if (started) CheckPageSleep();
		SaveState();
		Send(new JsonObject
		{
			["type"] = "running",
			["ids"] = new JsonArray(((IEnumerable<string>)now).Select((Func<string, JsonNode>)((string i) => i)).ToArray()),
			["stats"] = Stats().DeepClone()
		});
		bool oursEnded = list.Any(launchedByUs.Contains);
		foreach (string id2 in list)
		{
			launchedByUs.Remove(id2);
		}
		if (oursEnded && now.Count == 0 && !robloxPlaying && mode != "home" && Behavior("onGameExit", "home") == "home")
		{
			SetMode("home");
		}
	}

	private JsonObject Stats()
	{
		JsonObject s = state["stats"] as JsonObject;
		if (s == null)
		{
			s = (JsonObject)(state["stats"] = new JsonObject());
		}
		return s;
	}

	private JsonObject StatFor(string id)
	{
		JsonObject stats = Stats();
		JsonObject s = stats[id] as JsonObject;
		if (s == null)
		{
			s = (JsonObject)(stats[id] = new JsonObject());
		}
		return s;
	}

	private void PickFile(string kind, string token)
	{
		JsonObject reply = new JsonObject
		{
			["type"] = "filePicked",
			["token"] = token
		};
		// A game file (ISO, CHD, RVZ…): it can be gigabytes, so only its path comes back, nothing is copied.
		if (kind == "rmini")
		{
			using OpenFileDialog rmi = new OpenFileDialog { Filter = "Rainmeter skin (.ini)|*.ini" };
			if (rmi.ShowDialog(this) == DialogResult.OK) { reply["path"] = rmi.FileName; reply["name"] = Path.GetFileName(rmi.FileName); }
			Send(reply);
			return;
		}
		if (kind == "rmskin")
		{
			using OpenFileDialog rmd = new OpenFileDialog { Filter = "Rainmeter skins|*.rmskin" };
			if (rmd.ShowDialog(this) == DialogResult.OK) { reply["path"] = rmd.FileName; reply["name"] = Path.GetFileName(rmd.FileName); }
			Send(reply);
			return;
		}
		if (kind == "iso")
		{
			using OpenFileDialog iso = new OpenFileDialog { Filter = "Games, mods and archives|*.iso;*.chd;*.cso;*.zso;*.bin;*.gz;*.rvz;*.wbfs;*.gcz;*.ciso;*.wia;*.gcm;*.zip;*.7z;*.rar|Save data (memory cards)|*.ps2;*.mcd;*.mc2;*.bin;*.max;*.psu|All files|*.*", Multiselect = true };
			if (iso.ShowDialog(this) == DialogResult.OK)
			{
				reply["path"] = iso.FileName;
				reply["name"] = Path.GetFileName(iso.FileName);
				reply["paths"] = new JsonArray(iso.FileNames.Select(f => (JsonNode)JsonValue.Create(f)).ToArray());
			}
			Send(reply);
			return;
		}
		// Several pictures and videos at once, for the slides of the wallpaper: copied like a single one.
		if (kind == "medias")
		{
			using OpenFileDialog many = new OpenFileDialog { Multiselect = true, Filter = "Pictures, GIFs and videos|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.bmp;*.mp4;*.webm;*.m4v;*.mov" };
			JsonArray urls = new JsonArray();
			if (many.ShowDialog(this) == DialogResult.OK)
			{
				foreach (string one in many.FileNames)
				{
					try
					{
						string copy = $"slide_{Guid.NewGuid():N}{Path.GetExtension(one).ToLowerInvariant()}";
						File.Copy(one, Path.Combine(MediaDir, copy));
						urls.Add("https://media.skyvaint.example/" + copy);
					}
					catch
					{
					}
				}
			}
			reply["urls"] = urls;
			Send(reply);
			return;
		}
		if (kind == "folder")
		{
			using (FolderBrowserDialog folders = new FolderBrowserDialog
			{
				Description = "Choose a folder",
				UseDescriptionForTitle = true
			})
			{
				if (folders.ShowDialog(this) == DialogResult.OK)
				{
					reply["path"] = folders.SelectedPath;
				}
				Send(reply);
				return;
			}
		}
		OpenFileDialog openFileDialog = new OpenFileDialog();
		OpenFileDialog openFileDialog2 = openFileDialog;
		string filter = kind == "font" ? "Fonts|*.ttf;*.otf;*.woff;*.woff2" : kind == "media" ? "Pictures, GIFs and videos|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.bmp;*.ico;*.mp4;*.webm;*.m4v;*.mov|Pictures|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.bmp;*.ico|Videos|*.mp4;*.webm;*.m4v;*.mov" : kind == "video" ? "Videos|*.mp4;*.webm;*.m4v;*.mov" : kind == "ico" ? "Icons (.ico)|*.ico" : ((kind == "image") ? "Images|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.bmp;*.ico;*.svg" : ((!(kind == "audio")) ? "Games and shortcuts|*.exe;*.lnk;*.url;*.bat|All files|*.*" : "Audio|*.mp3;*.wav;*.ogg;*.m4a;*.flac"));
		openFileDialog2.Filter = filter;
		using OpenFileDialog dlg = openFileDialog;
		if (dlg.ShowDialog(this) == DialogResult.OK)
		{
			string path = dlg.FileName;
			reply["name"] = Path.GetFileName(path);
			if (kind == "exe")
			{
				string product = null;
				try
				{
					product = FileVersionInfo.GetVersionInfo(path).ProductName;
				}
				catch
				{
				}
				reply["path"] = path;
				reply["title"] = (string.IsNullOrWhiteSpace(product) ? Path.GetFileNameWithoutExtension(path) : product);
				reply["process"] = (path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? Path.GetFileNameWithoutExtension(path) : "");
				if (path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
				{
					reply["icon"] = ShellImage.SaveIcon(path, MediaDir, "media.skyvaint.example", $"icon_{Guid.NewGuid():N}");
				}
			}
			else
			{
				string dest = $"{kind}_{Guid.NewGuid():N}{Path.GetExtension(path).ToLowerInvariant()}";
				File.Copy(path, Path.Combine(MediaDir, dest), overwrite: true);
				reply["url"] = "https://media.skyvaint.example/" + dest;
			}
		}
		Send(reply);
	}

	private void BuildTray()
	{
		ContextMenuStrip menu = new ContextMenuStrip
		{
			ShowImageMargin = false,
			Renderer = new DarkRenderer()
		};
		menu.Opening += delegate
		{
			menu.Items.Clear();
			Add(menu, "Open skyvaint", delegate
			{
				SetMode("home");
			}, bold: true);
			Add(menu, "Stats", TrayStats);
			Add(menu, "Mini mode", delegate
			{
				SetMode("mini");
			});
			// The same versions and repairs as Extras, Fix, for when the page does not start.
			Add(menu, "Fix launcher…", OpenFixWindow);
			menu.Items.Add(new ToolStripSeparator());
			foreach (JsonObject current in (from g in Games()
				orderby StatFor(g["id"]?.ToString() ?? "")["lastPlayed"]?.GetValue<long>() ?? 0 descending
				select g).Take(12))
			{
				string id = current["id"]?.ToString() ?? "";
				string text = (running.Contains(id) ? "●  " : "▸  ") + current["name"];
				Add(menu, text, delegate
				{
					TrayLaunch(id);
				});
			}
			menu.Items.Add(new ToolStripSeparator());
			if (Screen.AllScreens.Length > 1)
			{
				Add(menu, "Move to the next screen", delegate
				{
					if (mode == "hidden") SetMode("home");
					MoveToScreen(null);
				});
			}
			if (timerOn)
			{
				// The page writes the hours down; it is woken for that if it was closed.
				Add(menu, "Stop the timer" + (timerText != "" ? ": " + timerText : ""), delegate { Send(new JsonObject { ["type"] = "timerStop" }); });
			}
			Add(menu, "Quit", Quit);
		};
		tray.Icon = MakeIcon(32);
		tray.Text = "skyvaint utility";
		tray.ContextMenuStrip = menu;
		tray.Visible = true;
		tray.MouseClick += delegate(object? _, MouseEventArgs e)
		{
			// One click: the panel. Two: straight in.
			if (e.Button == MouseButtons.Left) TrayStats();
		};
		tray.MouseDoubleClick += delegate(object? _, MouseEventArgs e)
		{
			if (e.Button != MouseButtons.Left) return;
			HideFlyout();
			SetMode("home");
		};
	}

	private void TrayLaunch(string id)
	{
		JsonObject game = FindGame(id);
		// The page asks who plays (Settings -> Games -> Ask which account) before an Epic or Steam game starts.
		string platform = game?["platform"]?.ToString() ?? "";
		int accounts = platform == "epic" ? EpicList().Count : platform == "riot" ? RiotList().Count : platform == "steam" ? SteamAccounts.List().Count : 0;
		bool ask = BehaviorFlag("promptAccount", fallback: true) && accounts >= (BehaviorFlag("promptOne", fallback: true) ? 1 : 2);
		if ((!(game?["target"]?.ToString() is "sv:roblox" or "sv:budokai") && !ask) || !pageReady)
		{
			Launch(id, null, applyAfterLaunch: false);
			return;
		}
		SetMode("home");
		Send(new JsonObject
		{
			["type"] = "requestLaunch",
			["id"] = id
		});
	}

	private static void Add(ContextMenuStrip menu, string text, Action action, bool bold = false)
	{
		ToolStripMenuItem item = new ToolStripMenuItem(text)
		{
			ForeColor = Color.FromArgb(245, 239, 238)
		};
		if (bold)
		{
			item.Font = new Font(item.Font, FontStyle.Bold);
		}
		item.Click += delegate
		{
			action();
		};
		menu.Items.Add(item);
	}

	/// <summary>The launcher's icon as set in Theme → App icon (a bolt on the theme colours by default).</summary>
	private Icon MakeIcon(int size) => AppIcon.ToIcon(AppIcon.Draw(size, config, MediaDir));

	private string Behavior(string key, string fallback)
	{
		try
		{
			return config?["behavior"]?[key]?.GetValue<string>() ?? fallback;
		}
		catch
		{
			return fallback;
		}
	}

	private bool BehaviorFlag(string key, bool fallback)
	{
		try
		{
			return config?["behavior"]?[key]?.GetValue<bool>() ?? fallback;
		}
		catch
		{
			return fallback;
		}
	}

	private void SaveState()
	{
		if (restoring) return; // a backup's stats were just put back; don't write the old ones over them
		WriteJson(StatePath, state);
		stateDirty = false;
		lastStateSave = DateTime.Now;
	}

	private static JsonObject? ReadJson(string path)
	{
		try
		{
			return File.Exists(path) ? (JsonNode.Parse(File.ReadAllText(path)) as JsonObject) : null;
		}
		catch
		{
			return null;
		}
	}

	private bool startedFresh;

	private static void WriteJson(string path, JsonObject json)
	{
		// No backup here: backups are made only when the launcher turns off (see OnFormClosing). Written to a
		// temporary name, flushed to the disk and swapped in, so a crash never leaves half a file.
		try
		{
			DataSafety.WriteAllText(path, json.ToJsonString(new JsonSerializerOptions
			{
				WriteIndented = true
			}));
		}
		catch (Exception ex)
		{
			StartupGuard.Log("Could not write " + path, ex);
		}
	}

	[DllImport("user32.dll")]
	private static extern bool RegisterHotKey(nint hWnd, int id, uint modifiers, uint vk);

	[DllImport("user32.dll")]
	private static extern bool UnregisterHotKey(nint hWnd, int id);

	[DllImport("dwmapi.dll")]
	private static extern int DwmSetWindowAttribute(nint hwnd, int attr, ref int value, int size);

	[DllImport("user32.dll")]
	private static extern bool IsWindowVisible(nint hWnd);

	[DllImport("user32.dll")]
	private static extern bool GetWindowRect(nint hWnd, out RECT rect);

	[DllImport("user32.dll")]
	private static extern bool SetForegroundWindow(nint hWnd);

	[DllImport("user32.dll")]
	private static extern nint GetForegroundWindow();

	[DllImport("user32.dll")]
	private static extern uint GetWindowThreadProcessId(nint hWnd, out uint processId);

	private bool OnTaskMessage(JsonObject m)
	{
		switch (Str("type"))
		{
		case "tasks":
			SendTasks(m["all"]?.GetValue<bool>() ?? false);
			return true;
		case "stopGame":
			StopGame(Str("id"));
			return true;
		case "killProcess":
			KillProcess(m["pid"]?.GetValue<int>() ?? 0);
			return true;
		default:
			return false;
		}
		string Str(string key)
		{
			return m[key]?.ToString() ?? "";
		}
	}

	private List<(int pid, string? account, DateTime started, long mem)> TrackRoblox()
	{
		List<(int, string, DateTime, long)> list = new List<(int, string, DateTime, long)>();
		HashSet<int> live = new HashSet<int>();
		while (robloxPending.Count > 0 && (DateTime.Now - robloxPending.Peek().at).TotalMinutes > 3.0)
		{
			robloxPending.Dequeue();
		}
		foreach (Process p in Process.GetProcessesByName("RobloxPlayerBeta").OrderBy(delegate(Process process)
		{
			try
			{
				return process.StartTime;
			}
			catch
			{
				return DateTime.MaxValue;
			}
		}))
		{
			try
			{
				live.Add(p.Id);
				if (!robloxPids.ContainsKey(p.Id) && robloxPending.Count > 0 && p.StartTime >= robloxPending.Peek().at.AddSeconds(-1.0))
				{
					robloxPids[p.Id] = robloxPending.Dequeue().id;
				}
				list.Add((p.Id, robloxPids.GetValueOrDefault(p.Id), p.StartTime, p.WorkingSet64));
			}
			catch
			{
			}
			p.Dispose();
		}
		foreach (int gone in robloxPids.Keys.Where((int k) => !live.Contains(k)).ToList())
		{
			robloxPids.Remove(gone);
		}
		return list;
	}

	private static JsonArray RobloxJson(List<(int pid, string? account, DateTime started, long mem)> list)
	{
		return new JsonArray(list.Select<(int, string, DateTime, long), JsonNode>(((int pid, string account, DateTime started, long mem) r) => new JsonObject
		{
			["pid"] = r.pid,
			["account"] = r.account,
			["started"] = new DateTimeOffset(r.started).ToUnixTimeMilliseconds(),
			["mem"] = r.mem / 1048576
		}).ToArray());
	}

	private void PublishRoblox()
	{
		List<(int, string, DateTime, long)> list = TrackRoblox();
		string signature = string.Join(",", list.Select<(int, string, DateTime, long), string>(((int pid, string account, DateTime started, long mem) r) => r.pid + ":" + r.account));
		if (!(signature == robloxSignature))
		{
			robloxSignature = signature;
			robloxClients = list.Count;
			Send(new JsonObject
			{
				["type"] = "robloxClients",
				["count"] = list.Count,
				["instances"] = RobloxJson(list)
			});
		}
	}

	private void SendTasks(bool all)
	{
		JsonArray games = new JsonArray();
		foreach (JsonObject g in Games())
		{
			string id = g["id"]?.ToString() ?? "";
			if (running.Contains(id))
			{
				games.Add(new JsonObject
				{
					["id"] = id,
					["name"] = g["name"]?.ToString(),
					["count"] = PidsOf(ProcessNames(g)).Count
				});
			}
		}
		int session = Process.GetCurrentProcess().SessionId;
		List<JsonObject> procs = new List<JsonObject>();
		Process[] processes = Process.GetProcesses();
		foreach (Process p in processes)
		{
			try
			{
				if (p.SessionId == session && !Protected.Contains(p.ProcessName) && !(p.ProcessName == "RobloxPlayerBeta"))
				{
					string title = ((p.MainWindowHandle != IntPtr.Zero) ? p.MainWindowTitle : "");
					if (all || !(title == ""))
					{
						procs.Add(new JsonObject
						{
							["pid"] = p.Id,
							["name"] = p.ProcessName,
							["title"] = title,
							["mem"] = p.WorkingSet64 / 1048576
						});
					}
				}
			}
			catch
			{
			}
			finally
			{
				p.Dispose();
			}
		}
		Send(new JsonObject
		{
			["type"] = "tasks",
			["all"] = all,
			["games"] = games,
			["roblox"] = RobloxJson(TrackRoblox()),
			["procs"] = new JsonArray(procs.OrderByDescending((JsonObject jsonObject) => jsonObject["mem"].GetValue<long>()).Take(all ? 120 : 60).Select((Func<JsonObject, JsonNode>)((JsonObject result) => result))
				.ToArray())
		});
	}

	private void TaskResult(bool ok, string text)
	{
		Send(new JsonObject
		{
			["type"] = "taskResult",
			["ok"] = ok,
			["text"] = text
		});
	}

	private void StopGame(string id)
	{
		JsonObject game = FindGame(id);
		string[] names = ((game == null) ? Array.Empty<string>() : ProcessNames(game));
		if (names.Length == 0)
		{
			TaskResult(ok: false, "That game has no process name set, so there is nothing to look for. Add one in its options.");
			return;
		}
		int stopped = 0;
		string[] array = names;
		for (int i = 0; i < array.Length; i++)
		{
			Process[] processesByName = Process.GetProcessesByName(array[i]);
			foreach (Process p in processesByName)
			{
				try
				{
					p.Kill(entireProcessTree: true);
					stopped++;
				}
				catch
				{
				}
				p.Dispose();
			}
		}
		TaskResult(stopped > 0, (stopped > 0) ? $"{game["name"]} stopped" : $"{game["name"]} was not running");
		RefreshTasksSoon();
	}

	private void KillProcess(int pid)
	{
		try
		{
			using Process p = Process.GetProcessById(pid);
			if (pid == Environment.ProcessId || Protected.Contains(p.ProcessName) || p.SessionId != Process.GetCurrentProcess().SessionId)
			{
				TaskResult(ok: false, "That one belongs to Windows or to this launcher and is left alone.");
				return;
			}
			string name = p.ProcessName;
			p.Kill(entireProcessTree: true);
			TaskResult(ok: true, (name == "RobloxPlayerBeta") ? "Roblox instance closed" : (name + " ended"));
		}
		catch (ArgumentException)
		{
			TaskResult(ok: false, "That process has already closed.");
		}
		catch (Exception ex2)
		{
			TaskResult(ok: false, "Could not end it: " + ex2.Message);
		}
		RefreshTasksSoon();
	}

	private async Task RefreshTasksSoon()
	{
		await Task.Delay(700);
		if (!quitting)
		{
			PollGames();
			PublishRoblox();
			Send(new JsonObject { ["type"] = "tasksChanged" });
		}
	}
}
