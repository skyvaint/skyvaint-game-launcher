// Themes: every colour of the page in one set, and the sky that goes with it. After choosing one, any colour can still
// be changed by itself (Settings → Look → Every colour); those changes sit on top of the theme.

// [key, name, what it colours, CSS variable]
export const COLOURS = [
  ['accent', 'Accent', 'Buttons, the chosen item, links and focus', '--ice'],
  ['heading', 'Titles', 'Place names and group headings', '--gold'],
  ['keys', 'Key labels', 'The keys shown at the bottom (Enter, Esc…)', '--keys'],
  ['ink', 'Text', 'Everything you read', '--ink'],
  ['mist', 'Quiet text', 'Lines under names and hints', '--mist'],
  ['faint', 'Faintest text', 'Units and things that are off', '--faint'],
  ['good', 'Good', 'Running, done, on time', '--boreal'],
  ['warn', 'Warning', 'Almost full, soon', '--amber'],
  ['bad', 'Problem', 'Errors and stopping', '--ember'],
  ['extra', 'Second accent', 'Charts and anything with two colours', '--violet'],
  ['lines', 'Lines', 'Hairlines, tracks and soft backgrounds', '--lines'],
  ['panel', 'Windows', 'Menus, sheets and pop-ups', '--panel'],
  ['bg', 'Background', 'Behind the sky and the shading', '--void'],
];

const base = { ink: '#e8eff7', mist: '#8b98a9', faint: '#56616f', good: '#46f0a8', warn: '#ffbf5c', bad: '#ff6b6b', lines: '#96b9dc', panel: '#060b14', bg: '#020307' };
const T = (name, sky, c) => ({ name, sky, c: { ...base, keys: c.heading, ...c } });

// Sky colours for the themes that have no palette of their own yet (lower edge, middle, top of the rays).
export const MORE_PALETTES = {
  synth: { name: 'Synthwave', colors: ['#ff2fd0', '#7a2bff', '#00e5ff'], ice: '#ff4fd8' },
  ocean: { name: 'Deep ocean', colors: ['#00f0c8', '#0096ff', '#1d3bff'], ice: '#22e0d0' },
  crimson: { name: 'Crimson', colors: ['#ff2b3f', '#c0103a', '#6a1aff'], ice: '#ff4a5c' },
  sakura: { name: 'Sakura', colors: ['#ffb3d9', '#ff6fae', '#b07bff'], ice: '#ff9ccf' },
  matrix: { name: 'Terminal', colors: ['#3dff7a', '#0fbf5a', '#0a6a4a'], ice: '#3dff7a' },
  sunset: { name: 'Sunset', colors: ['#ffb04d', '#ff5a6a', '#8a3dff'], ice: '#ff9a4d' },
  lavender: { name: 'Lavender', colors: ['#c7a8ff', '#8a7bff', '#4bb0ff'], ice: '#b79bff' },
  gold: { name: 'Royal gold', colors: ['#ffd25a', '#ff8a3d', '#b03dff'], ice: '#ffc94a' },
  glacier: { name: 'Glacier', colors: ['#e6fbff', '#7fd8ff', '#3a8cff'], ice: '#9fe8ff' },
  toxic: { name: 'Toxic', colors: ['#d4ff3d', '#3dffb0', '#00b3ff'], ice: '#c6ff3d' },
  cyber: { name: 'Cyber yellow', colors: ['#fff03d', '#00f0ff', '#ff2a6d'], ice: '#00f0ff' },
  vapor: { name: 'Vaporwave', colors: ['#7afcff', '#ff9cee', '#b967ff'], ice: '#ff9cee' },
  nebula: { name: 'Nebula', colors: ['#ff5ad1', '#6a3dff', '#1a2bff'], ice: '#c45aff' },
  arctic: { name: 'Arctic night', colors: ['#7affea', '#3aa0ff', '#2a2f7a'], ice: '#7affea' },
  lava: { name: 'Lava', colors: ['#ffd23d', '#ff5a1f', '#b0102a'], ice: '#ff6a2a' },
  mint: { name: 'Mint', colors: ['#b4ffe0', '#3de0c0', '#2a8cff'], ice: '#5af0c8' },
  peach: { name: 'Peach', colors: ['#ffd0a8', '#ff8f8f', '#c07bff'], ice: '#ffb08a' },
  abyss: { name: 'Abyss', colors: ['#2affd0', '#0a4cff', '#200a5a'], ice: '#2affd0' },
  blood: { name: 'Blood moon', colors: ['#ff3d3d', '#8a0a2a', '#3a0a5a'], ice: '#ff3d4a' },
  candy: { name: 'Candy', colors: ['#ff7ad9', '#7ad3ff', '#ffe07a'], ice: '#ff7ad9' },
  emerald: { name: 'Emerald', colors: ['#5affb0', '#00a86b', '#005a5a'], ice: '#3de89a' },
  dusk: { name: 'Dusk', colors: ['#ffaa7a', '#a05aff', '#2a3aa0'], ice: '#c78aff' },
  console: { name: 'Console blue', colors: ['#5aa0ff', '#2a4cff', '#1a1a6a'], ice: '#6aaeff' },
  saturn: { name: 'Saturn', colors: ['#ffd89a', '#c8915a', '#5a3a8a'], ice: '#ffcf8a' },
  obsidian: { name: 'Obsidian', colors: ['#d8d0ff', '#6a5aff', '#1a1040'], ice: '#cfc4ff' },
  deepspace: { name: 'Deep space', colors: ['#7af0ff', '#2a6aff', '#100a3a'], ice: '#7af0ff' },
  ultraviolet: { name: 'Ultraviolet', colors: ['#e07aff', '#7a2aff', '#2a0a6a'], ice: '#d48aff' },
  ruby: { name: 'Ruby', colors: ['#ff7a9a', '#d0204a', '#4a0a2a'], ice: '#ff6a8a' },
  teal: { name: 'Teal tide', colors: ['#7affd8', '#00b8b0', '#004a6a'], ice: '#3de8d8' },
  ice: { name: 'Black ice', colors: ['#ffffff', '#9fd8ff', '#3a5a8a'], ice: '#bfe8ff' },
  cosmos: { name: 'Cosmos', colors: ['#ff9ad8', '#7a8aff', '#2affe0'], ice: '#9aa8ff' },
  halo: { name: 'Halo', colors: ['#fff6d0', '#ffd27a', '#7a5aff'], ice: '#ffe6a0' },
};

