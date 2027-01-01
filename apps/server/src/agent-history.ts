// Copia della conversazione tenuta dall'agente stesso (fuori da AgiCloud), per farlo ricordare alla ripresa.
// "Elimina" deve cancellare anche quella: altrimenti il testo resterebbe sul disco all'insaputa dell'utente.

import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { opencodeBin } from '@agicloud/bridge';

/** Solo id semplici: finiscono nei percorsi da cancellare */
const SAFE_ID = /^[A-Za-z0-9_-]{16,80}$/;

const ls = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

/** File e cartelle che l'agente tiene per una sessione (solo quelli che esistono) */
export function sessionPaths(agentId: string, sessionId: string, home = homedir()): string[] {
  if (!SAFE_ID.test(sessionId)) return [];
  let found: string[] = [];
  if (agentId === 'claude') {
    const root = join(home, '.claude');
    found = [
      ...ls(join(root, 'projects')).flatMap((p) => [join(root, 'projects', p, `${sessionId}.jsonl`), join(root, 'projects', p, sessionId)]),
      join(root, 'file-history', sessionId),
      join(root, 'session-env', sessionId),
    ];
  } else if (agentId === 'cursor') {
    found = [join(home, '.cursor', 'acp-sessions', sessionId)];
  } else if (agentId === 'codex') {
    // ~/.codex/sessions/AAAA/MM/GG/rollout-<data>-<id>.jsonl
    const root = join(home, '.codex', 'sessions');
    for (const y of ls(root))
      for (const m of ls(join(root, y)))
        for (const d of ls(join(root, y, m)))
          for (const f of ls(join(root, y, m, d))) if (f.endsWith(`-${sessionId}.jsonl`)) found.push(join(root, y, m, d, f));
  } else if (agentId === 'agy') {
    const id = agySessions(home)[sessionId]?.conversationId;
    if (id && SAFE_ID.test(id)) {
      const root = join(home, '.gemini', 'antigravity-cli');
      found = [
        ...['', '-wal', '-shm'].map((s) => join(root, 'conversations', `${id}.db${s}`)),
        join(root, 'brain', id),
        join(root, 'annotations', `${id}.pbtxt`),
      ];
    }
  }
  return found.filter((p) => existsSync(p));
}

const agyFile = (home: string) => join(home, '.local', 'state', 'agicloud', 'agy-sessions.json');

function agySessions(home: string): Record<string, { conversationId?: string | null }> {
  try {
    return JSON.parse(readFileSync(agyFile(home), 'utf8'));
  } catch {
    return {};
  }
}

/** Cancella la copia dell'agente. Lancia un errore se qualcosa resta sul disco */
export async function forgetSession(agentId: string, sessionId: string, home = homedir()): Promise<void> {
  if (!SAFE_ID.test(sessionId)) return;
  for (const p of sessionPaths(agentId, sessionId, home)) rmSync(p, { recursive: true, force: true });
  if (agentId === 'agy') {
    const all = agySessions(home);
    if (all[sessionId]) {
      delete all[sessionId];
      const tmp = `${agyFile(home)}.tmp`;
      writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 });
      renameSync(tmp, agyFile(home));
    }
  }
  // OpenCode tiene tutto in un database: si passa dal suo comando
  if (agentId === 'opencode') {
    await new Promise<void>((res, rej) => {
      execFile(opencodeBin(), ['session', 'delete', sessionId], { timeout: 20_000 }, (err, _out, stderr) => {
        if (!err || /not found/i.test(`${stderr} ${err.message}`)) res();
        else rej(new Error(stderr.trim().split('\n').pop() || err.message));
      });
    });
  }
}
