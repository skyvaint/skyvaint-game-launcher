# skyvaint utility

A console-style utility launcher for Windows: one fullscreen HOME for your Steam, Epic, Roblox and PC games, with account switching, clips, quests and a desktop dock.

## Install

1. Open **[Releases](../../releases/latest)** and download `SkyvaintGameLauncher-win-x64.zip`.
2. Unzip it anywhere (for example `Documents\SkyvaintGameLauncher`).
3. Run **`SkyvaintGameLauncher.exe`**.
   - If Windows SmartScreen says "Windows protected your PC", click **More info → Run anyway**. The app isn't code-signed, which is why that appears.

**Needs:** Windows 10 or 11 (64-bit) and the Microsoft Edge WebView2 Runtime, which Windows 11 already has. On an older PC without it, get it from [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/#download-section) (Evergreen Bootstrapper).

Your settings and accounts are saved in `%APPDATA%\SkyvaintGameLauncher` on your own PC. Nothing is uploaded anywhere. Backups are kept in `%LOCALAPPDATA%\SkyvaintGameLauncher\backups` and put back by themselves if the settings ever go missing.

## What it does

- **Games:** finds your whole Steam library, Epic games, Roblox and Roblox Studio, and you can add any .exe. A new install starts empty and fills itself from what's on the PC. Stores with nothing found yet show a card to get or link them. Banners and icons are fetched automatically, and your own pictures always take priority.
- **Accounts:**
  - Pick which Epic account plays Fortnite or Rocket League, and switch smoothly between them.
  - Steam account switching.
  - A Roblox account manager: multiple accounts, places, private-server links, several instances at once.
- **Roblox list:** picking Roblox opens a shelf of your saved places. Roblox Studio opens your recent and cloud projects.
- **Clips:** your Medal library on HOME and in CLIPS, with favorites, your own categories and copy-Medal-link.
- **Quests:**
  - Daily and weekly quests that track themselves from your playtime and clips.
  - In-game challenges, lifetime milestones, and quests you write yourself.
  - XP and ranks.
- **Classes:** 94 lessons in four levels: Basics, UI (with the whole way from Figma to Studio), Advanced and Elite. Code you can edit and run right there, UI that appears on a pretend computer, tablet or phone, small tasks that check themselves, a playground, a word list and resources. A teacher form writes the prompt for your own AI when you want a lesson about something else.
- **Lab:** 36 small tools: particles, springs, noise terrain, rich text, UI scale, level curves, data store limits, a Luau check, tweens, gradients, aim trainer, typing test and more, most with the Luau to copy.
- **Discover:** free Epic games, Steam top sellers and deals, trending Roblox games.
- **Details:** any game opens a details screen with your playtime plus the store's or Roblox's description, stats and screenshots.
- **Rows under HOME:** scroll down for what you played last, your Roblox friends (online status, the game they're in, JOIN), your Roblox games, Studio projects, upcoming releases, Roblox Studio news and Discord commission requests (needs your own bot).
- **Light on memory:** a while after it goes to the tray the launcher closes its page, which takes it to about 50 MB; opening it takes a second or two. Settings → PERFORMANCE can turn this off.
- **My data:** see what is inside your settings or any backup (main profile, main menu, videos, NEXUS bars, accounts) before loading it.
- **Set up and updates:** on first start it lists what's missing (Bloxstrap when there's no Roblox, Medal, Steam, Epic, Discord) with links to get them. Settings → UPDATES checks for new versions, updates in one click, keeps Roblox updated through Bloxstrap and manages backups of your settings.
- **Avatar:** your Roblox avatar in a big view, outfits, everything you own to try on, body and skin, for each account
- **Friends:** Roblox, Steam and Riot friends in one list, requests, and adding somebody
- **Play with friends:** from any game, you host and friends join through Parsec with their own controller
- **Controllers:** every button live, and custom bindings for skyvaint, PCSX2 and Dolphin
- **Custom creator:** your own main menu from manga panels, drawings or photos, with an aura, pictures that change, and your own game start
- **Taskbar on the main menu:** open windows, pinned apps, sound, battery and clock, wherever you drag it
- **Phone (Android):** notifications, texts and calls in Friends, through the free KDE Connect app and your own network. Off until you pair a phone; first version
- **Hear yourself:** your microphone played back to you, off until you switch it on
- **Codex:** beside Claude wherever a brief is handed to an AI
- **Wallpaper studio:** design the live wallpaper behind your desktop icons: flowing colours, pictures, GIFs, videos or slides, 20 moving scenes, a ringed planet, a clock or your own words, filters, a look for each screen, and 18 ready ones. Stands still while you play.
- **Your browser for every link:** Settings → Browser registers skyvaint utility with Windows, so a link clicked in Discord or anywhere else opens here, fullscreen. You choose it on Windows' own page.
- **MCP servers and prompts in Code:** pick servers and tools beside your script, and it writes the prompt for the job (change, fix, explain, check, test) with the right file or selection, ready for Claude Code.
- **NEXUS bar:** a see-through desktop dock with just the logos of the apps, games and sites you pick.
- **Desktop widgets:**
  - Clock (digital, stacked, minimal, analog), music player, performance (graphs, bars, rings, text), network, calendar, your own text with live values, picture, app grid, desktop icon, date, note and countdown.
  - Everything about each one is yours: font (any installed one), weight, letter case, text size and every colour; background (glass, your colour, gradient, accent, picture or none), corners and border.
  - A separate font for numbers and for labels, label styles, an accent mark (tick, line, bar, corner brackets) and textures (grain, scan lines, dots, grid).
  - 3D: tilt, leaning towards the mouse, a shine that follows it, a solid depth side, bevel, coloured shadow or glow, reflection and turn. Twelve quick looks to start from.
  - App grids are edited icon by icon: name, picture, size, tile colour, name colour, sound. Tiles, hover effects and 3D depth for the grid.
  - Unlock to drag them anywhere (with an optional snap grid) and drag a corner or Ctrl + wheel to resize. Duplicate, copy one look to all, or share your whole layout as a code.
- **Game cards:** Settings → CARDS changes every part of the covers: shape, size, spacing, corners, frame, shadow, reflection, outline, glow, mouse-over effect, shine, and the names (where, font, size, weight, case, colours).
- **Rainmeter skins inside the launcher:** the launcher runs .ini skins itself, no Rainmeter needed. Import a .rmskin, change the skin's own variables (colours get colour pickers) and give it the same size, colour and 3D options as the other widgets. Covers the usual meters, measures, shapes and bangs, with now playing, system info, power, audio, web parser and a few more plugins built in. Plugin DLLs and Lua scripts are never run.
- **Discord Rich Presence:** you write the text and buttons yourself.
- **Looks:**
  - Themes, textures and an animated backdrop that runs on its own thread, so it keeps your monitor's full frame rate.
  - Sound packs, a custom app icon, the mini widget, and a fade-out when hiding to the tray.
- **Controls:** keyboard, mouse and controller. <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Home</kbd> summons it from anywhere.

## Build from source

Needs the [.NET 9 SDK](https://dotnet.microsoft.com/download/dotnet/9.0).

```bash
dotnet build -c Release
```

The app is in `bin\Release\net9.0-windows\`. To make the same self-contained zip as the release:

```bash
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o publish
```

The shell is WinForms + WebView2 (C#). The whole interface is plain HTML, CSS and JavaScript in `wwwroot/`.

### Command-line switches

| Switch | What it does |
|---|---|
| `--background` | Start hidden in the tray |
| `--debug-port 9333` | Open the page to Edge/Chrome dev tools |
| `--dump <folder>` | Write what the game and clip scanners find, then exit |
| `--data <folder>` | Run on a separate data folder (for testing builds): your real settings are not touched |
| `--render-widget <file.json> <out.png>` | Draw one desktop widget into a picture, then exit |
| `--render-skin <skin.ini> <out.png>` | Draw one Rainmeter skin into a picture, then exit |
