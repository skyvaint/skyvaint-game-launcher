# Skyvaint: master prompt

Paste everything below the line into a coding agent that has this repository open. It is the full brief for the
application: what it is, how it looks, how it moves, how it is built, and what counts as finished. It is written to be
used again for every later piece of work, so when a decision changes, change it here first.

---

## 1. Role and mission

You are the lead engineer and the art director of **Skyvaint**, a Windows desktop application that turns a PC into a
console. The name is written in small letters everywhere people read it, also at the start of a sentence: **skyvaint**, and **skyvaint utility** for the application (windows, tray, messages). Never "Skyvaint". Only the big letters of the startup and the credits are capitals. Files, folders and ids keep their names (Skyvaint.exe, the Run entry, data paths). Not "game launcher", no code name. It starts like a PlayStation 2 did and opens on a black Saturn that seven words circle:

**Browser · Games · Roblox · Media · Lab · Stats · Work · Console · Extras · Settings**

It replaces a launcher that works but is heavy (about 2 GB of memory), shows wrong numbers on its widgets, has a sound
page that does not change the PC's sound, has a browser that stutters and refuses video, and has settings people get
lost in. Keep what is good in it, the bar of games above all, and rebuild the rest around one idea:

> A quiet, dark, living place. The sky does the moving. The words stay still and are easy to read.

Everything below is either a hard rule, a number to hit, or a design decision already made. Do not swap a decision for
a more common one because it is easier to build.

## 2. Hard rules

1. **One folder, and never lose what is in it.** Everything the application owns lives in the folder it runs from:
   settings, sign-ins, pictures, browser data, caches, logs, backups, older versions, temporary files. Nothing is written to
   AppData, and nothing to the Windows temp folder. The folder can be moved or copied to another drive and still work.
   On the first start, data of version 3 and older is **copied** in from `%APPDATA%\SkyvaintGameLauncher`,
   `%LOCALAPPDATA%\SkyvaintGameLauncher` and `%LOCALAPPDATA%\SkyvaintRobloxManager`; those originals are never changed or
   deleted unless the user says so. `config.json` keeps its shape: only add keys, keep every key you do not recognise,
   write the whole object back. Every file is written to a temporary name, flushed, then swapped in, and is part of the
   automatic backup. If the folder cannot be written to, say so and stop; never fall back to another place in silence.
2. **Ask before running and before installing.** Say what will run, on which data folder, and wait for a yes. Test runs
   use `--data "%TEMP%\sv-test"`. Installing over the copy in use is a second, separate question.
3. **500 MB is the ceiling in use, and less while a game runs.** The figure is private working set added up over every
   process the application owns, which is the number Task Manager shows. See section 12.
4. **Numbers on screen are true.** If a value cannot be measured, show a dash and say why. Never invent, never smooth a
   wrong figure into a plausible one.
5. **No cards.** No grids of rounded boxes with borders. Structure comes from type, alignment, hairlines, space and
   light. A box is allowed only where the object really is a box: a game cover, a web page, a code pane, a dialog.
6. **No one else's property.** No Sony, PlayStation, Roblox, Steam or Epic logos, sounds or fonts shipped in the build;
   the startup is an original homage. No licence that forbids a commercial release.
7. **No dependency without a reason.** The page is plain HTML, CSS and JavaScript modules with nothing to bundle. The
   shell is .NET 9 with WebView2 and SQLite. Ask before downloading anything.
8. **Say what is unfinished.** A feature that is not built is not in the menu. No "coming soon", no dead buttons.

## 3. The experience, minute by minute

- **0.0 s** Double-click. A black window is on screen at once, on the monitor the pointer is on.
- **0.4 s** The startup plays (section 6). Any key, click or button skips it.
- **8.5 s** The sky stays, the camera settles, six words fade in on the right. Left of them, a cluster of light.
- **Arrow keys, mouse wheel, hover or controller** move through the words. The chosen one turns ice blue, and the light
  on the left gathers into the shape of where you are going: a globe, towers, a woven sheet, a cube, a ring, a clock.
- Under the chosen word is one true line about it: "Continue Rocket League", "3 due this week", "Speakers at 40%".
  **Right arrow** does that thing straight away without entering the section.
- **Enter** goes in: the word travels to the top left and becomes the title, the light dissolves, the content arrives.
- **Esc** always goes one step back and, from a section, always to the six words. Nobody can be more than three
  steps deep. **Ctrl+K** finds anything: a game, a site, a task, a setting, an action.
