// Your own keys for things on the page. The standard ones can be changed or switched off in Settings, Keys.
import { store } from './store.js';

// [id, name, sentence, the standard key, what it does]
export const ACTIONS = [
  ['back', 'Back', 'One step back. Escape and Backspace do the same', 'F7'], ['home', 'Main menu', 'Out of any place at once, also out of a web page or a full screen video', 'F9'],
  ['quick', 'Quick panel', 'Modes, themes, sounds and timers at the side', 'Ctrl+J'], ['theme', 'Another theme', 'Picked at random from the ones you allow', 'Ctrl+Shift+T'], ['nextTheme', 'Next theme', '', 'off'], ['scene', 'Next scene', 'The background behind everything', 'Ctrl+Shift+B'], ['stream', 'Streamer mode', 'Hides names and amounts', 'Ctrl+Shift+S'],
  ['ambience', 'Ambience on or off', 'Your own mix of sounds', 'Ctrl+Shift+A'], ['mute', 'Mute skyvaint utility', '', 'Ctrl+Shift+M'], ['mode', 'Leave the mode', 'Everything goes back as it was', 'off'], ['rest', 'Rest', 'The planet becomes a clock', 'Ctrl+Shift+R'], ['random', 'Pick a game for me', '', 'Ctrl+Shift+G'], ['last', 'Play the last game again', '', 'Ctrl+Shift+L'],
  ['timer', 'New timer', '', 'Ctrl+Shift+D'], ['hide', 'Hide to the tray', '', 'F10'], ['quit', 'Quit', 'Asks first', 'Ctrl+Q'], ['settings', 'Settings', '', 'Ctrl+,'], ['notes', 'Notes', 'Opens the quick panel at your notes', 'off'],
];
const name = (e) => ({ Home: 'Home', End: 'End', Insert: 'Insert', Delete: 'Delete', PageUp: 'PageUp', PageDown: 'PageDown', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backquote: '`', Comma: ',', Period: '.' }[e.code] || (/^F\d+$/.test(e.code) ? e.code : /^(?:Key|Digit)(.)$/.exec(e.code)?.[1]));
export const said = (e) => { const n = name(e); return n ? [...[e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win'].filter(Boolean), n].join('+') : ''; };
export const keyOf = (k) => store.own.keys[k] || ACTIONS.find((a) => a[0] === k)[3];
export const run = {}; // filled by main.js
export function press(e) { if (!(e.ctrlKey || e.altKey || e.metaKey || /^F\d+$/.test(e.code)) || e.repeat || e.getModifierState?.('AltGraph') || !store.cfg.skyvaint?.keys) return false; const s = said(e); if (!s) return false; const a = ACTIONS.find((x) => keyOf(x[0]) === s); if (!a || !run[a[0]]) return false; e.preventDefault(); run[a[0]](); return true; }
