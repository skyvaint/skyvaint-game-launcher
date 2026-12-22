// Themes: every colour of the page in one set, and the sky that goes with it. After choosing one, any colour can still
// be changed by itself (Settings → Look → Every colour); those changes sit on top of the theme.

import { grow } from './colour.js';
import { store } from './store.js';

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

// ---- 4.3: more of them, each from a few colours: name, accent, titles, second accent, the sky (low, middle, top), and changes.
const Q = (name, accent, heading, extra, sky, c = {}) => ({ name, accent, heading, extra, sky, c });
const NEW = {
  space: {
    andromeda: Q('Andromeda', '#a88bff', '#ffe0f5', '#ff7ac8', ['#ff7ac8', '#7a5aff', '#2a3aff']), pulsar: Q('Pulsar', '#5ad8ff', '#ffffff', '#ff5a8a', ['#5ad8ff', '#4a5aff', '#ff5a8a']), quasar: Q('Quasar', '#ffb84a', '#fff4d8', '#4a7aff', ['#ffe08a', '#ff8a3d', '#4a5aff']),
    supernova: Q('Supernova', '#ff8a6a', '#fff2e0', '#6ab0ff', ['#fff0c0', '#ff6a4a', '#5a6aff']), eventhorizon: Q('Event horizon', '#ffa24a', '#ffe8cc', '#ff5a2a', ['#ffc06a', '#a03a10', '#1a0a06'], { bg: '#000000' }), neptune: Q('Neptune', '#5a9aff', '#d8ecff', '#4af0e0', ['#6ac8ff', '#2a5aff', '#1a1a8a']),
    mars: Q('Mars', '#ff8050', '#ffdcc4', '#ffc46a', ['#ffb080', '#c84a20', '#5a1a14']), europa: Q('Europa', '#b8e0f0', '#ffffff', '#d89a7a', ['#e8f8ff', '#8ab8d8', '#a8684a']), titan: Q('Titan', '#f0c060', '#fff0c8', '#c07a3a', ['#ffe09a', '#d08a30', '#4a2a1a']), stardust: Q('Stardust', '#e0c8ff', '#ffffff', '#8ae0ff', ['#fff0ff', '#b89aff', '#6ac0ff']),
  },
  neon: {
    tokyo: Q('Tokyo rain', '#ff4a9a', '#8af0ff', '#4a8aff', ['#ff4a9a', '#6a3aff', '#4ae0ff']), arcade: Q('Arcade', '#ffe03d', '#ff5af0', '#3df0ff', ['#ffe03d', '#ff3da0', '#3d6aff']), laser: Q('Laser', '#ff3d6a', '#ffd0dc', '#3dffe0', ['#ff3d6a', '#ff3dd0', '#3dffe0']), acid: Q('Acid', '#a8ff3d', '#e8ffc8', '#ff3dd8', ['#d8ff3d', '#3dff8a', '#ff3dd8']),
    electric: Q('Electric', '#3d7aff', '#c8dcff', '#c8ff3d', ['#3df0ff', '#3d5aff', '#a03dff']), plasma: Q('Plasma', '#e05aff', '#ffe0ff', '#ff8a3d', ['#ff8a5a', '#e03dff', '#5a3dff']), club: Q('Night club', '#c84aff', '#ffc8f8', '#4affc0', ['#ff4ac8', '#7a2aff', '#2affc0']), hologram: Q('Hologram', '#8af8f0', '#ffe0fa', '#c8a0ff', ['#a0fff0', '#a0b0ff', '#ffa0e8']),
    circuit: Q('Circuit', '#2af0b0', '#d0fff0', '#ffd03d', ['#2af0b0', '#1a9a8a', '#ffd03d']), signal: Q('Signal', '#ff6a3d', '#ffffff', '#3dc8ff', ['#ff8a3d', '#ff3d5a', '#3dc8ff']),
  },
  nature: {
    jungle: Q('Jungle', '#5ae06a', '#e8ffc0', '#ffb03d', ['#b0ff5a', '#2aa84a', '#0a5a4a']), moss: Q('Moss', '#a8c86a', '#f0f8d8', '#6aa88a', ['#d0e88a', '#6a9a4a', '#2a4a3a']), lagoon: Q('Lagoon', '#3df0e8', '#e0fffc', '#ffd88a', ['#8affe8', '#1ab8d0', '#1a5aa8']), reef: Q('Coral reef', '#ff8a7a', '#d0fff8', '#3dd8d0', ['#ffa08a', '#ff6a8a', '#2ac8d0']),
    bamboo: Q('Bamboo', '#b8e08a', '#fbffe8', '#d8b06a', ['#d8f0a0', '#7ab86a', '#3a6a5a']), autumn: Q('Autumn', '#f0963d', '#ffe8c0', '#c84a3a', ['#ffc85a', '#e0602a', '#7a2a2a']), wheat: Q('Wheat', '#e8cc7a', '#fffae0', '#9ab86a', ['#fff0a8', '#d8a84a', '#7a8a4a']), orchid: Q('Orchid', '#d88af0', '#ffeaff', '#8ad8a0', ['#f0b0ff', '#a85ae0', '#4a8a6a']),
    storm: Q('Thunderstorm', '#8ab0d8', '#eef6ff', '#ffe86a', ['#a8c0e0', '#4a5a8a', '#1a2040']), tundra: Q('Tundra', '#a8d0c8', '#f4fffc', '#c8a88a', ['#d8f0e8', '#7aa8a8', '#4a5a6a']),
  },
  sweet: {
    bubblegum: Q('Bubblegum', '#ff8ad0', '#fff0fa', '#8ac8ff', ['#ffb0e0', '#ff7ac0', '#8ab8ff']), cotton: Q('Cotton candy', '#a8d8ff', '#ffe0f4', '#ffa8e0', ['#ffc0e8', '#c8b0ff', '#a0e0ff']), strawberry: Q('Strawberry', '#ff6a80', '#fff0e8', '#a8e08a', ['#ff9aa8', '#ff4a6a', '#a8304a']), blueberry: Q('Blueberry', '#7a8aff', '#e4e8ff', '#e08aff', ['#a0a8ff', '#5a4ae0', '#2a1a6a']),
    grape: Q('Grape', '#a86af0', '#f0e0ff', '#6af0a8', ['#d09aff', '#7a3ad0', '#2a1050']), melon: Q('Melon', '#ff8a7a', '#e0ffd0', '#7ae08a', ['#ffa890', '#ff6a7a', '#5ac87a']), lemon: Q('Lemonade', '#fff06a', '#ffffff', '#ffa86a', ['#fff8a0', '#ffd84a', '#ff9a6a']), caramel: Q('Caramel', '#e0a060', '#fff0dc', '#c86a5a', ['#ffd0a0', '#c87a3a', '#5a2a1a']),
    unicorn: Q('Unicorn', '#f0a8ff', '#ffffff', '#8affe8', ['#ffb0e0', '#b0a0ff', '#90ffe8']), matcha: Q('Matcha', '#b0d880', '#fffbea', '#e8a8a0', ['#d8f0a8', '#8ab860', '#4a6a4a']),
  },
  calm: {
    coffee: Q('Coffee', '#d8a878', '#fff4e4', '#a87a5a', ['#f0d0a8', '#a87a50', '#3a2418'], { bg: '#060403', panel: '#14100c' }), linen: Q('Linen', '#e0d0b8', '#ffffff', '#a8b8a0', ['#fff4e0', '#c8b8a0', '#6a6a60']), slate: Q('Slate', '#8ab4d8', '#f0f6fc', '#a0a8d8', ['#b0c8e0', '#5a7a9a', '#2a3a4a']), nordic: Q('Nordic', '#88c0d0', '#eceff4', '#b48ead', ['#a3e0d8', '#5e81ac', '#b48ead'], { good: '#a3be8c', warn: '#ebcb8b', bad: '#e07a84' }),
    sage: Q('Sage', '#a0c8a8', '#f4fff4', '#d0b890', ['#c8e8c8', '#7aa888', '#4a5a5a']), dusty: Q('Dusty rose', '#d8a0a8', '#fff0f0', '#a0a8c8', ['#f0c8c8', '#b07a8a', '#5a4a6a']), ash: Q('Ash', '#c0c4cc', '#ffffff', '#ff8a6a', ['#e0e4ec', '#8a8e98', '#3a3c44']), midnight: Q('Midnight', '#6a8aff', '#dce4ff', '#8a6aff', ['#6a8aff', '#2a3a9a', '#0a0a2a'], { bg: '#00000a' }),
    seaglass: Q('Sea glass', '#90e0d0', '#f0fffc', '#90b0e0', ['#c0fff0', '#6ac0b8', '#4a7aa0']), candle: Q('Candlelight', '#ffc080', '#fff4e0', '#d07a4a', ['#ffe0a0', '#e08a3a', '#4a1a0a'], { bg: '#050200' }),
  },
  retro: {
    amber: Q('Amber screen', '#ffb000', '#ffd880', '#ff7a00', ['#ffc83d', '#c87800', '#3a1a00'], { ink: '#ffe0a0', mist: '#c8923a', faint: '#8a6424', lines: '#d89a30', bg: '#040200', panel: '#0e0800' }), handheld: Q('Pocket green', '#a8c84a', '#e0f0a0', '#6a9a3a', ['#c8e06a', '#6a8a2a', '#1a3a1a'], { ink: '#dcec9c', mist: '#94b050', faint: '#647c38', panel: '#0a1006', bg: '#040702' }), cassette: Q('Cassette', '#ff7a4a', '#ffe8b0', '#4ac8b8', ['#ffc84a', '#ff5a4a', '#2a8a8a']), vhs: Q('VHS', '#5affe8', '#ffffff', '#ff4a6a', ['#ff4a6a', '#5a5aff', '#5affe8']),
    disco: Q('Disco', '#ff9ad8', '#fff0a0', '#8a7aff', ['#ffd84a', '#ff5ab0', '#6a4aff']), polaroid: Q('Polaroid', '#f0c8a0', '#fffaf0', '#7ab8c8', ['#ffe0c0', '#e09a8a', '#5a9ab0']), terminalblue: Q('Blue screen', '#7ab8ff', '#ffffff', '#ffffff', ['#8ac8ff', '#2a5ad8', '#0a1a6a'], { bg: '#000614', panel: '#040e28' }), diner: Q('Diner', '#ff6a7a', '#e0fff8', '#5ae0d0', ['#ff8a90', '#ff4a6a', '#4ad0c8']),
  },
  bold: {
    hazard: Q('Hazard', '#ffd800', '#ffffff', '#ff5a00', ['#ffe83d', '#ffa000', '#3a2a00'], { bg: '#000000', panel: '#0c0b06' }), rally: Q('Rally red', '#ff3a3a', '#ffffff', '#ffffff', ['#ff5a4a', '#c01a2a', '#2a0a10'], { bad: '#ffa03d' }), royal: Q('Royal blue', '#5a7aff', '#ffe8a0', '#ffd05a', ['#8aa0ff', '#3a4ae0', '#ffd05a']), jade: Q('Jade', '#2ad8a0', '#fff4d0', '#d8b04a', ['#6af0c0', '#1a9a78', '#d8b04a']),
    copper: Q('Copper', '#e88a5a', '#ffe8dc', '#5ac0b0', ['#ffb890', '#c05a2a', '#2a8a80']), venom: Q('Venom', '#8aff5a', '#f0ffe0', '#a03dff', ['#a8ff6a', '#3ac83a', '#7a1ad8']), phantom: Q('Phantom', '#ffffff', '#ffffff', '#ff3a4a', ['#ffffff', '#6a6a74', '#a01a2a'], { bg: '#000000', panel: '#0a0a0b' }), oilslick: Q('Oil slick', '#8ae8c8', '#ffe0f0', '#c88aff', ['#8affc0', '#6a8aff', '#ff8ac0'], { bg: '#000000' }),
  },
};
for (const l of Object.values(NEW)) for (const [k, q] of Object.entries(l)) {
  const made = grow(q.accent, { depth: 0.18 }).c; MORE_PALETTES[k] = { name: q.name, colors: q.sky, ice: q.accent };
  THEMES[k] = { name: q.name, sky: k, c: { ...made, accent: q.accent, heading: q.heading, keys: q.heading, extra: q.extra, ...q.c } };
}
// Where each belongs in the gallery.
export const FAMILIES = [['all', 'All'], ['fav', 'Favourites'], ['mine', 'Mine'], ['space', 'Space'], ['ice', 'Ice and sea'], ['neon', 'Neon'], ['nature', 'Nature'], ['fire', 'Fire and gold'], ['sweet', 'Sweet'], ['calm', 'Calm'], ['retro', 'Retro'], ['bold', 'Bold']];
const OLDER = { space: 'aurora polar nebula saturn obsidian deepspace ultraviolet cosmos halo moon', ice: 'glacier ocean arctic abyss blackice teal mint', neon: 'synth cyber vapor toxic', nature: 'green forest emerald sakura', fire: 'classic solar sunset gold lava blood ruby', sweet: 'rose candy peach lavender', calm: 'dusk paper graphite', retro: 'matrix ps2', bold: 'crimson' };
const FAMILY = {}; for (const [f, l] of Object.entries(OLDER)) for (const k of l.split(' ')) FAMILY[k] = f; for (const [f, l] of Object.entries(NEW)) for (const k in l) FAMILY[k] = f; for (const k of ['neptune', 'europa', 'lagoon', 'tundra', 'seaglass']) FAMILY[k] = 'ice'; for (const k of ['mars', 'autumn', 'candle', 'quasar', 'supernova', 'eventhorizon', 'copper']) FAMILY[k] = 'fire';
export const familyOf = (k) => FAMILY[k] || 'space';

// Themes you made (kept in the settings as { id, name, c, sky }) are found under "my:<id>".
export const mine = () => store.own?.themes?.mine || [];
export const themeOf = (k) => { if (String(k).startsWith('my:')) { const t = mine().find((x) => 'my:' + x.id === k); return t && { name: t.name, sky: 'theme', own: t, colors: t.sky, c: { ...base, ...t.c } }; } return THEMES[k]; };
export const allThemes = () => [...mine().map((t) => ['my:' + t.id, themeOf('my:' + t.id)]), ...Object.entries(THEMES)];

// The colours in use now: the theme, then your own changes on top.
export function colours(look) {
  const t = themeOf(look.theme) || THEMES.aurora;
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