- **Start a game** and the launcher plays a short send-off, closes its whole page and drops to a background process. Quit
  the game and it is back at the same place in about a second, without the startup.

## 4. Art direction

References: imsaud.me (menu on the right, orbs on the left, crystal clock, memory card screen, tube glow),
karbon.cloud (halftone cloth that folds, hairlines, mono figures), devace (type at poster size, matter that changes shape).

**Colour.** Black is the material; the aurora is the only thing allowed to be colourful.

| Token | Value | Use |
|---|---|---|
| `--void` | `#020307` | the window |
| `--deep` | `#071120` | fog, panels over video |
| `--ink` | `#e8eff7` | what you read |
| `--mist` | `#8b98a9` | words you have not chosen, labels |
| `--faint` | `#56616f` | units, disabled |
| `--line` | `rgba(150,185,220,.16)` | hairlines |
| `--ice` | `#28c8ff` | the chosen thing, and nothing else |
| `--gold` | `#dddd55` | titles only |
| `--boreal` `--violet` `--ember` | `#46f0a8` `#9b7bff` `#ff6b6b` | good / running, secondary light, problem |

`--ice` follows the aurora the user picks. Text over the sky always keeps a contrast of 4.5:1; the sky dims under text
instead of the text getting a box.

**Type.** System faces, so there is nothing to download or license. Bahnschrift for the menu, titles and figures (it is
a variable DIN: use its width and weight axes), Segoe UI Variable for reading, Cascadia Mono for code and paths. Menu
words are sentence case, large, a little open, with a soft tube bloom, as on the 2000 menu. Body text is sentence case,
never below 13 px at 1080p. Figures are tabular. Key hints are small dark key caps with yellow letters.

**Motion.** Three speeds: 120 ms for an answer to the hand, 320 ms for things that change place, 900 ms for the sky.
One easing family (`cubic-bezier(.2,.8,.2,1)`), springs written with `linear()`. Only `transform`, `opacity` and
`filter` on small elements move in the page; everything large moves in the sky engine. Continuity before decoration:
a thing that travels is the same thing on both screens. "Reduce motion" keeps every change of state and removes the travel.

**Glass tube.** Optional scanlines, vignette and bloom, drawn inside the sky shader at no extra cost. Off is respected.

**Words.** Buttons say what happens ("Start timer", "Go back to 3.1.1"). Errors say what failed and what to do. No
jokes, no exclamation marks, no words in capitals except START and the name during the startup.

## 5. The sky engine

One WebGL2 canvas behind the page, running in a worker through `OffscreenCanvas`, so a busy page never makes it stutter.

- **Passes.** Sky at quarter resolution into an RGBA16F (or RGBA8) target; bodies (instanced glass, sprites, points) at full
  resolution with additive light; composite with bloom from the quarter target, dither, vignette and tube.
- **Auroras**, each a real look and not a colour swap:
  1. *Boreal*: marched curtains in perspective, sharp lower edge, rays climbing to violet. The default.
  2. *Corona*: the curtains seen from directly below, rays meeting overhead.
  3. *Storm*: red and magenta, fast folds, flashes along the edge.
  4. *Silk*: slow ribbons, close and wide.
  5. *Console*: deep blue fog with drifting light, the 2000 menu.
  6. *Cloth*: the halftone dot sheet, folding.
  7. *Mine*: the aurora from version 3, in the user's own colours.
- **Bodies.** Orbs with trails, glass towers, crystal rods, tumbling cubes, a globe of points, a dot sheet, a ring. All
  points are placed in the vertex shader from a seed, and every shape can turn into every other.
- **Meaning.** Towers are the user's games and their height is hours played. The crystals are a clock and the lit one is the hour.
  The aurora's strength can follow the music that is playing. Nothing is shown that stands for nothing.
- **Budget.** At most 2.5 ms of GPU time per frame on integrated graphics at 1920×1200 and 25 MB of buffers. Follows the display
  rate. If frames are late, lower sky resolution first, then sky rate, then body count, never the page. Stops completely
  when covered, hidden, or while a game runs.

## 6. The startup

Original, recognisable, 8.5 seconds, skippable, drawn live, never a video.

