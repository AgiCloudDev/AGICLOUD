import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCodexLogin, parseOpencodeLogin } from './settings.js';

test('parseOpencodeLogin: formato v2+ con righe stored/env', () => {
  const out = [
    'OpenCode    Proseo                      stored',
    'OpenCode    Proseo                      stored',
    'OpenCode    API key                     stored',
    'OpenRouter  API key                     stored',
  ].join('\n');
  assert.deepEqual(parseOpencodeLogin(out), { state: 'ok', detail: '4 provider collegati' });
  assert.deepEqual(parseOpencodeLogin('OpenRouter  API key  env\n'), { state: 'ok', detail: '1 provider collegato' });
});

test('parseOpencodeLogin: vecchio formato "N credentials" e vuoto', () => {
  assert.deepEqual(parseOpencodeLogin('└  2 credentials\n'), { state: 'ok', detail: '2 provider collegati' });
  assert.deepEqual(parseOpencodeLogin('└  0 credentials\n'), { state: 'missing', detail: 'Nessun provider: solo modelli gratuiti' });
  assert.deepEqual(parseOpencodeLogin(''), { state: 'missing', detail: 'Nessun provider: solo modelli gratuiti' });
});

test('parseCodexLogin: API key v0.169+, OAuth ChatGPT, e non collegato', () => {
  assert.deepEqual(
    parseCodexLogin('API key configured - sk-proj-***3yGMA\nAuthentication is checked when you send a request.\n'),
    { state: 'ok', detail: 'Chiave API' },
  );
  assert.deepEqual(parseCodexLogin('Logged in using an API key\n'), { state: 'ok', detail: 'Chiave API' });
  assert.deepEqual(parseCodexLogin('Logged in using ChatGPT\n'), { state: 'ok', detail: 'Account ChatGPT' });
  assert.deepEqual(parseCodexLogin('Not logged in\n'), { state: 'missing', detail: 'Non collegato' });
  assert.deepEqual(parseCodexLogin(''), { state: 'missing', detail: 'Non collegato' });
});
