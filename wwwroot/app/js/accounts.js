// Accounts: adding, renaming and removing the Epic, Steam and Roblox sign-ins. Games and Settings both use this, and it
// listens all the time, because a sign-in can finish while you are somewhere else.
import { on, send, ask } from './host.js';
import { store, save, changed, id } from './store.js';
import { accounts } from './library.js';
import { question, confirm, menu, toast, fmt } from './ui.js';
import { sound } from './sound.js';

const tell = () => { save(); changed('accounts', 'games'); };
const naming = {};                       // the name typed for an Epic sign-in that is being saved
export const nameOf = { epic: (a) => a.name, steam: (a) => a.name || a.login, roblox: (a) => a.alias || a.displayName || a.username };
export const picOf = { epic: (a) => a.avatar || '', steam: (a) => a.avatar || '', roblox: (a) => a.head || '' };

// What to say under the name.
export const about = {
  epic: (a) => (store.epic.usable && store.epic.usable[a.id] === false ? 'Needs a sign-in' : store.epic.active === a.id ? 'Signed in now' : a.lastUsed ? `Last used ${fmt.ago(a.lastUsed)}` : 'Saved'),
  steam: (a) => (a.id === (store.steam.active || store.steam.signedIn) ? 'Signed in now' : a.lastUsed ? `Last used ${fmt.ago(a.lastUsed)}` : 'Saved by Steam'),
  roblox: (a) => `@${a.username}${a.lastPlayed ? `, played ${fmt.ago(a.lastPlayed)}` : ''}`,
};

// ---- Epic. skyvaint never sees a password: you sign in on Epic's own window, and the sign-in it leaves is kept.
async function saveEpic(known = '') {
  if (store.epic.installed === false) return toast('The Epic Games Launcher is not on this PC', 'bad');
  const v = await question({ title: 'Name this Epic account', text: 'Whoever the Epic Games Launcher is signed in as right now is saved under this name.', fields: [{ key: 'name', label: 'Name', value: known, hint: 'Main', need: true }], ok: 'Save it' });
  if (!v || !v.name) return; const same = accounts.epic().find((a) => a.name.trim().toLowerCase() === v.name.toLowerCase()), k = same ? same.id : id(); naming[k] = v.name; send('epicCapture', { id: k });
}
async function otherEpic() {
  if (!(await question({ title: 'Sign in to another Epic account', text: 'The Epic Games Launcher closes and opens again on its sign-in page. Sign in there with "Remember me" ticked; when it is in, you are asked to name the account. Accounts you already saved stay saved.', ok: 'Open Epic' }))) return;
  send('epicSignIn'); toast('Epic is opening. Sign in there.');
}
on('epicCaptured', (m) => {
  const name = naming[m.id] || Object.values(naming).pop() || 'Epic account'; for (const k in naming) delete naming[k];
  if (!m.ok) return toast(m.error || 'That account could not be saved', 'bad');
  const l = (store.cfg.epic.accounts ||= []), old = l.find((a) => a.id === m.id); if (old) old.epicId = m.epicId || old.epicId; else l.push({ id: m.id, name, epicId: m.epicId || '', avatar: '', lastUsed: 0 });
  store.epic.active = m.id; tell(); sound.play('star'); toast(old ? `${old.name} has the new sign-in` : `${name} is saved`, 'good'); if (m.warn) setTimeout(() => toast('Epic was not signed in with "Remember me", so it may ask again when you switch', 'bad'), 900);
});
on('epicSignedIn', (m) => { if (m.epic) store.epic = m.epic; saveEpic(); });
on('epicPrepared', (m) => { if (m.epic) store.epic = m.epic; changed('accounts'); toast(m.ok ? 'Epic is ready on that account' : m.error || 'Epic could not be switched', m.ok ? 'good' : 'bad'); });
on('epicFailed', (m) => toast(m.error, 'bad'));