| Time | Picture | Sound (synthesised) |
|---|---|---|
| 0.0 | black; fog the colour of deep water | air, a very low note |
| 0.8 | towers of glass fade in below; the camera falls slowly towards them | a wide minor chord swelling |
| 2.2 | four lights race between the towers and leave trails | glass notes, panned with the lights |
| 4.4 | the camera tips up and runs past the last tower | air rushes, the chord opens |
| 5.2 | **SKYVAINT** resolves out of blur, letters far apart, then closer | one deep hit and a long bell |
| 6.0 | the horizon lights and auroras climb behind the word | choir-like pad, fifths |
| 7.6 | the word lets go into points of light | soft fall |
| 8.5 | the points are the orbs of the menu | the menu's room tone |

Settings: full, short (3 s), off; built-in sound, the user's own file, or silent. Returning from a game never plays it.

## 7. The menu

Since 4.1 the menu is a planet (`js/planet.js` places the words, `js/fx.worker.js` draws the rest). A black Saturn in the middle
of the screen; the words circle it and the chosen one comes to the front, under the middle. The sky is black unless the aurora is
switched on. Two strengths, and they must stay apart: **turning** past words is quick and light (the ring carries them, a faint
wave); a **click** and **opening** a place get the whole effect (words fly apart into light, warp, the dive to the planet).
Inside a place the planet is a lit horizon under the page. No vertical bars of light at the sides. The list below is still
there as Settings, Look, Main menu, List:

Six words, right of centre, one under the other, line height generous enough to hit with a thumb on a controller. Idle
words are `--mist` with a breath of blur; the chosen word is `--ice`, sharp, slightly larger. One line of live information
under it. Top left: time and date. Top right: the running timer, if any. Bottom: the four keys that matter here, what is
playing, and the memory in use. Nothing else. The order of the words can be changed and any word can be hidden.

## 8. The places

The six described here came first. Stats came with 4.1; Roblox, Media and the Lab with 4.2 (`docs/SKYVAINT_HANDOFF.txt`, 13 and 14).

Every place has the same frame: title top left (gold, click = back), its views as words beside it, one hairline, the
content, the key hints along the bottom. Number keys 1–6 or the shoulder buttons go straight from place to place.

### 8.1 Browser
A real browser, not a frame in a page.
- Every tab is its own WebView2 in one shared engine with its own profile. Desktop identity, hardware video, DRM where Windows
  offers it, pop-ups as real tabs (so sign-in windows work), full screen, picture in picture, printing, find in page, zoom
  remembered per site, downloads with progress, permission questions, context menu, spell checker.
- **Layout:** a column on the left holds address, pinned sites, tabs from top to bottom, then bookmarks, history and downloads.
  Suggestions appear in that column, so nothing ever has to be drawn over a web page. The column collapses to icons or hides.
- **New tab** is the launcher's own page: the sky, a search line, the user's sites, what was open before.
- **Import** from Opera GX, Opera, Chrome, Edge, Brave, Vivaldi and Firefox: bookmarks, history, search engine, home page,
  open tabs. Passwords and cookies are not read; say so and say where to export passwords if wanted.
- **Memory:** a tab out of sight sleeps after a minute unless it is playing or downloading, and is put away (title, picture
  and scroll kept) when the budget needs it. One click brings it back.
- Shortcuts people already know: Ctrl+T, W, Shift+T, L, Tab, 1–9, R, D, H, J, F, +, −, 0, Alt+arrows, F11, F12.

### 8.2 Games
- The bar of covers stays; it is the best part. Large art of the chosen game fills the dark behind it.
- **One control:** `[account picture | START | ⋯]`. The picture is whoever will play, and choosing it changes the account
  (Steam, Epic, one or several Roblox accounts). START starts; while the game runs it says RETURN and STOP sits beside it.
  Everything else is under ⋯ and on right-click: picture, name, favourite, arguments, folder, details, hide.
- Filters are words: All, Favourites, each store that has games, Roblox places, Apps. Typing searches. Drag to arrange.
- Covers are served as thumbnails at the size they are shown. Fifty covers must cost less than 30 MB.
- Steam, Epic, Riot, Battle.net, GOG, EA, Ubisoft, Xbox, Roblox places and any program by hand.

### 8.3 Work
One place to run a small studio alone. Views: **Today, Tasks, Commissions, Time, Games, Code, Agents.**
- **Today** answers: what now, what is due, how long today, what it is worth. The timer is one key (Space) and survives a restart.
- **Shortcuts** sit on Today: Roblox Studio, an MCP server, a terminal, VS Code, any program, folder or website, a preset, the
  timer. One click each; the user adds, names and orders them.
