// Toglie chiavi e dati personali riconoscibili da un testo, prima di salvarlo o mandarlo a un modello.
// Riconosce formati precisi: nomi e indirizzi scritti a parole non si possono trovare cosi'.

const RULES: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[CHIAVE]'],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?/g, '[CHIAVE]'],
  [/\b(?:sk|pk|rk|whsec|ghp|gho|ghu|ghs|ghr|github_pat|glpat|xox[abeoprs]|xkeysib|hf|npm|apify_api|AIza|AKIA|ASIA)[-_]?[\w-]{16,}/g, '[CHIAVE]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{12,}/gi, '$1 [CHIAVE]'],
  // Credenziali dentro un indirizzo: https://utente:password@host
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, '$1[CHIAVE]@'],
  // nome=valore / "nome": "valore"
  [/((?:[\w-]*(?:token|secret|password|passwd|api[_-]?key|access[_-]?key|private[_-]?key))["']?\s*[:=]\s*["']?)(?!\[CHIAVE\])[^\s"'&,;<>`]{6,}/gi, '$1[CHIAVE]'],
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, '[EMAIL]'],
  [/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g, '[IBAN]'],
  [/(?<![\w.+-])(?:\+|00)\d{1,3}[ ./-]?(?:\(?\d{2,5}\)?[ ./-]?){2,5}\d{2,}(?![\w-])/g, '[TELEFONO]'],
];

/** secrets: valori esatti da togliere (es. quelli del portachiavi) */
export function redact(text: string, secrets: string[] = []): string {
  let out = text;
  // I piu' lunghi prima: uno puo' contenerne un altro
  for (const s of [...new Set(secrets)].filter((s) => s.length >= 6).sort((a, b) => b.length - a.length)) out = out.split(s).join('[CHIAVE]');
  for (const [re, to] of RULES) out = out.replace(re, to);
  return out;
}