// ---- Roblox: each account signs in on roblox.com in a window with a browser profile of its own.
function addRoblox(k) { send('robloxAddAccount', { id: k || id() }); toast('Sign in on the Roblox window that opened'); }
on('robloxAccountReady', (m) => {
  const l = (store.cfg.roblox.accounts ||= []), now = { userId: m.userId, username: m.username, displayName: m.displayName, head: m.head, body: m.body }, old = l.find((a) => a.id === m.id);
  if (old) Object.assign(old, now);
  else if (l.some((a) => a.userId === m.userId)) { send('robloxRemoveAccount', { id: m.id }); return toast(`@${m.username} is already here`, 'bad'); }
  else { l.push({ id: m.id, alias: '', lastPlayed: 0, ...now }); (store.cfg.roblox.selected ||= []).push(m.id); }
  tell(); sound.play('star'); toast(`${m.displayName || m.username} is signed in`, 'good');
});
on('robloxAccountCancelled', () => toast('The window was closed. Nothing was added.'));
on('robloxChecked', (m) => { const a = accounts.roblox().find((x) => x.id === m.id), n = a ? nameOf.roblox(a) : 'That account'; toast(m.ok ? `${n} is signed in and ready` : `${n}: ${m.error}`, m.ok ? 'good' : 'bad'); });

export const add = {
  epic: (at) => menu(at, [{ icon: 'check', label: 'Save the one signed in now', sub: 'Whoever the Epic launcher is using', run: () => saveEpic() }, { icon: 'plus', label: 'Sign in to another account', sub: 'On Epic\'s own window', run: otherEpic }]),
  steam: () => { send('steamAddAccount'); toast('Steam is opening. Sign in there, with "Remember me" ticked.'); },
  roblox: () => addRoblox(),
};

async function picture(a, key) { const f = await ask('pickFile', { kind: 'image' }, { reply: 'filePicked', wait: 0 }); if (f.url) { a[key] = f.url; tell(); } }
export async function rename(kind, a) {
  const v = await question({ title: 'Name', text: kind === 'roblox' ? `Shown instead of @${a.username}, only here.` : '', fields: [{ key: 'name', label: 'Name', value: nameOf[kind](a), hint: kind === 'roblox' ? a.displayName : '' }] });
  if (!v) return; if (kind === 'roblox') a.alias = v.name; else if (v.name) a.name = v.name; tell();
}
async function drop(kind, a) {
  const n = nameOf[kind](a); if (!(await confirm(`Remove ${n}?`, kind === 'epic' ? 'The sign-in kept for it is removed from this PC. The Epic account itself is untouched.' : 'Its sign-in here is removed. The Roblox account itself is untouched.', 'Remove it'))) return;
  const c = store.cfg[kind]; c.accounts = c.accounts.filter((x) => x !== a); if (c.selected) c.selected = c.selected.filter((x) => x !== a.id); send(kind === 'epic' ? 'epicRemove' : 'robloxRemoveAccount', { id: a.id }); tell();
}
// Everything you can do with one account.
export function manage(kind, a, at) {
  menu(at, kind === 'steam' ? [{ icon: 'swap', label: 'Switch Steam to this account', run: () => send('steamSwitch', { id: a.id }) }, { head: 'Steam keeps this list itself. Remove an account in Steam\'s own sign-in window.' }]
    : [
      { icon: 'edit', label: 'Rename', run: () => rename(kind, a) }, { icon: 'image', label: 'Picture', run: () => picture(a, kind === 'epic' ? 'avatar' : 'head') },
      kind === 'epic' && { icon: 'swap', label: 'Switch Epic to this account', sub: 'Without starting a game', run: () => { send('epicPrepare', { id: a.id }); toast(`Switching Epic to ${a.name}`); } },
      kind === 'epic' && { icon: 'reload', label: 'Save its sign-in again', sub: 'While Epic is signed in as this one', run: () => { naming[a.id] = a.name; send('epicCapture', { id: a.id }); } },
      kind === 'roblox' && { icon: 'check', label: 'Check its sign-in', run: () => send('robloxCheck', { id: a.id }) },
      kind === 'roblox' && { icon: 'reload', label: 'Sign in again', run: () => addRoblox(a.id) }, '-',
      { icon: 'trash', label: 'Remove', danger: true, run: () => drop(kind, a) },
    ], { side: 'left' });
}
