// EXPLORE: things other people made, to try on in one click, like Rainmeter's skin sites.
//   THEMES        whole looks (the same codes as the SHOP)
//   CARD DESIGNS  how the covers in the compact launcher look (shape, corners, border, glow, hover)
//   WIDGETS       desktop widgets (Settings → WIDGETS), ready-made
//   RAINMETER     every skin on this PC: run any of them in the launcher itself (no Rainmeter needed), or switch
//                 them on and off in Rainmeter; new ones come from a .rmskin file or the community list
// Other people's items come from the community list on GitHub (themes/catalog.json); yours can be shared back.
// Anything can say what it needs ("requirements: REMATCH"). Without that game it can't be used, but its pictures
// can still be taken as an image pack.
(() => {
  const A = SV.app, { host, audio } = SV;
  const { el, esc, toast } = A;
  const CATALOG = 'https://raw.githubusercontent.com/skyvaint/skyvaint-game-launcher/main/themes/catalog.json';
  const newId = () => Math.random().toString(36).slice(2, 10);
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // ---------------------------------------------------------------- requirements and image packs

  // A game counts as there when it is in your games and installed.
  function hasGame(name) {
    const n = String(name || '').trim().toLowerCase();
    if (!n) return true;
    return A.cfg.games.some((g) => {
      const gn = String(g.name || '').toLowerCase();
      return (gn === n || gn.includes(n) || n.includes(gn)) && gn.length > 1 && A.isInstalled(g);
    });
  }
  function meets(req) {
    const games = (req && Array.isArray(req.games) ? req.games : []).filter(Boolean);
    const missing = games.filter((g) => !hasGame(g));
    return { ok: !missing.length, missing };
  }
  // Before using something: fine, or a menu saying what is missing, with its pictures as a way out.
  function gate(req, name, onPack) {
    const m = meets(req);
    if (m.ok) return true;
    audio.play('error');
    A.openMenu(String(name || '').toUpperCase(), [
      { label: 'GET AS IMAGE PACK', sub: 'Its pictures in a folder, so you still have them', run: onPack },
      { label: 'OK' },
    ], `This needs ${m.missing.join(', ')} on this PC. Install it (Settings → INSTALLATION or its store), then it shows up.`);
    return false;
  }
  function edit(x, after) {
    A.ask({
      tag: 'REQUIREMENTS', title: x.name, label: 'Games it needs (commas between them)', placeholder: 'REMATCH, Rocket League',
      value: (x.req && x.req.games || []).join(', '), button: 'SAVE',
      done: (v) => {
        const games = v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8);
        if (games.length) x.req = { games }; else delete x.req;
        A.save();
        toast(games.length ? 'Needs ' + games.join(', ') : 'No requirements');
        after && after();
      },
    });
  }
  // Every picture or video in a look (game art, wallpapers, avatars…), plus any extra links.
  function pictures(data, extra) {
    const out = new Set();
    const isPic = (s) => typeof s === 'string' && (/media\.skyvaint\.example\//.test(s) || /^https:\/\/\S+\.(png|jpe?g|webp|gif|avif|bmp|ico|mp4|webm)(\?|#|$)/i.test(s));
    const walk = (o) => { if (!o) return; if (typeof o === 'string') { if (isPic(o)) out.add(o); return; } if (typeof o === 'object') for (const v of Object.values(o)) walk(v); };
    walk(data);
    (extra || []).forEach(walk);
    return [...out].slice(0, 120);
  }
  function pack(name, data, extra) {
    const urls = pictures(data, extra);
    if (!urls.length) return toast('No pictures in ' + name + '.', 'bad');
    if (!host.native) return toast(`${urls.length} pictures would be saved (only inside the launcher app).`);
    host.send('imagePack', { name, urls });
    toast(`Saving ${urls.length} pictures from ${name}…`);
  }
  host.on('imagePacked', (m) => toast(m.ok ? `Image pack ready: ${m.count} pictures in ${m.folder}` : (m.error || "Couldn't make the image pack"), m.ok ? '' : 'bad'));
  SV.reqs = { meets, gate, edit, pack, hasGame };

  // ---------------------------------------------------------------- card designs (the compact launcher's covers)

  // Every part of a card. The first six keys are the original ones (community designs only use those).
  const CARD_DEFAULT = { shape: 'tall', radius: 0.55, border: 'white', glow: false, hover: 'lift', names: true,
    ratio: 0.75, size: 9.5, gap: 1, frame: 0, frameColor: '#141418', coverBg: '#1b1b22', shadow: 0, reflect: false,
    borderColor: '#ffffff', borderWidth: 2, glowColor: '', glowSize: 1.6, hoverAmount: 1, shine: false, dim: 1, mono: false,
    namePos: 'under', showSub: true, nameSize: 1, nameWeight: 600, nameCase: '', nameAlign: 'left', nameFont: '', nameColor: '#f2f2f2', subColor: '#8a8a8a' };
  const CARDS = [
    { id: 'k-epic', name: 'Store', by: 'Skyvaint', card: {} },
    { id: 'k-glow', name: 'Neon glow', by: 'Skyvaint', card: { shape: 'tall', radius: 1, border: 'accent', glow: true, hover: 'grow', names: true } },
    { id: 'k-sharp', name: 'Sharp', by: 'Skyvaint', card: { shape: 'tall', radius: 0, border: 'white', glow: false, hover: 'lift', names: true } },
    { id: 'k-square', name: 'Square tiles', by: 'Skyvaint', card: { shape: 'square', radius: 0.9, border: 'white', glow: false, hover: 'grow', names: false } },
    { id: 'k-wide', name: 'Wide banners', by: 'Skyvaint', card: { shape: 'wide', radius: 0.6, border: 'white', glow: false, hover: 'lift', names: true } },
    { id: 'k-tilt', name: 'Tilt', by: 'Skyvaint', card: { shape: 'tall', radius: 0.8, border: 'accent', glow: true, hover: 'tilt', names: true } },
    { id: 'k-poster', name: 'Poster', by: 'Skyvaint', card: { shape: 'tall', radius: 0, frame: 0.45, frameColor: '#f1ece4', border: 'none', hover: 'lift', hoverAmount: 1.6, shadow: 1.5, namePos: 'under', nameCase: 'upper', nameFont: 'display', nameSize: 1.1, showSub: false } },
    { id: 'k-cinema', name: 'Cinema', by: 'Skyvaint', card: { shape: 'wide', radius: 0.3, namePos: 'over', nameFont: 'display', nameSize: 1.25, nameCase: 'upper', dim: 0.45, border: 'none', hover: 'grow', shine: true, size: 16 } },
    { id: 'k-shelf', name: 'Shelf', by: 'Skyvaint', card: { shape: 'tall', radius: 0.2, shadow: 2, reflect: true, namePos: 'over', hover: 'lift', border: 'accent', borderWidth: 3, gap: 1.4 } },
    { id: 'k-archive', name: 'Archive', by: 'Skyvaint', card: { shape: 'square', radius: 0, mono: true, border: 'white', borderWidth: 1, nameFont: 'mono', nameSize: 0.8, nameCase: 'upper', subColor: '#6c6c6c', gap: 0.5, hover: 'none' } },
  ];
  const hexOr = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  const numIn = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
  const cardNow = () => ({ ...CARD_DEFAULT, ...(A.cfg.home.gvCard || {}) });
  function applyCard(card) {
    A.cfg.home.gvCard = { ...CARD_DEFAULT, ...card };
    syncCard();
    A.changed();
    audio.play('pick');
  }
  // The compact launcher reads these classes and variables. Everything is checked here, since designs can come from other people.
  function syncCard() {
    const c = cardNow(), b = document.body, st = b.style;
    const pick = (v, list, d) => (list.includes(v) ? v : d);
    b.dataset.gvShape = pick(c.shape, ['tall', 'square', 'wide', 'custom'], 'tall');
    b.dataset.gvBorder = pick(c.border, ['white', 'accent', 'custom', 'none'], 'white');
    b.dataset.gvHover = pick(c.hover, ['lift', 'grow', 'tilt', 'none'], 'lift');
    b.dataset.gvNames = c.names === false ? 'hidden' : pick(c.namePos, ['under', 'over', 'hidden'], 'under');
    b.classList.toggle('gv-glow', !!c.glow);
    b.classList.toggle('gv-nonames', c.names === false || c.namePos === 'hidden');
    b.classList.toggle('gv-nosub', c.showSub === false);
    b.classList.toggle('gv-framed', +c.frame > 0);
    b.classList.toggle('gv-reflect', !!c.reflect);
    b.classList.toggle('gv-shine', !!c.shine);
    b.classList.toggle('gv-mono', !!c.mono);
    b.classList.toggle('gv-dim', +c.dim < 1);
    const shape = b.dataset.gvShape;
    const size = numIn(c.size, 9.5, 5, 30);
    st.setProperty('--gv-r', numIn(c.radius, 0.55, 0, 1.6).toFixed(2) + 'rem');
    st.setProperty('--gv-size', (shape === 'wide' && size === 9.5 ? 15 : size) + 'rem');
    st.setProperty('--gv-gap', numIn(c.gap, 1, 0, 4));
    st.setProperty('--gv-ratio', numIn(c.ratio, 0.75, 0.4, 2.5));
    st.setProperty('--gv-frame', numIn(c.frame, 0, 0, 1.5) + 'rem');
    st.setProperty('--gv-framec', hexOr(c.frameColor, '#141418'));
    st.setProperty('--gv-coverbg', hexOr(c.coverBg, '#1b1b22'));
    const sh = numIn(c.shadow, 0, 0, 3);
    st.setProperty('--gv-rest', sh ? `0 ${(0.3 * sh).toFixed(2)}rem ${(0.9 * sh).toFixed(2)}rem rgba(0, 0, 0, ${(0.25 + sh * 0.12).toFixed(2)})` : '0 0 0 transparent');
    st.setProperty('--gv-bw', numIn(c.borderWidth, 2, 0, 8) + 'px');
    st.setProperty('--gv-bc', hexOr(c.borderColor, '#ffffff'));
    st.setProperty('--gv-glowc', hexOr(c.glowColor, 'var(--accent)'));
    st.setProperty('--gv-glows', numIn(c.glowSize, 1.6, 0.2, 5) + 'rem');
    st.setProperty('--gv-ha', numIn(c.hoverAmount, 1, 0, 3));
    st.setProperty('--gv-dimv', numIn(c.dim, 1, 0.15, 1));
    st.setProperty('--gv-ns', numIn(c.nameSize, 1, 0.5, 2.2));
    st.setProperty('--gv-nw', pick(+c.nameWeight, [300, 400, 500, 600, 700, 800, 900], 600));
    st.setProperty('--gv-nt', c.nameCase === 'upper' ? 'uppercase' : 'none');
    st.setProperty('--gv-na', pick(c.nameAlign, ['left', 'center', 'right'], 'left'));
    st.setProperty('--gv-nf', { display: 'var(--display)', mono: 'var(--mono)', serif: 'Georgia, serif' }[c.nameFont] || 'var(--body)');
    st.setProperty('--gv-nc', hexOr(c.nameColor, '#f2f2f2'));
    st.setProperty('--gv-sc', hexOr(c.subColor, '#8a8a8a'));
  }

  // Settings → CARDS: every part of the game cards.
  function cardRows(rerender) {
    const { R, heading } = A;
    const ref = (k) => ({ get: () => cardNow()[k], set: (v) => { A.cfg.home.gvCard = { ...cardNow(), [k]: v }; syncCard(); } });
    const col = (k) => ({ get: () => hexOr(cardNow()[k], CARD_DEFAULT[k] || '#ffffff'), set: (v) => { A.cfg.home.gvCard = { ...cardNow(), [k]: v }; syncCard(); } });
    const flag = (k) => ({ get: () => !!cardNow()[k], set: (v) => { A.cfg.home.gvCard = { ...cardNow(), [k]: v }; syncCard(); } });
    const reset = (keys) => () => { const c = cardNow(); for (const k of keys) c[k] = CARD_DEFAULT[k]; A.cfg.home.gvCard = c; syncCard(); A.changed(); rerender(); };
    const c = cardNow();
    const pct = (v) => Math.round(v * 100) + '%';
    return [
      el('<div class="row-note">The covers in GAMES, ROBLOX and APPS. Every change shows at once; start from a design and change anything.</div>'),
      R.buttons('Designs', '', CARDS.slice(0, 5).map((d) => [d.name.toUpperCase(), () => { applyCard(d.card); rerender(); }])),
      R.buttons('', '', [...CARDS.slice(5).map((d) => [d.name.toUpperCase(), () => { applyCard(d.card); rerender(); }]), ['MORE IN EXPLORE', () => { while (A.stack.length) A.pop(); open('cards'); }, 'ghost']]),

      heading('SHAPE AND SIZE'),
      R.choice('Shape', '', ref('shape'), [['tall', 'Tall cover (3 : 4)'], ['square', 'Square'], ['wide', 'Wide banner (16 : 9)'], ['custom', 'My own shape']], () => rerender()),
      ...(c.shape === 'custom' ? [R.slider('Width : height', 'Below 100% is taller than wide.', ref('ratio'), 0.4, 2.5, 0.05, pct)] : []),
      R.slider('Card size', 'How wide a card is at least.', ref('size'), 5, 30, 0.5, (v) => v + ' rem'),
      R.slider('Space between cards', '', ref('gap'), 0, 4, 0.1, pct),
      R.slider('Corners', '', ref('radius'), 0, 1.6, 0.05, (v) => (v ? (v * 16).toFixed(0) + ' px' : 'SQUARE')),

      heading('PICTURE'),
      R.slider('Frame', 'A border of colour around the picture, like a print.', ref('frame'), 0, 1.5, 0.05, (v) => (v ? (v * 16).toFixed(0) + ' px' : 'OFF')),
      R.color('Frame colour', '', col('frameColor')),
      R.color('Behind missing pictures', '', col('coverBg')),
      R.slider('Shadow under every card', '', ref('shadow'), 0, 3, 0.1, (v) => (v ? pct(v / 3) : 'OFF')),
      R.toggle('Reflection', 'A mirror image under each card. Best with the names on the picture or hidden.', flag('reflect')),
      R.toggle('Black and white until chosen', 'Colour comes back on the selected card and under the mouse.', flag('mono')),
      R.slider('Dim the others', 'Cards that are not selected or under the mouse.', ref('dim'), 0.15, 1, 0.05, (v) => (v >= 1 ? 'OFF' : pct(v))),

      heading('SELECTED AND MOUSE OVER'),
      R.choice('Outline of the selected card', '', ref('border'), [['white', 'White'], ['accent', 'Accent colour'], ['custom', 'My colour'], ['none', 'None: it lifts']]),
      R.color('Outline colour', 'For MY COLOUR.', col('borderColor')),
      R.slider('Outline width', '', ref('borderWidth'), 0, 8, 0.5, (v) => v + ' px'),
      R.toggle('Glow', 'Around the selected card and under the mouse.', flag('glow')),
      R.color('Glow colour', 'Empty follows the accent colour.', { get: () => hexOr(cardNow().glowColor, A.cfg.theme.accent || '#e2231a'), set: (v) => { A.cfg.home.gvCard = { ...cardNow(), glowColor: v }; syncCard(); } }),
      R.slider('Glow size', '', ref('glowSize'), 0.2, 5, 0.1, (v) => (v * 16).toFixed(0) + ' px'),
      R.choice('Mouse over a card', '', ref('hover'), [['lift', 'Lifts'], ['grow', 'Grows'], ['tilt', 'Leans in 3D'], ['none', 'Nothing']]),
      R.slider('How much', '', ref('hoverAmount'), 0, 3, 0.1, pct),
      R.toggle('Shine', 'A light sweeps across the picture under the mouse.', flag('shine')),

      heading('NAMES'),
      R.choice('Name', '', { get: () => (cardNow().names === false ? 'hidden' : cardNow().namePos), set: (v) => { A.cfg.home.gvCard = { ...cardNow(), namePos: v, names: v !== 'hidden' }; syncCard(); } }, [['under', 'Under the picture'], ['over', 'On the picture'], ['hidden', 'Hidden']]),
      R.toggle('Store line', 'STEAM, EPIC, ROBLOX… under the name.', flag('showSub')),
      R.slider('Name size', '', ref('nameSize'), 0.5, 2.2, 0.05, pct),
      R.choice('Name weight', '', ref('nameWeight'), [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']]),
      R.choice('Name font', '', ref('nameFont'), [['', 'The launcher\'s text font'], ['display', 'The launcher\'s title font'], ['mono', 'Mono'], ['serif', 'Serif']]),
      R.choice('Letters', '', ref('nameCase'), [['', 'As written'], ['upper', 'UPPER CASE']]),
      R.choice('Line up', '', ref('nameAlign'), [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]),
      R.color('Name colour', '', col('nameColor')),
      R.color('Store line colour', '', col('subColor')),
      R.buttons('Cards', '', [
        ['SHARE MY DESIGN', () => shareCard()],
        ['NAMES BACK', reset(['namePos', 'names', 'showSub', 'nameSize', 'nameWeight', 'nameCase', 'nameAlign', 'nameFont', 'nameColor', 'subColor']), 'ghost'],
        ['ALL BACK TO DEFAULT', () => { applyCard({}); rerender(); }, 'danger'],
      ]),
    ];
  }
  host.on('init', () => setTimeout(syncCard, 0));

  // ---------------------------------------------------------------- widgets (desktop)

  const WIDGETS = [
    { id: 'w-clock', name: 'Studio clock', by: 'Skyvaint', widget: { kind: 'clock', style: 'studio', radius: 4, scale: 1.2 } },
    { id: 'w-stack', name: 'Stacked HUD clock', by: 'Skyvaint', widget: { kind: 'clock', layout: 'stacked', style: 'studio', radius: 0, marker: 'corners', texture: 'grid', scale: 1 } },
    { id: 'w-perf', name: 'PC meter', by: 'Skyvaint', widget: { kind: 'perf', style: 'studio', radius: 4, scale: 1 } },
    { id: 'w-lcd', name: 'Retro LCD meter', by: 'Skyvaint', widget: { kind: 'perf', layout: 'bars', style: 'custom', bgColor: '#0b1a0f', bgAlpha: 0.95, textColor: '#7dff9a', subColor: '#3f9a55', accentColor: '#7dff9a', font: 'Consolas', numFont: 'Consolas', labelStyle: 'caps', texture: 'lines', radius: 3, border: 1, borderColor: '#2e6b3a', scale: 1 } },
    { id: 'w-date', name: 'Big date', by: 'Skyvaint', widget: { kind: 'date', style: 'none', scale: 1.4 } },
    { id: 'w-music', name: 'Now playing', by: 'Skyvaint', widget: { kind: 'music', style: 'studio', radius: 4, scale: 1 } },
  ];
  const SAFE_W = ['kind', 'style', 'scale', 'opacity', 'radius', 'bgColor', 'bgAlpha', 'textColor', 'subColor', 'accentColor', 'hover', 'clock24', 'text', 'label', 'date', 'visibility', 'font', 'numFont', 'labelStyle', 'marker', 'texture', 'border', 'borderColor', 'layout', 'showName', 'iconSize'];
  function addWidget(def) {
    const W = A.cfg.widgets || (A.cfg.widgets = { items: [], locked: true });
    const w = { id: newId(), enabled: true, visibility: 'desktop', style: 'studio', scale: 1, opacity: 0.92, apps: [], radius: 4, x: Math.round(screen.availWidth - 420), y: 60 + W.items.length * 170 };
    for (const k of SAFE_W) if (def[k] !== undefined) w[k] = def[k];
    if (!w.kind) return toast("That widget can't be added.", 'bad');
    W.items.push(w);
    A.changed();
    audio.play('pick');
    toast('Widget added to your desktop · Settings → WIDGETS to move or change it');
  }

  // ---------------------------------------------------------------- other people's things (the community list)

  let community = null, state = '';
  async function load() {
    if (community || state === 'loading') return;
    state = 'loading';
    try {
      const r = await fetch(CATALOG + '?t=' + Math.floor(Date.now() / 3.6e6), { cache: 'no-store' });
      const json = r.ok ? await r.json() : {};
      const list = Array.isArray(json) ? json : [...(json.themes || []), ...(json.items || [])];
      community = { theme: [], cards: [], widget: [], rainmeter: [] };
      for (const it of list.slice(0, 200)) {
        const kind = it.kind || 'theme';
        const req = it.req && Array.isArray(it.req.games) ? { games: it.req.games.map(String).slice(0, 8) } : undefined;
        const base = { id: 'c-' + (it.id || it.name), name: String(it.name || 'Untitled').slice(0, 40), by: String(it.by || '').slice(0, 30), preview: /^https:/.test(it.preview || '') ? it.preview : '', req,
          images: Array.isArray(it.images) ? it.images.filter((u) => /^https:/.test(u)).slice(0, 60) : [] };
        try {
          if (kind === 'theme' && it.code) { const th = await SV.themes.fromCode(it.code); community.theme.push({ ...th, ...base, data: th.data, req: req || th.req }); }
          else if (kind === 'cards' && it.card) community.cards.push({ ...base, card: it.card });
          else if (kind === 'widget' && it.widget) community.widget.push({ ...base, widget: it.widget });
          else if (kind === 'rainmeter' && /^https:\/\/\S+\.rmskin(\?|$)/i.test(it.rmskin || '')) community.rainmeter.push({ ...base, rmskin: it.rmskin, desc: String(it.desc || '').slice(0, 160) });
        } catch {}
      }
      state = 'ok';
    } catch { community = { theme: [], cards: [], widget: [], rainmeter: [] }; state = 'offline'; }
    paint();
  }

  // ---------------------------------------------------------------- Rainmeter on this PC

  let rm = null; // { found, skins: [{ config, files, active }], error }
  host.on('rmList', (m) => { rm = m; paint(); });
  host.on('rmDone', (m) => { toast(m.text || 'Done', m.ok ? '' : 'bad'); host.send('rmList'); });

  // ---------------------------------------------------------------- the page

  const TABS = [['theme', 'Themes'], ['cards', 'Card designs'], ['widget', 'Widgets'], ['rainmeter', 'Rainmeter']];
  let root = null, tab = 'theme', query = '', showLocked = false;

  function open(first) {
    if (first) tab = first;
    load();
    if (tab === 'rainmeter' || !rm) host.send('rmList');
    root = el(`<div class="overlay ex-screen"><div class="ex">
      <header class="ex-head"><div><div class="tag">[ EXPLORE ]</div><h2>Explore</h2></div>
        <nav class="ex-tabs">${TABS.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</nav>
        <label class="gv-search ex-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="text" spellcheck="false" placeholder="Search"></label></header>
      <div class="ex-tools"></div>
      <div class="ex-grid"></div>
      <footer class="ex-foot"></footer>
    </div></div>`);
    root.querySelector('.ex-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; audio.play('nav'); if (tab === 'rainmeter') host.send('rmList'); paint(); } });
    const s = root.querySelector('.ex-search input');
    s.addEventListener('input', () => { query = s.value.trim().toLowerCase(); paint(); });
    s.addEventListener('keydown', (e) => e.stopPropagation());
    root.addEventListener('mousedown', (e) => { if (e.target === root) A.pop(); });
    A.push({ el: root, onClose: () => { root = null; }, action: (a) => { if (a === 'back') A.pop(); else if (a === 'tabNext' || a === 'tabPrev') { const i = TABS.findIndex(([k]) => k === tab); tab = TABS[(i + (a === 'tabNext' ? 1 : TABS.length - 1)) % TABS.length][0]; paint(); } } });
    paint();
  }

  const match = (x) => !query || (x.name + ' ' + (x.by || '')).toLowerCase().includes(query);
  const needs = (x) => { const m = meets(x.req); return m.ok ? '' : 'NEEDS ' + m.missing.join(', ').toUpperCase(); };

  function themePreview(th) { return SV.themes.art(th); }
  function cardPreview(c) {
    const k = { ...CARD_DEFAULT, ...c };
    const ratio = k.shape === 'square' ? '1' : k.shape === 'wide' ? '16 / 9' : '3 / 4';
    const bd = k.border === 'none' ? 'none' : k.border === 'accent' ? '2px solid var(--accent)' : '2px solid #fff';
    return `<div class="ex-cardprev"><i style="aspect-ratio:${ratio};border-radius:${Math.min(1.6, +k.radius || 0)}rem;outline:${bd};${k.glow ? 'box-shadow:0 0 1.2rem var(--accent);' : ''}"></i><i style="aspect-ratio:${ratio};border-radius:${Math.min(1.6, +k.radius || 0)}rem"></i></div>`;
  }
  const GLYPH = { clock: '🕒', perf: '📈', date: '📅', music: '🎵', note: '📝', countdown: '⏳', apps: '▦', icon: '◻', custom: '✦' };

  function items() {
    const com = community || { theme: [], cards: [], widget: [], rainmeter: [] };
    if (tab === 'theme') return [
      ...SV.themes.FEATURED.map((th) => ({ x: th, prev: themePreview(th), sub: 'FEATURED' })),
      ...com.theme.map((th) => ({ x: th, prev: th.preview ? `<img src="${esc(th.preview)}" loading="lazy" alt="">` : themePreview(th), sub: th.by ? 'BY ' + th.by.toUpperCase() : 'COMMUNITY' })),
      ...SV.themes.library.map((th) => ({ x: th, prev: themePreview(th), sub: 'YOURS', mine: true })),
    ];
    if (tab === 'cards') return [...CARDS, ...com.cards].map((c) => ({ x: c, prev: c.preview ? `<img src="${esc(c.preview)}" loading="lazy" alt="">` : cardPreview(c.card), sub: c.by ? 'BY ' + c.by.toUpperCase() : '' }));
    if (tab === 'widget') return [...WIDGETS, ...com.widget].map((w) => ({ x: w, prev: w.preview ? `<img src="${esc(w.preview)}" loading="lazy" alt="">` : `<em class="ex-glyph">${GLYPH[w.widget.kind] || '✦'}</em>`, sub: (w.by ? 'BY ' + w.by.toUpperCase() : '') }));
    return (com.rainmeter || []).map((r) => ({ x: r, prev: r.preview ? `<img src="${esc(r.preview)}" loading="lazy" alt="">` : '<em class="ex-glyph">💧</em>', sub: r.by ? 'BY ' + r.by.toUpperCase() : 'RAINMETER SKIN' }));
  }

  function paint() {
    if (!root) return;
    root.querySelectorAll('.ex-tabs [data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    const tools = root.querySelector('.ex-tools'), grid = root.querySelector('.ex-grid'), foot = root.querySelector('.ex-foot');
    const all = items().filter((i) => match(i.x));
    const locked = all.filter((i) => !meets(i.x.req).ok);
    const shown = showLocked ? all : all.filter((i) => meets(i.x.req).ok);
    tools.innerHTML = '';
    const btn = (label, fn, primary) => { const b = el(`<button class="btn small ${primary ? 'primary' : ''}">${esc(label)}</button>`); b.onclick = fn; tools.append(b); };
    if (tab === 'theme') { btn('Insert a code', () => SV.themes.open()); btn('Save my look', () => SV.themes.open()); }
    if (tab === 'cards') { btn('Share my card design', () => shareCard()); btn('Back to default', () => { applyCard(CARD_DEFAULT); paint(); }); }
    if (tab === 'widget') btn('My widgets', () => { while (A.stack.length) A.pop(); A.openSettings('widgets'); });
    if (locked.length) btn(showLocked ? `Hide ${locked.length} I can't use` : `Show ${locked.length} that need a game`, () => { showLocked = !showLocked; paint(); });

    if (tab === 'rainmeter') return paintRainmeter(grid, foot, shown);
    grid.innerHTML = shown.map((i, n) => `<button class="ex-card ${needs(i.x) ? 'locked' : ''} ${isOn(i.x) ? 'on' : ''}" data-n="${n}"><span class="ex-prev">${i.prev}</span><b>${esc(i.x.name)}</b><small>${esc([needs(i.x), isOn(i.x) ? 'ON' : '', i.sub].filter(Boolean).join(' · '))}</small></button>`).join('')
      || `<div class="ex-empty">${state === 'loading' ? 'Loading…' : state === 'offline' ? "Can't reach the community list right now." : 'Nothing here yet.'}</div>`;
    grid.querySelectorAll('.ex-card').forEach((b) => b.addEventListener('click', () => choose(shown[+b.dataset.n])));
    foot.textContent = tab === 'theme' ? 'Share yours from the SHOP: SHARE CODE → PUT IT IN THE COMMUNITY SHOP.'
      : tab === 'cards' ? 'Card designs change the covers in the compact launcher.'
      : 'Widgets go on your desktop. Add as many as you like, then move them in Settings → WIDGETS.';
  }
  const isOn = (x) => (x.card && JSON.stringify({ ...CARD_DEFAULT, ...x.card }) === JSON.stringify(cardNow())) || (x.data && SV.themes.library.some((t) => t.id === x.id) && A.cfg.themes && A.cfg.themes.current === x.id);

  function choose(i) {
    const x = i.x;
    const packIt = () => pack(x.name, x.data || x.card || x.widget, [...(x.images || []), x.preview]);
    if (tab === 'theme') {
      return A.openMenu(x.name.toUpperCase(), [
        { label: 'APPLY', sub: 'BACK in the SHOP returns to your look', run: () => { SV.themes.apply(x); paint(); } },
        ...(!i.mine ? [{ label: 'GET', sub: 'Keep it in your themes', run: () => { if (!gate(x.req, x.name, packIt)) return; SV.themes.add({ ...clone(x), id: newId(), at: Date.now() }); toast(x.name + ' added to your themes'); paint(); } }] : []),
        { label: 'GET AS IMAGE PACK', sub: 'Only its pictures, in a folder', run: packIt },
      ], [x.by ? 'By ' + x.by : '', needs(x) ? needs(x).toLowerCase().replace(/^needs/, 'Needs') : ''].filter(Boolean).join(' · '));
    }
    if (!gate(x.req, x.name, packIt)) return;
    if (tab === 'cards') { applyCard(x.card); toast(x.name + ' is on'); return paint(); }
    if (tab === 'widget') return addWidget(x.widget);
    if (tab === 'rainmeter') return A.openMenu(x.name.toUpperCase(), [
      { label: 'RUN IN THE LAUNCHER', sub: 'Downloads it into the launcher: no Rainmeter needed', run: () => host.send('rmInstall', { url: x.rmskin, name: x.name, own: true }) },
      ...(rm && rm.found ? [{ label: 'INSTALL IN RAINMETER', sub: "Rainmeter's installer shows what is inside first", run: () => host.send('rmInstall', { url: x.rmskin, name: x.name }) }] : []),
      { label: 'CANCEL' },
    ], x.by ? 'By ' + x.by : '');
  }

  function shareCard() {
    const json = JSON.stringify({ kind: 'cards', name: 'My card design', by: A.cfg.profile.name || '', card: cardNow() }, null, 2);
    try { navigator.clipboard.writeText(json); } catch {}
    const url = 'https://github.com/skyvaint/skyvaint-game-launcher/issues/new?labels=explore&title=' + encodeURIComponent('Card design: ') + '&body=' + encodeURIComponent('For EXPLORE → Card designs\n\n```json\n' + json + '\n```');
    A.openMenu('SHARE MY CARD DESIGN', [{ label: 'PUT IT IN EXPLORE', sub: 'Opens GitHub with it filled in; you press submit', run: () => host.send('openUrl', { url }) }, { label: 'COPIED', sub: 'It is on your clipboard too' }]);
  }

  // Rainmeter: every skin on this PC (Rainmeter's and the launcher's own). Each one runs IN THE LAUNCHER as a desktop
  // widget (no Rainmeter needed) or, with Rainmeter installed, is switched on and off in Rainmeter. New ones come from a
  // .rmskin file or the community list.
  function runInLauncher(path, name) {
    SV.widgets.add('rainmeter', null, { skin: path, skinName: name, style: 'none', opacity: 1, rmVars: {} });
    host.send('rmVars', { path });
  }

  function paintRainmeter(grid, foot, community) {
    const tools = root.querySelector('.ex-tools');
    const b = (label, fn, primary) => { const n = el(`<button class="btn small ${primary ? 'primary' : ''}">${esc(label)}</button>`); n.onclick = fn; tools.prepend(n); };
    if (rm && rm.found) b('Open Rainmeter', () => host.send('rmOpen'));
    b('My skins folder', () => host.send('rmFolder'));
    if (rm && rm.found) b('Add to Rainmeter', () => A.pick('rmskin').then((f) => f && f.path && host.send('rmInstall', { path: f.path })));
    b('Import a .rmskin', () => A.pick('rmskin').then((f) => f && f.path && host.send('rmImport', { path: f.path })), true);
    if (!host.native) { grid.innerHTML = '<div class="ex-empty">Rainmeter skins show here inside the launcher app.</div>'; foot.textContent = ''; return; }
    if (!rm) { grid.innerHTML = '<div class="ex-empty">Looking for skins…</div>'; return; }
    const skins = (rm.skins || []).filter((s) => !query || s.config.toLowerCase().includes(query));
    const running = new Set(((A.cfg.widgets || {}).items || []).filter((w) => w.kind === 'rainmeter').map((w) => String(w.skin || '').toLowerCase()));
    grid.innerHTML = `<div class="ex-rm">${skins.map((s, n) => {
      const on = s.files.some((f) => running.has((s.dir + '\\' + f).toLowerCase()));
      return `<div class="ex-rm-row ${s.active || on ? 'on' : ''}"><span><b>${esc(s.config)}</b><small>${esc([s.own ? 'IN THE LAUNCHER' : 'RAINMETER', on ? 'ON YOUR DESKTOP' : '', s.active ? 'ON IN RAINMETER · ' + s.active : s.files.length + (s.files.length === 1 ? ' skin' : ' skins')].filter(Boolean).join(' · '))}</small></span>
        ${s.files.length > 1 ? `<select data-n="${n}">${s.files.map((f) => `<option ${f === s.active ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>` : ''}
        <button class="btn small primary" data-run="${n}">RUN IN LAUNCHER</button>
        ${!s.own && rm.found ? `<button class="btn small ghost" data-n="${n}">${s.active ? 'OFF IN RAINMETER' : 'ON IN RAINMETER'}</button>` : ''}</div>`;
    }).join('') || '<div class="ex-empty">No skins yet. Import a .rmskin file: the launcher runs it itself, no Rainmeter needed.</div>'}</div>`
      + (community.length ? `<div class="tag ex-sub">[ FROM THE COMMUNITY ]</div><div class="ex-grid inner">${community.map((i, n) => `<button class="ex-card" data-c="${n}"><span class="ex-prev">${i.prev}</span><b>${esc(i.x.name)}</b><small>${esc([needs(i.x), i.sub].filter(Boolean).join(' · '))}</small></button>`).join('')}</div>` : '');
    const file = (n) => { const s = skins[n], sel = grid.querySelector(`select[data-n="${n}"]`); return sel ? sel.value : s.active || s.files[0]; };
    grid.querySelectorAll('button[data-n]').forEach((btn) => btn.addEventListener('click', () => {
      const s = skins[+btn.dataset.n];
      host.send('rmToggle', { config: s.config, file: s.active || file(+btn.dataset.n), on: !s.active });
    }));
    grid.querySelectorAll('button[data-run]').forEach((btn) => btn.addEventListener('click', () => {
      const n = +btn.dataset.run, s = skins[n], f = file(n);
      runInLauncher(s.dir + '\\' + f, s.config + (s.files.length > 1 ? ' · ' + f.replace(/\.ini$/i, '') : ''));
      paint();
    }));
    grid.querySelectorAll('[data-c]').forEach((n) => n.addEventListener('click', () => choose(community[+n.dataset.c])));
    foot.textContent = 'RUN IN LAUNCHER draws the skin on your desktop with the launcher itself: resize it, recolour it and give it 3D in Settings → WIDGETS. Skin plugins (DLLs) and Lua scripts are never run; the common ones (now playing, system info, power, audio, web parser) are built in.';
  }

  // Settings → THEME
  function rows() {
    const { R } = A;
    return [R.button('Explore', 'Themes, card designs, widgets and Rainmeter skins, made by other people.', 'EXPLORE', () => { while (A.stack.length) A.pop(); open(); })];
  }

  SV.explore = { open, rows, syncCard, cardRows, CARD_DEFAULT };
})();
