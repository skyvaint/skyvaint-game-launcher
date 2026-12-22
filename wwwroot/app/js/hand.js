// Giving a written brief to Claude, in the app or in Claude Code, or copying it for any other AI. Used by Classes.
import { need, codexNeed, connectClaude } from './wizard.js';
import { send } from './host.js';
import * as mcp from './mcp.js';
import { sound } from './sound.js';
import { button, toast } from './ui.js';

// text(): the brief, or null when something is missing (and it has said so).
export function handButtons(text, name) {
  const hand = async (agent) => {
    const brief = text(); if (!brief) return; const m = await mcp.query('agentStart', { agent, model: '', effort: '', folder: '', mcp: [], command: '', brief, name }, 'agentStarted').catch((e) => ({ ok: false, text: e.message }));
    sound.play(m.ok ? 'open' : 'error'); toast(m.text || (m.ok ? 'Started' : 'It didn\u2019t start'), m.ok ? 'good' : 'bad', m.get ? { label: 'Connect Claude', run: () => connectClaude() } : undefined);
  };
  return [
    button('Open in Claude', () => hand('claude-app'), { main: true, ic: 'out' }),
    button('Copy for any AI', () => { const t = text(); if (!t) return; send('copyText', { text: t }); sound.play('pick'); toast('Copied. Paste it into the AI you like.', 'good'); }, { ic: 'copy' }),
    button('In Claude Code', () => text() && need('Anthropic.ClaudeCode', 'Claude Code teaches you in a terminal window. The Claude app can open the same prompt too.', () => hand('claude-code'), { done: 'Start Claude Code', instead: ['Use the Claude app', () => hand('claude-app')] }), { quiet: true, ic: 'term' }),
    button('In Codex', () => text() && codexNeed(() => hand('codex')), { quiet: true, ic: 'term' }),
    button('Connect Claude', () => connectClaude(), { quiet: true, ic: 'plug', tip: 'Install it and sign in' }),
  ];
}
