// What Help says (sections/help.js), and what its pictures show (tools/help_shots.py takes them from the page itself).
// Each step is [where, title, text]. Where: a selector, or '=words' for the control that says those words. The same place is
// numbered on the picture and lit up when you press "Show me".
export const TOPICS = [
  { id: 'start', name: 'Finding your way', ic: 'home', sub: 'The menu, the keys, going back', words: 'menu planet escape keys tray', shot: 'home', go: [], steps: [
    ['#home .word.on', 'Turn the ring', 'Arrow keys, the wheel or a drag turn it. Enter opens the word in front. A click opens any word, wherever it stands.'],
    ['#hints .hint', 'What each key does here', 'This line always shows the keys that work on the page you are on. Click one to use it.'],
    ['#hints .hint:nth-child(2)', 'Find anything', 'Ctrl+K opens a search over games, pages, settings and commands.'],
    ['#hints .hint:nth-child(3)', 'Escape hides it', 'On this menu Escape sends skyvaint utility to the tray. Inside a page it goes back first. Opening it again brings you back to where you were.']],
    more: 'Prefer the old question when you press Escape? Settings, System, Escape on the main menu. M still opens the list with Rest, Start again and Quit.' },
  { id: 'games', name: 'Starting a game', ic: 'pad', sub: 'Steam, Epic, Riot, Roblox and your own', words: 'launch play library steam epic', shot: 'games', go: ['games', 'home'], steps: [
    ['.gs-t.on', 'Pick it', 'What you played last comes first. Library shows everything that was found, and lets you add a file of your own.'],
    ['.go', 'Start it', 'If the game has more than one account, you are asked who plays first.'],
    ['.go-row .ib', 'Everything else', 'Its options: pictures, its account, its sound, start settings and more.']] },
  { id: 'who', name: 'Choosing account, avatar and server', ic: 'user', sub: 'Before a Roblox game starts', words: 'who plays outfit avatar remember', shot: 'who', go: ['games', 'home'], quiet: true, steps: [
    ['.who-card', 'Who plays', 'Tick one account, or several to open a Roblox for each.'],
    ['.who-pane, .who-looks, .who-fits', 'Which avatar', 'Your saved Roblox outfits. The one you pick is put on before the game opens.'],
    ['=Server', 'Which server', 'Any, one from the public list, or one of your private servers.'],
    ['.who-keep', 'Not every time', 'Tick it and this game stops asking. Its options turn the question on again.']] },
  { id: 'accounts', name: 'Accounts, and several at once', ic: 'users', sub: 'Epic, Steam, Riot and Roblox', words: 'multi instance alt switch sign in riot', shot: 'accounts', go: ['settings', 'accounts'], steps: [
    ['=Add an Epic', 'Add one', 'A sign-in window of that store opens. You sign in there yourself.'],
    ['.list .row', 'Yours', 'The menu at the end of a line renames an account, signs in again or removes it.'],
    ['=Add a Riot', 'The other stores', 'Riot, Steam and Roblox follow on the same page, each with its own button.']],
    more: 'Several Roblox at once: Settings, Accounts, Roblox, More than one at a time. If a Roblox was already open before skyvaint started, you are asked once to close it.' },
  { id: 'servers', name: 'Roblox servers', ic: 'globe', sub: 'Where they are, how full, your private ones', words: 'server location region ping private join link', shot: 'servers', go: ['roblox', 'game'], quiet: true, steps: [
    ['.rb-look .rb-find', 'Choose a game', 'Type a name, paste a link or give a place id. What is found is listed below the box.'],
    ['=Private servers', 'Your private servers', 'The ones you own or may enter, from all your saved accounts.'],
    ['.sv-r', 'One server', 'City, how full, ping, and how long it has been up. Join asks who plays; the dots copy a link for a friend.'],
    ['=Choose for me', 'Let it pick', 'Best in the city you chose last, best ping, the emptiest, or back to one you were in.']],
    more: 'The city needs a saved Roblox account: Roblox only tells a signed-in one where a server is. A dash means Roblox gave no address.' },
  { id: 'robux', name: 'Your Robux and purchases', ic: 'chart', sub: 'What came in, what went out, in which game', words: 'spent limiteds rap devex group funds', shot: 'robux', go: ['roblox', 'me'], steps: [
    ['.rb-hero', 'Now', 'What you can spend, your limiteds by their recent average price, and the money of communities you own.'],
    ['=Month', 'In and out', 'Today, this week, this month or this year, as Roblox adds it up.'],
    ['=Add it up', 'Spent in each game', 'Reads a thousand purchases at a time and adds them up by game.']] },
  { id: 'friends', name: 'Friends and Discord', ic: 'chat', sub: 'Who is on, join them, nicknames, chats', words: 'join steam riot valorant add request nickname note profile discord memory', shot: 'friends', go: ['friends', 'all'], steps: [
    ['.fr-r[data-k]', 'Who is on', 'Friends of the accounts you ticked, with what they are playing.'],
    ['.fr-r[data-k] .btn', 'Join', 'For Roblox, when their settings let you follow them. For Steam the button is on their profile, when the game has an open lobby.'],
    ['.fr-acts', 'A name of your own', 'Nicknames and notes are only seen here, only by you.'],
    ['=Add a friend', 'Add someone', 'By name on Roblox, by friend code or profile link on Steam, by Riot ID on Riot. Who asked you is at the top of the list.'],
    ['[title="Whose friends"]', 'Whose friends', 'Pick which of your accounts the list is made from.'],
    ['.views [data-v=discord]', 'Discord', 'Discord\u2019s own site. It sleeps when you look away and closes after a few minutes to free its memory.']] },
  { id: 'browser', name: 'The Browser', ic: 'globe', sub: 'Tabs, pins, extensions, its look', words: 'web tab bookmark extension theme google', shot: 'browser', go: ['browser'], quiet: true, steps: [
    ['.addr', 'Search or an address', 'Ctrl+L goes here.'], ['.br-side', 'Pins', 'Sites you always want. Right-click a tab to pin it.'], ['.br-marks', 'Bookmarks', 'The star in the address line adds the page you are on.'],
    ['.br-tools', 'Extensions and more', 'Extensions from the Chrome Web Store, downloads, history, and Look, where you change colours, tabs and bars.']],
    more: 'To open every link here, from Discord or anywhere else: Settings, Browser, Open every link here. Windows then shows its own page; press Set default at its top.' },
  { id: 'classes', name: 'Classes: learn Luau', ic: 'cap', sub: 'Lessons, code you can run, an AI teacher', words: 'ui figma elite advanced resources scale 9-slice export learn code luau lua tutorial course lesson variable abstraction class teacher ai playground', shot: 'classes', go: ['classes', 'lesson'], steps: [
    ['.cl-t.on', 'Pick a lesson', 'Four levels: Basics, UI, Advanced and Elite. Nothing is locked, and what you finished gets a mark.'],
    ['.cl-on .ed', 'Change the code', 'Every example can be edited. Try to break it: when it fails, it says why in plain words.'],
    ['=Run', 'Run it', 'Ctrl+Enter does it too. It runs right here, in a safe practice copy of Roblox, without Studio.'],
    ['.views [data-v=play]', 'Playground', 'An empty page for your own code.'],
    ['.views [data-v=teacher]', 'Ask a teacher', 'Fill in what you want to learn and how. It writes the prompt for you, ready for Claude or any other AI.'],
    ['.views [data-v=resources]', 'Resources', 'Code to copy, Figma next to Studio, and the pages worth knowing.']],
    more: 'In the UI classes, Run puts a real screen under the code: click its buttons, and switch between computer, tablet and phone. From Figma to Studio shows a design layer by layer, with the Figma values next to the Studio ones. An answer from the teacher can come back in: copy it, press Paste a lesson, and it shows up in the course under Made for you. Practice code has no real players, so try the finished thing in Studio.' },
  { id: 'lab', name: 'The Lab', ic: 'wand', sub: 'Small tools for making games and playing', words: 'tool particle spring terrain level price datastore lint aim typing bpm teams tween gradient flipbook', shot: 'lab', go: ['lab', 'terrain'], steps: [
    ['.lb-find', 'Find a tool', 'Type a word, or press /. Ctrl+K finds them from anywhere too.'],
    ['.lb-duo .lb-s', 'Change something', 'Drag, type, or let it surprise you.'],
    ['.lb-map', 'See it at once', 'What you change shows straight away.']],
    more: 'Tools for making games give you the Luau for what you see, with a copy button. What you typed is still there next time.' },
  { id: 'claude', name: 'Claude, agents and MCP servers', ic: 'bolt', sub: 'Connect Claude, then hand it tools', words: 'claude code mcp server login agent connect', shot: 'agents', go: ['work', 'agents'], steps: [
    ['=Connect Claude', 'First, connect it', 'It checks that Claude Code is there, installs it if you say so, and opens Claude\u2019s own sign-in.'],
    ['.ag-h', 'A preset', 'What Claude should be good at, and which MCP servers it gets.'],
    ['=Start it', 'Start', 'Claude opens in a terminal with that preset and your task.'],
    ['=Add a server', 'Add an MCP server', 'If it needs a program you do not have, such as Node.js, you are offered to install it.']] },
  { id: 'ai', name: 'Roblox AI and RoTerminal', ic: 'chart', sub: 'Ask the market about games and ideas', words: 'roterminal market idea signup login', shot: 'ai', go: ['work', 'ai'], steps: [
    ['.row.slim', 'Pick a question', 'One game, the market, an idea, the next update and more.'], ['.ai-f, .field', 'Fill it in', 'A game can be a name, a link or an id.'], ['=Ask', 'Ask', 'The answer appears on this page.']],
    more: 'RoTerminal has its own account. When its sign-in opens in the Browser, finish it there and come back; the page notices by itself.' },
  { id: 'install', name: 'Installing tools', ic: 'download', sub: 'Node.js, Git, Rojo and the rest', words: 'winget node python git rojo wizard missing', shot: 'install', go: ['extras', 'install'], steps: [
    ['.xs-acts .btn', 'Pick and install', 'A few steps: choose, wait, done. Windows may ask for your permission.'], ['.tl-r', 'What each one is', 'Whether you have it, and what it is for.']],
    more: 'You are also asked at the moment something is missing, so you do not have to come here first. Everything is installed by winget, Windows\u2019 own installer.' },
  { id: 'widgets', name: 'Making a widget', ic: 'wand', sub: 'Text, pictures, apps and motion on the desktop', words: 'widget creator gif icon font animation desktop', shot: 'creator', go: ['settings', 'widgets'], quiet: true, steps: [
    ['.sc-add', 'Add', 'Text, a picture or GIF from this PC or the web, an app, a shape or a meter. App also brings in everything from your bars.'],
    ['.sc-stage', 'Arrange', 'Drag to move, corners to resize, the dot above to turn. Lines show when things line up; Alt ignores them.'],
    ['.sc-right', 'Change', 'Font, colours, glow, motion, what the pointer does, and what bursts out when you click: an effect or a GIF of your own.'],
    ['.sc-list', 'Layers', 'What is on top comes first. The eye hides one.'], ['=See it on the desktop', 'Look', 'The desktop shows every change at once.']],
    more: 'To drag things on the desktop itself, switch on Move them around in Settings, Widgets. Put my bar\u2019s apps on the desktop makes one loose icon for each app.' },
  { id: 'wallpaper', name: 'Making a wallpaper', ic: 'image', sub: 'Moving scenes, pictures, videos, a clock', words: 'live wallpaper studio background desktop slides video gif planet clock customize', shot: 'wallpaper', go: ['extras', 'desktop', { studio: true }], quiet: true, steps: [
    ['.sc-add', 'Your own', 'A picture or GIF, a video, or several of them as slides.'], ['.wl-looks', 'Or a ready look', 'Click one to wear it. Keep this look puts yours up here too; right-click yours to rename or remove it.'],
    ['.wl-stage', 'Move things', 'Drag the planet or the clock. Turn the wheel over them for their size.'],
    ['.sc-right', 'Change anything', 'What is behind, the moving scene, colours, the planet, words, and how much it costs your PC.'],
    ['=Put it on my desktop', 'Use it', 'It goes behind your desktop icons, and every change shows there at once.']],
    more: 'With more than one screen, pick a screen at the top to give it a look of its own. On the screen you play on it stands still during a game.' },
  { id: 'bars', name: 'NEXUS bars', ic: 'layers', sub: 'Any corner, any screen, or anywhere', words: 'dock position corner free drag monitor', shot: 'bars', go: ['settings', 'bars'], steps: [
    ['.spots', 'Where it sits', 'Click a spot, or drag the bar in the little screen. Anywhere lets you drag it on the desktop too.'], ['=Another bar', 'More than one', 'Each has its own apps and look.'], ['=Add', 'Fill it', 'Apps, games, sites or folders. Click an icon to change it.']] },
  { id: 'console', name: 'Console and discs', ic: 'pad', sub: 'PlayStation discs, memory cards', words: 'ps1 ps2 iso emulator memory card controller gamepad bindings buttons parsec friends online', shot: 'console', go: ['console', 'discs'], steps: [
    ['.dn', 'Your discs', 'Every disc file in the folders you gave.'], ['#hints .hint', 'Play', 'It starts in the emulator for that console.'], ['=Folders and emul', 'Set it up', 'Where your disc files and your emulators are.'], ['=Memory cards', 'Saves', 'What is on your memory cards.']],
    more: 'With friends lets somebody play along through Parsec. Controllers shows every button live and changes what it does in skyvaint, PCSX2 and Dolphin.' },
  { id: 'themes', name: 'Themes and colours', ic: 'palette', sub: 'Pick one, make one, share one', words: 'theme maker colour color code gallery automatic night day font cursor planet scene background', shot: 'themes', go: ['settings', 'look'], steps: [
    ['.gal-f', 'Pick one', 'Pass over a theme to see it on the whole page, click to keep it. The star makes it a favourite.'], ['.gal-top .field', 'Search', 'By name, or by colour: type blue, pink or green.'], ['=Theme maker', 'Make your own', 'From one colour, from a picture, or each colour by hand. Copy its code to give it to somebody.'], ['=Scene', 'The rest of the look', 'Scene, Planet, Text and shape, and Mouse each have a page of their own.']],
    more: 'Under the themes, By itself gives you one theme for the day and one for the night, or another one every hour, day or start.' },
  { id: 'quick', name: 'Quick panel and modes', ic: 'side', sub: 'Everything you change often, at the side', words: 'ctrl j mode focus gaming night ambience rain sound notes dim warm slider', shot: 'quick', go: ['settings', 'modes'], steps: [
    ['[data-op=quick]', 'Open it', 'Ctrl + J anywhere, or the button at the top of the window.'], ['.mode', 'Modes', 'One press changes theme, scene, sounds and movement together. Press the same mode again and everything is back as it was.'], ['=Keep it', 'Your own mode', 'Keeps how everything is right now under a name.'], ['=Ambience', 'Ambience', 'Mix rain, fire, sea and more. It stops while you play.']] },
  { id: 'time', name: 'Timers and alarms', ic: 'clock', sub: 'They ring while you play, too', words: 'timer alarm stopwatch world clock countdown', shot: 'time', go: ['extras', 'time'], steps: [
    ['.tm-q', 'A timer', 'Click a length and it runs. New timer takes any length, such as 1h 20m.'], ['=New alarm', 'An alarm', 'Once, or on the days you choose.'], ['.tm-s', 'A stopwatch', 'With laps. It goes on while you are on another page.'], ['.tm-z', 'Other cities', 'What time it is where your friends or clients are.']],
    more: 'The finder understands it as well: press Ctrl + K and type timer 10 or alarm 18:30.' },
  { id: 'stream', name: 'Streamer mode', ic: 'eyeoff', sub: 'Hides names, amounts and friends', words: 'obs twitch youtube blur privacy hide names money', shot: 'stream', go: ['settings', 'stream'], steps: [
    ['=Hide what is private', 'Switch it on', 'Or press Ctrl + Shift + S anywhere.'], ['=By itself while I stream', 'By itself', 'It goes on when OBS or another streaming program opens, and off when it closes.'], ['=Amounts', 'What it hides', 'Choose between accounts, amounts and friends.']],
    more: 'It blurs what skyvaint utility shows. Pages in the Browser, and other programs, are not covered.' },
  { id: 'fix', name: 'When something is wrong', ic: 'shield', sub: 'Go back a version, repair, backups', words: 'repair backup restore broken version', shot: 'fix', go: ['extras', 'fix'], steps: [
    ['=Look for versions', 'A newer version', 'Looks on GitHub and tells you what changed.'], ['.row', 'Go back', 'The versions you had before are kept, and one press returns to them.']],
    more: 'Further down are repairs for each part, safe graphics, and your backups. Nothing there removes your games, accounts or settings without asking.' },
];
export const KEYS = [['Ctrl + K', 'Find anything'], ['Enter', 'Open or choose'], ['Escape', 'Back; on the main menu, hide to the tray'], ['M', 'Menu: rest, tray, start again, quit'], ['Q and E', 'The view before and after'], ['/', 'Search on this page'], ['F1', 'This help'], ['Ctrl + J', 'The quick panel'], ['Ctrl + Shift + T', 'Another theme'], ['Ctrl + Shift + B', 'The next scene'], ['Ctrl + Shift + S', 'Streamer mode'], ['Ctrl + Shift + A', 'Ambience on or off'], ['Ctrl + Shift + M', 'Mute skyvaint utility'], ['Ctrl + Shift + G', 'Pick a game for me'], ['Ctrl + Shift + L', 'Play the last game again'], ['Ctrl + Shift + D', 'New timer'], ['Ctrl + Shift + R', 'Rest'], ['Ctrl + ,', 'Settings'], ['Ctrl + Z, Ctrl + D, Delete', 'In the widget creator: undo, copy, remove']];
const seen = (n) => { const r = n.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
export function spot(where) {
  if (where[0] !== '=') return [...document.querySelectorAll(where)].find(seen) || null; const t = where.slice(1).toLowerCase();
  return [...document.querySelectorAll('button, label, [role=tab], [role=radio], .row')].filter((n) => seen(n) && (n.innerText || n.title || '').trim().toLowerCase().includes(t)).sort((a, b) => a.innerText.length - b.innerText.length)[0] || null;
}
