using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Windows.Forms;

namespace Skyvaint;

internal static class Program
{
	[STAThread]
	private static void Main(string[] args)
	{
		// --open <address>: a link clicked in another program, when Windows sends links here (MainForm.Links.cs). It is the
		// last thing on the line, and whatever follows belongs to the address: a crafted link must not become switches.
		int opens = Array.IndexOf(args, "--open");
		string? link = opens >= 0 ? WebDefault.Clean(string.Join(" ", args.Skip(opens + 1))) : null;
		if (opens >= 0) args = args.Take(opens).ToArray();
		int dump = Array.IndexOf(args, "--dump");
		if (dump >= 0 && dump + 1 < args.Length)
		{
			Dump(args[dump + 1]);
			return;
		}
		// --render-widget <settings.json> <out.png> / --render-skin <skin.ini> <out.png>: draw one desktop widget or
		// Rainmeter skin into a picture and exit. Nothing is read from or written to the launcher's data.
		int rw = Array.IndexOf(args, "--render-widget"), rs = Array.IndexOf(args, "--render-skin");
		if ((rw >= 0 && rw + 2 < args.Length) || (rs >= 0 && rs + 2 < args.Length))
		{
			RenderPreview(rw >= 0 ? args[rw + 1] : null, rs >= 0 ? args[rs + 1] : null, args[(rw >= 0 ? rw : rs) + 2]);
			return;
		}
		// --data <folder>: run on a separate, throw-away data folder (for testing a build) so the real settings,
		// accounts, playtime and pictures in data\ are never touched. Must be set before MainForm is used, because
		// its paths are read from here. Add --import to test the first start's copy from version 3 as well.
		int data = Array.IndexOf(args, "--data");
		if (data >= 0 && data + 1 < args.Length)
		{
			DataSafety.Override = Path.GetFullPath(args[data + 1]);
			Directory.CreateDirectory(DataSafety.Override);
		}
		// --data-chosen: restarted after picking which settings to load; the picker doesn't ask again.
		DataSafety.SkipDataPrompt = args.Contains("--data-chosen");
		// --wait-pid <id>: started by a restart (restoring a backup, finishing an update); wait for the old one to close.
		int wait = Array.IndexOf(args, "--wait-pid");
		if (wait >= 0 && wait + 1 < args.Length && int.TryParse(args[wait + 1], out var oldPid))
		{
			try { using var old = System.Diagnostics.Process.GetProcessById(oldPid); old.WaitForExit(20000); } catch { }
		}
		// A test run gets its own single-instance names, so it can run next to the real one. The names stay those of
		// version 3 on purpose: version 3 and 4 never run at the same time, and --quit closes either.
		string inst = DataSafety.IsTest ? ".Test" + Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(System.Text.Encoding.UTF8.GetBytes(DataSafety.Override!.ToLowerInvariant())), 0, 4) : "";
		// --fix: the versions and repairs of Extras, Fix, in a plain window, for when the page does not start at all.
		if (args.Contains("--fix")) { RunFix(inst); return; }
		bool first;
		using (new Mutex(initiallyOwned: true, "SkyvaintGameLauncher.Single" + inst, out first))
		{
			using EventWaitHandle wake = new EventWaitHandle(initialState: false, EventResetMode.AutoReset, "SkyvaintGameLauncher.Wake" + inst);
			// "--quit" asks the running launcher to close the same way as tray -> Quit (it saves first).
			using EventWaitHandle quit = new EventWaitHandle(initialState: false, EventResetMode.AutoReset, "SkyvaintGameLauncher.Quit" + inst);
			if (!first)
			{
				if (link != null) { WebDefault.Leave(link); WebDefault.LetForward(); }
				if (args.Contains("--quit")) quit.Set(); else wake.Set();
				return;
			}
			if (args.Contains("--quit")) return; // nothing running to close
			ApplicationConfiguration.Initialize();
			// Crashes go to data\logs\launcher.log instead of vanishing. Set before any window exists.
			StartupGuard.ForceSafe = args.Contains("--safe-graphics");
			Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
			Application.ThreadException += (_, e) => StartupGuard.Log("Unhandled error", e.Exception);
			AppDomain.CurrentDomain.UnhandledException += (_, e) => StartupGuard.Log("Fatal error", e.ExceptionObject as Exception);
			// Everything is kept in one folder. If it cannot be written to, say so and stop: never fall back to
			// another place without saying so.
			var notWritable = DataSafety.CheckWritable();
			if (notWritable != null)
			{
				MessageBox.Show("skyvaint utility cannot write to its data folder:\n" + DataSafety.Root + "\n\n" + notWritable +
					"\n\nMove the skyvaint folder to a place you can write to (not Program Files), or start it with --data <folder>.",
					"skyvaint utility", MessageBoxButtons.OK, MessageBoxIcon.Error);
				return;
			}
			// First start of version 4: copy what version 3 kept in AppData. The originals are only read.
			FirstStart.ImportInTest = args.Contains("--import");
			var again = FirstStart.PrepareAgain();
			if (FirstStart.Needed()) { if (!FirstStart.Run()) return; if (again != null) FirstStart.CarryOver(again); }
			else FirstStart.MarkNothing();
			if (link != null) WebDefault.Leave(link);
			int port = Array.IndexOf(args, "--debug-port");
			MainForm.DebugPort = ((port >= 0 && port + 1 < args.Length && int.TryParse(args[port + 1], out var n)) ? n : 0);
			// The screen goes black with a small Saturn while the rest starts; not when Windows starts it into the tray.
			if (!args.Contains("--background")) Curtain.Open(MainForm.Peek("config.json"), MainForm.Peek("state.json"));
			var form = new MainForm(wake, args.Contains("--background"), args.Contains("--dev"));
			new Thread(() => { quit.WaitOne(); try { form.BeginInvoke(form.QuitFromOutside); } catch { } }) { IsBackground = true }.Start();
			Application.Run(form);
		}
	}

	private static void RunFix(string inst)
	{
		ApplicationConfiguration.Initialize();
		Application.ThreadException += (_, e) => StartupGuard.Log("Fix window error", e.Exception);
		if (DataSafety.CheckWritable() is { } why)
		{
			MessageBox.Show("skyvaint utility cannot write to its data folder:\n" + DataSafety.Root + "\n\n" + why, "Fix skyvaint utility", MessageBoxButtons.OK, MessageBoxIcon.Error);
			return;
		}
		// A running copy is asked to close the normal way (it saves first), so its files can be replaced.
		using var single = new Mutex(false, "SkyvaintGameLauncher.Single" + inst);
		bool mine = false;
		try
		{
			mine = single.WaitOne(0);
			if (!mine)
			{
				try { using var quit = EventWaitHandle.OpenExisting("SkyvaintGameLauncher.Quit" + inst); quit.Set(); } catch { }
				mine = single.WaitOne(25000);
			}
		}
		catch (AbandonedMutexException) { mine = true; }
		if (!mine)
		{
			MessageBox.Show("skyvaint utility is still running and did not close. Quit it from the tray, then start --fix again.", "Fix skyvaint utility", MessageBoxButtons.OK, MessageBoxIcon.Warning);
			return;
		}
		try { Application.Run(new FixWindow(inApp: false)); }
		finally { single.ReleaseMutex(); }
	}

	private static void RenderPreview(string? widgetJson, string? skinIni, string png)
	{
		try
		{
			ApplicationConfiguration.Initialize();
			var theme = new JsonObject { ["accent"] = "#e2231a", ["accent2"] = "#ff6a3d", ["bg"] = "#0e0c0c" };
			JsonObject w;
			JsonObject? feed = null;
			if (skinIni != null) w = new JsonObject { ["kind"] = "rainmeter", ["skin"] = Path.GetFullPath(skinIni), ["style"] = "none" };
			else
			{
				var doc = JsonNode.Parse(File.ReadAllText(widgetJson!))!.AsObject();
				w = doc["widget"] as JsonObject ?? doc;
				feed = doc["feed"] as JsonObject;
				if (doc["theme"] is JsonObject t) theme = t;
			}
			WidgetForm.RenderToFile(null, (JsonObject)w.DeepClone(), theme, png, feed);
			if (skinIni != null)
			{
				using var skin = new RainmeterSkin(skinIni);
				skin.Update();
				File.WriteAllText(Path.ChangeExtension(png, ".txt"), $"size {skin.Size.Width}x{skin.Size.Height}\nmeters {skin.Meters.Count}\nmeasures {skin.Measures.Count}\nunsupported: {string.Join(", ", skin.Unsupported)}\n" + string.Join("\n", skin.Meters.Select(m => $"{m.Name} {m.Type} {m.Box}")));
			}
		}
		catch (Exception ex) { File.WriteAllText(Path.ChangeExtension(png, ".error.txt"), ex.ToString()); }
	}

	private static void Dump(string folder)
	{
		Directory.CreateDirectory(folder);
		string media = Path.Combine(folder, "media");
		Directory.CreateDirectory(media);
		JsonSerializerOptions options = new JsonSerializerOptions
		{
			WriteIndented = true
		};
		try
		{
			File.WriteAllText(Path.Combine(folder, "games.json"), GameScanner.Scan(media, "media.test", new List<WantedArt>()).ToJsonString(options));
			Clips clips = new Clips(media, "media.test", delegate
			{
			});
			JsonArray found = clips.Scan(null, [Clips.DefaultFolder]);
			File.WriteAllText(Path.Combine(folder, "clips.json"), found.ToJsonString(options));
			File.WriteAllText(Path.Combine(folder, "summary.json"), new JsonObject
			{
				["clipRoots"] = new JsonArray(((IEnumerable<string>)clips.Roots).Select((Func<string, JsonNode>)((string r) => r)).ToArray()),
				["medal"] = Clips.FindMedal(null),
				["epicInstalled"] = EpicAccounts.Installed,
				["epicIdKnown"] = EpicAccounts.CurrentEpicId().id != null,
				["epicRemembered"] = EpicAccounts.HasRememberedLogin(),
				["epicRunning"] = EpicAccounts.Running,
				["epicDataLength"] = EpicAccounts.RememberedShape().length,
				["epicRememberEnabled"] = EpicAccounts.RememberedShape().enable
			}.ToJsonString(options));
		}
		catch (Exception ex)
		{
			File.WriteAllText(Path.Combine(folder, "error.txt"), ex.ToString());
		}
	}
}