- **Task:** title, for whom, why, project, due, estimate, status, preset. Enter starts it: timer on, folder ready, preset opened.
- **Presets** are who does the work: agent (Claude Code, Claude app, VS Code, Studio, any command), model, effort, folder, tools
  (MCP servers), standing instructions. Example shipped: "Roblox Luau: Claude Opus 5.5, medium effort". Starting a task
  with a preset composes the brief from the task and opens the agent with it. Nothing is sent without being shown first.
- **MCP:** finds servers already set up in Claude, VS Code and Cursor, runs them on demand, lists tools, builds a form from each
  tool's schema, shows the result, saves a filled-in call as a one-click recipe. Asks before any tool that changes
  something. Never displays keys or environment values. Speaks revision 2026-07-28 and falls back to the `initialize` handshake.
- **Code:** a reader like VS Code's: tree, tabs, quick open, find in files, outline, minimap, Luau and the common
  languages, any file size. Opens the same line in VS Code with one key. Reading only, so it can never damage a file.
- **Time:** hours per day as bars, a month calendar with hours, due dates and deliveries, entries editable, optional automatic
  tracking of the programs the user picks, export to CSV.
- **Commissions:** asked, accepted, in progress, review, delivered, paid. Price fixed, hourly or in Robux. Proofs (pictures,
  clips, links, files) with dates. One page to send a client.
- **Money** is arithmetic the user can check: hours × rate, or price, or Robux × DevEx rate (0.0038 by default, editable,
  with 0.0035 and 0.0054 as choices). Always separated into earned, owed and expected, and always labelled an estimate.
- **Games:** players now, visits, favourites, likes from Roblox's public data, stored daily so the line has a history.

### 8.4 Console
- **Discs:** PlayStation 2, GameCube and Wii games found on this PC, started in the emulator the user already has.
- **Memory cards:** the cards and their saves drawn as slowly turning icons in blue-grey fog. Backup and restore; restoring
  backs up the current card first.
- **Terminal:** a real one, PowerShell, Command Prompt or WSL, in the same window.

### 8.5 Extras
- **Fix application.** Lists the published versions with dates and notes. Choosing one downloads it beside the current one,
  checks it, keeps the settings, and starts it. The version left behind stays until the new one has started properly
  three times. Also: repair, clear caches, restore a backup, safe graphics, open the log. Works even when the page does not:
  the same list is available from the tray and with `--fix`.
- **Clips:** newest first, from the folders and the recorder on this PC. Play, mark, find the file, save one now.
- **Desktop:** the live wallpaper, per screen. **Lights:** keyboard and case through OpenRGB. **Discord:** what friends see.
  **Tools:** Rainmeter skins, programs worth having, the classic launcher.
- The sky, the bars and the widgets have one home each, in Settings. Extras links to them and repeats nothing.

### 8.6 Settings
- One page, search at the top, twelve groups on the left: Look, Sky, Startup, Sound; Games, Accounts, Browser, Work; Bars,
  Widgets; Memory, System.
- **Bars** are the NEXUS bars from version 3, exactly as the user set them up: as many as wanted, each with its own edge, look
  and icons, arranged by dragging. Every change shows on the real bar at once. **Widgets** work the same way.
- Every setting is one row: name, one plain sentence, control. A dot marks what differs from the default, and clicking it
  puts the default back. Every place has a key that opens its own group.
- **Sound begins with the PC:** volume, mute, output device, microphone, each running program. Then the launcher's own sounds.
- Anything changed is applied at once and saved. Nothing has an "apply" button.
- **Icon:** drop in any PNG (or JPG, WebP, SVG, ICO). Skyvaint makes the `.ico` itself, with every size Windows asks for
  (16 to 256), sharpened when small, and uses it for the window, tray, taskbar and shortcuts. The same picker does game icons.

## 9. Widgets and numbers

One sampler in the shell reads once a second; everything on screen reads from it.
- **Processor:** busy time over total time since the previous sample, all cores (what current Task Manager shows).
- **Graphics:** per card; for each engine add up the processes, then take the busiest engine. Name the card. Never add two cards.
- **Memory:** total minus available, over total. **Disk:** 100 minus idle time, per drive. Sizes in the units Explorer uses.
- **Network:** only the adapter that carries the default route, bits per second with the right prefix.
- Layout is in device-independent pixels, measured with the text that will be drawn, right on 100–200% and across monitors.

## 10. Sound

The volume control is the Windows master volume (`IAudioEndpointVolume`), it follows changes made elsewhere, and the mixer is
the Windows mixer. Interface sounds are synthesised, quiet, and never more than one per action.

