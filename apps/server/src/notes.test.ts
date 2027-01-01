import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventType } from '@ag-ui/core';
import { forgetSession, sessionPaths } from './agent-history.js';
import { Notes } from './notes.js';
import { redact } from './redact.js';

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';

test('redact: chiavi, credenziali e contatti', () => {
  const gone = ['valore-del-portachiavi', 'sk-proj-abcdefghij1234567890', 'eyJhbGciOiJI.eyJzdWIiOiIx.abc-123', 'ghp_abcdefghijklmnopqrst1234', 'Passw0rd!x', 'segreto99', 'mario@example.com', '+49 151 23456789', 'DE89 3704 0044 0532 0130 00'];
  const text = `a ${gone[0]} b ${gone[1]} c ${gone[2]} d ${gone[3]} https://u:${gone[4]}@host/x?access_token=${gone[5]} ${gone[6]} tel ${gone[7]} ${gone[8]}`;
  const out = redact(text, ['valore-del-portachiavi']);
  for (const g of gone) assert.ok(!out.includes(g), `${g} resta in: ${out}`);
});

test('redact: il testo tecnico resta', () => {
  const s = 'Porta 3095, commit 083de35, versione 2.1.358, 2026-12-28 15:49:58, file apps/server/src/threads.ts:487, token usati: 660, id 7e799fcd-cad4-4a63-89b0-bf6f917dad34';
  assert.equal(redact(s), s);
});

test('forgetSession: cancella solo la sessione indicata', async () => {
  const home = mkdtempSync(join(tmpdir(), 'agi-hist-'));
  const p = join(home, '.claude', 'projects', '-tmp-x');
  mkdirSync(join(p, ID, 'subagents'), { recursive: true });
  mkdirSync(join(p, 'memory'));
  for (const f of [`${ID}.jsonl`, `${OTHER}.jsonl`, 'memory/MEMORY.md', `${ID}/subagents/a.jsonl`]) writeFileSync(join(p, f), 'x');
  const d = join(home, '.codex', 'sessions', '2027', '01', '01');
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, `rollout-2027-${ID}.jsonl`), 'x');
  writeFileSync(join(d, `rollout-2027-${OTHER}.jsonl`), 'x');
  await forgetSession('claude', ID, home);
  await forgetSession('codex', ID, home);
  assert.deepEqual(readdirSync(p).sort(), [`${OTHER}.jsonl`, 'memory']);
  assert.deepEqual(readdirSync(d), [`rollout-2027-${OTHER}.jsonl`]);
  assert.deepEqual(sessionPaths('claude', '../../memory/aaaaaaaaaa', home), []);
});

test('forgetSession: agy toglie conversazione e voce nello stato', async () => {
  const home = mkdtempSync(join(tmpdir(), 'agi-agy-'));
  const state = join(home, '.local', 'state', 'agicloud');
  const conv = join(home, '.gemini', 'antigravity-cli', 'conversations');
  mkdirSync(state, { recursive: true });
  mkdirSync(conv, { recursive: true });
  writeFileSync(join(state, 'agy-sessions.json'), JSON.stringify({ [ID]: { conversationId: OTHER }, altra: {} }));
  writeFileSync(join(conv, `${OTHER}.db`), 'x');
  await forgetSession('agy', ID, home);
  assert.equal(existsSync(join(conv, `${OTHER}.db`)), false);
  assert.deepEqual(JSON.parse(readFileSync(join(state, 'agy-sessions.json'), 'utf8')), { altra: {} });
});

function setup(summarize: (s: string, i: string) => Promise<string>, projects = ['/p/uno']) {
  const dir = mkdtempSync(join(tmpdir(), 'agi-note-'));
  const msg = (id: string, role: string, text: string) => [
    { type: EventType.TEXT_MESSAGE_START, messageId: id, role },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId: id, delta: text },
  ];
  const thread = (id: string, cwd = '/p/uno', extra = {}) =>
    ({ id, resting: true, saveMeta() {}, events: [...msg('1', 'user', 'sposta il pulsante, chiave SEGRETISSIMA'), ...msg('2', 'assistant', 'fatto')], meta: { id, cwd, agentId: 'claude', title: 'Pulsante', updatedAt: 1000, ...extra } }) as any;
  const threads: any[] = [];
  const store = { all: () => threads, find: (id: string) => threads.find((t) => t.id === id) } as any;
  const settings = { notes: () => ({ projects, dir, since: 500 }), vaultSecrets: () => ['SEGRETISSIMA'] } as any;
  return { dir, threads, thread, notes: new Notes(store, settings, summarize) };
}
const LATER = 1000 + 10 * 24 * 3_600_000;

test('note: scritta una volta, letta dalle conversazioni nuove, cancellata con la sua', async () => {
  const inputs: string[] = [];
  const { dir, threads, thread, notes } = setup(async (_s, i) => (inputs.push(i), '## Fatto\nPulsante spostato, SEGRETISSIMA'));
  const a = thread(ID);
  threads.push(a);
  await notes.sweep(1001); // ancora fresca
  assert.equal(inputs.length, 0);
  await notes.sweep(LATER);
  await notes.sweep(LATER);
  assert.equal(inputs.length, 1);
  assert.ok(!inputs[0]!.includes('SEGRETISSIMA'));
  const saved = readFileSync(join(dir, 'uno', `${ID}.md`), 'utf8');
  assert.ok(saved.includes('Pulsante spostato') && !saved.includes('SEGRETISSIMA'));
  assert.ok(notes.contextFor(thread(OTHER)).includes('Pulsante spostato'));
  assert.equal(notes.contextFor(a), ''); // non la propria
  assert.ok(notes.ownContext(a).includes('Pulsante spostato'));
  assert.equal(notes.contextFor(thread(OTHER, '/altro/uno')), ''); // stesso nome, altro progetto
  notes.remove(a);
  assert.equal(notes.contextFor(thread(OTHER)), '');
});

test('note: escluse disattivate, vecchie, affidate e al lavoro; NIENTE non crea file', async () => {
  let calls = 0;
  const { dir, threads, thread, notes } = setup(async () => (calls++, 'NIENTE'));
  threads.push(thread('a', '/p/due'), thread('b', '/p/uno', { updatedAt: 400 }), thread('c', '/p/uno', { parentId: 'x' }), { ...thread('d'), resting: false });
  for (let i = 0; i < 4; i++) await notes.sweep(LATER);
  assert.equal(calls, 0);
  threads.push(thread(ID));
  await notes.sweep(LATER);
  await notes.sweep(LATER);
  assert.equal(calls, 1);
  assert.deepEqual(readdirSync(dir), []);
});

test('note: errore riprovato piu\' tardi; conversazione eliminata durante il riassunto: niente nota', async () => {
  let calls = 0;
  const s = setup(async () => {
    if (++calls === 1) throw new Error('limite');
    s.threads.length = 0;
    return '## Fatto\nx';
  });
  s.threads.push(s.thread(ID));
  await s.notes.sweep(LATER);
  await s.notes.sweep(LATER);
  assert.equal(calls, 1);
  await s.notes.sweep(LATER + 7 * 3_600_000);
  assert.equal(calls, 2);
  assert.deepEqual(readdirSync(s.dir), []);
});
