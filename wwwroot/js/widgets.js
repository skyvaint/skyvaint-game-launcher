// Desktop widgets: clocks, music, performance, network, calendar, your own text, pictures, app grids, desktop icons,
// cards and Rainmeter skins, drawn straight onto the desktop by the shell (WidgetForm.cs). This is their settings
// (Settings → WIDGETS). Everything about how one looks is yours: font, weight, letter case, every colour, the
// background, corners and border, and 3D (tilt, tilt towards the mouse, depth, bevel, shadow, reflection, turn).
// App grids are edited icon by icon (name, picture, size, tile colour, name colour, sound).
// Unlock the widgets to drag them anywhere; drag a corner (or Ctrl + mouse wheel) to resize.
(() => {
  const A = SV.app, { host, audio } = SV;
  const { el, esc, toast, R, heading } = A;
  const W = () => A.cfg.widgets || (A.cfg.widgets = { items: [], locked: true });
  const newId = () => Math.random().toString(36).slice(2, 9);
  const KINDS = {
    clock: 'Clock', music: 'Music player', perf: 'Performance', net: 'Network', calendar: 'Calendar', text: 'My text', picture: 'Picture',
    apps: 'App grid', icon: 'Desktop icon', date: 'Date', note: 'Note', countdown: 'Countdown', rainmeter: 'Rainmeter skin', custom: 'My widget',
  };
  // Everything that is "the look" (copied by COPY THIS LOOK TO ALL, replaced by a preset).
  const LOOK = ['style', 'bgColor', 'bgColor2', 'bgAngle', 'bgImage', 'bgAlpha', 'radius', 'border', 'borderColor', 'font', 'weight', 'textCase', 'textSize', 'textColor', 'subColor', 'accentColor',
    'textShadow', 'align', 'numFont', 'labelFont', 'labelStyle', 'marker', 'markerColor', 'texture', 'textureStrength', 'shadow', 'shadowColor', 'shadowX', 'shadowY', 'depth', 'depthAngle', 'depthColor', 'bevel', 'tiltX', 'tiltY', 'hoverTilt', 'glare', 'rotate', 'reflect', 'opacity'];
  const FONTS = [['', 'Segoe UI Variable'], ['Segoe UI', 'Segoe UI'], ['Bahnschrift', 'Bahnschrift'], ['Arial', 'Arial'], ['Verdana', 'Verdana'], ['Trebuchet MS', 'Trebuchet'], ['Century Gothic', 'Century Gothic'],
    ['Franklin Gothic Medium', 'Franklin Gothic'], ['Corbel', 'Corbel'], ['Candara', 'Candara'], ['Georgia', 'Georgia'], ['Palatino Linotype', 'Palatino'], ['Cambria', 'Cambria'], ['Consolas', 'Consolas'],
    ['Cascadia Code', 'Cascadia Code'], ['Lucida Console', 'Lucida Console'], ['Impact', 'Impact'], ['Segoe Script', 'Segoe Script'], ['Ink Free', 'Ink Free']];
  // Starting points. STUDIO is the launcher's own look: flat panel, hairline edge, an accent tick, [ BRACKETED ] labels.
  const PRESETS = {
    studio: ['Studio', { style: 'studio', radius: 4 }],
    hud: ['HUD', { style: 'studio', radius: 0, marker: 'corners', texture: 'grid', bgAlpha: 0.8 }],
    clean: ['Clean', { style: 'none', textShadow: true, weight: 'light', labelStyle: 'caps', numFont: 'Bahnschrift' }],
    glass: ['Glass', { style: 'glass', radius: 18, shadow: 16, shadowY: 8, weight: 'light' }],
    solid: ['Solid card', { style: 'custom', bgColor: '#1c1b1f', bgAlpha: 1, radius: 12, shadow: 10, shadowY: 4, marker: 'side' }],
    outline: ['Outline', { style: 'none', border: 1.5, radius: 2, weight: 'regular', labelStyle: 'caps' }],
    neon: ['Neon', { style: 'custom', bgColor: '#07070c', bgAlpha: 0.88, border: 2, borderColor: '#00e5ff', shadow: 22, shadowColor: '#00e5ff', shadowX: 0, shadowY: 0, textColor: '#c9fbff', accentColor: '#00e5ff', font: 'Bahnschrift', numFont: 'Bahnschrift', labelStyle: 'caps', radius: 12 }],
    lcd: ['Retro LCD', { style: 'custom', bgColor: '#0b1a0f', bgAlpha: 0.95, textColor: '#7dff9a', subColor: '#3f9a55', accentColor: '#7dff9a', font: 'Consolas', numFont: 'Consolas', labelStyle: 'caps', texture: 'lines', weight: 'regular', radius: 3, border: 1, borderColor: '#2e6b3a' }],
    paper: ['Paper', { style: 'custom', bgColor: '#f4efe6', bgAlpha: 0.97, textColor: '#1f1b16', subColor: '#6b6157', accentColor: '#c2410c', radius: 2, shadow: 14, shadowY: 6, font: 'Georgia', numFont: 'Georgia', labelStyle: 'caps', texture: 'grain', textShadow: false }],
    block: ['3D block', { style: 'gradient', bgAngle: 90, depth: 12, depthAngle: 60, bevel: true, radius: 14, shadow: 16, shadowY: 10 }],
    float: ['Floating 3D', { style: 'glass', tiltX: 10, tiltY: -16, shadow: 26, shadowY: 16, glare: true, radius: 18 }],
    lean: ['Leans to the mouse', { hoverTilt: 14, glare: true, shadow: 14, shadowY: 8 }],
  };
  let editing = null, again = null, rm = null;
  const rmVars = {};

  host.on('widgetEdit', (m) => {
    const w = W().items.find((x) => x.id === m.id);
    if (m.op === 'moved' && w) { w.x = m.x; w.y = m.y; }
    else if (m.op === 'scaled' && w && m.scale) w.scale = +m.scale;
    else if (m.op === 'duplicate' && w) duplicate(w);
    else if (m.op === 'remove') W().items = W().items.filter((x) => x.id !== m.id);
    else if (m.op === 'lock') { W().locked = !W().locked; toast(W().locked ? 'Widgets locked' : 'Widgets unlocked: drag them anywhere, drag a corner to resize'); }
    A.changed();
    again && again();
  });
  host.on('openWidgets', (m) => { if (m.id) editing = m.id; while (A.stack.length) A.pop(); setTimeout(() => A.openSettings('widgets'), 250); });
  host.on('rmList', (m) => { rm = m; });
  host.on('rmVars', (m) => { rmVars[m.path] = m; again && again(); });
  host.on('rmImported', (m) => { if (m.skins && m.skins.length) setTimeout(() => pickSkin(again, m.skins[0]), 200); });

  function place(w) {
    const n = W().items.length;
    w.x = Math.round(screen.availWidth - 440 - (n % 3) * 30);
    w.y = 60 + (n % 6) * 150;
  }

  function add(kind, after, extra) {
    const w = { id: newId(), kind, enabled: true, visibility: kind === 'icon' ? 'always' : 'desktop', style: kind === 'icon' ? 'none' : 'studio', scale: 1, opacity: kind === 'icon' ? 1 : 0.95,
      clock24: A.cfg.behavior.clock24 !== false, apps: [], radius: kind === 'icon' ? 16 : 4, iconSize: 64, showName: true, hover: 'glow', ...(extra || {}) };
    place(w);
    W().items.push(w);
    editing = w.id;
    const done = () => { A.changed(); audio.play('pick'); toast(`${KINDS[kind]} added to your desktop`); after && after(); };
    if (kind === 'icon' && !w.apps.length) { W().locked = false; A.changed(); return addApp(w, () => { toast('Drag it to any screen, then lock the widgets.'); after && after(); }); }
    if (kind === 'note' && !w.text) return A.ask({ tag: 'DESKTOP NOTE', title: 'NOTE', label: 'Text', placeholder: 'Ranked tonight', button: 'ADD', done: (v) => { w.text = v.trim(); done(); } });
    if (kind === 'countdown' && !w.date) return A.ask({ tag: 'COUNTDOWN', title: 'WHAT IS IT?', label: 'Name', placeholder: 'Summer trip', button: 'NEXT', done: (l) => { w.label = l.trim(); setTimeout(() => A.ask({ tag: 'COUNTDOWN', title: 'WHEN', label: 'Date (YYYY-MM-DD)', placeholder: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), button: 'ADD', done: (d) => { w.date = d.trim(); done(); } }), 80); } });
    if (kind === 'text' && !w.template) return A.ask({ tag: 'MY TEXT', title: 'WHAT IT SAYS', label: 'Text', desc: '{time} {date} {day} {cpu} {ram} {song} {artist} {down} {up} {uptime} {battery} · \\n starts a new line', value: 'Good evening\\n{day}, {time}', button: 'ADD', done: (v) => { w.template = v; done(); } });
    if (kind === 'picture' && !w.image) return A.pick('image').then((f) => { if (f.url) { w.image = f.url; done(); } else { W().items = W().items.filter((x) => x !== w); A.changed(); after && after(); } });
    done();
  }

  function duplicate(w) {
    const c = JSON.parse(JSON.stringify(w));
    c.id = newId();
    c.x = (w.x || 0) + 30; c.y = (w.y || 0) + 30;
    W().items.push(c);
    editing = c.id;
    A.changed();
    toast('Duplicated');
  }

  function addApp(w, after) {
    A.openMenu('ADD TO THE GRID', [
      { label: 'A PROGRAM', sub: 'Any .exe or shortcut', run: () => A.pick('exe').then((f) => { if (f.path) { w.apps.push({ name: f.title || f.name, target: f.path, icon: f.icon || '' }); A.changed(); after(); } }) },
      { label: 'A GAME', sub: 'One of your launcher games', run: () => A.openMenu('GAMES', A.cfg.games.map((g) => ({ label: g.name, run: () => { w.apps.push({ kind: 'game', gameId: g.id, name: g.name, icon: A.artSrc(g, 'icon') || A.artSrc(g, 'cover') }); A.changed(); after(); } }))) },
      { label: 'A ROBLOX GAME', sub: 'By name, or a game link', run: () => SV.roblox.askGameLink((it) => { w.apps.push(it); A.changed(); after(); }) },
      { label: 'A WEBSITE', run: () => A.ask({ tag: 'WIDGET', title: 'WEBSITE', label: 'Address', placeholder: 'https://…', done: (v) => { let u = v.trim(); if (!/^[a-z]+:\/\//i.test(u)) u = 'https://' + u; let h = ''; try { h = new URL(u).hostname; } catch { return; } w.apps.push({ name: h.replace(/^www\./, ''), target: u, icon: `https://www.google.com/s2/favicons?domain=${h}&sz=128` }); A.changed(); after(); } }) },
      { label: 'A FOLDER', sub: 'Opens it in File Explorer', run: () => A.pick('folder').then((f) => { if (f.path) { w.apps.push({ name: f.name || f.path.split('\\').pop(), target: f.path, icon: '' }); A.changed(); after(); } }) },
      { label: 'EVERYTHING ON MY MAIN NEXUS BAR', run: () => { for (const it of A.cfg.nexus.items || []) if (it.kind !== 'home') w.apps.push({ ...it }); A.changed(); after(); } },
    ]);
  }

  // ------------------------------------------------------------------ one app of a grid

  function appEditor(w, a, done) {
    const root = el(`<div class="overlay"><div class="sheet narrow"><div class="sheet-head"><div><div class="tag">[ APP IN THE GRID ]</div><h2></h2></div></div><div class="sheet-body"></div>
      <div class="hints">${A.hints([['confirm', 'Change'], ['adjust', 'Adjust'], ['back', 'Done']])}</div></div></div>`);
    const body = root.querySelector('.sheet-body'), p = A.panel(body);
    const head = () => { root.querySelector('h2').textContent = (a.name || 'APP').toUpperCase(); };
    const col = (k, d) => ({ get: () => a[k] || d, set: (v) => { a[k] = v; } });
    const build = (at = 0) => {
      head();
      const list = w.apps, i = list.indexOf(a);
      body.replaceChildren(
        R.text('Name', 'What shows under it.', { get: () => a.name || '', set: (v) => { a.name = v; head(); } }, 'Name'),
        R.button('Picture', a.icon ? 'Your picture' : 'Automatic', 'CHANGE', () => A.pick('image').then((f) => { if (f.url) { a.icon = f.url; A.changed(); build(p.idx); } })),
        R.slider('Size', 'Only this icon.', { get: () => a.size || 1, set: (v) => { a.size = v; } }, 0.5, 2.5, 0.05, (v) => Math.round(v * 100) + '%'),
        R.color('Tile colour', 'Behind this icon (when the grid has tiles).', col('tile', '#2a2626')),
        R.color('Name colour', '', col('labelColor', '#f4f1ee')),
        R.toggle('Round the picture', 'Off keeps its own shape.', { get: () => a.clip !== false, set: (v) => { a.clip = v; } }),
        R.text('Opens', 'A program, file, folder or link.', { get: () => a.target || '', set: (v) => { a.target = v; } }, a.kind === 'game' ? 'A launcher game' : 'C:\\… or https://…'),
        R.text('With these arguments', 'Optional, for programs.', { get: () => a.args || '', set: (v) => { a.args = v; } }, ''),
        R.button('Sound when clicked', a.sound ? 'Your own sound' : 'None', a.sound ? 'CHANGE' : 'PICK', () => A.pick('audio').then((f) => { if (f.url) { a.sound = f.url; A.changed(); build(p.idx); } })),
        R.buttons('Order', `${i + 1} of ${list.length}`, [
          ['◀ EARLIER', () => { if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; A.changed(); build(p.idx); } }, 'ghost'],
          ['LATER ▶', () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; A.changed(); build(p.idx); } }, 'ghost'],
        ]),
        R.buttons('Reset', 'Back to the grid\'s own look.', [['COLOURS', () => { delete a.tile; delete a.labelColor; A.changed(); build(p.idx); }], ['SIZE', () => { delete a.size; A.changed(); build(p.idx); }], ['NO SOUND', () => { delete a.sound; A.changed(); build(p.idx); }]]),
        R.button('Remove it from the grid', '', 'REMOVE', () => { list.splice(list.indexOf(a), 1); A.changed(); A.pop(); }, true),
      );
      p.focus(at);
    };
    build();
    root.addEventListener('mousedown', (e) => { if (e.target === root) A.pop(); });
    A.push({ el: root, action: p.action, onClose: () => { A.changed(); done && done(); } });
  }

  // ------------------------------------------------------------------ Rainmeter skins

  function skinList() {
    const list = [];
    for (const s of (rm && rm.skins) || []) for (const f of s.files) list.push({ path: s.dir + '\\' + f, name: s.config + (s.files.length > 1 ? ' · ' + f.replace(/\.ini$/i, '') : ''), own: s.own, config: s.config });
    return list;
  }

  function pickSkin(after, onlyRoot) {
    if (!rm) { host.send('rmList'); toast('Looking for skins…'); setTimeout(() => pickSkin(after, onlyRoot), 700); return; }
    const all = skinList().filter((s) => !onlyRoot || s.config.split('\\')[0].toLowerCase() === onlyRoot.toLowerCase());
    const use = (s) => { add('rainmeter', after, { skin: s.path, skinName: s.name, style: 'none', opacity: 1 }); host.send('rmVars', { path: s.path }); };
    A.openMenu('RAINMETER SKIN', [
      ...all.map((s) => ({ label: s.name, sub: s.own ? 'In the launcher' : 'From Rainmeter', run: () => use(s) })),
      { label: 'IMPORT A .RMSKIN', sub: 'Into the launcher: no Rainmeter needed', run: () => A.pick('rmskin').then((f) => f && f.path && host.send('rmImport', { path: f.path })) },
      { label: 'A SKIN FILE (.INI)', sub: 'Anywhere on this PC', run: () => A.pick('rmini').then((f) => { if (f && f.path) use({ path: f.path, name: f.name.replace(/\.ini$/i, '') }); }) },
      { label: 'FIND SKINS', sub: 'EXPLORE → Rainmeter', run: () => { while (A.stack.length) A.pop(); SV.explore && SV.explore.open('rainmeter'); } },
    ], all.length ? '' : 'No skins found yet. Import a .rmskin or pick a skin file.');
  }

  const isColor = (v) => /^\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*\d{1,3})?\s*$/.test(v) || /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i.test(String(v).trim());
  const h2 = (n) => Math.max(0, Math.min(255, +n || 0)).toString(16).padStart(2, '0');
  function toHex(v) {
    v = String(v).trim();
    if (v.includes(',')) { const p = v.split(','); return '#' + h2(p[0]) + h2(p[1]) + h2(p[2]); }
    return '#' + v.replace('#', '').slice(0, 6).toLowerCase();
  }
  function fromHex(hex, was) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    was = String(was).trim();
    if (was.includes(',')) { const p = was.split(','); return `${r},${g},${b}${p.length > 3 ? ',' + p[3].trim() : ''}`; }
    const alpha = was.replace('#', '').length === 8 ? was.replace('#', '').slice(6) : '';
    return (was.startsWith('#') ? '#' : '') + hex.slice(1).toUpperCase() + alpha.toUpperCase();
  }

  function skinRows(w, rerender) {
    const info = rmVars[w.skin];
    if (!info) host.send('rmVars', { path: w.skin });
    const vars = (info && info.vars) || [];
    w.rmVars = w.rmVars || {};
    const meta = (info && info.meta) || {};
    const rows = [
      heading('RAINMETER SKIN'),
      R.button(w.skinName || 'Skin', [meta.Author ? 'By ' + meta.Author : '', meta.Version ? 'v' + meta.Version : '', w.skin].filter(Boolean).join(' · '), 'CHANGE', () => pickSkin(rerender)),
      ...(meta.Information ? [el(`<div class="row-note">${esc(meta.Information)}</div>`)] : []),
      R.buttons('The skin', 'Its own files. Changes show after REFRESH.', [
        ['EDIT .INI', () => host.send('rmEdit', { path: w.skin })],
        ['OPEN FOLDER', () => host.send('rmFolder', { path: w.skin })],
        ['REFRESH', () => { delete rmVars[w.skin]; w.rev = (w.rev || 0) + 1; A.changed(); rerender(); }],
      ]),
    ];
    if (info && info.unsupported && info.unsupported.length)
      rows.push(el(`<div class="row-note">Parts this skin uses that the launcher doesn't run (they stay blank): ${esc(info.unsupported.join(', '))}. Everything else works, and with Rainmeter installed you can also turn the skin on in Rainmeter itself.</div>`));
    if (info && info.error) rows.push(el(`<div class="row-note">Couldn't read the skin: ${esc(info.error)}</div>`));
    if (vars.length) {
      rows.push(heading('SKIN SETTINGS'), el('<div class="row-note">The skin\'s own [Variables]: colours, sizes, names, cities, links… Yours win over the skin\'s.</div>'));
      for (const v of vars) {
        const cur = () => (w.rmVars[v.name] != null ? w.rmVars[v.name] : v.value);
        const set = (x) => { if (x === v.value) delete w.rmVars[v.name]; else w.rmVars[v.name] = x; };
        if (isColor(v.value) && !/#/.test(v.value.replace(/^#/, ''))) rows.push(R.color(v.name, v.file && !/\.ini$/i.test(v.file) ? 'From ' + v.file : '', { get: () => toHex(cur()), set: (hex) => set(fromHex(hex, cur())) }));
        else rows.push(R.text(v.name, v.file && !/\.ini$/i.test(v.file) ? 'From ' + v.file : '', { get: () => String(cur()), set }, v.value));
      }
      rows.push(R.button('Skin settings back to the skin\'s', '', 'RESET', () => { w.rmVars = {}; A.changed(); rerender(); }));
    }
    return rows;
  }

  // ------------------------------------------------------------------ the settings page

  function shareCode(items) { return 'SVW1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ items })))); }
  function readCode(code) {
    try {
      const j = JSON.parse(decodeURIComponent(escape(atob(code.trim().replace(/^SVW1:/, '')))));
      return Array.isArray(j.items) ? j.items.filter((x) => x && KINDS[x.kind]) : null;
    } catch { return null; }
  }

  function rows(rerender) {
    again = rerender;
    if (!rm) host.send('rmList');
    const items = W().items, w = items.find((x) => x.id === editing) || items[0];
    if (w) editing = w.id;
    return [
      heading('ON YOUR DESKTOP'),
      el('<div class="row-note">Widgets sit on your desktop like Rainmeter skins. Unlock them to drag them anywhere and drag a corner to resize (Ctrl + mouse wheel works too). Right-click one for its menu.</div>'),
      R.toggle('Locked', 'Unlock to move and resize them with the mouse.', A.at('widgets.locked')),
      R.slider('Snap to a grid', 'While dragging. Off moves freely.', { get: () => W().snap || 0, set: (v) => { W().snap = v; } }, 0, 80, 4, (v) => (v ? v + ' px' : 'OFF')),
      R.buttons('Add a widget', '', [['CLOCK', () => add('clock', rerender)], ['MUSIC', () => add('music', rerender)], ['PERFORMANCE', () => add('perf', rerender)], ['NETWORK', () => add('net', rerender)], ['CALENDAR', () => add('calendar', rerender)]]),
      R.buttons('Add icons and cards', 'Your apps as a grid or one icon, your own text, a picture, the date, a note or a countdown.', [['APP GRID', () => add('apps', rerender)], ['ICON', () => add('icon', rerender)], ['TEXT', () => add('text', rerender)], ['PICTURE', () => add('picture', rerender)], ['DATE', () => add('date', rerender)], ['NOTE', () => add('note', rerender)], ['COUNTDOWN', () => add('countdown', rerender)]]),
      R.buttons('Add a Rainmeter skin', 'The launcher runs it itself: no Rainmeter needed, and it gets the same size, colours and 3D as the others.', [
        ['ADD SKIN', () => pickSkin(rerender)],
        ['IMPORT .RMSKIN', () => A.pick('rmskin').then((f) => f && f.path && host.send('rmImport', { path: f.path }))],
        ['MY SKINS FOLDER', () => host.send('rmFolder')],
      ]),
      R.buttons('Share your layout', 'A code with all your widgets and their looks, to keep or send.', [
        ['COPY CODE', () => { try { navigator.clipboard.writeText(shareCode(items)); toast('Layout code copied'); } catch { toast('Couldn\'t copy', 'bad'); } }],
        ['PASTE A CODE', () => A.ask({ tag: 'WIDGETS', title: 'PASTE A LAYOUT CODE', label: 'Code', placeholder: 'SVW1:…', button: 'ADD THEM', done: (v) => { const list = readCode(v); if (!list) return toast('That isn\'t a widget code', 'bad'); for (const x of list) W().items.push({ ...x, id: newId() }); A.changed(); toast(list.length + ' widgets added'); rerender(); } })],
      ]),
      ...items.map((x) => {
        const name = x.kind === 'rainmeter' ? (x.skinName || 'Rainmeter skin') : KINDS[x.kind] || x.kind;
        const r = R.buttons(name + (x.id === editing ? '   ◀ EDITING' : ''), `${x.enabled === false ? 'OFF' : 'ON'} · ${x.visibility === 'desktop' ? 'DESKTOP ONLY' : x.visibility === 'notfull' ? 'NOT OVER GAMES' : 'ALWAYS'}${x.kind === 'apps' ? ' · ' + x.apps.length + ' APPS' : ''} · ${Math.round((x.scale || 1) * 100)}%`, [
          ['EDIT', () => { editing = x.id; rerender(); }],
          ['DUPLICATE', () => { duplicate(x); rerender(); }, 'ghost'],
          ['REMOVE', () => { W().items = W().items.filter((y) => y !== x); A.changed(); rerender(); }, 'danger'],
        ]);
        if (x.id === editing) r.classList.add('editing');
        return r;
      }),
      ...(w ? editor(w, rerender) : []),
    ];
  }

  function editor(w, rerender) {
    const P = (k) => A.prop(w, k);
    const num = (k, d) => ({ get: () => (w[k] == null ? d : w[k]), set: (v) => { w[k] = v; } });
    const flag = (k, d) => ({ get: () => (w[k] == null ? d : !!w[k]), set: (v) => { w[k] = v; } });
    const col = (k, d) => ({ get: () => w[k] || d, set: (v) => { w[k] = v; } });
    const pick = (k, d) => ({ get: () => (w[k] == null ? d : w[k]), set: (v) => { w[k] = v; } });
    const reset = (keys) => () => { for (const k of keys) delete w[k]; A.changed(); rerender(); };
    const accent = A.cfg.theme.accent || '#e2231a';
    const name = w.kind === 'rainmeter' ? (w.skinName || 'Rainmeter skin') : KINDS[w.kind] || w.kind;
    const out = [heading('EDITING · ' + name.toUpperCase())];

    // ---- what it shows
    switch (w.kind) {
      case 'clock':
        out.push(
          R.choice('Layout', '', pick('layout', ''), [['', 'Digital'], ['stacked', 'Stacked hours and minutes'], ['minimal', 'Time only'], ['analog', 'Analog']]),
          R.toggle('24-hour', '', P('clock24')),
          R.toggle('Seconds', '', flag('seconds', false)),
          R.toggle('Date', '', flag('showDate', true)),
          R.text('Date format', 'dddd = Monday, ddd = Mon, d = 7, MMMM = December, MMM = Dec, yyyy = 2026.', P('dateFormat'), 'dddd, d MMMM'),
          R.text('Time format', 'Empty is automatic. HH:mm, h:mm tt, HH:mm:ss…', P('timeFormat'), 'Automatic'),
        );
        break;
      case 'music': out.push(R.choice('Layout', '', pick('layout', ''), [['', 'Cover, song and controls'], ['compact', 'One line'], ['cover', 'Big cover']])); break;
      case 'perf': {
        const parts = () => (w.parts = w.parts || ['cpu', 'ram', 'drives']);
        const part = (k) => ({ get: () => parts().includes(k), set: (v) => { const p = parts().filter((x) => x !== k); if (v) p.push(k); const order = ['cpu', 'ram', 'net', 'drives', 'uptime']; w.parts = order.filter((x) => p.includes(x)); } });
        out.push(
          R.choice('Layout', '', pick('layout', ''), [['', 'Graphs'], ['bars', 'Bars'], ['rings', 'Rings'], ['text', 'Text only']]),
          R.toggle('CPU', '', part('cpu')), R.toggle('Memory', '', part('ram')), R.toggle('Network', 'Download and upload speed.', part('net')), R.toggle('Drives', '', part('drives')), R.toggle('Time since start', '', part('uptime')),
        );
        break;
      }
      case 'calendar': out.push(R.choice('Week starts on', '', pick('weekStart', 'mon'), [['mon', 'Monday'], ['sun', 'Sunday']])); break;
      case 'text': out.push(R.text('Text', '{time} {date} {day} {month} {cpu} {ram} {song} {artist} {down} {up} {uptime} {battery} {user} · \\n starts a new line', P('template'), 'Good evening\\n{time}'), R.text('Date format', 'For {date}.', P('dateFormat'), 'd MMMM yyyy'), R.toggle('24-hour', 'For {time}.', P('clock24'))); break;
      case 'picture': out.push(R.button('Picture', w.image ? 'Yours' : 'None yet', 'CHANGE', () => A.pick('image').then((f) => { if (f.url) { w.image = f.url; A.changed(); rerender(); } })), R.choice('Fit', '', pick('fit', 'cover'), [['cover', 'Fill the frame'], ['contain', 'Show all of it']])); break;
      case 'date': out.push(R.text('Format', 'dddd d = Monday 7', P('dateFormat'), 'dddd d')); break;
      case 'note': out.push(R.text('Text', '', P('text'), 'Your note'), R.text('Small line', '', P('label'), 'Note')); break;
      case 'countdown': out.push(R.text('Name', '', P('label'), 'Summer trip'), R.text('Date', 'YYYY-MM-DD', P('date'), '2026-12-25')); break;
      case 'icon': {
        const a = w.apps[0];
        out.push(
          R.button('What it opens', a ? a.name : 'Nothing yet', a ? 'EDIT' : 'PICK', () => (a ? appEditor(w, a, rerender) : addApp(w, rerender))),
          R.button('Something else', '', 'CHANGE', () => { w.apps = []; addApp(w, rerender); }),
          R.slider('Icon size', '', P('iconSize'), 24, 256, 2, (v) => v + ' px'),
          R.toggle('Name under it', '', P('showName')),
          R.choice('Mouse over it', '', P('hover'), [['glow', 'Glows'], ['lift', 'Lifts'], ['grow', 'Grows'], ['tilt', 'Leans in 3D'], ['none', 'Nothing']]),
          R.choice('Depth', '', pick('appDepth', 'flat'), [['flat', 'Flat'], ['shadow', 'Soft shadow'], ['extrude', '3D block'], ['reflect', 'Reflection']]),
          R.choice('Tile behind it', '', pick('tileShape', 'none'), [['none', 'None'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['square', 'Square']]),
          R.color('Tile colour', '', col('tileColor', '#2a2626')),
        );
        break;
      }
      case 'apps':
        out.push(
          heading('APPS'),
          R.button('Add to the grid', `${w.apps.length} apps.`, 'ADD', () => addApp(w, rerender)),
          ...w.apps.map((a, i) => R.buttons(a.name || 'App', [a.kind === 'game' ? 'GAME' : a.target || '', a.size && a.size !== 1 ? Math.round(a.size * 100) + '%' : '', a.tile ? 'OWN TILE' : ''].filter(Boolean).join(' · '), [
            ['EDIT', () => appEditor(w, a, rerender)],
            ['◀', () => { if (i > 0) { [w.apps[i - 1], w.apps[i]] = [w.apps[i], w.apps[i - 1]]; A.changed(); rerender(); } }, 'ghost'],
            ['▶', () => { if (i < w.apps.length - 1) { [w.apps[i + 1], w.apps[i]] = [w.apps[i], w.apps[i + 1]]; A.changed(); rerender(); } }, 'ghost'],
            ['REMOVE', () => { w.apps.splice(i, 1); A.changed(); rerender(); }, 'danger'],
          ])),
          heading('THE GRID'),
          R.slider('Columns', '', num('cols', 6), 1, 16, 1, (v) => String(v)),
          R.slider('Icon size', 'Every icon. Each one can also have its own (EDIT).', num('gridIcon', 44), 16, 200, 2, (v) => v + ' px'),
          R.slider('Spacing', 'Space between the icons.', num('gap', 0), 0, 120, 2, (v) => v + ' px'),
          R.toggle('Names under the icons', '', P('showName')),
          R.color('Name colour', 'Every name. Each app can have its own.', col('labelColor', '#f4f1ee')),
          R.choice('Tiles behind the icons', '', pick('tileShape', 'none'), [['none', 'None'], ['rounded', 'Rounded'], ['circle', 'Circles'], ['square', 'Squares']]),
          R.color('Tile colour', 'Every tile. Each app can have its own.', col('tileColor', '#2a2626')),
          R.slider('Space around the icon on its tile', '', num('tilePad', 8), 0, 60, 1, (v) => v + ' px'),
          R.choice('Mouse over an icon', '', pick('appHover', 'grow'), [['grow', 'Gets bigger'], ['lift', 'Lifts'], ['glow', 'Glows'], ['tilt', 'Leans in 3D'], ['none', 'Nothing']]),
          R.choice('Depth of the icons', '3D for every icon.', pick('appDepth', 'flat'), [['flat', 'Flat'], ['shadow', 'Soft shadow'], ['extrude', '3D block'], ['reflect', 'Reflection']]),
          R.buttons('Grid colours', '', [['RESET', reset(['labelColor', 'tileColor'])]]),
        );
        break;
      case 'rainmeter': out.push(...skinRows(w, rerender)); break;
    }

    // ---- the look
    out.push(
      heading('LOOK'),
      R.buttons('Quick looks', 'A starting point: change anything after.', Object.entries(PRESETS).slice(0, 6).map(([k, [label, look]]) => [label.toUpperCase(), () => applyPreset(w, k, look, rerender)])),
      R.buttons('', '', Object.entries(PRESETS).slice(6).map(([k, [label, look]]) => [label.toUpperCase(), () => applyPreset(w, k, look, rerender)])),
      R.choice('Background', '', P('style'), [['studio', 'Studio: flat, with a hairline edge'], ['glass', 'Dark glass'], ['custom', 'My colour'], ['gradient', 'Gradient'], ['accent', 'Accent colour'], ['image', 'A picture'], ['none', 'None: just the content']], () => rerender()),
      ...(['custom', 'gradient', 'glass', 'studio'].includes(w.style || 'studio') ? [R.color(w.style === 'gradient' ? 'First colour' : 'Background colour', '', col('bgColor', w.style === 'custom' || w.style === 'gradient' ? '#1c1b1f' : '#111012'))] : []),
      ...(w.style === 'gradient' ? [R.color('Second colour', '', col('bgColor2', '#0c0b0d')), R.slider('Gradient direction', '', num('bgAngle', 90), 0, 360, 5, (v) => v + '°')] : []),
      ...(w.style === 'image' ? [R.button('Background picture', w.bgImage ? 'Yours' : 'None yet', 'CHANGE', () => A.pick('image').then((f) => { if (f.url) { w.bgImage = f.url; A.changed(); rerender(); } }))] : []),
      ...(w.style !== 'none' ? [R.slider('How solid', 'How much shows through the background.', num('bgAlpha', -1), -1, 1, 0.05, (v) => (v < 0 ? 'AUTO' : Math.round(v * 100) + '%'))] : []),
      R.slider('Corners', 'How round.', P('radius'), 0, 120, 1, (v) => (v ? v + ' px' : 'square')),
      R.slider('Border', '', num('border', 0), 0, 12, 0.5, (v) => (v ? v + ' px' : 'OFF')),
      R.color('Border colour', '', col('borderColor', accent)),
      R.slider('See-through', 'The whole widget.', P('opacity'), 0.1, 1, 0.05, (v) => Math.round(v * 100) + '%'),

      heading('TEXT'),
      ...fontRows(w, 'font', 'Font', 'Everything written, unless the two below have their own.', rerender),
      ...fontRows(w, 'numFont', 'Font for numbers', 'The time, values and day numbers.', rerender),
      ...fontRows(w, 'labelFont', 'Font for labels', 'The small names over values (CPU, Memory, the date…).', rerender),
      R.choice('Labels', 'How the small names are written.', { get: () => w.labelStyle || ((w.style || 'studio') === 'studio' ? 'tag' : 'plain'), set: (v) => { w.labelStyle = v; } }, [['tag', '[ BRACKETED ] in a mono font'], ['caps', 'S P A C E D  capitals'], ['plain', 'As written']]),
      R.choice('Weight', '', pick('weight', ''), [['', 'Automatic'], ['thin', 'Thin'], ['light', 'Light'], ['regular', 'Regular'], ['semibold', 'Semibold'], ['bold', 'Bold'], ['black', 'Black']]),
      R.choice('Letters', '', pick('textCase', ''), [['', 'As written'], ['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case']]),
      R.slider('Text size', '', num('textSize', 1), 0.5, 2.5, 0.05, (v) => Math.round(v * 100) + '%'),
      R.choice('Line up', '', pick('align', 'left'), [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]),
      R.color('Text colour', '', col('textColor', '#f4f1ee')),
      R.color('Second text colour', 'Labels, dates, artists.', col('subColor', '#a8a19c')),
      R.color('Accent colour', 'Graphs, seconds, buttons. Empty follows your theme.', col('accentColor', accent)),
      R.toggle('Shadow under the text', '', flag('textShadow', w.style === 'none')),
      R.buttons('Text colours', 'Back to automatic.', [['RESET', reset(['textColor', 'subColor', 'accentColor'])]]),

      heading('DETAILS'),
      R.choice('Accent mark', 'A small sign in the accent colour.', { get: () => w.marker || ((w.style || 'studio') === 'studio' ? 'tick' : 'none'), set: (v) => { w.marker = v; } }, [['tick', 'A tick on the top edge'], ['line', 'A line along the top'], ['side', 'A bar down the left'], ['corners', 'Corner brackets'], ['none', 'None']]),
      R.color('Mark colour', 'Empty follows the accent colour.', col('markerColor', accent)),
      R.choice('Texture', 'Over the background.', pick('texture', 'none'), [['none', 'None'], ['grain', 'Film grain'], ['lines', 'Scan lines'], ['dots', 'Dot grid'], ['grid', 'Line grid']]),
      R.slider('Texture strength', '', num('textureStrength', 1), 0.2, 3, 0.1, (v) => Math.round(v * 100) + '%'),
      R.buttons('Details', 'Back to the look\'s own.', [['RESET', reset(['marker', 'markerColor', 'texture', 'textureStrength'])]]),

      heading('3D AND EFFECTS'),
      R.slider('Tilt left / right', 'Turns it in 3D.', num('tiltY', 0), -60, 60, 1, (v) => (v ? v + '°' : 'FLAT')),
      R.slider('Tilt up / down', '', num('tiltX', 0), -60, 60, 1, (v) => (v ? v + '°' : 'FLAT')),
      R.slider('Leans towards the mouse', 'Tilts in 3D while the pointer is on it.', num('hoverTilt', 0), 0, 30, 1, (v) => (v ? v + '°' : 'OFF')),
      R.toggle('Shine', 'A light that follows the mouse.', flag('glare', false)),
      R.slider('Turn', '', num('rotate', 0), -180, 180, 1, (v) => (v ? v + '°' : 'STRAIGHT')),
      R.slider('Depth', 'A solid 3D side.', num('depth', 0), 0, 40, 1, (v) => (v ? v + ' px' : 'OFF')),
      R.slider('Depth direction', '', num('depthAngle', 60), 0, 360, 5, (v) => v + '°'),
      R.color('Depth colour', '', col('depthColor', '#141010')),
      R.toggle('Bevel', 'A lit top edge and a darker bottom, like a raised button.', flag('bevel', false)),
      R.slider('Shadow', 'Soft shadow under it. With no offset and a colour it becomes a glow.', num('shadow', 0), 0, 60, 1, (v) => (v ? v + ' px' : 'OFF')),
      R.color('Shadow colour', '', col('shadowColor', '#000000')),
      R.slider('Shadow sideways', '', num('shadowX', 0), -40, 40, 1, (v) => v + ' px'),
      R.slider('Shadow down', '', num('shadowY', 6), -40, 40, 1, (v) => v + ' px'),
      R.slider('Reflection', 'A mirror image under it.', num('reflect', 0), 0, 1, 0.05, (v) => (v ? Math.round(v * 100) + '%' : 'OFF')),
      R.buttons('3D and effects', 'All back to flat.', [['RESET', reset(['tiltX', 'tiltY', 'hoverTilt', 'glare', 'rotate', 'depth', 'depthAngle', 'depthColor', 'bevel', 'shadow', 'shadowColor', 'shadowX', 'shadowY', 'reflect'])]]),

      heading('SIZE, PLACE AND BEHAVIOUR'),
      R.slider('Size', 'Or unlock and drag its corner.', P('scale'), 0.3, 4, 0.05, (v) => Math.round(v * 100) + '%'),
      R.toggle('Show it', '', P('enabled')),
      R.choice('When it shows', '', P('visibility'), [['desktop', 'Only on the desktop'], ['always', 'Always (under your windows)'], ['notfull', 'Except over fullscreen games']]),
      R.toggle('Clicks go through it', 'While locked it can\'t be clicked: the mouse reaches what is under it. Unlock to change it again.', flag('clickThrough', false)),
      R.buttons('This widget', '', [
        ['COPY LOOK TO ALL', () => { const look = {}; for (const k of LOOK) if (w[k] !== undefined) look[k] = w[k]; for (const x of W().items) if (x !== w) { for (const k of LOOK) delete x[k]; Object.assign(x, JSON.parse(JSON.stringify(look))); } A.changed(); toast('Every widget has this look now'); }],
        ['DUPLICATE', () => { duplicate(w); rerender(); }],
        ['PUT BACK ON SCREEN', () => { delete w.x; delete w.y; A.changed(); rerender(); }, 'ghost'],
        ['REMOVE', () => { W().items = W().items.filter((y) => y !== w); A.changed(); rerender(); }, 'danger'],
      ]),
    );
    return out;
  }

  // A font picker: the common ones, or any installed font typed in.
  function fontRows(w, key, label, desc, rerender) {
    const list = key === 'font' ? FONTS : [['', 'Same as the text'], ...FONTS.slice(1)];
    return [
      R.choice(label, desc, { get: () => (list.some((f) => f[0] === (w[key] || '')) ? w[key] || '' : '__own'), set: (v) => { if (v === '__own') w[key] = 'Montserrat'; else if (v) w[key] = v; else delete w[key]; } }, [...list, ['__own', 'My own (type it below)']], () => rerender()),
      ...(list.some((f) => f[0] === (w[key] || '')) ? [] : [R.text('Font name', 'Exactly as installed, e.g. Montserrat.', A.prop(w, key), 'Montserrat')]),
    ];
  }

  function applyPreset(w, key, look, rerender) {
    for (const k of LOOK) if (k !== 'opacity') delete w[k];
    Object.assign(w, JSON.parse(JSON.stringify(look)));
    if (key === 'block' && !w.bgColor) { w.bgColor = A.cfg.theme.accent || '#e2231a'; }
    if (key === 'outline') w.borderColor = A.cfg.theme.accent || '#e2231a';
    A.changed();
    audio.play('pick');
    rerender();
  }

  SV.widgets = { rows, add, addApp, appEditor, pickSkin };
})();
