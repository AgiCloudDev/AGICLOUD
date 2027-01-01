// Prova UI via browserless (vedi run.sh): login, conversazione demo, permesso, screenshot desktop + mobile, axe
import { mkdirSync, writeFileSync } from 'node:fs';
const OUT = process.env.OUT || 'ui-check-out';
mkdirSync(OUT, { recursive: true });
const DARK = process.env.DARK === '1';
const code = `
export default async function ({ page }) {
  const out = { steps: [], shots: {}, axe: {} };
  const BASE = '${process.env.BASE || 'http://agicloud-uitest:3095/'}';
  await page.setBypassCSP(true);
  out.console = [];
  page.on('console', (m) => { if (m.type() === 'error') out.console.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => out.console.push('PAGEERROR ' + String(e).slice(0, 300)));
  await page.evaluateOnNewDocument(() => localStorage.setItem('agicloud.lang', '${process.env.LANGCODE || 'it'}'));
  ${DARK ? "await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);" : ''}
  const runAxe = async (label) => {
    await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js' });
    const r = await page.evaluate(async () => {
      const res = await axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice'] });
      return res.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, target: v.nodes.slice(0,3).map(n => n.target.join(' ')), detail: v.nodes.slice(0,2).map(n => (n.html || '').slice(0,120) + ' | ' + (n.any?.[0]?.message || '')) }));
    });
    out.axe[label] = r;
  };
  const shot = async (label) => { out.shots[label] = await page.screenshot({ encoding: 'base64', captureBeyondViewport: false }); };

  try {
  await page.setViewport({ width: 1366, height: 860 });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[type=password]');
  await runAxe('login');
  await shot('login');
  await page.type('input[type=password]', '${process.env.TOKEN || 'prova-locale-123'}');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dash');
  out.steps.push('login ok');
  await runAxe('welcome');
  await shot('welcome');

  await page.click('.new-btn');
  await page.waitForSelector('dialog[open]');
  await page.click('input[value=demo]');
  await page.waitForSelector('.dir-btn');
  await page.click('.dir-btn');
  await page.waitForFunction(() => document.querySelector('.browser-path')?.textContent.startsWith('/'));
  await page.$eval('dialog input.mono-input', (el) => { el.value = ''; });
  await page.type('dialog input.mono-input', '/tmp/proj/demo');
  await shot('dialog');
  await runAxe('dialog');
  await page.click('dialog .btn.primary');
  await page.waitForSelector('.chat');
  await page.waitForFunction(() => document.querySelector('.status')?.textContent.includes('Pronto'), { timeout: 20000 });
  out.steps.push('thread pronto');
  // Impostazioni dell'agente e comandi slash
  await page.waitForSelector('.config-bar select');
  out.configLabels = await page.$$eval('.config-bar .cfg-name', (els) => els.map((e) => e.textContent));
  const modelSelect = (await page.$$('.config-bar select'))[1];
  await modelSelect.select('lento');
  await page.waitForFunction(() => document.querySelectorAll('.config-bar select')[1]?.value === 'lento');
  // Tendina lunga: il campo Cerca mostra i risultati e Invio sceglie il primo
  await page.click('.config-toggle');
  await page.type('.config-panel .cfg-filter', 'prova 7');
  await page.waitForSelector('.cfg-results [role=option]');
  out.searchResults = await page.$$eval('.cfg-results [role=option]', (els) => els.map((e) => e.textContent));
  await shot('search-select');
  await runAxe('search-select');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.config-bar select')[1]?.value === 'prova-7');
  await (await page.$$('.config-bar select'))[1].select('lento');
  await page.waitForFunction(() => document.querySelectorAll('.config-bar select')[1]?.value === 'lento');
  await page.click('.config-toggle');
  await page.type('.composer textarea', '/pi');
  await page.waitForSelector('.suggestions [role=option]');
  out.suggestions = await page.$$eval('.suggestions .suggestion-name', (els) => els.map((e) => e.textContent));
  await shot('commands');
  await runAxe('commands');
  await page.keyboard.press('Escape');
  await page.$eval('.composer textarea', (el) => { el.focus(); });
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.type('.composer textarea', 'Crea un file di prova');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.permission:not(.is-resolved) button', { timeout: 20000 });
  out.steps.push('permesso richiesto');
  out.liveAssertive = await page.evaluate(() => document.querySelector('[aria-live=assertive]')?.textContent);
  await shot('permission');
  await runAxe('permission');
  await page.click('.permission .btn.primary');
  await page.waitForFunction(() => document.querySelector('.status')?.textContent.includes('Pronto') && document.querySelectorAll('.from-assistant').length >= 2, { timeout: 20000 });
  out.steps.push('turno completato');
  out.diff = await page.evaluate(() => ({
    stat: document.querySelector('.diff-stat')?.textContent,
    add: document.querySelectorAll('.diff .dl-add').length,
    del: document.querySelectorAll('.diff .dl-del').length,
  }));
  out.livePolite = await page.evaluate(() => document.querySelector('[aria-live=polite]')?.textContent);
  await page.evaluate(() => document.querySelectorAll('details.tool')[0]?.setAttribute('open',''));
  await shot('done');
  await runAxe('done');

  // Telefono
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('.from-assistant').length >= 2, { timeout: 20000 });
  out.mobile = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    sidebarVisible: getComputedStyle(document.querySelector('.sidebar')).visibility,
  }));
  await shot('mobile-chat');
  await page.click('.menu-btn');
  await new Promise(r => setTimeout(r, 400));
  out.mobileDrawer = await page.evaluate(() => ({
    expanded: document.querySelector('.menu-btn').getAttribute('aria-expanded'),
    focused: document.activeElement?.className, mainInert: document.querySelector('main').inert,
  }));
  await shot('mobile-drawer');
  await runAxe('mobile-drawer');
  await page.keyboard.press('Escape');
  await new Promise(r => setTimeout(r, 300));
  out.afterEsc = await page.evaluate(() => ({ expanded: document.querySelector('.menu-btn').getAttribute('aria-expanded'), focused: document.activeElement?.className }));
  // Allegati: file nascosto + invio, l'agente demo rimanda il testo ricevuto
  await page.evaluate(() => {
    const input = document.querySelector('.composer input[type=file]');
    const dt = new DataTransfer();
    dt.items.add(new File(['ciao dal file'], 'nota prova.txt', { type: 'text/plain' }));
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    dt.items.add(new File([png], 'pixel.png', { type: 'image/png' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelectorAll('.attach-list.pending .attach-chip.is-ready').length === 2, { timeout: 10000 });
  await shot('attach-pending');
  await runAxe('attach-pending');
  await page.type('.composer textarea', 'Leggi gli allegati');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.attach-list.sent .attach-chip').length === 2, { timeout: 10000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.from-assistant')].some((m) => m.textContent.includes('.agicloud/uploads/')), { timeout: 15000 });
  out.attachEcho = await page.evaluate(() => [...document.querySelectorAll('.from-assistant')].pop().textContent.slice(0, 300));
  out.steps.push('allegati ok');
  await shot('attach-sent');

  // Organizzazione conversazioni (desktop): ricerca nel testo, rinomina, fissa, archivia
  await page.setViewport({ width: 1366, height: 860 });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.thread-search input');
  await page.type('.thread-search input', 'allegati');
  await page.waitForFunction(() => document.querySelector('.thread-snippet')?.textContent.includes('allegati'), { timeout: 10000 });
  out.searchSnippet = await page.$eval('.thread-snippet', (e) => e.textContent.slice(0, 80));
  await page.$eval('.thread-search input', (el) => { el.value = ''; });
  await page.click('.thread-search input', { clickCount: 3 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.thread-snippet'));
  await page.click('.thread-more');
  await page.waitForSelector('.thread-menu');
  await shot('thread-menu');
  await runAxe('thread-menu');
  await page.click('.thread-menu button:nth-child(1)');
  await page.waitForSelector('.rename-form input');
  await page.$eval('.rename-form input', (el) => { el.select(); });
  await page.keyboard.type('Titolo rinominato');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('.thread-title')].some((e) => e.textContent.includes('Titolo rinominato')), { timeout: 5000 });
  await page.click('.thread-more');
  await page.click('.thread-menu button:nth-child(2)');
  await page.waitForFunction(() => [...document.querySelectorAll('.sidebar-title')].some((e) => e.textContent.includes('Fissate')), { timeout: 5000 });
  await page.click('.thread-more');
  await page.click('.thread-menu button:nth-child(3)');
  await page.waitForSelector('.archived-toggle', { timeout: 5000 });
  out.archivedToggle = await page.$eval('.archived-toggle', (e) => e.textContent);
  await page.click('.archived-toggle');
  await shot('thread-archived');
  await runAxe('thread-archived');
  out.steps.push('conversazioni organizzate');

  // Home: elenco completo delle conversazioni
  await page.setViewport({ width: 1366, height: 860 });
  await page.goto(BASE + '#', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[aria-controls="dash-chat-list"]', { timeout: 10000 });
  await page.click('[aria-controls="dash-chat-list"]');
  await page.waitForSelector('#dash-chat-list .thread-search input', { timeout: 5000 });
  if (await page.$eval('#dash-chat-list ul[hidden]', (e) => getComputedStyle(e).display) !== 'none') throw new Error('archiviate chiuse ma visibili');
  await shot('home-all-chats');
  await runAxe('home-all-chats');
  out.steps.push('home: tutte le conversazioni');

  // Impostazioni
  await page.setViewport({ width: 1366, height: 860 });
  await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.agent-card', { timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.agent-card h3')].some((h) => h.textContent.startsWith('Demo')), { timeout: 30000 });
  out.settingsFirstBadges = await page.$$eval('.agent-card .badge', (b) => b.map((e) => e.textContent));
  // Le schede appaiono subito con "Controllo…": si aspetta lo stato vero
  await page.waitForFunction(() => !document.querySelector('.badge-checking'), { timeout: 30000 });
  out.settingsAgents = await page.$$eval('.agent-card', (cards) => cards.map((c) => c.querySelector('h3').textContent + ': ' + c.querySelector('.badge').textContent));
  out.demoDefaults = await page.$$eval('.agent-card', (cards) => {
    const demo = cards.find((c) => c.querySelector('h3').textContent.startsWith('Demo'));
    return demo ? [...demo.querySelectorAll('.defaults select')].length : -1;
  });
  await shot('settings');
  await runAxe('settings');
  await page.click('.settings-nav a[href="#/settings/chiavi"]');
  await page.waitForSelector('.add-key input.mono-input');
  out.settingsFocus = await page.evaluate(() => document.activeElement?.textContent.trim());
  await page.type('.add-key input.mono-input', 'FAL_KEY');
  await page.type('.add-key input[type=password]', 'chiave-finta-9876');
  await page.click('.add-key .btn.primary');
  await page.waitForSelector('.vault-item');
  out.vault = await page.$eval('.vault-list', (el) => el.textContent);
  out.vaultLeak = (await page.content()).includes('chiave-finta');
  // Aspetto: tema scuro scelto a mano, poi di nuovo automatico
  await page.click('.settings-nav a[href="#/settings/generale"]');
  await page.waitForSelector('.general-form input', { timeout: 5000 });
  await shot('settings-general');
  await runAxe('settings-general');
  await page.click('.settings-nav a[href="#/settings/aspetto"]');
  await page.waitForSelector('.choice input[value=dark]');
  await page.click('.choice input[value=dark]');
  out.themeChosen = await page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]);
  await shot('settings-theme');
  await runAxe('settings-theme');
  await page.click('.choice input[value=system]');
  out.themeReset = await page.evaluate(() => document.documentElement.dataset.theme ?? 'system');
  // Plugin: spegnendo Design la sua sezione sparisce dal menu, riaccendendolo torna
  await page.click('.settings-nav a[href="#/settings/plugin"]');
  await page.waitForSelector('.plugin-card .switch input');
  await shot('settings-plugins');
  await runAxe('settings-plugins');
  await page.click('.plugin-card .switch input');
  await page.waitForFunction(() => ![...document.querySelectorAll('.section-btn')].some((b) => b.textContent.includes('Design')), { timeout: 5000 });
  await page.click('.plugin-card .switch input');
  await page.waitForFunction(() => [...document.querySelectorAll('.section-btn')].some((b) => b.textContent.includes('Design')), { timeout: 5000 });
  out.pluginToggle = 'ok';
  // PII: installazione (controlla il motore), anonimizzazione di un testo, dati trovati
  await page.waitForSelector('.plugin-card');
  const piiInstall = await page.evaluateHandle(() => [...document.querySelectorAll('.plugin-card')].find((c) => c.querySelector('h3').textContent === 'PII')?.querySelector('.btn.primary'));
  await piiInstall.click();
  await page.waitForFunction(() => [...document.querySelectorAll('.section-btn')].some((b) => b.textContent.includes('PII')), { timeout: 15000 });
  await page.goto(BASE + '#/pii', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pii textarea');
  await page.type('.pii textarea', 'Mario Rossi, codice fiscale RSSMRA80A01H501U, scrive da mario.rossi@example.com');
  await page.click('.pii .btn.primary');
  await page.waitForSelector('.pii-out', { timeout: 60000 });
  out.piiText = await page.$eval('.pii-out', (e) => e.textContent);
  await page.click('.pii-views .btn:nth-child(3)');
  await page.waitForSelector('.pii-table');
  await shot('pii');
  await runAxe('pii');
  await page.$eval('.pii input.mono-input', (el) => { el.value = ''; });
  await page.type('.pii input.mono-input', '/tmp/proj/demo');
  await page.evaluate(() => [...document.querySelectorAll('.pii .btn.primary')].find((b) => b.textContent.includes('pii-clean')).click());
  await page.waitForFunction(() => document.querySelector('.pii-msg')?.textContent.includes('Salvato in pii-clean/'), { timeout: 30000 });
  out.piiSaved = await page.$eval('.pii-msg', (e) => e.textContent);
  // In chat: graffetta → Documenti anonimizzati (PII) → allega il file appena salvato
  const demoThread = await page.evaluate(async () => {
    const r = await fetch('/api/threads', { headers: { authorization: 'Bearer ' + localStorage.getItem('agicloud_token') } });
    return (await r.json()).find((t) => t.cwd === '/tmp/proj/demo' && !t.design && !t.browser && !t.lead)?.id;
  });
  await page.goto(BASE + '#/t/' + demoThread, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.composer .attach-btn');
  await page.waitForFunction(() => !document.querySelector('.composer textarea')?.disabled, { timeout: 20000 });
  await page.click('.composer .attach-btn');
  await page.waitForSelector('.attach-menu button');
  await shot('attach-menu');
  await runAxe('attach-menu');
  out.attachMenu = await page.$$eval('.attach-menu button', (els) => els.map((e) => e.textContent));
  await page.evaluate(() => [...document.querySelectorAll('.attach-menu button')].find((b) => b.textContent.includes('anonimizzati')).click());
  await page.waitForSelector('dialog[open] .pii-pick input', { timeout: 10000 });
  await page.click('dialog[open] .pii-pick input');
  await shot('pii-picker');
  await runAxe('pii-picker');
  await page.click('dialog[open] .btn.primary');
  await page.waitForFunction(() => [...document.querySelectorAll('.attach-list.pending .attach-name')].some((e) => e.textContent.includes('anonimizzato')), { timeout: 5000 });
  await page.type('.composer textarea', 'Leggi il documento');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('.from-assistant')].pop()?.textContent.includes('pii-clean/'), { timeout: 15000 });
  out.piiInChat = 'ok';
  await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.agent-card');
  out.steps.push('impostazioni ok');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.settings-nav a');
  out.settingsMobile = await page.evaluate(() => [document.documentElement.scrollWidth, getComputedStyle(document.querySelector('.settings-content')).display]);
  await shot('settings-mobile');
  await runAxe('settings-mobile');
  await page.click('.settings-nav a[href="#/settings/agenti"]');
  await page.waitForSelector('.agent-card', { visible: true });
  out.settingsMobilePage = await page.evaluate(() => [getComputedStyle(document.querySelector('.settings-nav')).display, document.activeElement?.textContent.trim()]);
  await shot('settings-mobile-agents');
  await runAxe('settings-mobile-agents');

  // Login guidato (finto claude del container): link, codice sbagliato, codice giusto
  const claudeCard = await page.evaluateHandle(() => [...document.querySelectorAll('.agent-card')].find((c) => c.querySelector('h3').textContent === 'Claude Code'));
  await (await claudeCard.$('.agent-actions .btn.primary')).click();
  await page.waitForSelector('.guided-login a.btn', { timeout: 15000 });
  out.guidedFocus = await page.evaluate(() => document.activeElement?.tagName);
  await page.type('.guided-code input', 'codice-sbagliato');
  await page.click('.guided-code .btn.primary');
  await page.waitForSelector('.guided-login .form-error', { timeout: 15000 });
  await claudeCard.evaluate((c) => c.scrollIntoView());
  await shot('guided-mobile');
  await runAxe('guided-mobile');
  await page.type('.guided-code input', 'codice-giusto');
  await page.click('.guided-code .btn.primary');
  await page.waitForFunction(() => document.querySelector('.guided-status')?.textContent.includes('completato'), { timeout: 15000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.agent-card')].find((c) => c.querySelector('h3').textContent === 'Claude Code')?.querySelector('.badge').textContent.includes('Collegato'), { timeout: 15000 });
  await claudeCard.evaluate((c) => c.scrollIntoView());
  await shot('guided-done');
  await runAxe('guided-done');
  await page.click('.guided-login .agent-actions .btn');
  out.guidedFocusAfter = await page.evaluate(() => document.activeElement?.textContent);
  out.steps.push('login guidato ok');

  // Capo (agente demo come finto capo): proposta di delega, approvazione, thread figlio nella copia, unione
  await page.setViewport({ width: 1366, height: 860 });
  const leadId = await page.evaluate(async () => {
    const r = await fetch('/api/threads', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + localStorage.getItem('agicloud_token'), 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'demo', cwd: '/tmp/proj/capo', lead: true }),
    });
    return (await r.json()).id;
  });
  await page.goto(BASE + '#/t/' + leadId, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.status')?.textContent.includes('Pronto'), { timeout: 20000 });
  await page.type('.composer textarea', 'delega');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.delegation-pending', { timeout: 15000 });
  await shot('lead-proposal');
  await runAxe('lead-proposal');
  await page.click('.delegation-pending .btn.primary');
  await page.waitForFunction(() => document.querySelector('.delegation-outcome a'), { timeout: 15000 });
  await page.waitForSelector('.lead-children .child-chip', { timeout: 15000 });
  out.leadSidebar = await page.$$eval('.child-threads .thread-title', (els) => els.map((e) => e.textContent));
  // Il figlio chiede il permesso di creare il file: lo si approva direttamente dalla chat del capo
  await page.waitForSelector('.child-permission .btn.primary', { timeout: 20000 });
  await shot('lead-child-permission');
  await runAxe('lead-child-permission');
  await page.click('.child-permission .btn.primary');
  await page.waitForFunction(() => !document.querySelector('.child-permission'), { timeout: 20000 });
  await page.click('.child-chip');
  await page.waitForSelector('.child-panel');
  await page.waitForFunction(() => document.querySelector('.child-changes .btn')?.textContent.includes('1 file'), { timeout: 20000 });
  await page.click('.child-changes .btn');
  await page.waitForSelector('.child-panel .diff');
  await shot('lead-child');
  await runAxe('lead-child');
  await page.click('.child-changes .btn.primary');
  await page.waitForFunction(() => document.querySelector('.child-message')?.textContent.includes('unite'), { timeout: 15000 });
  out.mergeMessage = await page.$eval('.child-message', (e) => e.textContent);
  // Il capo ha ricevuto l'avviso automatico e ha "riassunto"
  await page.click('.child-origin a');
  await page.waitForFunction(() => document.querySelector('.transcript')?.textContent.includes("Riassunto per l'utente"), { timeout: 20000 });
  out.leadSummary = await page.evaluate(() => [...document.querySelectorAll('.from-assistant')].pop()?.textContent.slice(0, 160));
  await shot('lead-done');
  await runAxe('lead-done');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await new Promise((r) => setTimeout(r, 300));
  out.leadMobile = await page.evaluate(() => document.documentElement.scrollWidth);
  await shot('lead-mobile');
  await runAxe('lead-mobile');
  await page.setViewport({ width: 1366, height: 860 });
  out.steps.push('capo ok');

  // Sessione di design: sta nella sezione Design (elenco a sinistra), non tra le conversazioni
  const designId = await page.evaluate(async () => {
    const h = { authorization: 'Bearer ' + localStorage.getItem('agicloud_token'), 'content-type': 'application/json' };
    const cat = await (await fetch('/api/design/catalog', { headers: h })).json();
    const r = await fetch('/api/threads', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ agentId: 'demo', cwd: '/tmp/proj/demo', design: { skill: cat.skills[0].id, system: cat.systems[0].id } }),
    });
    return (await r.json()).id;
  });
  await page.goto(BASE + '#/t/' + designId, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction((id) => location.hash === '#/design/t/' + id, { timeout: 10000 }, designId);
  await page.waitForSelector('.chat');
  out.designInDesignList = await page.evaluate((id) => Boolean(document.querySelector('.sidebar [data-thread="' + id + '"]')), designId);
  await shot('design-session');
  await runAxe('design-session');
  await page.goto(BASE + '#/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dash, .chat');
  await new Promise((r) => setTimeout(r, 500));
  await page.waitForSelector('.sidebar .thread-row');
  out.designInChatList = await page.evaluate((id) => Boolean(document.querySelector('.sidebar [data-thread="' + id + '"]')), designId);
  out.steps.push('design ok');

  // Capo di riserva: il demo imita Claude che finisce il limite, poi passaggio di consegne
  const limLead = await page.evaluate(async () => {
    const r = await fetch('/api/threads', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + localStorage.getItem('agicloud_token'), 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'demo', cwd: '/tmp/proj/capo', lead: true }),
    });
    return (await r.json()).id;
  });
  await page.setViewport({ width: 1366, height: 860 });
  await page.goto(BASE + '#/t/' + limLead, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.status')?.textContent.includes('Pronto'), { timeout: 20000 });
  await page.type('.composer textarea', '/limite');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.handover-bar.is-blocked', { timeout: 40000 });
  out.limitBanner = await page.$eval('.handover-bar', (e) => e.textContent.slice(0, 160));
  await shot('handover-limit');
  await runAxe('handover-limit');
  // OpenCode nel contenitore di prova non c'e': il passaggio deve fermarsi con un errore chiaro
  await page.select('.handover-bar select', 'opencode');
  await page.click('.handover-bar .btn.primary');
  await page.waitForSelector('.handover-bar .form-error', { timeout: 20000 });
  out.handoverFail = await page.$eval('.handover-bar .form-error', (e) => e.textContent);
  // Il demo imita gli altri agenti: si passa a un secondo demo (lo stesso agente non e' tra le scelte, lo si forza)
  await page.evaluate(() => {
    const sel = document.querySelector('.handover-bar select');
    const o = document.createElement('option');
    o.value = 'demo';
    o.textContent = 'Demo';
    sel.appendChild(o);
  });
  await page.select('.handover-bar select', 'demo');
  await page.click('.handover-bar .btn.primary');
  await page.waitForFunction((old) => location.hash.startsWith('#/t/') && !location.hash.includes(old), { timeout: 10000 }, limLead);
  await page.waitForSelector('.chat');
  out.handoverTitle = await page.$eval('#chat-title', (e) => e.textContent);
  out.handoverOld = await page.evaluate(async (old) => {
    const r = await fetch('/api/threads', { headers: { authorization: 'Bearer ' + localStorage.getItem('agicloud_token') } });
    return (await r.json()).find((t) => t.id === old)?.handedOverTo ? 'collegato' : 'NO';
  }, limLead);
  await shot('handover-new');
  await runAxe('handover-new');
  out.steps.push('capo di riserva ok');

  // File: crea, modifica, salva, anteprima
  await page.setViewport({ width: 1366, height: 860 });
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('nota.md') : d.accept()));
  await page.goto(BASE + '#/files/' + encodeURIComponent('/tmp/proj/demo'), { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.files-toolbar');
  await page.evaluate(() => [...document.querySelectorAll('.files-toolbar button')].find((b) => b.textContent.includes('File')).click());
  await page.waitForSelector('.cm-content', { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 500));
  await page.click('.cm-content');
  await page.keyboard.type('# Titolo di prova\\n\\nTesto **in grassetto**.');
  out.editorDebug = await page.evaluate(() => ({ active: document.activeElement?.className, doc: document.querySelector('.cm-content')?.textContent, editors: document.querySelectorAll('.cm-editor').length, touch: 'ontouchstart' in window }));
  await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
  await page.waitForFunction(() => document.querySelector('.viewer-status')?.textContent.includes('Salvato'), { timeout: 10000 });
  out.steps.push('file salvato');
  await shot('files-edit');
  await runAxe('files-edit');
  await page.evaluate(() => [...document.querySelectorAll('.seg-btn')].find((b) => b.textContent.includes('Anteprima')).click());
  await page.waitForSelector('.md-preview strong');
  out.mdPreview = await page.$eval('.md-preview', (el) => el.innerHTML.slice(0, 120));
  await shot('files-preview');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await new Promise((r) => setTimeout(r, 400));
  out.filesMobile = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, browserVisible: getComputedStyle(document.querySelector('.files-browser')).display }));
  await shot('files-mobile');
  await runAxe('files-mobile');

  // Terminale
  await page.setViewport({ width: 1366, height: 860 });
  await page.goto(BASE + '#/term', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dash');
  await page.click('.new-btn');
  await page.waitForSelector('dialog[open] input.mono-input');
  await page.$eval('dialog[open] input.mono-input', (el) => { el.value = ''; });
  await page.type('dialog[open] input.mono-input', '/tmp/proj/demo');
  await page.click('dialog[open] .btn.primary');
  await page.waitForSelector('.term .xterm', { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('.term .status')?.textContent.includes('Collegato'), { timeout: 10000 });
  await page.click('.term-host');
  await page.keyboard.type('echo CIAO-$((1+1)) && pwd');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.xterm-rows')?.textContent.includes('CIAO-2'), { timeout: 10000 });
  out.steps.push('terminale ok');
  // Link lungo spezzato su piu' righe: la barra deve ricomporlo intero
  const longUrl = 'https://claude.ai/oauth/authorize?code=true&client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e&response_type=code&redirect_uri=https%3A%2F%2Fconsole.anthropic.com%2Foauth%2Fcode%2Fcallback&scope=org%3Acreate_api_key+user%3Aprofile&state=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  await page.keyboard.type("clear; echo '" + longUrl + "'");
  await page.keyboard.press('Enter');
  await page.waitForFunction((u) => [...document.querySelectorAll('.term-link-url')].some((e) => e.textContent === u), { timeout: 10000 }, longUrl);
  out.linkBar = await page.$$eval('.term-link-url', (els) => els.map((e) => e.textContent.length));
  await page.click('.term-tools .btn.small-btn');
  await page.waitForSelector('dialog[open] .term-text-area');
  out.textHasUrl = await page.$eval('.term-text-area', (e, u) => e.value.includes(u), longUrl);
  await shot('terminal-text');
  await runAxe('terminal-text');
  await page.type('#term-send-input', 'echo INVIATO-DAL-RIQUADRO');
  await page.click('.term-send .btn.primary');
  await page.click('dialog[open] .dialog-actions:last-child .btn');
  await page.waitForFunction(() => document.querySelector('.xterm-rows')?.textContent.includes('INVIATO-DAL-RIQUADRO'), { timeout: 10000 });
  await shot('terminal-links');
  await runAxe('terminal-links');
  // Cestino: il link sparisce dalla barra e non ricompare
  await page.click('.term-link .icon-btn');
  await page.waitForFunction(() => !document.querySelector('.term-links'), { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 800));
  out.linkDismissed = !(await page.$('.term-links'));
  out.steps.push('link e testo del terminale ok');
  await shot('terminal');
  await runAxe('terminal');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.xterm-rows')?.textContent.includes('INVIATO-DAL-RIQUADRO'), { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 800));
  out.replayJunk = await page.evaluate(() => /\d;\d+;\dc/.test(document.querySelector('.xterm-rows')?.textContent ?? ''));
  out.steps.push('terminale ripreso dopo ricarica');
  out.terminalMobile = await page.evaluate(() => ({
    keybar: getComputedStyle(document.querySelector('.keybar')).display,
    scrollW: document.documentElement.scrollWidth,
  }));
  await shot('terminal-mobile');
  await runAxe('terminal-mobile');
  } catch (err) {
    out.error = String(err);
    out.text = await page.evaluate(() => document.body.innerText.slice(0, 800));
    await shot('error');
  }
  return { data: out, type: 'application/json' };
}`;
const res = await fetch(process.env.BROWSERLESS || 'http://127.0.0.1:3030/function?timeout=600000', { method: 'POST', headers: { 'content-type': 'application/javascript' }, body: code });
const text = await res.text();
let data;
try { data = JSON.parse(text); data = data.data ?? data; } catch { console.log(res.status, text.slice(0, 2000)); process.exit(1); }
for (const [k, v] of Object.entries(data.shots || {})) writeFileSync(`${OUT}/${k}.png`, Buffer.from(v, 'base64'));
delete data.shots;
console.log(JSON.stringify(data, null, 1));