export const THEMES = {
  aurora: T('Aurora', 'boreal', { accent: '#28c8ff', heading: '#bfeaff', extra: '#9b7bff' }),
  classic: T('Classic gold', 'boreal', { accent: '#28c8ff', heading: '#dddd55', keys: '#cfc079', extra: '#9b7bff' }),
  polar: T('Polar', 'polar', { accent: '#38b6ff', heading: '#d6efff', extra: '#5a4bff', lines: '#9fc4ff' }),
  glacier: T('Glacier', 'glacier', { accent: '#9fe8ff', heading: '#ffffff', ink: '#f4fbff', mist: '#a4b6c8', extra: '#7fb6ff', lines: '#c8e4ff', panel: '#07101a' }),
  green: T('Northern green', 'green', { accent: '#3df0a0', heading: '#c9ffe6', extra: '#8f5bff', lines: '#9adcc4' }),
  forest: T('Deep forest', 'moss', { accent: '#63f0a0', heading: '#e4ffb0', good: '#b8ff5a', extra: '#12a2a8', lines: '#a8d8b8', panel: '#050d0a', bg: '#020604' }),
  ocean: T('Deep ocean', 'ocean', { accent: '#22e0d0', heading: '#b8fff4', extra: '#1d6bff', lines: '#8fd0e0', panel: '#03101a', bg: '#01060b' }),
  rose: T('Rose', 'rose', { accent: '#ff7ab8', heading: '#ffd3e7', extra: '#a558ff', lines: '#e0b0cc', panel: '#120712', bg: '#060205' }),
  sakura: T('Sakura', 'sakura', { accent: '#ff9ccf', heading: '#fff0f7', mist: '#b89aab', extra: '#b07bff', lines: '#f0c0d8', panel: '#140a10', bg: '#070306' }),
  synth: T('Synthwave', 'synth', { accent: '#ff4fd8', heading: '#7ff6ff', keys: '#ff9cf0', extra: '#00e5ff', good: '#3dffb0', lines: '#c89cff', panel: '#0e0620', bg: '#05020c' }),
  lavender: T('Lavender', 'lavender', { accent: '#b79bff', heading: '#ece4ff', extra: '#4bb0ff', lines: '#c2b4f0', panel: '#0b0816', bg: '#040309' }),
  solar: T('Solar storm', 'ember', { accent: '#ff8a5c', heading: '#ffe0cc', extra: '#a03dff', lines: '#e0b4a0', panel: '#120806', bg: '#060302' }),
  sunset: T('Sunset', 'sunset', { accent: '#ff9a4d', heading: '#ffe6c2', extra: '#ff5a6a', lines: '#e8bca0', panel: '#130a0c', bg: '#070305' }),
  crimson: T('Crimson', 'crimson', { accent: '#ff4a5c', heading: '#ffd6da', bad: '#ff8a3d', extra: '#6a1aff', lines: '#e0a0a8', panel: '#120507', bg: '#060102' }),
  gold: T('Royal gold', 'gold', { accent: '#ffc94a', heading: '#ffe7a8', extra: '#b03dff', lines: '#e0c8a0', panel: '#110c04', bg: '#060402' }),
  matrix: T('Terminal', 'matrix', { accent: '#3dff7a', heading: '#b6ffcb', ink: '#d8ffe4', mist: '#6fa684', faint: '#3f6a50', extra: '#0fbf5a', lines: '#6ad08c', panel: '#020a05', bg: '#000302' }),
  toxic: T('Toxic', 'toxic', { accent: '#c6ff3d', heading: '#f0ffc0', extra: '#00b3ff', good: '#3dffb0', lines: '#c0e0a0', panel: '#080c03', bg: '#030401' }),
  moon: T('Moonlight', 'mono', { accent: '#d3e2f2', heading: '#ffffff', keys: '#d3e2f2', extra: '#8fa6c2', good: '#b8e8d0', lines: '#c0ccd8', panel: '#0a0c10', bg: '#030405' }),
  cyber: T('Cyberpunk', 'cyber', { accent: '#00f0ff', heading: '#fff03d', keys: '#fff03d', extra: '#ff2a6d', good: '#3dff9a', bad: '#ff2a6d', lines: '#80e8f0', panel: '#0a0a14', bg: '#030308' }),
  vapor: T('Vaporwave', 'vapor', { accent: '#ff9cee', heading: '#7afcff', keys: '#b967ff', extra: '#7afcff', lines: '#d0b0f0', panel: '#120a1c', bg: '#07040c' }),
  nebula: T('Nebula', 'nebula', { accent: '#c45aff', heading: '#ffd0f4', extra: '#ff5ad1', lines: '#c0a8f0', panel: '#0c0618', bg: '#04020a' }),
  arctic: T('Arctic night', 'arctic', { accent: '#7affea', heading: '#e0fffa', extra: '#3aa0ff', lines: '#a8e0e8', panel: '#040c14', bg: '#010408' }),
  lava: T('Lava', 'lava', { accent: '#ff6a2a', heading: '#ffd23d', keys: '#ffb03d', extra: '#ff3d5a', good: '#ffd23d', lines: '#e0a888', panel: '#140604', bg: '#070201' }),
  mint: T('Mint', 'mint', { accent: '#5af0c8', heading: '#e0fff4', extra: '#2a8cff', lines: '#a8e8d4', panel: '#04100e', bg: '#010605' }),
  peach: T('Peach', 'peach', { accent: '#ffb08a', heading: '#fff0e4', mist: '#b8a098', extra: '#c07bff', lines: '#f0c8b4', panel: '#140c0a', bg: '#070404' }),
  abyss: T('Abyss', 'abyss', { accent: '#2affd0', heading: '#c0fff0', extra: '#4a6aff', lines: '#88c8d8', panel: '#020814', bg: '#00020a' }),
  blood: T('Blood moon', 'blood', { accent: '#ff3d4a', heading: '#ffc0c0', keys: '#ff8a8a', extra: '#a03dff', bad: '#ffb03d', lines: '#d89090', panel: '#100204', bg: '#050001' }),
  candy: T('Candy', 'candy', { accent: '#ff7ad9', heading: '#7ad3ff', keys: '#ffe07a', extra: '#7ad3ff', good: '#7affc0', lines: '#f0b8e0', panel: '#140a14', bg: '#080408' }),
  emerald: T('Emerald', 'emerald', { accent: '#3de89a', heading: '#d0ffe8', extra: '#00a8a8', good: '#a8ff5a', lines: '#98d8b8', panel: '#020c08', bg: '#000603' }),
  dusk: T('Dusk', 'dusk', { accent: '#c78aff', heading: '#ffd8b8', keys: '#ffaa7a', extra: '#ffaa7a', lines: '#c8b0e0', panel: '#0c0814', bg: '#050308' }),
  paper: T('Ink and paper', 'mono', { accent: '#f4e8c8', heading: '#fff8e8', ink: '#efe6d4', mist: '#a89c88', faint: '#6a6050', keys: '#f4e8c8', extra: '#c8a878', good: '#b8d8a0', lines: '#d8ccb4', panel: '#0e0c08', bg: '#040302' }),
  // Console black: the sky is pure black (sky kind 'void'); only the shapes, orbs and the corner lights move.
  ps2: { ...T('Console black', 'console', { accent: '#6aaeff', heading: '#d8e6ff', keys: '#9fc0ff', extra: '#8a7bff', lines: '#7a9ad0', panel: '#03050c', bg: '#000000' }), kind: 'void' },
  saturn: { ...T('Saturn', 'saturn', { accent: '#ffcf8a', heading: '#fff0d8', keys: '#ffd89a', extra: '#9a7bff', lines: '#d8c0a0', panel: '#0a0805', bg: '#000000' }), kind: 'void' },
  obsidian: { ...T('Obsidian', 'obsidian', { accent: '#cfc4ff', heading: '#ffffff', extra: '#6a5aff', lines: '#b0a8e0', panel: '#06050c', bg: '#000000' }), kind: 'void' },
  deepspace: { ...T('Deep space', 'deepspace', { accent: '#7af0ff', heading: '#e0fbff', extra: '#4a7aff', lines: '#90c8e8', panel: '#02060c', bg: '#000000' }), kind: 'void' },
  blackice: { ...T('Black ice', 'ice', { accent: '#bfe8ff', heading: '#ffffff', ink: '#f2f8ff', extra: '#6a9aff', lines: '#c0d8f0', panel: '#04070c', bg: '#000000' }), kind: 'void' },
  ultraviolet: T('Ultraviolet', 'ultraviolet', { accent: '#d48aff', heading: '#f4dcff', extra: '#7a2aff', lines: '#c8a8f0', panel: '#0c0414', bg: '#040108' }),
  ruby: T('Ruby', 'ruby', { accent: '#ff6a8a', heading: '#ffd8e0', extra: '#ff9a6a', bad: '#ffb03d', lines: '#e0a0b0', panel: '#12040a', bg: '#060103' }),
  teal: T('Teal tide', 'teal', { accent: '#3de8d8', heading: '#d0fff8', extra: '#3a8aff', lines: '#90d8d0', panel: '#020c0e', bg: '#000507' }),
  cosmos: T('Cosmos', 'cosmos', { accent: '#9aa8ff', heading: '#ffd8f0', keys: '#ff9ad8', extra: '#2affe0', lines: '#b8b8f0', panel: '#08061a', bg: '#03020a' }),
  halo: T('Halo', 'halo', { accent: '#ffe6a0', heading: '#ffffff', keys: '#ffd27a', extra: '#9a7bff', lines: '#e8d8b0', panel: '#0c0a06', bg: '#030201' }),
  graphite: T('Graphite', 'mono', { accent: '#ffffff', heading: '#ffffff', ink: '#f2f2f2', mist: '#9a9a9a', faint: '#5c5c5c', keys: '#e0e0e0', extra: '#b0b0b0', lines: '#c8c8c8', panel: '#0c0c0c', bg: '#000000' }),
};

// The colours in use now: the theme, then your own changes on top.
export function colours(look) {
  const t = THEMES[look.theme] || THEMES.aurora;
  return { ...t.c, ...(look.colors || {}) };
}

// Puts them on the page.
export function paint(look) {
  const c = colours(look), st = document.documentElement.style;
  for (const [k, , , v] of COLOURS) if (c[k]) st.setProperty(v, c[k]);
  st.setProperty('--deep', `color-mix(in srgb, ${c.panel} 92%, ${c.accent})`);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', c.bg);
  return c;
}
