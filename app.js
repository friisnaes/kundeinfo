const DB_NAME = 'friisnaes-coach-vault';
const DB_VERSION = 1;
const STORE = 'app';
const AUTOLOCK_MS = 10 * 60 * 1000;

const state = {
  db: null,
  cryptoKey: null,
  salt: null,
  data: { clients: [], sessions: [] },
  selectedClientId: null,
  unlocked: false,
  idleTimer: null,
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v='') => String(v).replace(/[&<>"]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

async function openDb() {
  return await new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(key) {
  return await new Promise((resolve, reject) => {
    const tx = state.db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbSet(key, value) {
  return await new Promise((resolve, reject) => {
    const tx = state.db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function markStatus(text){ $('#saveStatus').textContent = text; }
function resetIdleTimer(){
  clearTimeout(state.idleTimer);
  if (!state.unlocked) return;
  state.idleTimer = setTimeout(lockApp, AUTOLOCK_MS);
}
['click','keydown','input','mousemove','touchstart'].forEach(evt => document.addEventListener(evt, resetIdleTimer, {passive:true}));

async function deriveKey(passphrase, salt) {
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return await crypto.subtle.deriveKey(
    { name:'PBKDF2', salt, iterations: 250000, hash:'SHA-256' },
    keyMaterial,
    { name:'AES-GCM', length: 256 },
    false,
    ['encrypt','decrypt']
  );
}

function concatBuffers(...parts){
  let total = parts.reduce((n,p)=>n+p.byteLength,0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts){ out.set(new Uint8Array(p), offset); offset += p.byteLength; }
  return out.buffer;
}
function toB64(buf){ return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function fromB64(b64){ const bin = atob(b64); return Uint8Array.from(bin, c => c.charCodeAt(0)).buffer; }

async function encryptPayload(data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt({name:'AES-GCM', iv}, state.cryptoKey, plaintext);
  return { v:1, iv: toB64(iv.buffer), ciphertext: toB64(cipher), updatedAt: nowIso() };
}
async function decryptPayload(payload) {
  const iv = fromB64(payload.iv);
  const ciphertext = fromB64(payload.ciphertext);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv: new Uint8Array(iv)}, state.cryptoKey, ciphertext);
  return JSON.parse(new TextDecoder().decode(plain));
}

async function unlockApp() {
  try {
    const passphrase = $('#passphrase').value;
    if (!passphrase || passphrase.length < 10) throw new Error('Brug minimum 10 tegn.');
    state.db = state.db || await openDb();
    let meta = await idbGet('meta');
    if (!meta) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      state.salt = salt.buffer;
      state.cryptoKey = await deriveKey(passphrase, salt);
      state.data = { clients: [], sessions: [] };
      await saveData();
      await idbSet('meta', { v:1, salt: toB64(salt.buffer), createdAt: nowIso() });
    } else {
      state.salt = fromB64(meta.salt);
      state.cryptoKey = await deriveKey(passphrase, state.salt);
      const encrypted = await idbGet('payload');
      state.data = encrypted ? await decryptPayload(encrypted) : { clients: [], sessions: [] };
    }
    state.unlocked = true;
    $('#authView').classList.add('hidden');
    $('#mainView').classList.remove('hidden');
    $('#authMsg').textContent = '';
    markStatus('Låst op');
    renderAll();
    resetIdleTimer();
  } catch (err) {
    $('#authMsg').textContent = 'Kunne ikke låse op. Forkert passphrase eller beskadiget data.';
    console.error(err);
  }
}

async function saveData() {
  if (!state.cryptoKey) return;
  markStatus('Gemmer…');
  const encrypted = await encryptPayload(state.data);
  await idbSet('payload', encrypted);
  markStatus('Gemt lokalt');
}

function lockApp() {
  state.cryptoKey = null;
  state.unlocked = false;
  state.selectedClientId = null;
  $('#mainView').classList.add('hidden');
  $('#authView').classList.remove('hidden');
  $('#passphrase').value = '';
  markStatus('Låst');
}

function getClient(id){ return state.data.clients.find(c => c.id === id); }
function clientSessions(id){ return state.data.sessions.filter(s => s.clientId === id).sort((a,b)=> b.date.localeCompare(a.date)); }
function parseCsvTags(v){ return v.split(',').map(s=>s.trim()).filter(Boolean).slice(0,20); }
function daysSince(iso){ return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); }

function renderDashboard(){
  const clients = state.data.clients;
  const missing = clients.filter(c => !c.nextAction);
  const stale = clients.filter(c => daysSince(c.updatedAt || c.createdAt) >= 7);
  const nexts = clients.filter(c => c.nextSession).sort((a,b)=> (a.nextSession||'').localeCompare(b.nextSession||'')).slice(0,8);
  const patternCounts = {};
  clients.forEach(c => (c.patterns||[]).forEach(p => patternCounts[p] = (patternCounts[p]||0)+1));
  const repeated = Object.entries(patternCounts).filter(([,n])=>n >= 2).sort((a,b)=>b[1]-a[1]);

  fillStack('#missingActionList', missing, c => clientCard(c, `Mål: ${esc(c.goal||'–')}`));
  fillStack('#staleList', stale, c => clientCard(c, `Sidst opdateret: ${daysSince(c.updatedAt||c.createdAt)} dage siden`));
  fillStack('#nextSessionsList', nexts, c => clientCard(c, `Næste session: ${esc(c.nextSession)}`));
  fillStack('#patternList', repeated, ([name,count]) => `<div class="card"><div class="card-title">${esc(name)}</div><div class="card-sub">${count} klienter</div></div>`, 'Ingen gentagende mønstre endnu.');
}
function clientCard(c, sub){
  return `<div class="card"><div class="card-title">${esc(c.name)}</div><div class="card-sub">${sub}</div><div class="card-actions"><button data-open-client="${c.id}" class="secondary">Åbn</button></div></div>`;
}
function fillStack(sel, items, renderer, empty='Intet at vise.'){ const el = $(sel); el.innerHTML = items.length ? items.map(renderer).join('') : `<div class="empty-state">${empty}</div>`; }

function renderClientsList(){
  const q = $('#searchInput').value.trim().toLowerCase();
  const items = state.data.clients.filter(c => !q || c.name.toLowerCase().includes(q) || (c.goal||'').toLowerCase().includes(q));
  $('#clientList').innerHTML = items.length ? items.map(c => `
    <div class="card">
      <div class="card-title">${esc(c.name)}</div>
      <div class="card-sub">${esc(c.goal||'Intet mål sat')}</div>
      <div class="card-sub">Næste handling: ${esc(c.nextAction||'mangler')}</div>
      <div class="card-actions"><button data-open-client="${c.id}" class="secondary">Åbn</button></div>
    </div>`).join('') : `<div class="empty-state">Ingen klienter endnu.</div>`;
}

function renderClientDetail(){
  const client = getClient(state.selectedClientId);
  if (!client) {
    $('#clientEmpty').classList.remove('hidden');
    $('#clientForm').classList.add('hidden');
    $('#sessionBlock').classList.add('hidden');
    return;
  }
  $('#clientEmpty').classList.add('hidden');
  $('#clientForm').classList.remove('hidden');
  $('#sessionBlock').classList.remove('hidden');
  const form = $('#clientForm');
  for (const [k,v] of Object.entries({
    name: client.name||'', nextSession: client.nextSession||'', goal: client.goal||'', nextAction: client.nextAction||'',
    challenges: (client.challenges||[]).join(', '), patterns:(client.patterns||[]).join(', '), notes: client.notes||''
  })) form.elements[k].value = v;
  const sessions = clientSessions(client.id);
  $('#sessionList').innerHTML = sessions.length ? sessions.map(s => `
    <div class="card">
      <div class="card-title">${esc(s.date)} · ${esc(s.format)}</div>
      <div class="card-sub"><strong>Indsigt:</strong> ${esc(s.insight||'–')}</div>
      <div class="card-sub"><strong>Handling:</strong> ${esc(s.action||'–')}</div>
      <div class="card-sub"><strong>Næste fokus:</strong> ${esc(s.focus||'–')}</div>
    </div>`).join('') : `<div class="empty-state">Ingen sessioner endnu.</div>`;
}

function renderAll(){ renderDashboard(); renderClientsList(); renderClientDetail(); }

function switchView(name){
  $$('.view').forEach(v => v.classList.add('hidden'));
  $(`#${name}View`).classList.remove('hidden');
  $$('.nav').forEach(n => n.classList.toggle('active', n.dataset.view === name));
}

async function upsertClientFromForm(e){
  e.preventDefault();
  const form = e.currentTarget;
  const payload = {
    name: form.elements.name.value.trim(),
    nextSession: form.elements.nextSession.value,
    goal: form.elements.goal.value.trim(),
    nextAction: form.elements.nextAction.value.trim(),
    challenges: parseCsvTags(form.elements.challenges.value),
    patterns: parseCsvTags(form.elements.patterns.value),
    notes: form.elements.notes.value.trim(),
    updatedAt: nowIso(),
  };
  if (!payload.name) return;
  const current = getClient(state.selectedClientId);
  Object.assign(current, payload);
  await saveData();
  renderAll();
}

async function createClient(){
  const client = { id: uid(), name:'Ny klient', goal:'', nextAction:'', challenges:[], patterns:[], notes:'', createdAt: nowIso(), updatedAt: nowIso() };
  state.data.clients.unshift(client);
  state.selectedClientId = client.id;
  await saveData();
  switchView('clients');
  renderAll();
}

async function createSession(e){
  e.preventDefault();
  const form = e.currentTarget;
  if (!state.selectedClientId) return;
  const session = {
    id: uid(), clientId: state.selectedClientId,
    date: form.elements.date.value,
    format: form.elements.format.value,
    insight: form.elements.insight.value.trim(),
    action: form.elements.action.value.trim(),
    focus: form.elements.focus.value.trim(),
    createdAt: nowIso()
  };
  state.data.sessions.unshift(session);
  const client = getClient(state.selectedClientId);
  client.updatedAt = nowIso();
  if (session.focus) client.nextAction = session.focus;
  $('#sessionForm').reset();
  $('#sessionForm').classList.add('hidden');
  await saveData();
  renderAll();
}

async function deleteClient(){
  if (!state.selectedClientId) return;
  if (!confirm('Slet klient permanent?')) return;
  state.data.clients = state.data.clients.filter(c => c.id !== state.selectedClientId);
  state.data.sessions = state.data.sessions.filter(s => s.clientId !== state.selectedClientId);
  state.selectedClientId = null;
  await saveData();
  renderAll();
}

async function exportBackup(){
  const payload = await encryptPayload(state.data);
  const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `coach-vault-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  $('#backupMsg').textContent = 'Backup eksporteret.';
}

async function importBackup(file){
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const data = await decryptPayload(parsed);
    if (!Array.isArray(data.clients) || !Array.isArray(data.sessions)) throw new Error('Ugyldig backup');
    state.data = data;
    await saveData();
    renderAll();
    $('#backupMsg').textContent = 'Backup importeret.';
  } catch (err) {
    console.error(err);
    $('#backupMsg').textContent = 'Import fejlede. Tjek passphrase og fil.';
  }
}

async function resetDatabase(){
  if (!confirm('Nulstil hele den lokale database?')) return;
  await idbSet('payload', null);
  await idbSet('meta', null);
  lockApp();
  $('#backupMsg').textContent = 'Lokal database nulstillet.';
}

function bindEvents(){
  $('#unlockBtn').addEventListener('click', unlockApp);
  $('#lockBtn').addEventListener('click', lockApp);
  $$('.nav').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $('#newClientBtn').addEventListener('click', createClient);
  $('#addClientBtn').addEventListener('click', createClient);
  $('#searchInput').addEventListener('input', renderClientsList);
  $('#clientForm').addEventListener('submit', upsertClientFromForm);
  $('#deleteClientBtn').addEventListener('click', deleteClient);
  $('#newSessionBtn').addEventListener('click', () => {
    $('#sessionForm').classList.remove('hidden');
    $('#sessionForm').elements.date.value = new Date().toISOString().slice(0,10);
  });
  $('#cancelSessionBtn').addEventListener('click', () => $('#sessionForm').classList.add('hidden'));
  $('#sessionForm').addEventListener('submit', createSession);
  $('#exportBtn').addEventListener('click', exportBackup);
  $('#importInput').addEventListener('change', e => e.target.files[0] && importBackup(e.target.files[0]));
  $('#resetBtn').addEventListener('click', resetDatabase);
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-open-client]');
    if (!btn) return;
    state.selectedClientId = btn.dataset.openClient;
    switchView('clients');
    renderClientDetail();
  });
}

(async function init(){
  state.db = await openDb();
  bindEvents();
})();