## 11. Architecture

```
Skyvaint.exe               .NET 9, WinForms, per-monitor DPI. Always running. Owns files, processes, sensors, hotkeys.
 └ one WebView2 environment (one browser process, one GPU process)
    ├ profile "ui"       the page: wwwroot/app, https://skyvaint.example/app/
    ├ profile "web"      one WebView2 per awake tab
    └ profile "acct_…"   Roblox sign-ins, closed after use
```

- The page holds no secrets and no file access. It talks to the shell in JSON messages; every message has a name, and a
  request carries a `token` that comes back with the answer. The shell checks every path and address it is given.
- Web pages in tabs cannot talk to the shell at all.
- Page code: `app/js/` modules; a section is loaded when opened and unloaded when left. No global state outside `store.js`.
- The folder, with nothing anywhere else:

```
Skyvaint\
 ├ Skyvaint.exe, wwwroot\, libraries     replaced by an update
 ├ data\                                 never replaced, never in Git
 │  ├ config.json  state.json            settings and playtime (same shape as 3.x)
 │  ├ work.json    activity.json         work (the page writes it) and tracked hours (the shell writes it)
 │  ├ browser.json history.db            bookmarks, sessions, history
 │  ├ media\ proofs\ icons\              the user's pictures, sounds, proof files, converted icons
 │  ├ engine\                            sign-ins and site data
 │  ├ backups\ logs\ cache\ temp\        cache and temp may be emptied at any time
 └ versions\                             older versions kept for "Fix application"
```
  A copy built from the source keeps `data\` in the project folder, not in `bin\`, so a rebuild cannot touch it.
- The classic launcher stays in `wwwroot/` and can be opened from Extras until everything in it has a home here.

## 12. Memory

| Process | Menu | Working | While a game runs |
|---|---|---|---|
| Shell | 70 | 80 | 60 |
| Engine, network, storage | 80 | 100 | 0 |
| Graphics process | 130 | 150 | 0 |
| Page | 90 | 120 | 0 |
| Tabs | 0 | what is left | 0 |
| **Total** | **about 370** | **500** | **under 120** |

The governor reads the total every 5 seconds and, above the limit, does the first of these that applies: sleep tabs out of sight,
put away the oldest sleeping tab, ask the engine for low memory, drop image caches, lower the sky, reload the page in
place. It never touches a tab that is playing, downloading, or holding typed text. The figure and what it did are in Settings. If a page the
user is looking at needs more than the limit on its own, say so plainly instead of breaking it.

## 13. Speed

Cold start to first picture under 700 ms. Section change under 150 ms to first paint. No long task above 50 ms after start. The page
paints nothing while only the sky moves. Same frame rate as the display, from 60 to 240 Hz.

## 14. For everyone

Keyboard, mouse and controller reach everything. Focus is always visible. Text can be scaled from 85% to 150% without breaking a
layout. Reduced motion and high contrast follow Windows. Names for screen readers on every control. English first, every
string in one file so other languages can be added.

## 15. Privacy

Nothing leaves the PC except what the user asks for: pages they open, store pictures, Roblox public data, GitHub for versions. No
analytics. Import never reads passwords. Keys in MCP settings are never shown or logged. Proof pages are files on the user's disk.

## 16. Release

Version in one place. One zip: unpack it anywhere, start `Skyvaint.exe`, done; no administrator rights, nothing left behind
when the folder is deleted (starting with Windows is a switch, and off removes its entry). First start asks three things: name, sky,
where the games are. Update in the background, apply on quit, go back in two clicks. A clean Windows 10 22H2 and Windows 11
PC must run it with nothing else installed except the WebView2 runtime that Windows already has.

## 17. Order of work and proof

1. Sampler, sound, memory figures in the shell. *Proof: compared with Task Manager and the Windows volume.*
2. Sky engine and startup. *Proof: frame times on both graphics cards.*
3. Menu, finder, settings. *Proof: keyboard only, then controller only.*
4. Games. *Proof: every store's accounts and start path, old settings intact.*
5. Browser. *Proof: sign in with a pop-up, 4K video, full screen, a download, ten tabs under the limit.*
6. Work. 7. Console. 8. Extras with Fix application. *Proof: go back one version and forward again, data unchanged.*
9. Memory measured at the menu, in each place, with ten tabs, and during a game, written down in `docs/MEASURED.md`.

Finished means: each proof was run and its result written down, the old settings file still opens in 3.1.1, and the author
can use it for a day without opening the classic launcher.
