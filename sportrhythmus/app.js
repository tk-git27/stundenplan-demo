'use strict';
{
const $ = id => document.getElementById(id);
const DAYS = ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
const KINDS = {k:{l:'Kraft & Core',c:'var(--k)'},a:{l:'Ausdauer',c:'var(--a)'},o:{l:'Oberkörper',c:'var(--o)'},r:{l:'Regeneration',c:'var(--r)'}};
const TY = {reps:'Wiederholungen',sec:'Sekunden',dist:'Meter',cardio:'Ausdauer (Minuten)',sally:'Bring Sally Up',check:'Nur abhaken'};
const SALLY_URL = 'https://www.youtube.com/results?search_query=bring+sally+up+push+up+challenge';
// Lied für Bring Sally Up: liegt auf dem NAS im Ordner musik/ (siehe README), nicht im Repo
const SONG = 'musik/bring-sally-up.mp3';
let SONG_OK = false;
fetch(SONG, {method: 'HEAD'}).then(r => { SONG_OK = r.ok && /audio|mpeg|octet/.test(r.headers.get('content-type') || ''); if (SONG_OK && S.sel) renderToday(); }).catch(() => {});

/* ---------- Hilfen ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
const fmt = d => d.getDate() + '.' + (d.getMonth() + 1) + '.';
const mmss = s => Math.floor(s / 60) + ':' + pad(Math.round(s % 60));
const clone = o => JSON.parse(JSON.stringify(o));
const num = v => v == null ? null : (typeof v === 'object' ? (v.v ?? v.m ?? null) : v);
const de = (n, d = 0) => Number(n).toLocaleString('de-DE', {maximumFractionDigits: d, minimumFractionDigits: d});
function kw(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); }
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2000); };

/* ---------- API ---------- */
async function api(method, path, body) {
  const opt = {method, headers: {'X-Requested-With': 'sportrhythmus'}, credentials: 'same-origin'};
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  let r;
  try { r = await fetch('/api' + path, opt); $('offline').classList.add('hidden'); }
  catch (e) { $('offline').classList.remove('hidden'); e.offline = true; throw e; }
  if (r.status === 401 && !path.startsWith('/auth/')) { showLogin(); throw new Error('Nicht angemeldet'); }
  if (!r.ok) { let m = 'Fehler ' + r.status; try { const j = await r.json(); if (typeof j.detail === 'string') m = j.detail; else if (Array.isArray(j.detail) && j.detail[0]?.msg) m = j.detail[0].msg.replace(/^Value error, /, ''); } catch (e) {} throw new Error(m); }
  return r.status === 204 ? null : r.json();
}
const safe = p => p.catch(e => { toast(e.message || 'Speichern fehlgeschlagen'); throw e; });

/* ---------- Zustand ---------- */
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const S = {base: null, weeks: {}, days: {}, gym: null, log: {}, rower: [], garmin: null, gstatus: null,
  wk: 0, sel: null, edSel: 0, scope: 'perm', draft: {}, open: {}};
const wkStart = (w = S.wk) => addDays(mondayOf(today()), 7 * w);
const weekPlan = (w = S.wk) => S.weeks[ymd(wkStart(w))] || S.base;
function dayPlan(date) {  // date: Date
  const k = ymd(date);
  if (S.days[k]) return {...S.days[k], special: true};
  const p = (S.weeks[ymd(mondayOf(date))] || S.base);
  return p.days[(date.getDay() + 6) % 7];
}
const col = k => KINDS[k]?.c || 'var(--ac)';
const L = (date, x) => (S.log[date] || {})[x.n];
const val = (date, x, s) => { const l = L(date, x); return l && l.v[s] != null ? l.v[s] : null; };
// Ausdauer zählt erst als erledigt, wenn abgehakt, nicht schon beim Eintragen oder Übernehmen
const isDone = (date, x, s) => { const v = val(date, x, s); return x.ty === 'cardio' ? !!(v && v.done) : v != null; };
const exDone = (date, x) => x.sets.every((_, s) => isDone(date, x, s));
// „Nur abhaken“-Übungen (Yoga) zählen bei den Prozenten des Tages mit, machen aber aus einem Ruhetag keinen Trainingstag
const isCheck = x => x.ty === 'check';
const real = d => d.x.filter(x => !isCheck(x));
function cnt(date, onlyReal) { const d = dayPlan(date), k = ymd(date); let t = 0, n = 0; d.x.filter(x => !onlyReal || !isCheck(x)).forEach(x => x.sets.forEach((_, s) => { t++; if (isDone(k, x, s)) n++; })); return {t, d: n}; }

async function loadAll() {
  const t = today(), from = addDays(mondayOf(t), -7 * 8), to = addDays(mondayOf(t), 13);
  const [plan, gym, days, log, gstatus, bests] = await Promise.all([
    api('GET', '/plan?week=' + ymd(t)), api('GET', '/plan/gym'),
    api('GET', `/plan/days?start=${ymd(from)}&end=${ymd(to)}`),
    api('GET', `/log?start=${ymd(from)}&end=${ymd(to)}`), api('GET', '/garmin/status'), api('GET', '/log/bests').catch(() => [])]);
  S.bests = {}; bests.forEach(b => { S.bests[b.exercise] = b; });
  S.base = plan.base; S.weeks = {}; if (plan.week) S.weeks[plan.week_start] = plan.week;
  S.gym = gym; S.days = days; S.gstatus = gstatus; S.log = {};
  log.forEach(e => { (S.log[e.day] = S.log[e.day] || {})[e.exercise] = {ty: e.ty, v: e.values}; });
  // noch nicht gespeicherte Einträge (Verbindung war weg) wieder obenauf legen und nachsenden
  Object.values(outbox()).forEach(o => { const d = (S.log[o.date] = S.log[o.date] || {}); if (o.body.values.every(v => v == null)) delete d[o.body.exercise]; else d[o.body.exercise] = {ty: o.body.ty, v: o.body.values}; });
  flushOutbox();
  await Promise.all([loadWeek(S.wk), loadSources(), loadGarmin(), loadSpotify()]);
  saveCache();
}
/* Letzter Stand im Browser, damit die Seite auch ohne Verbindung zum NAS öffnet */
const CACHE_KEY = 'sr_cache', CACHED = ['base', 'weeks', 'gym', 'days', 'log', 'gstatus', 'rower', 'garmin', 'sp', 'bests'];
function saveCache() { const c = {at: Date.now()}; CACHED.forEach(k => { c[k] = S[k]; }); try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) {} }
function fromCache() {
  let c = null; try { c = JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e) {}
  if (!c || !c.base) return false;
  CACHED.forEach(k => { if (c[k] !== undefined) S[k] = c[k]; });
  Object.values(outbox()).forEach(o => { const d = (S.log[o.date] = S.log[o.date] || {}); if (o.body.values.every(v => v == null)) delete d[o.body.exercise]; else d[o.body.exercise] = {ty: o.body.ty, v: o.body.values}; });
  S.cacheAt = c.at; return true;
}
async function loadWeek(w) {
  const k = ymd(wkStart(w));
  if (k in S.weeks || w === 0) return;
  const r = await api('GET', '/plan?week=' + k);
  S.weeks[k] = r.week || null; if (!r.week) delete S.weeks[k];
}
async function loadSources() {
  const t = today();
  try { S.rower = await api('GET', `/rower/sessions?start=${ymd(addDays(mondayOf(t), -7))}&end=${ymd(addDays(t, 1))}`); } catch (e) { S.rower = []; }
}
async function loadGarmin() {
  try { S.garmin = await api('GET', `/garmin/dashboard?end=${ymd(today())}&days=56`); } catch (e) { S.garmin = {dailies: [], activities: []}; }
}

async function putLog(date, x, s, v) {
  const l = (S.log[date] = S.log[date] || {})[x.n] || {ty: x.ty, v: x.sets.map(() => null)};
  while (l.v.length < x.sets.length) l.v.push(null);
  l.v[s] = v; l.ty = x.ty; S.log[date][x.n] = l;
  if (l.v.every(a => a == null)) delete S.log[date][x.n];
  renderAll();
  checkBest(date, x, l.v);
  await persist(date, x.n, x.ty, l.v);
}
async function persist(date, name, ty, values) {
  const body = {exercise: name, ty, values: values.slice()}, key = date + '|' + name;
  await safe(queued(key, () => api('PUT', '/log/' + date, body).then(r => { setOutbox(key, null); return r; }, e => {
    if (!e.offline) throw e;
    setOutbox(key, {date, body}); toast('Keine Verbindung: wird später gespeichert'); return null; })));
}
/* ---------- Bestwerte ---------- */
function bestOf(ty, values) {  // wie im Backend: [Wert, Einheit], Gewicht schlägt Wiederholungen
  if (ty === 'watch' || ty === 'check') return null;
  if (ty === 'cardio') { const v = values[0] || {}; return v.m > 0 ? [v.m, 'm'] : v.min > 0 ? [v.min, 'min'] : null; }
  const kg = values.filter(v => v && typeof v === 'object' && typeof v.kg === 'number').map(v => v.kg);
  if (kg.length && Math.max(...kg) > 0) return [Math.max(...kg), 'kg'];
  const n = values.map(num).filter(v => typeof v === 'number' && v > 0);
  return n.length ? [Math.max(...n), ty === 'reps' ? 'Wdh.' : ty === 'dist' ? 'm' : 's'] : null;
}
const better = (b, cur) => !cur || (b[1] === cur.unit && b[0] > cur.v) || (b[1] === 'kg' && cur.unit !== 'kg');
const showBest = (v, unit, ty) => unit === 's' ? (ty === 'sally' || v >= 60 ? mmss(v) : v + ' s') : unit === 'kg' ? de(v, v % 1 ? 1 : 0) + ' kg' : unit === 'm' ? de(v) + ' m' : v + ' ' + unit;
function checkBest(date, x, values) {
  if (!S.bests) return; const b = bestOf(x.ty, values), cur = S.bests[x.n];
  if (!b || !better(b, cur)) return;
  S.bests[x.n] = {exercise: x.n, ty: x.ty, v: b[0], unit: b[1], day: date};
  if (cur && (x.ty !== 'cardio' || values[0]?.done)) setTimeout(() => toast('Neuer Bestwert: ' + x.n + ' ' + showBest(b[0], b[1], x.ty)), 50);
}
function renderBests() {
  const rows = Object.values(S.bests || {}).sort((a, b) => b.day < a.day ? -1 : 1);
  $('bests').innerHTML = rows.length ? rows.map(r => { const d = parse(r.day), fresh = (today() - d) / 864e5 < 7;
    return `<div class="brow${fresh ? ' new' : ''}"><span>${esc(r.exercise)}</span><b>${showBest(r.v, r.unit, r.ty)}</b><small>${fmt(d)}${d.getFullYear() !== today().getFullYear() ? d.getFullYear() : ''}</small></div>`; }).join('')
    : '<p class="empty">Noch keine Einträge</p>';
}

/* ---------- Pausentimer ---------- */
const PAUSE_KEY = 'sr_pause';
/* Pause und Seitenwechsel: großer oranger Countdown im Timer-Fenster, danach geht es von selbst weiter */
let PH = null;
function phase(len, title, sub, then) {
  if (PH) clearInterval(PH.run);
  PH = {end: Date.now() + len * 1000, len, then, held: 0, run: setInterval(phaseTick, 250)};
  $('t-title').textContent = title; $('t-sub').textContent = sub; $('t-cue').textContent = '';
  $('t-clock').classList.add('pre'); $('t-go').textContent = 'Pause'; $('t-stop').textContent = 'Überspringen'; $('t-x').textContent = 'Beenden';
  $('ov').classList.add('on'); phaseTick();
}
function phaseTick() {
  if (!PH || PH.held) return; const left = Math.max(0, Math.ceil((PH.end - Date.now()) / 1000));
  $('t-clock').textContent = left >= 60 ? mmss(left) : left; $('t-bar').style.width = (100 - left / PH.len * 100) + '%';
  if (left <= 3 && left > 0 && PH.beeped !== left) { PH.beeped = left; beep(520, 80); }
  if (!left) endPhase();
}
function endPhase() {
  const p = PH; if (!p) return; clearInterval(p.run); PH = null;
  $('t-clock').classList.remove('pre'); $('t-stop').textContent = 'Stopp & eintragen'; $('t-x').textContent = 'Abbrechen';
  beep(990, 250); try { navigator.vibrate && navigator.vibrate(200); } catch (e) {}
  p.then();
}
function holdPhase() { if (PH.held) { PH.end = Date.now() + PH.held; PH.held = 0; $('t-go').textContent = 'Pause'; phaseTick(); } else { PH.held = Math.max(1, PH.end - Date.now()); $('t-go').textContent = 'Weiter'; } }
// Nach einem Satz: Pause, dann der nächste offene Satz (auch die nächste Übung). Sekunden-Übungen starten von selbst.
function afterSet(e, s) {
  const d = dayPlan(S.sel), k = ymd(S.sel); let n = null;
  for (let i = e; i < d.x.length && !n; i++) { const x = d.x[i]; if (isCheck(x)) continue;
    for (let j = i === e ? s + 1 : 0; j < x.sets.length; j++) if (!isDone(k, x, j)) { n = {e: i, s: j, x}; break; } }
  if (!n) { $('ov').classList.remove('on'); return; }
  const next = () => { if (n.x.ty === 'sec') { openTimer(n.e, n.s); startStop(); } else $('ov').classList.remove('on'); };
  const len = pauseLen(); if (!len) return next();
  phase(len, 'Pause', 'Als Nächstes: ' + n.x.n + (n.x.sets.length > 1 ? ' · Satz ' + (n.s + 1) : ''), next);
}
const pauseLen = () => { const v = parseInt(localStorage.getItem(PAUSE_KEY) ?? '60', 10); return isNaN(v) ? 60 : v; };

/* Ausgang für Einträge, die wegen fehlender Verbindung nicht gespeichert wurden (bleibt im Browser) */
const OUTBOX = 'sr_outbox';
function outbox() { try { return JSON.parse(localStorage.getItem(OUTBOX)) || {}; } catch (e) { return {}; } }
function setOutbox(key, v) { const o = outbox(); if (v) o[key] = v; else if (key in o) delete o[key]; else return; try { localStorage.setItem(OUTBOX, JSON.stringify(o)); } catch (e) {} }
let flushing = false;
async function flushOutbox() {
  const o = outbox(), keys = Object.keys(o); if (!keys.length || flushing) return; flushing = true; let n = 0;
  for (const k of keys) { try { await queued(k, () => api('PUT', '/log/' + o[k].date, o[k].body)); setOutbox(k, null); n++; } catch (e) { if (e.offline) break; setOutbox(k, null); } }
  flushing = false; if (n) toast(n === 1 ? 'Eintrag nachgespeichert' : n + ' Einträge nachgespeichert');
}
window.addEventListener('online', () => flushOutbox());
// Aufrufe mit gleichem Schlüssel laufen nacheinander, damit der Server immer den letzten Stand hat
const Q = {};
function queued(key, fn) { const p = (Q[key] || Promise.resolve()).catch(() => {}).then(fn); Q[key] = p; p.finally(() => { if (Q[key] === p) delete Q[key]; }).catch(() => {}); return p; }

/* ---------- Heute ---------- */
function ring(p) { const r = 36, C = 2 * Math.PI * r; return `<svg class="ring" viewBox="0 0 88 88" aria-label="${Math.round(p * 100)} Prozent"><circle cx="44" cy="44" r="${r}" fill="none" stroke="var(--sf2)" stroke-width="7"/><circle cx="44" cy="44" r="${r}" fill="none" stroke="var(--ac)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C * p} ${C}" transform="rotate(-90 44 44)"/><text x="44" y="51" text-anchor="middle" fill="var(--ink)" font-family="Barlow Condensed" font-size="26" font-weight="600">${Math.round(p * 100)}%</text></svg>`; }
const chk = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--mu)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg>';
const chev = up => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/></svg>`;
const clk = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--mu)" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg>';
const unit = x => x.ty === 'reps' ? 'Wdh.' : x.ty === 'dist' ? 'm' : x.ty === 'cardio' ? 'min' : 's';
const target = x => x.ty === 'cardio' ? x.sets[0] + ' min' : x.ty === 'sally' ? 'bis 3:30'
  : (x.lo ? x.lo + '–' : '') + (new Set(x.sets).size === 1 ? x.sets[0] : x.sets.join(' / ')) + ' ' + unit(x);
const setLine = x => x.ty === 'check' ? 'abhaken' : x.ty === 'cardio' || x.ty === 'sally' ? target(x) : x.sets.length + ' × ' + target(x);
const showVal = (x, v) => x.ty === 'reps' ? v + ' Wdh.' : x.ty === 'dist' ? v + ' m' : mmss(v);
const stepOf = x => x.ty === 'reps' ? 1 : 5;

function sourcesFor(date) {
  const out = [];
  S.rower.filter(r => r.day === date).forEach(r => out.push({kind: 'rower', min: Math.round(r.duration_s / 60), m: r.distance_m != null ? Math.round(r.distance_m) : null, spm: r.avg_spm, watt: r.avg_watt}));
  (S.garmin?.activities || []).filter(a => a.day === date && a.rowing).forEach(a => out.push({kind: 'garmin', min: Math.round((a.duration_s || 0) / 60), m: a.distance_m ? Math.round(a.distance_m) : null, hf: a.avg_hr ? Math.round(a.avg_hr) : null}));
  return out;
}
function merged(srcs) {  // Meter vom Rudergerät, Puls von der Uhr
  const r = srcs.find(s => s.kind === 'rower'), g = srcs.find(s => s.kind === 'garmin');
  if (!r && !g) return null;
  return {min: (r || g).min, m: r?.m ?? g?.m ?? null, hf: g?.hf ?? null, spm: r?.spm ?? null, watt: r?.watt ?? null, src: [r && 'rower', g && 'garmin'].filter(Boolean).join('+')};
}

// Startwert eines Satzes: bei Bring Sally Up der zuletzt erreichte Wert, sonst das Ziel
function defVal(date, x, s) {
  if (x.ty === 'sally') { const keys = Object.keys(S.log).filter(k => k < date).sort().reverse();
    for (const k of keys) { const v = num(S.log[k][x.n]?.v?.[0]); if (v > 0) return v; } }
  return x.sets[s];
}
function setRow(d, date, x, e, s, t) {
  t = defVal(date, x, s);
  const v = val(date, x, s), k = date + '|' + e + '|' + s, dn = v != null;
  const cur = num(v) ?? S.draft[k] ?? t;
  const low = dn && (x.ty === 'reps' || x.ty === 'sec' || x.ty === 'dist') && num(v) < (x.lo || t);
  return `<div class="set${dn ? ' done' : ''}"><span class="no">${x.ty === 'sally' ? '' : s + 1}</span>
   <div class="step"><button data-st="${e}|${s}|-1" aria-label="weniger">−</button><output${low ? ' class="low" title="unter Ziel"' : ''}>${showVal(x, cur)}</output><button data-st="${e}|${s}|1" aria-label="mehr">+</button></div><span class="grow"></span>
   ${x.ty === 'sec' || x.ty === 'sally' ? `<button class="tmr" data-t="${e}" data-s="${s}" aria-label="Timer starten" title="Timer starten">${clk}</button>` : ''}
   <button class="chk" data-ck="${e}|${s}" aria-pressed="${dn}" aria-label="Satz ${s + 1} erledigt">${chk}</button></div>`;
}
function exKg(date, x, e) {  // ein Gewicht je Übung: Eingabe, sonst heutiger Eintrag, sonst letztes Training
  const k = date + '|' + e + '|kg'; if (S.draft[k] != null) return S.draft[k];
  const l = L(date, x); if (l) for (const v of l.v) if (v && typeof v === 'object' && v.kg != null) return v.kg;
  return lastKg(date, x, x.sets.length);
}
function lastKg(date, x, s) {  // Vorschlag: Gewicht des vorigen Satzes, sonst vom letzten Training
  const same = S.log[date]?.[x.n];
  if (same) for (let i = s - 1; i >= 0; i--) { const v = same.v[i]; if (v && typeof v === 'object' && v.kg != null) return v.kg; }
  const keys = Object.keys(S.log).filter(k => k < date).sort().reverse();
  for (const k of keys) { const l = S.log[k][x.n]; if (l) { const v = l.v[s] ?? l.v.find(a => a != null); if (v && typeof v === 'object' && v.kg != null) return v.kg; } }
  return null;
}

function renderToday() {
  const date = S.sel, k = ymd(date), d = dayPlan(date), c = cnt(date), h = $('hero');
  const isToday = k === ymd(today()), gymOn = !!S.days[k];
  let html = `<div class="day-head"><div><p>${isToday ? 'Heute · ' : ''}${DAYS[(date.getDay() + 6) % 7]} ${fmt(date)}</p><h2>${esc(d.t)}</h2></div>${d.x.length ? ring(c.t ? c.d / c.t : 0) : ''}</div>
    <button class="toggle" data-mode="${gymOn ? 'home' : 'gym'}" aria-pressed="${gymOn}"><span class="sw"></span>Kraftraum-Tag</button>`;
  if (!real(d).length) html += '<p class="rest-msg">Regeneration: Spazieren, Dehnen und guter Schlaf zählen auch.</p>';
  else if (c.d === c.t) html += '<p class="hint ok">Alles erledigt für heute. Stark!</p>';
  d.x.forEach((x, e) => {
    const fk = k + '|' + x.n, dn = exDone(k, x);
    if (dn && !S.open[fk]) {  // erledigt: eingeklappt, zum Ansehen wieder aufklappbar
      html += `<div class="ex fold"><button class="ex-sum" data-fold="${esc(fk)}" aria-expanded="false"><span class="okc">${chk}</span><span class="nm"><b>${esc(x.n)}</b><small>${esc(short(x, k) || 'erledigt')}</small></span><span class="chev">${chev(false)}</span></button></div>`;
      return;
    }
    if (isCheck(x)) {  // nur abhaken: kein Zähler, kein Timer
      html += `<div class="ex ex-check"><div class="ex-h"><div><h3>${esc(x.n)}</h3>${x.note ? `<p>${esc(x.note)}</p>` : ''}</div>
        ${freeActs(k).length ? `<button class="ex-watch${S.pickx === k + '|' + e ? ' on' : ''}" data-pickx="${e}" aria-label="Mit Garmin-Aktivität verknüpfen" title="Mit Garmin-Aktivität verknüpfen">${watchIc}</button>` : ''}
        ${dn ? `<button class="ex-close" data-fold="${esc(fk)}" aria-expanded="true" aria-label="Einklappen" title="Einklappen">${chev(true)}</button>` : ''}
        <button class="chk" data-ck="${e}|0" aria-pressed="${dn}" aria-label="${esc(x.n)} erledigt">${chk}</button></div>${exLinks(k, x, e)}</div>`;
      return;
    }
    const song = x.ty === 'sally' ? (SONG_OK ? ' · ♪ mit Lied' : ` · <a href="${SALLY_URL}" target="_blank" rel="noopener">Lied</a>`) : '';
    const kg = x.kg ? exKg(k, x, e) : null;
    html += `<div class="ex"><div class="ex-h"><div><h3>${esc(x.n)}</h3><p>${esc(setLine(x))}${x.note ? ' · ' + esc(x.note) : ''}${song}</p></div>
      ${x.kg ? `<div class="kg"><button data-kgx="${e}|-1" aria-label="leichter">−</button><output aria-label="Gewicht">${kg != null ? de(kg, kg % 1 ? 1 : 0) + ' kg' : '– kg'}</output><button data-kgx="${e}|1" aria-label="schwerer">+</button></div>` : ''}
      ${freeActs(k).length ? `<button class="ex-watch${S.pickx === k + '|' + e ? ' on' : ''}" data-pickx="${e}" aria-label="Mit Garmin-Aktivität verknüpfen" title="Mit Garmin-Aktivität verknüpfen">${watchIc}</button>` : ''}
      ${dn ? `<button class="ex-close" data-fold="${esc(fk)}" aria-expanded="true" aria-label="Einklappen" title="Einklappen">${chev(true)}</button>` : ''}</div>`;
    html += exLinks(k, x, e);
    if (x.ty === 'cardio') {
      const v = val(k, x, 0) || {}, src = merged(sourcesFor(k));
      html += `<div class="cardio" data-e="${e}"><label class="u"><input type="number" inputmode="numeric" data-c="min" value="${esc(v.min ?? '')}" placeholder="${x.sets[0]}" aria-label="Minuten"><span>min</span></label><label class="u"><input type="number" inputmode="numeric" data-c="m" value="${esc(v.m ?? '')}" placeholder="–" aria-label="Meter"><span>m</span></label><label class="u"><input type="number" inputmode="numeric" data-c="hf" value="${esc(v.hf ?? '')}" placeholder="–" aria-label="Durchschnittspuls"><span>bpm</span></label>
        <div class="ca"><button class="tmr" data-t="${e}" data-s="0" aria-label="Timer starten" title="Timer starten">${clk}</button><button class="chk${v.done ? ' on' : ''}" data-cd="${e}" aria-pressed="${!!v.done}" aria-label="Einheit erledigt">${chk}</button></div></div>`;
      const nm = s => s.replace('rower', 'Rudergerät').replace('garmin', 'Uhr').replace('+', ' + ');
      if (v.src) html += `<div class="src">Übernommen von ${nm(v.src)}${v.spm ? ' · ' + de(v.spm) + ' Schläge/min' : ''}${v.watt ? ' · Ø ' + de(v.watt) + ' W' : ''}</div>`;
      else if (src) html += `<div class="src"><span>${nm(src.src)}: ${src.min} min${src.m ? ' · ' + de(src.m) + ' m' : ''}${src.hf ? ' · ' + src.hf + ' bpm' : ''}</span><button class="btn3 sm" data-g="${e}">Werte übernehmen</button></div>`;
    } else x.sets.forEach((t, s) => { html += setRow(d, k, x, e, s, t); });
    html += '</div>';
  });
  h.innerHTML = html;
  const mon = mondayOf(date);
  $('strip').innerHTML = DAYS.map((n, i) => { const dd = addDays(mon, i), q = dayPlan(dd), kk = cnt(dd); const cl = !real(q).length && !(kk.t && kk.d === kk.t) ? 'rest' : !q.x.length ? 'rest' : kk.d === kk.t ? 'full' : kk.d ? 'part' : ''; const tk = ymd(dd) === ymd(today());
    return `<button class="${ymd(dd) === k ? 'on' : ''} ${tk ? 'td' : ''}" data-i="${ymd(dd)}" aria-label="${n}${tk ? ', heute' : ''}">${n.slice(0, 2)}<i class="${cl}"></i></button>`; }).join('');
  const wd = DAYS.map((_, i) => addDays(mon, i)), tr = wd.filter(x => real(dayPlan(x)).length).length, ses = wd.filter(x => { const q = cnt(x, true); return q.t && q.d === q.t; }).length;
  let n = addDays(today(), 1), guard = 0; while (!real(dayPlan(n)).length && guard++ < 7) n = addDays(n, 1);
  $('wkmini').innerHTML = `<span>${ymd(mon) === ymd(mondayOf(today())) ? 'Diese Woche' : 'Woche ' + kw(mon)}: <b>${ses} von ${tr}</b> Einheiten</span><span>Als Nächstes: <b>${DAYS[(n.getDay() + 6) % 7]}</b> · ${esc(dayPlan(n).t)}</span>`;
}

/* ---------- Woche ---------- */
function short(x, date) {  // kurze Zusammenfassung für eingeklappte Übungen, z. B. „3 × 10 Wdh. · 5 kg“
  const l = L(date, x); if (!l) return '';
  if (x.ty === 'cardio') { const v = l.v[0]; return v ? [v.min && v.min + ' min', v.m && de(v.m) + ' m', v.hf && v.hf + ' bpm'].filter(Boolean).join(' · ') : ''; }
  if (x.ty === 'sally') return l.v[0] != null ? mmss(num(l.v[0])) + ' durchgehalten' : '';
  if (isCheck(x)) { const lk = links(date).find(o => o.ex === x.n); return lk ? '⌚ ' + lk.name + (lk.min ? ' · ' + lk.min + ' min' : '') : 'erledigt'; }
  const vs = l.v.filter(a => a != null), n = vs.map(num), u = x.ty === 'reps' ? ' Wdh.' : x.ty === 'dist' ? ' m' : ' s';
  const kg = vs.map(a => a && typeof a === 'object' ? a.kg : null).find(k => k != null);
  return (new Set(n).size === 1 ? n.length + ' × ' + n[0] : n.join(' / ')) + u + (kg != null ? ' · ' + de(kg, kg % 1 ? 1 : 0) + ' kg' : '');
}
function renderWeek() {
  const mon = wkStart(), last = addDays(mon, 6), cur = S.wk === 0;
  $('wk-title').textContent = cur ? 'Diese Woche' : 'Woche ' + kw(mon);
  $('wk-range').textContent = fmt(mon) + ' – ' + fmt(last) + last.getFullYear() + (S.weeks[ymd(mon)] ? ' · mit Änderungen nur für diese Woche' : '');
  $('week').innerHTML = DAYS.map((n, i) => { const dd = addDays(mon, i), d = dayPlan(dd), c = cnt(dd), k = ymd(dd), td = k === ymd(today()), full = c.t && c.d === c.t;
    return `<button class="wrow${td ? ' td' : ''}${real(d).length ? '' : ' rest'}" data-day="${k}" style="--c:${col(d.k)}"><span class="bar"></span><span class="wd"><b>${n.slice(0, 2)}</b><small>${fmt(dd)}</small></span><span class="wt"><b>${esc(d.t)}</b>${d.x.length ? `<small>${esc(d.x.map(x => x.n).join(' · '))}</small>` : ''}</span><span class="ws${full ? ' ok' : ''}">${!d.x.length ? '' : full ? '✓' : c.d ? Math.round(c.d / c.t * 100) + ' %' : ''}</span><span class="go" aria-hidden="true">›</span></button>`; }).join('');
}

/* ---------- Verlauf ---------- */
function weekStats(w) {
  const mon = addDays(mondayOf(today()), 7 * w); let tr = 0, ses = 0;
  for (let i = 0; i < 7; i++) { const dd = addDays(mon, i), d = dayPlan(dd); if (!real(d).length) continue; tr++; const l = S.log[ymd(dd)]; if (l && real(d).some(x => l[x.n])) ses++; }
  return {tr, ses};
}
function streak() { let n = 0; for (let w = -1; w >= -8; w--) { if (weekStats(w).ses >= 4) n++; else break; } return n; }
function series(name, f) { const out = []; Object.keys(S.log).sort().forEach(d => { const l = S.log[d][name]; if (l) { const v = f(l); if (v != null) out.push({d, v}); } }); return out; }
const ros = {};
function line(id, pts, unit, goal) {
  const s = $(id);
  const draw = () => { const W = s.clientWidth, H = s.clientHeight; if (!W) return;
    if (!pts.length) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#6a8574" font-size="14">Noch keine Einträge</text>`; return; }
    // runde Achsenwerte (z. B. 6.000 / 6.500 / 7.000 statt 5.960 / 6.503 / 7.046)
    const P = {l: 44, r: 12, t: 12, b: 24}, vs = pts.map(p => p.v).concat(goal ? [goal] : []), mn = Math.min(...vs), mx = Math.max(...vs);
    const nice = n => { if (unit === 't') return [5, 10, 15, 30, 60, 120].find(x => x >= n) || 300; const e = 10 ** Math.floor(Math.log10(n || 1)), f = n / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
    const st = nice(Math.max((mx - mn) / 3, mx * .02, 1)), lo = Math.floor(mn / st) * st, hi = Math.max(Math.ceil(mx / st) * st, lo + st), ticks = []; for (let v = lo; v <= hi + 1e-9 && ticks.length < 7; v += st) ticks.push(v);
    const X = i => P.l + (W - P.l - P.r) * (pts.length < 2 ? .5 : i / (pts.length - 1)), Y = v => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo || 1));
    const lab = v => unit === 't' ? mmss(v) : de(v);
    let g = ticks.map(v => `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#22382b"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#6a8574">${lab(v)}</text>`).join('');
    if (goal) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="#fbbf24" stroke-dasharray="4 4"/><text x="${W - P.r}" y="${Y(goal) - 5}" text-anchor="end" font-size="11" fill="#fbbf24">Ziel</text>`;
    const path = pts.map((p, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(p.v)).join(' ');
    g += `<path d="${path} L${X(pts.length - 1)} ${H - P.b} L${X(0)} ${H - P.b}Z" fill="#4ade8018"/><path d="${path}" fill="none" stroke="#4ade80" stroke-width="2.5" stroke-linejoin="round"/>`;
    g += pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.v)}" r="3.5" fill="#09110d" stroke="#4ade80" stroke-width="2"><title>${fmt(parse(p.d))}: ${lab(p.v)}</title></circle>`).join('');
    g += `<text x="${X(0)}" y="${H - 6}" font-size="11" fill="#6a8574">${fmt(parse(pts[0].d))}</text><text x="${X(pts.length - 1)}" y="${H - 6}" text-anchor="end" font-size="11" fill="#6a8574">${fmt(parse(pts[pts.length - 1].d))}</text>`;
    s.innerHTML = g; };
  if (!ros[id]) { ros[id] = {fn: draw, ro: new ResizeObserver(() => ros[id].fn())}; ros[id].ro.observe(s); }
  ros[id].fn = draw; draw();
}
function renderHistory() {
  const row = series('Indoor Rudern', l => l.v[0]?.m || null);
  const pl = series('Seitstütz', l => { const v = l.v.map(num).filter(a => a != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; });
  const sa = series('Bring Sally Up', l => num(l.v[0]));
  renderBests();
  const ws = []; for (let w = -7; w <= 0; w++) ws.push({w, ...weekStats(w)});
  const tot = ws.reduce((a, b) => a + b.ses, 0), last = a => a.length ? a[a.length - 1].v : null, first = a => a.length ? a[0].v : null, sk = streak();
  $('kpis').innerHTML = [[sk + ' ' + (sk === 1 ? 'Woche' : 'Wochen'), 'Serie (ab 4 pro Woche)'], [tot, 'Einheiten in 8 Wochen']]
    .map(k => `<div class="stat"><strong>${k[0]}</strong><span>${k[1]}</span></div>`).join('');
  $('wbars').innerHTML = ws.map(x => `<div class="bar"><span>${x.w === 0 ? 'aktuell' : 'KW ' + kw(addDays(mondayOf(today()), 7 * x.w))}</span><div><span style="width:${x.tr ? x.ses / x.tr * 100 : 0}%"></span></div><b>${x.ses}/${x.tr}</b></div>`).join('');
  const sel = S.hsel || 'row', diff = (a, f) => a.length > 1 ? ' · ' + (last(a) - first(a) >= 0 ? '+' : '−') + f(Math.abs(last(a) - first(a))) + ' seit Beginn' : '';
  const cfg = {row: [row, 'm', null, row.length ? 'Meter pro Einheit · zuletzt ' + de(last(row)) + ' m' + diff(row, v => de(v) + ' m') : 'Meter pro Einheit'],
    plank: [pl, 's', 45, 'Ø Sekunden pro Satz · Ziel 45 s'],
    sally: [sa, 't', 210, sa.length ? 'Durchgehalten · zuletzt ' + mmss(last(sa)) + ' · Ziel 3:30' : 'Durchgehalten · Ziel 3:30']}[sel];
  document.querySelectorAll('#hsel button').forEach(b => b.classList.toggle('on', b.dataset.h === sel));
  $('hcap').textContent = cfg[3];
  line('c-hist', cfg[0], cfg[1], cfg[2]);
}

/* ---------- Garmin ---------- */
function cols(id, arr, goal, fmtv) {
  const el = $(id), vals = arr.map(a => a.v).filter(v => v != null);
  if (!vals.length) { el.innerHTML = '<p class="empty">Noch keine Daten</p>'; return; }
  const max = Math.max(...vals, goal || 0) * 1.05;
  el.innerHTML = (goal ? `<span class="goal" style="bottom:calc(18px + (100% - 30px) * ${goal / max})"></span>` : '') + arr.map(a => `<div title="${fmt(a.d)}: ${a.v == null ? 'keine Daten' : fmtv(a.v)}"><i class="${!goal || a.v >= goal ? 'hit' : ''}" style="height:calc((100% - 18px) * ${(a.v || 0) / max})"></i>${'MDMDFSS'[(a.d.getDay() + 6) % 7]}</div>`).join('');
}
function renderGarmin() {
  const st = S.gstatus || {}, g = S.garmin || {dailies: [], activities: []};
  $('g-sync').textContent = !st.configured ? 'Noch nicht verbunden' : st.error ? 'Abruf fehlgeschlagen: ' + st.error : st.last_ok ? 'Aktualisiert ' + new Date(st.last_ok).toLocaleString('de-DE', {dateStyle: 'short', timeStyle: 'short'}) + ' Uhr' : 'Erster Abruf läuft gleich';
  $('g-now').classList.toggle('hidden', !st.configured);
  renderKey();
  const empty = !st.configured && !g.dailies.length;
  $('g-body').classList.toggle('hidden', empty); $('g-empty').classList.toggle('hidden', !empty);
  if (empty) return;
  renderGarminData(g);
}
function renderKey() {
  const st = S.gstatus || {};
  const fmtD = x => fmt(parse(x)) + parse(x).getFullYear(), bad = st.configured && st.error && /Schlüssel/.test(st.error);
  $('g-keyshort').textContent = !st.configured ? 'nicht verbunden' : bad ? 'Schlüssel ungültig' : st.key_source === 'env' ? 'Schlüssel aus .env' : `gültig bis ${fmtD(st.expires_on)}`;
  $('g-keyinfo').textContent = !st.configured ? 'Schlüssel einfügen, danach werden die Daten sofort abgerufen.'
    : st.key_source === 'env' ? 'Füge den Schlüssel hier ein, dann erinnert dich die Seite vor dem Ablauf.'
    : `Schlüssel ${st.key_hint || ''}, noch ${st.days_left} Tage gültig. 14 Tage vorher erscheint ein Hinweis. Neuen Schlüssel einfach hier einfügen.`;
  const need = !st.configured || st.remind || bad;
  $('g-key').classList.toggle('warn', !!(st.remind || bad));
  if (S.gkeyFor !== String(need)) { $('g-key').open = !!need; S.gkeyFor = String(need); }
}
function renderGarminData(g) {
  const byDay = {}; g.dailies.forEach(d => byDay[d.day] = d);
  const t = today(), days = n => Array.from({length: n}, (_, i) => addDays(t, i - n + 1));
  const lastWith = f => { for (let i = 0; i < 7; i++) { const d = byDay[ymd(addDays(t, -i))]; if (d && f(d) != null) return d; } return null; };
  const rhr = lastWith(d => d.resting_hr), sl = lastWith(d => d.sleep_s), stp = byDay[ymd(t)];
  const wk = (g.activities || []).filter(a => parse(a.day) >= mondayOf(t)), mins = Math.round(wk.reduce((s, a) => s + (a.duration_s || 0), 0) / 60);
  $('g-kpis').innerHTML = [[sl ? de(sl.sleep_s / 3600, 1) + ' h' : '–', 'Schlaf'], [stp?.steps != null ? de(stp.steps) : '–', 'Schritte heute'],
    [rhr ? rhr.resting_hr + ' bpm' : '–', 'Ruhepuls'], [mins + ' min', 'Aktiv diese Woche']]
    .map(k => `<div class="stat"><strong>${k[0]}</strong><span>${k[1]}</span></div>`).join('');
  const sel = S.gsel || 'sleep', goal = stp?.steps_goal || lastWith(d => d.steps_goal)?.steps_goal || 8000;
  document.querySelectorAll('#gsel button').forEach(b => b.classList.toggle('on', b.dataset.g2 === sel));
  $('g-line').classList.toggle('hidden', sel !== 'rhr'); $('g-cols').classList.toggle('hidden', sel === 'rhr');
  if (sel === 'rhr') { $('gcap').textContent = 'Schläge pro Minute · letzte 28 Tage'; line('g-rhr', days(28).map(d => ({d: ymd(d), v: byDay[ymd(d)]?.resting_hr})).filter(p => p.v != null), 'bpm'); }
  else if (sel === 'sleep') { $('gcap').textContent = 'Stunden pro Nacht · 14 Tage · Linie = 7 h'; cols('g-cols', days(14).map(d => ({d, v: byDay[ymd(d)]?.sleep_s != null ? byDay[ymd(d)].sleep_s / 3600 : null})), 7, v => de(v, 1) + ' h'); }
  else { $('gcap').textContent = 'Pro Tag · 14 Tage · Linie = Ziel ' + de(goal); cols('g-cols', days(14).map(d => ({d, v: byDay[ymd(d)]?.steps ?? null})), goal, v => de(v) + ' Schritte'); }
  const acts = (g.activities || []).filter(a => parse(a.day) > addDays(t, -28)), show = S.gall ? acts : acts.slice(0, 5);
  $('g-acts').innerHTML = show.length ? show.map(a => { const dd = parse(a.day), p = dayPlan(dd);
    const lk = linkOf(a), picking = S.pick === a.id, nb = useBlocks(a) ? blkLinks(a).length : 0;
    const btn = nb ? `<button class="linked${picking ? ' on' : ''}" data-link="${a.id}" aria-expanded="${picking}" title="Verknüpfungen ändern">${chk}<span>${nb} ${nb === 1 ? 'Übung' : 'Übungen'}</span></button>` : useBlocks(a) && p.x.length ? `<button class="btn3 sm${picking ? ' on' : ''}" data-link="${a.id}" aria-expanded="${picking}">Verknüpfen</button>` : lk ? `<button class="linked${picking ? ' on' : ''}" data-link="${a.id}" aria-expanded="${picking}" title="Verknüpfung ändern">${chk}<span>${esc(lk.ex)}</span></button>`
      : p.x.length ? `<button class="btn3 sm${picking ? ' on' : ''}" data-link="${a.id}" aria-expanded="${picking}">Verknüpfen</button>` : '';
    const pick = !picking ? '' : useBlocks(a) ? blocksPick(a) : `<div class="pick"><span>${lk ? 'Andere Übung wählen oder lösen' : 'Mit welcher Übung?'}</span>${p.x.map((x, i) => `<button class="chip${lk && lk.ex === x.n ? ' cur' : ''}" data-lk="${a.id}|${i}">${esc(x.n)}</button>`).join('')}${lk ? `<button class="chip off" data-unlink="${a.id}" data-uday="${a.day}">Lösen</button><button class="chip" data-day="${a.day}">Zum Tag</button>` : ''}</div>`;
    return `<div class="act"><div class="act-r"><div><b>${esc(a.name || a.type)}</b><small>${DAYS[(dd.getDay() + 6) % 7].slice(0, 2)} ${fmt(dd)} · ${Math.round((a.duration_s || 0) / 60)} min${a.distance_m ? ' · ' + de(a.distance_m / 1000, 1) + ' km' : ''}${a.avg_hr ? ' · ' + Math.round(a.avg_hr) + ' bpm' : ''}</small></div>${btn}</div>${pick}</div>`; }).join('') : '<p class="empty">Noch keine Aktivitäten abgerufen.</p>';
  $('g-more').classList.toggle('hidden', acts.length <= 5); $('g-more').textContent = S.gall ? 'Weniger anzeigen' : 'Alle ' + acts.length + ' anzeigen';
}

/* Garmin-Aktivität mit einer Übung des Plans verbinden.
   Alle Verknüpfungen eines Tages stehen im Eintrag „Uhr“ (ty watch): [{gid, ex, name, min, hf, m}].
   Bei Ausdauer-Übungen werden Minuten, Meter und Puls zusätzlich übernommen. Abhaken bleibt Handarbeit. */
const WATCH = 'Uhr';
const watchIc = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3M12 9.5V12l1.5 1.5"/></svg>';
const links = day => ((S.log[day] || {})[WATCH]?.v || []).filter(l => l && l.ex);
const linkOf = a => links(a.day).find(l => l.gid === a.id);
const actsOn = day => (S.garmin?.activities || []).filter(a => a.day === day);
/* Krafttraining: Übungsblöcke (Sätze) aus der Garmin-Aktivität, einzeln mit Übungen verknüpfen */
const blocksOf = a => { const B = (S.blocks || {})[a.id]; return Array.isArray(B) && B.length ? B : null; };
const useBlocks = a => a.strength && (S.blocks || {})[a.id] !== false && !(S.blocks?.[a.id]?.error) && !(Array.isArray(S.blocks?.[a.id]) && !S.blocks[a.id].length);
const blkLinks = a => links(a.day).filter(l => l.gid === a.id && l.blk != null);
function loadBlocks(a) {
  S.blocks = S.blocks || {}; if (S.blocks[a.id] !== undefined) return; S.blocks[a.id] = 'laden';
  api('GET', '/garmin/activities/' + a.id + '/sets').then(r => { S.blocks[a.id] = r.blocks || []; }, e => { S.blocks[a.id] = {error: e.message}; })
    .then(() => { if (curView === 'garmin') renderGarmin(); renderToday(); });
}
const blkSum = B => { const n = B.sets.length, r = B.sets.map(s => s.reps).filter(Boolean), t = B.sets.map(s => s.sec).filter(Boolean), kg = Math.max(0, ...B.sets.map(s => s.kg || 0));
  return n + ' × ' + (r.length ? (new Set(r).size === 1 ? r[0] : r.join('/')) + ' Wdh.' : t.length ? (new Set(t).size === 1 ? t[0] : t.join('/')) + ' s' : 'Satz') + (kg ? ' · ' + de(kg, kg % 1 ? 1 : 0) + ' kg' : ''); };
const freeActs = day => actsOn(day).filter(a => useBlocks(a) ? !(blocksOf(a) && blkLinks(a).length >= blocksOf(a).length) : !linkOf(a));
const actLine = l => l.blk != null ? `${esc(l.name)} · ${esc(l.info || '')}` : `${esc(l.name)} · ${l.min} min${l.m ? ' · ' + de(l.m) + ' m' : ''}${l.hf ? ' · Ø ' + l.hf + ' bpm' : ''}`;
function saveLinks(day, arr) {
  arr = arr.slice(-10); const d = (S.log[day] = S.log[day] || {});
  if (arr.length) d[WATCH] = {ty: 'watch', v: arr}; else delete d[WATCH];
  renderAll(); return persist(day, WATCH, 'watch', arr.length ? arr : [null]);
}
function linkActivity(a, x) {
  const l = {gid: a.id, ex: x.n, name: a.name || 'Aktivität', min: Math.round((a.duration_s || 0) / 60)};
  if (a.avg_hr) l.hf = Math.round(a.avg_hr); if (a.distance_m) l.m = Math.round(a.distance_m);
  S.pick = null; S.pickx = null;
  const old = linkOf(a); if (old && old.ex === x.n) return;
  if (old) restoreCardio(a.day, old);  // umhängen: alte Übung zurücksetzen
  if (isCheck(x)) { l.prev = val(a.day, x, 0); }
  if (x.ty === 'cardio') { const pv = val(a.day, x, 0); l.prev = pv && typeof pv === 'object' ? (({gid, ...r}) => r)(pv) : null; }
  saveLinks(a.day, links(a.day).filter(o => o.gid !== a.id).concat([l]));
  if (x.ty === 'cardio') { const v = Object.assign({}, val(a.day, x, 0) || {}); v.gid = a.id; v.min = l.min; if (l.hf) v.hf = l.hf; if (l.m && v.m == null) v.m = l.m;
    v.src = v.src && v.src.includes('rower') ? 'rower+garmin' : 'garmin'; putLog(a.day, x, 0, v); }
  if (isCheck(x)) { delete S.open[a.day + '|' + x.n]; putLog(a.day, x, 0, 1); }  // verknüpft = erledigt
  toast('Verknüpft mit ' + x.n);
}
function restoreCardio(day, l) {  // Werte, die beim Verknüpfen in die Übung kamen, wieder entfernen
  const x = dayPlan(parse(day)).x.find(x => x.n === l.ex); if (!x) return;
  if (l.blk != null) { const v = l.prev && l.prev.some(a => a != null) ? l.prev.slice() : null; const d = (S.log[day] = S.log[day] || {});
    if (v) d[x.n] = {ty: x.ty, v}; else delete d[x.n]; renderAll(); persist(day, x.n, x.ty, v || x.sets.map(() => null)); return; }
  if (isCheck(x)) { if (!links(day).some(o => o.ex === x.n && o.gid !== l.gid)) putLog(day, x, 0, l.prev ?? null); return; }
  if (x.ty !== 'cardio') return;
  const cur = val(day, x, 0); if (!cur || cur.gid !== l.gid) return;
  const back = l.prev ? {...l.prev} : {}; if (cur.done) back.done = true; else delete back.done;
  putLog(day, x, 0, Object.keys(back).length ? back : null);
}
function unlinkActivity(day, gid) { links(day).filter(o => o.gid === gid).forEach(l => restoreCardio(day, l)); S.pick = null; saveLinks(day, links(day).filter(o => o.gid !== gid)); toast('Verknüpfung gelöst'); }
function linkBlock(a, i, x) {
  const B = blocksOf(a)?.[i], day = a.day; if (!B) return; S.pick = null; S.pickx = null;
  const old = blkLinks(a).find(l => l.blk === i); if (old && old.ex === x.n) return;
  if (old) restoreCardio(day, old);
  const cur = L(day, x), prev = cur ? cur.v.slice() : null;
  const v = x.sets.map((t, s) => { const st = B.sets[s], keep = cur?.v?.[s] ?? null; if (!st) return keep;
    const n = x.ty === 'sec' ? st.sec : x.ty === 'reps' ? st.reps : x.ty === 'dist' ? t : null; if (n == null) return keep;
    return (x.kg || st.kg) && x.ty !== 'sec' ? {v: n, kg: st.kg || 0} : n; });
  (S.log[day] = S.log[day] || {})[x.n] = {ty: x.ty, v}; delete S.open[day + '|' + x.n];
  const l = {gid: a.id, blk: i, ex: x.n, name: B.name, info: blkSum(B), prev};
  saveLinks(day, links(day).filter(o => !(o.gid === a.id && o.blk === i)).concat([l]));
  checkBest(day, x, v); persist(day, x.n, x.ty, v); toast(B.name + ' → ' + x.n);
}
function unlinkBlock(day, gid, i) { const l = links(day).find(o => o.gid === gid && o.blk === i); if (!l) return; restoreCardio(day, l); saveLinks(day, links(day).filter(o => o !== l)); toast('Verknüpfung gelöst'); }
function blocksPick(a) {  // Garmin-Seite: jeder Übungsblock bekommt eine Auswahl
  const B = S.blocks?.[a.id], p = dayPlan(parse(a.day)), opts = p.x.map((x, i) => [x, i]).filter(([x]) => !isCheck(x) && x.ty !== 'cardio');
  if (B === undefined) loadBlocks(a);
  if (!Array.isArray(B)) return `<div class="pick"><span>Sätze werden geladen …</span></div>`;
  const lk = blkLinks(a);
  return `<div class="pick blks">${B.map((b, i) => { const cur = lk.find(l => l.blk === i);
    return `<label class="blk"><span><b>${esc(b.name)}</b><small>${esc(blkSum(b))}</small></span><select data-blk="${a.id}|${i}" aria-label="Übung für ${esc(b.name)}"><option value="">–</option>${opts.map(([x, j]) => `<option value="${j}"${cur && cur.ex === x.n ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</select></label>`; }).join('')}<button class="chip" data-day="${a.day}">Zum Tag</button></div>`;
}
function exLinks(day, x, e) {  // in der Übungskarte: verknüpfte Aktivitäten und ggf. Auswahl
  let h = links(day).filter(l => l.ex === x.n).map(l => `<div class="watch"><span>⌚ ${actLine(l)}</span><button class="unlink" ${l.blk != null ? `data-ublk="${l.gid}|${l.blk}" data-uday="${day}"` : `data-unlink="${l.gid}"`} aria-label="Verknüpfung lösen" title="Verknüpfung lösen">×</button></div>`).join('');
  if (S.pickx === day + '|' + e) { const fr = freeActs(day);
    h += `<div class="pick"><span>Welche Aktivität?</span>${fr.map(a => { if (!useBlocks(a)) return `<button class="chip" data-lk="${a.id}|${e}">${esc(a.name || a.type)} · ${Math.round((a.duration_s || 0) / 60)} min</button>`;
      const B = S.blocks?.[a.id]; if (B === undefined) loadBlocks(a); if (!Array.isArray(B)) return `<span class="chip off">${esc(a.name || a.type)} …</span>`;
      const used = blkLinks(a).map(l => l.blk); return B.map((b, i) => used.includes(i) ? '' : `<button class="chip" data-lkb="${a.id}|${i}|${e}">${esc(b.name)} · ${esc(blkSum(b))}</button>`).join(''); }).join('')}</div>`; }
  return h;
}

/* ---------- Plan ---------- */
const GYM = 7;  // Eintrag "Kraftraum" in der Tagesliste
function edTarget() { if (S.edSel === GYM) return S.gym; const p = S.scope === 'week' ? (S.weeks[ymd(wkStart(0))] || S.base) : S.base; return p.days[S.edSel]; }
function renderPlan() {
  const wk = ymd(wkStart(0)), p = S.scope === 'week' ? (S.weeks[wk] || S.base) : S.base, gym = S.edSel === GYM;
  $('dlist').innerHTML = p.days.map((q, i) => `<button class="${i === S.edSel ? 'on' : ''}" data-ei="${i}" style="--c:${col(q.k)}" aria-label="${DAYS[i]}">${DAYS[i].slice(0, 2)}</button>`).join('') + `<button class="${gym ? 'on' : ''}" data-ei="${GYM}" style="--c:var(--o)">Kraftraum</button>`;
  const d = gym ? S.gym : p.days[S.edSel];
  const info = (gym ? 'Vorlage für Kraftraum-Tage, in „Heute“ per Schalter.' : S.scope === 'week' ? `Gilt nur ${fmt(wkStart(0))}–${fmt(addDays(wkStart(0), 6))}${S.weeks[wk] ? ' · <button class="linkbtn" id="drop">Änderungen verwerfen</button>' : ''}` : 'Gilt ab sofort für alle Wochen.');
  const erow = (x, e) => { const open = S.edOpen === e;
    return `<div class="erow" data-e="${e}"><button type="button" class="drag" data-drag="${e}" aria-label="${esc(x.n)} verschieben (ziehen oder Pfeiltasten)" title="Ziehen zum Verschieben">⠿</button><div>
    <button class="esum" data-edit="${e}" aria-expanded="${open}" aria-label="${esc(x.n)} bearbeiten"><span><b>${esc(x.n)}</b><small>${esc(setLine(x))}${x.note ? ' · ' + esc(x.note) : ''}${x.kg ? ' · mit kg' : ''}</small></span><i class="chev">${chev(open)}</i></button>
    ${open ? `<div class="efields"><label class="f full">Übung<input type="text" data-f="n" value="${esc(x.n)}" maxlength="100"></label>
     <label class="f">Typ<select data-f="ty">${Object.entries(TY).map(([k, v]) => `<option value="${k}"${k === x.ty ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
     ${isCheck(x) ? '' : `<label class="f">Ziel je Satz<input type="text" data-f="sets" value="${esc(x.sets.join(' / '))}" placeholder="12 / 10 / 8"></label>
     <label class="f">Untergrenze<input type="number" data-f="lo" value="${esc(x.lo ?? '')}" placeholder="z. B. 30 bei 30–45 s"></label>`}
     <label class="f">Hinweis<input type="text" data-f="note" value="${esc(x.note || '')}" placeholder="z. B. pro Seite" maxlength="200"></label>
     ${gym ? '' : `<label class="f">Verschieben nach<select data-mv="${e}"><option value="">–</option>${DAYS.map((n, i) => i === S.edSel ? '' : `<option value="${i}">${n}</option>`).join('')}</select></label>`}
     ${isCheck(x) ? '' : `<label class="chk2"><input type="checkbox" data-f="kg"${x.kg ? ' checked' : ''}> Gewicht erfassen</label><label class="chk2"><input type="checkbox" data-f="sides"${x.sides ? ' checked' : ''}> Zwei Seiten (links/rechts)</label>`}
     <button class="del" data-del="${e}">Entfernen</button></div>` : ''}</div></div>`; };
  $('editor').innerHTML = `<div class="ed-head"><h3>${gym ? 'Kraftraum' : DAYS[S.edSel]}</h3>${gym ? '' : `<div class="seg sm" id="scope"><button data-s="perm" class="${S.scope === 'perm' ? 'on' : ''}">dauerhaft</button><button data-s="week" class="${S.scope === 'week' ? 'on' : ''}">nur diese Woche</button></div>`}</div>
  <p class="ed-info">${info}</p>
  <div class="exlist">${d.x.map(erow).join('') || '<p class="rest-msg">Keine Übungen, der Tag gilt als Regeneration.</p>'}</div>
  <div class="ed-foot"><button class="btn3" id="add">+ Übung</button></div>
  <details class="dayopts"${S.dayopts ? ' open' : ''}><summary>Tag-Einstellungen</summary><div class="grid">
    <label class="f">Bezeichnung<input type="text" id="e-t" value="${esc(d.t)}" maxlength="60"></label><label class="f">Art (Farbe)<select id="e-k">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}"${k === d.k ? ' selected' : ''}>${v.l}</option>`).join('')}</select></label>
    ${gym ? '' : `<label class="f">Tag tauschen mit<select id="sw">${DAYS.map((n, i) => i === S.edSel ? '' : `<option value="${i}">${n}</option>`).join('')}</select></label><div class="acts" style="align-items:end"><button class="btn3" id="dosw">Tauschen</button><button class="btn3" id="reset">Standardplan</button></div>`}
  </div></details>`;
}
async function savePlan() {
  if (S.edSel === GYM) { const b = clone(S.gym); await safe(queued('gym', () => api('PUT', '/plan/gym', b))); return; }
  if (S.scope === 'week') { const k = ymd(wkStart(0)), b = clone(S.weeks[k]); await safe(queued('week' + k, () => api('PUT', '/plan/week/' + k, b))); }
  else { const b = clone(S.base); await safe(queued('plan', () => api('PUT', '/plan', b))); }
}
async function moveEx(from, to) {  // Reihenfolge der Übungen ändern
  const q = editable(); if (to < 0 || to >= q.x.length || from === to) return;
  const [x] = q.x.splice(from, 1); q.x.splice(to, 0, x); S.edOpen = null; renderAll(); await savePlan();
}
/* Drag and Drop per Zeiger (Maus und Finger) */
let DRAG = null;
document.addEventListener('pointerdown', ev => {
  const h = ev.target.closest('[data-drag]'); if (!h) return;
  ev.preventDefault();
  const row = h.closest('.erow'); DRAG = {row, from: +row.dataset.e, box: row.parentNode};
  h.setPointerCapture(ev.pointerId); row.classList.add('dragging');
});
document.addEventListener('pointermove', ev => {
  if (!DRAG) return;
  const rows = [...DRAG.box.querySelectorAll('.erow')].filter(r => r !== DRAG.row);
  const next = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
  if (next) { if (DRAG.row.nextSibling !== next) DRAG.box.insertBefore(DRAG.row, next); }
  else { const last = rows[rows.length - 1]; if (last && last.nextSibling !== DRAG.row) last.after(DRAG.row); }
  if (ev.clientY < 60) scrollBy(0, -12); else if (ev.clientY > innerHeight - 60) scrollBy(0, 12);
});
const endDrag = () => {
  if (!DRAG) return; const d = DRAG; DRAG = null; d.row.classList.remove('dragging');
  const to = [...d.box.querySelectorAll('.erow')].indexOf(d.row);
  if (to !== d.from) { moveEx(d.from, to); toast('Reihenfolge gespeichert'); } else renderPlan();
};
document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
document.addEventListener('keydown', ev => {
  const h = ev.target.closest && ev.target.closest('[data-drag]'); if (!h || !['ArrowUp', 'ArrowDown'].includes(ev.key)) return;
  ev.preventDefault(); const from = +h.dataset.drag, to = from + (ev.key === 'ArrowUp' ? -1 : 1);
  moveEx(from, to).then(() => { const n = document.querySelector(`[data-drag="${to}"]`); if (n) n.focus(); });
});
function editable() {  // Wochenänderung: Kopie des dauerhaften Plans anlegen
  if (S.edSel !== GYM && S.scope === 'week') { const k = ymd(wkStart(0)); if (!S.weeks[k]) S.weeks[k] = clone(S.base); }
  return edTarget();
}

function renderBanner() {
  const st = S.gstatus || {}, b = $('keybanner'), bad = st.configured && st.error && /Schlüssel/.test(st.error);
  const expired = st.days_left != null && st.days_left < 0;
  b.classList.toggle('hidden', !(st.remind || bad));
  b.classList.toggle('bad', !!(bad || expired));
  b.textContent = bad || expired ? 'Garmin-Schlüssel abgelaufen, neuen einfügen' : st.remind ? `Garmin-Schlüssel läuft in ${st.days_left} ${st.days_left === 1 ? 'Tag' : 'Tagen'} ab` : '';
}
// Zahl und Einheit nicht trennen (z. B. „1,7 h“), damit nichts einzeln umbricht
function keepUnits(root) {
  const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT), re = /(\d) (h|min|m|km|s|bpm|kg|W|Wdh\.|Tage?n?|Wochen?|Schläge|Aktivitäten|Einheiten)(?=[\s.,·)/]|$)/g;
  for (let n; (n = w.nextNode());) if (re.test(n.data)) { re.lastIndex = 0; n.data = n.data.replace(re, '$1\u00a0$2'); }
}
const renderAll = () => { renderBanner(); renderToday(); renderWeek(); renderPlan(); renderMusic(); const v = (location.hash || '#heute').slice(1); if (v === 'verlauf') renderHistory(); if (v === 'garmin') renderGarmin(); if (v === 'einstellungen') renderSettings(); };

/* ---------- Timer ---------- */
let T = null;
/* Stummmodus: Töne über Audiodateien abspielen, die laufen auch bei lautlosem Handy (Medienwiedergabe) */
/* Bildschirm an lassen: Wake Lock (nur über HTTPS), sonst ein stummes Mini-Video in Schleife */
const WAKE_KEY = 'sr_wake', wakeOn = () => localStorage.getItem(WAKE_KEY) !== '0';
let WL = null, WV = null;
async function keepAwake() {
  if (!wakeOn() || document.hidden) return;
  if ('wakeLock' in navigator && window.isSecureContext) {
    if (WL) return; try { WL = await navigator.wakeLock.request('screen'); WL.addEventListener('release', () => { WL = null; }); return; } catch (e) {} }
  if (!WV) { WV = document.createElement('video'); WV.setAttribute('playsinline', ''); WV.setAttribute('muted', ''); WV.setAttribute('aria-hidden', 'true'); WV.disableRemotePlayback = true; WV.muted = true; WV.loop = true; WV.src = 'wach.mp4';
    WV.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;pointer-events:none'; document.body.appendChild(WV); }
  if (WV.paused) WV.play().catch(() => {});
}
function releaseAwake() { if (WL) { WL.release().catch(() => {}); WL = null; } if (WV) WV.pause(); }
document.addEventListener('pointerdown', keepAwake, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
const LOUD_KEY = 'sr_loud', loud = () => localStorage.getItem(LOUD_KEY) !== '0';
/* Töne über Web Audio. Der Ton wird nur für die Pieps kurz geholt, damit laufende Musik beim Öffnen der Seite weiterläuft.
   Stummmodus an: für die Pieps Wiedergabe-Modus (klingt auch bei lautlosem iPhone, Musik hält kurz an), danach wieder freigeben. */
let AC = null, acIdle = null;
const setSession = t => { try { if (navigator.audioSession && navigator.audioSession.type !== t) navigator.audioSession.type = t; } catch (e) {} };
function unlockAudio() {  // bei der ersten Berührung freischalten, ohne etwas abzuspielen
  if (AC) return; try { setSession('ambient'); AC = new (window.AudioContext || window.webkitAudioContext)(); AC.resume().then(() => AC.suspend()).catch(() => {}); } catch (e) { AC = null; }
}
document.addEventListener('pointerdown', unlockAudio, true);
let spResume = null;
function resumeMusicLater() {  // Spotify über die Seite angemeldet und lief: nach den Tönen wieder starten
  if (!S.spState?.player?.is_playing) return; clearTimeout(spResume);
  spResume = setTimeout(() => { spApi('PUT', '/me/player/play').catch(() => {}); }, 1800);
}
function beep(f = 880, ms = 150) {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    setSession(loud() ? 'playback' : 'ambient'); if (loud()) resumeMusicLater();
    const go = () => { const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime; o.frequency.value = f; o.connect(g); g.connect(AC.destination);
      g.gain.setValueAtTime(.35, t); g.gain.setTargetAtTime(0, t + ms / 1000 - .03, .01); o.start(t); o.stop(t + ms / 1000); };
    if (AC.state === 'running') go(); else AC.resume().then(go).catch(() => {});
    clearTimeout(acIdle); acIdle = setTimeout(() => { AC.suspend().catch(() => {}); setSession('ambient'); }, 1200);
  } catch (e) {}
}
function timerHead() { const x = T.x; $('t-title').textContent = x.n + (x.ty === 'sec' ? ' · Satz ' + (T.s + 1) + (T.sides > 1 ? ' · Seite ' + T.side : '') : ''); if (T.sub) $('t-sub').textContent = T.sub; }
function openTimer(e, s) {
  if (PH) { clearInterval(PH.run); PH = null; $('t-clock').classList.remove('pre'); $('t-stop').textContent = 'Stopp & eintragen'; $('t-x').textContent = 'Abbrechen'; }
  const x = dayPlan(S.sel).x[e], up = x.ty === 'sally', total = x.ty === 'cardio' ? x.sets[0] * 60 : x.ty === 'sally' ? 210 : x.sets[s];
  T = {x, e, s, up, total, el: 0, acc: 0, t0: 0, run: null, date: ymd(S.sel), audio: up && SONG_OK ? new Audio(SONG) : null};
  if (T.audio) { T.audio.preload = 'auto'; T.audio.addEventListener('ended', () => { if (T && T.run) finish(false); }); }
  T.sides = x.ty === 'sec' && x.sides ? 2 : 1; T.side = 1; timerHead();
  T.sub = $('t-sub').textContent = up ? (T.audio ? 'Das Lied startet mit „Start“. ' : '') + 'Hoch bei „Bring Sally Up“, halten bei „Bring Sally Down“. Stopp, wenn du absetzt.' : x.ty === 'sec' ? 'Ziel ' + target(x) + (x.note ? ' ' + x.note : '') : 'Countdown ' + x.sets[0] + ' Minuten';
  $('t-go').textContent = 'Start'; tick(); $('ov').classList.add('on'); $('t-go').focus();
}
// Bring Sally Up mit Lied: die Übung beginnt erst nach dem Vorspann
const INTRO = 5;
const introLeft = () => T.up && T.audio ? INTRO - T.audio.currentTime : 0;
function tick() {
  const pre = introLeft() > 0 && T.run; $('t-clock').classList.toggle('pre', !!pre);
  if (pre) { $('t-clock').textContent = Math.ceil(introLeft()); $('t-bar').style.width = '0%'; $('t-cue').textContent = 'Gleich geht es los'; return; }
  $('t-clock').textContent = mmss(T.up ? T.el : Math.max(0, T.total - T.el));
  $('t-bar').style.width = Math.min(100, T.el / T.total * 100) + '%';
  let cue = ''; if (T.up && T.audio) cue = ''; else if (T.up) cue = T.el ? (Math.floor(T.el / 15) % 2 ? 'Runter & halten' : 'Hoch') : ''; else if (T.x.ty === 'sec' && T.x.lo && T.el >= T.x.lo) cue = 'Minimum geschafft';
  $('t-cue').textContent = cue;
}
// Mit Lied läuft der Timer an der Stelle im Lied mit, damit beide auch bei Ladeverzögerung gleich bleiben
const elapsed = () => T.audio ? Math.max(0, T.audio.currentTime - (T.up ? INTRO : 0)) : T.acc + (T.t0 ? (Date.now() - T.t0) / 1000 : 0);
function startStop() {
  if (T.run) { clearInterval(T.run); T.run = null; T.acc = elapsed(); T.t0 = 0; if (T.audio) T.audio.pause(); $('t-go').textContent = 'Weiter'; return; }
  if (T.audio) { const at = elapsed(); T.audio.play().catch(() => { T.acc = at; T.t0 = Date.now(); T.audio = null; tick(); }); } else beep(660);
  $('t-go').textContent = 'Pause'; T.t0 = Date.now();
  T.run = setInterval(() => {
    if (introLeft() > 0) { tick(); return; }  // orangener Countdown 5 → 1, dann zählt der Timer hoch
    const e = Math.min(T.total, Math.floor(elapsed())); if (e === T.el && !$('t-clock').classList.contains('pre')) return;
    const jump = e - T.el > 2; T.el = e;  // nach gesperrtem Bildschirm keine Piep-Salve nachholen
    if (!jump && !T.up && T.total - e <= 3 && T.total - e > 0) beep(520, 90); if (!jump && T.x.ty === 'sec' && T.x.lo === e) beep(990, 120);
    tick(); if (T.el < T.total) return;
    if (T.side < T.sides) {  // erste Seite geschafft: 10 s Seitenwechsel, dann zweite Seite
      clearInterval(T.run); T.run = null; T.first = T.total; beep(1100, 200);
      phase(10, 'Seitenwechsel', T.x.n + ' · Satz ' + (T.s + 1), () => { T.side = 2; T.el = 0; T.acc = 0; T.t0 = 0; timerHead(); tick(); startStop(); });
      return; }
    finish(true);
  }, 250);
}
function closeTimer() { if (PH) { clearInterval(PH.run); PH = null; $('t-clock').classList.remove('pre'); $('t-stop').textContent = 'Stopp & eintragen'; $('t-x').textContent = 'Abbrechen'; }
  if (T) { clearInterval(T.run); if (T.audio) T.audio.pause(); } T = null; $('ov').classList.remove('on'); }
function finish(full) {
  if (!T) return; clearInterval(T.run); T.el = full ? T.total : Math.min(T.total, Math.floor(elapsed()));
  if (T.side > 1 && T.first != null) T.el = Math.min(T.first, T.el);  // Satz zählt mit der schwächeren Seite
  const t = T; closeTimer();
  if (full) beep(1100, 400);
  if (t.el > 0 || full) {
    if (t.x.ty === 'cardio') { const v = Object.assign({}, val(t.date, t.x, 0) || {}); v.min = Math.round(t.el / 60) || v.min; if (full) v.done = true; putLog(t.date, t.x, 0, v); }
    else { const old = val(t.date, t.x, t.s); putLog(t.date, t.x, t.s, old && typeof old === 'object' ? {...old, v: t.el} : t.x.kg ? {v: t.el, kg: exKg(t.date, t.x, t.e)} : t.el); }
    toast(full ? 'Geschafft!' : 'Eingetragen: ' + mmss(t.el));
    if (t.date === ymd(S.sel)) afterSet(t.e, t.s);
  }
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b || b.closest('form')) return;
  const date = ymd(S.sel), d = dayPlan(S.sel);
  if (b.dataset.i && b.closest('#strip')) { S.sel = parse(b.dataset.i); renderToday(); return; }
  if (b.dataset.day) { openDay(b.dataset.day); return; }
  if (b.dataset.link) { const id = +b.dataset.link; S.pick = S.pick === id ? null : id; renderGarmin(); return; }
  if (b.dataset.pickx) { const k = date + '|' + b.dataset.pickx; S.pickx = S.pickx === k ? null : k; renderToday(); return; }
  if (b.dataset.lk) { const [id, i] = b.dataset.lk.split('|').map(Number), a = (S.garmin?.activities || []).find(a => a.id === id); if (a) { const x = dayPlan(parse(a.day)).x[i]; if (x) linkActivity(a, x); } return; }
  if (b.dataset.lkb) { const [id, i, e] = b.dataset.lkb.split('|').map(Number), a = (S.garmin?.activities || []).find(a => a.id === id); if (a) { const x = dayPlan(parse(a.day)).x[e]; if (x) linkBlock(a, i, x); } return; }
  if (b.dataset.ublk) { const [id, i] = b.dataset.ublk.split('|').map(Number); unlinkBlock(b.dataset.uday || date, id, i); return; }
  if (b.dataset.unlink) { unlinkActivity(b.dataset.uday || date, +b.dataset.unlink); return; }
  if (b.dataset.sp) { spAction(b.dataset.sp, b); return; }
  if (b.id === 'sp-in') { spLogin(); return; }
  if (b.id === 'sp-out') { spLogout(); return; }
  if (b.dataset.mode) {
    if (b.dataset.mode === 'gym' && !S.days[date]) { S.days[date] = clone(S.gym); renderAll(); await safe(api('PUT', '/plan/day/' + date, S.days[date])); toast('Heute: Kraftraum'); }
    if (b.dataset.mode === 'home' && S.days[date]) { delete S.days[date]; renderAll(); await safe(api('DELETE', '/plan/day/' + date)); }
    return;
  }
  if (b.dataset.st) { const [e, s, dir] = b.dataset.st.split('|').map(Number), x = d.x[e], k = date + '|' + e + '|' + s, v = val(date, x, s);
    const cur = num(v) ?? S.draft[k] ?? defVal(date, x, s), nv = Math.max(0, cur + dir * stepOf(x));
    if (v != null) putLog(date, x, s, typeof v === 'object' ? {...v, v: nv} : nv); else { S.draft[k] = nv; renderToday(); } return; }
  if (b.dataset.kgx) { const [e, dir] = b.dataset.kgx.split('|').map(Number), x = d.x[e], cur = exKg(date, x, e) ?? 0, nv = Math.max(0, Math.round((cur + dir * 2.5) * 10) / 10);
    S.draft[date + '|' + e + '|kg'] = nv; const l = L(date, x);
    if (l && l.v.some(v => v != null)) { l.v = l.v.map(v => v == null ? v : {v: num(v), kg: nv}); putLog(date, x, 0, l.v[0]); } else renderToday(); return; }
  if (b.dataset.fold) { const f = b.dataset.fold; if (S.open[f]) delete S.open[f]; else S.open[f] = true; renderToday(); return; }
  if (b.dataset.cd != null) { const x = d.x[+b.dataset.cd], v = Object.assign({}, val(date, x, 0) || {});
    if (v.done) delete v.done; else { v.done = true; if (v.min == null) v.min = x.sets[0]; delete S.open[date + '|' + x.n]; }
    putLog(date, x, 0, v); return; }
  if (b.dataset.ck) { const [e, s] = b.dataset.ck.split('|').map(Number), x = d.x[e], k = date + '|' + e + '|' + s;
    delete S.open[date + '|' + x.n];  // letzter Satz abgehakt → Übung klappt ein
    if (val(date, x, s) != null) putLog(date, x, s, null);
    else { const v = S.draft[k] ?? defVal(date, x, s); putLog(date, x, s, x.kg ? {v, kg: exKg(date, x, e)} : v);
      if (['reps', 'dist'].includes(x.ty)) afterSet(e, s); }  // Timer-Übungen: Pause nur nach dem Timer, nicht beim bloßen Abhaken
    return; }
  if (b.dataset.t != null) { openTimer(+b.dataset.t, +b.dataset.s); return; }
  if (b.dataset.g != null) { const x = d.x[+b.dataset.g], m = merged(sourcesFor(date)); if (m) { putLog(date, x, 0, m); toast('Werte übernommen'); } return; }
  if (b.id === 't-go') { if (PH) holdPhase(); else startStop(); return; } if (b.id === 't-stop') { if (PH) endPhase(); else finish(false); return; } if (b.id === 't-x') { closeTimer(); $('ov').classList.remove('on'); return; }
  if (b.id === 'wk-prev' || b.id === 'wk-next' || b.id === 'wk-now') { S.wk = b.id === 'wk-now' ? 0 : S.wk + (b.id === 'wk-next' ? 1 : -1); try { await loadWeek(S.wk); } catch (e) {} renderWeek(); return; }
  if (b.id === 'g-now') { b.disabled = true; try { const r = await api('POST', '/garmin/sync'); toast(r.ok ? 'Garmin abgerufen' : 'Fehler: ' + r.error); S.gstatus = await api('GET', '/garmin/status'); await Promise.all([loadGarmin(), loadSources()]); renderAll(); } catch (e) { toast(e.message); } b.disabled = false; return; }
  if (b.id === 'logout') { try { await api('POST', '/auth/logout'); } catch (e) {} showLogin(); return; }
  if (b.closest('#scope')) { S.scope = b.dataset.s; renderPlan(); return; }
  if (b.id === 'drop') { const k = ymd(wkStart(0)); delete S.weeks[k]; renderAll(); await safe(api('DELETE', '/plan/week/' + k)); toast('Wieder der normale Plan'); return; }
  if (b.dataset.ei != null) { S.edSel = +b.dataset.ei; S.edOpen = null; renderPlan(); return; }
  if (b.dataset.edit != null) { const e = +b.dataset.edit; S.edOpen = S.edOpen === e ? null : e; renderPlan(); return; }
  if (b.dataset.h) { S.hsel = b.dataset.h; renderHistory(); return; }
  if (b.dataset.g2) { S.gsel = b.dataset.g2; renderGarmin(); return; }
  if (b.id === 'g-more') { S.gall = !S.gall; renderGarmin(); return; }
  if (b.id === 'add') { const q = editable(); q.x.push({n: 'Neue Übung', ty: 'reps', sets: [10, 10, 10], note: ''}); S.edOpen = q.x.length - 1; if (q.k === 'r') { q.k = 'k'; if (q.t === 'Regeneration') q.t = 'Training'; } renderAll(); await savePlan(); return; }
  if (b.dataset.del != null) { editable().x.splice(+b.dataset.del, 1); S.edOpen = null; renderAll(); await savePlan(); return; }
  if (b.id === 'dosw') { editable(); const p = S.scope === 'week' ? S.weeks[ymd(wkStart(0))] : S.base, j = +$('sw').value; [p.days[S.edSel], p.days[j]] = [p.days[j], p.days[S.edSel]]; renderAll(); await savePlan(); toast(DAYS[S.edSel] + ' ⇄ ' + DAYS[j] + (S.scope === 'week' ? ' (nur diese Woche)' : '')); return; }
  if (b.id === 'reset') { if (S.scope === 'week') { const k = ymd(wkStart(0)); delete S.weeks[k]; await safe(api('DELETE', '/plan/week/' + k)); } else { S.base = await safe(api('POST', '/plan/reset')); } renderAll(); toast('Standardplan wiederhergestellt'); return; }
});
document.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.dataset.blk) { const [id, i] = el.dataset.blk.split('|').map(Number), a = (S.garmin?.activities || []).find(a => a.id === id); if (!a) return;
    if (el.value === '') unlinkBlock(a.day, id, i); else { const x = dayPlan(parse(a.day)).x[+el.value]; if (x) linkBlock(a, i, x); } S.pick = id; renderGarmin(); return; }
  if (el.dataset.c) { const date = ymd(S.sel), x = dayPlan(S.sel).x[+el.closest('.cardio').dataset.e], v = Object.assign({}, val(date, x, 0) || {}), n = el.value === '' ? null : +el.value;
    if (n == null) delete v[el.dataset.c]; else v[el.dataset.c] = n; delete v.src; putLog(date, x, 0, Object.keys(v).length ? v : null); return; }
  if (!el.closest('#editor')) return;
  if (el.dataset.mv != null) { if (el.value === '') return; editable();  // Übung auf einen anderen Tag verschieben
    const p = S.scope === 'week' ? S.weeks[ymd(wkStart(0))] : S.base, j = +el.value, [x] = p.days[S.edSel].x.splice(+el.dataset.mv, 1), t = p.days[j];
    t.x.push(x); if (t.k === 'r' && !isCheck(x)) { t.k = 'k'; if (t.t === 'Regeneration') t.t = 'Training'; }
    S.edOpen = null; renderAll(); await savePlan(); toast(x.n + ' → ' + DAYS[j] + (S.scope === 'week' ? ' (nur diese Woche)' : '')); return; }
  const d = editable();
  if (el.id === 'e-t') d.t = el.value.trim() || d.t; else if (el.id === 'e-k') d.k = el.value;
  else if (el.dataset.f) { const x = d.x[+el.closest('.erow').dataset.e], f = el.dataset.f;
    if (f === 'n') x.n = el.value.trim() || x.n; if (f === 'note') x.note = el.value.trim();
    if (f === 'kg') x.kg = el.checked;
    if (f === 'sides') { if (el.checked) x.sides = true; else delete x.sides; }
    if (f === 'lo') { const n = parseInt(el.value, 10); if (n > 0) x.lo = n; else delete x.lo; }
    if (f === 'ty') { x.ty = el.value; x.sets = x.ty === 'check' ? [1] : x.ty === 'cardio' ? [30] : x.ty === 'sally' ? [210] : x.ty === 'sec' ? [45, 45, 45] : x.ty === 'dist' ? [30, 30, 30] : [10, 10, 10]; delete x.lo; }
    if (f === 'sets') { const n = el.value.split(/[\/,;]/).map(s => parseInt(s, 10)).filter(n => n > 0 && n <= 10000).slice(0, 10); if (n.length) x.sets = n; } }
  renderAll(); await savePlan();
});
document.addEventListener('keydown', ev => { if ((T || PH) && ev.key === 'Escape') { closeTimer(); $('ov').classList.remove('on'); } });
document.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('dayopts')) S.dayopts = ev.target.open; }, true);

/* ---------- Musik: Spotify ----------
   Ohne Anmeldung: eingebetteter Player (oft nur 30-s-Vorschau).
   Mit Anmeldung (eigene Spotify-App, PKCE ohne Geheimnis): die Seite steuert die
   Spotify-App auf Handy, PC oder Lautsprecher mit ganzen Songs. Tokens bleiben je Gerät
   im Browser, auf dem NAS liegen nur Client-ID und Lieblings-Playlist. */
const SP_REDIR = 'https://tk-git27.github.io/stundenplan-demo/sportrhythmus/spotify-callback.html';
const SP_SCOPE = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';
const SP_TOK = 'sr_sp_tok', SP_PKCE = 'sr_sp_pkce';
const ls = {get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }};
function spotifyRef(url) {  // Link oder URI → {type, id}
  const m = String(url || '').trim().match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(playlist|album|track|artist|show|episode)[/:]([A-Za-z0-9]{10,40})/);
  return m ? {type: m[1], id: m[2]} : null;
}
const spotifyEmbed = url => { const r = spotifyRef(url); return r ? `https://open.spotify.com/embed/${r.type}/${r.id}?theme=0` : null; };

// SHA-256 in JS: crypto.subtle gibt es unter http:// (NAS im Heimnetz) nicht
const SHA = (() => { const K = [], H = []; let n = 2, i = 0; const f = x => (x - Math.floor(x)) * 2 ** 32 | 0;
  while (i < 64) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { if (i < 8) H[i] = f(Math.sqrt(n)); K[i] = f(Math.cbrt(n)); i++; } n++; } return {K, H}; })();
function sha256(m) {
  const l = m.length, nb = ((l + 72) >> 6) << 6, b = new Uint8Array(nb); b.set(m); b[l] = 0x80;
  const dv = new DataView(b.buffer); dv.setUint32(nb - 4, l * 8);
  const h = SHA.H.slice(), w = new Int32Array(64), r = (x, k) => x >>> k | x << (32 - k);
  for (let o = 0; o < nb; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], c = w[i - 2]; w[i] = w[i - 16] + (r(a, 7) ^ r(a, 18) ^ a >>> 3) + w[i - 7] + (r(c, 17) ^ r(c, 19) ^ c >>> 10) | 0; }
    let [A, B, C, D, E, F, G, X] = h;
    for (let i = 0; i < 64; i++) { const t1 = X + (r(E, 6) ^ r(E, 11) ^ r(E, 25)) + ((E & F) ^ (~E & G)) + SHA.K[i] + w[i] | 0, t2 = (r(A, 2) ^ r(A, 13) ^ r(A, 22)) + ((A & B) ^ (A & C) ^ (B & C)) | 0;
      X = G; G = F; F = E; E = D + t1 | 0; D = C; C = B; B = A; A = t1 + t2 | 0; }
    [A, B, C, D, E, F, G, X].forEach((v, i) => { h[i] = h[i] + v | 0; });
  }
  const out = new DataView(new ArrayBuffer(32)); h.forEach((v, i) => out.setInt32(i * 4, v)); return new Uint8Array(out.buffer);
}
const utf8 = t => new TextEncoder().encode(t);
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rnd = n => b64u(crypto.getRandomValues(new Uint8Array(n)));

async function loadSpotify() {
  try { S.sp = await api('GET', '/settings/spotify'); } catch (e) { S.sp = S.sp || {client_id: '', playlist: ''}; }
  const old = ls.get('sr_spotify') ?? (() => { try { return localStorage.getItem('sr_spotify'); } catch (e) { return null; } })();
  if (old && !S.sp.playlist && spotifyRef(old)) {  // früher je Gerät gespeichert → einmalig aufs NAS übernehmen
    try { S.sp = await api('PUT', '/settings/spotify', {...S.sp, playlist: old}); try { localStorage.removeItem('sr_spotify'); } catch (e) {} } catch (e) {}
  }
}
const spTok = () => { const t = ls.get(SP_TOK); return t && S.sp && t.cid === S.sp.client_id ? t : null; };
async function spToken(body) {
  const r = await fetch('https://accounts.spotify.com/api/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error === 'invalid_grant' ? 'Spotify-Anmeldung abgelaufen, bitte neu anmelden' : 'Spotify-Anmeldung fehlgeschlagen');
  const old = spTok() || {};
  ls.set(SP_TOK, {cid: S.sp.client_id, at: j.access_token, rt: j.refresh_token || old.rt, exp: Date.now() + (j.expires_in || 3600) * 1000});
}
async function spLogin() {
  if (!S.sp?.client_id) { toast('Erst die Client-ID speichern'); return; }
  const ver = rnd(48), st = rnd(12) + '.' + b64u(utf8(location.origin + location.pathname));
  ls.set(SP_PKCE, {ver, st, cid: S.sp.client_id});
  location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({client_id: S.sp.client_id, response_type: 'code', redirect_uri: SP_REDIR,
    code_challenge_method: 'S256', code_challenge: b64u(sha256(utf8(ver))), state: st, scope: SP_SCOPE});
}
function spLogout() { ls.set(SP_TOK, null); S.spState = null; renderMusic(); renderSettings(); toast('Spotify auf diesem Gerät abgemeldet'); }
async function spCallback() {  // Rücksprung von der Anmeldung: #spcb&code=…&state=…
  if (!location.hash.startsWith('#spcb&')) return;
  const q = new URLSearchParams(location.hash.slice(6)), pk = ls.get(SP_PKCE);
  history.replaceState(null, '', location.pathname + location.search + '#einstellungen');
  ls.set(SP_PKCE, null);
  if (!pk || q.get('state') !== pk.st) { toast('Spotify-Anmeldung ungültig, bitte erneut starten'); return; }
  if (!q.get('code')) { toast('Spotify-Anmeldung abgebrochen'); return; }
  try { await spToken({grant_type: 'authorization_code', code: q.get('code'), redirect_uri: SP_REDIR, client_id: pk.cid, code_verifier: pk.ver}); toast('Spotify verbunden'); }
  catch (e) { toast(e.message); }
}
async function spApi(method, path, body, retry = true) {
  let t = spTok(); if (!t) throw new Error('Nicht bei Spotify angemeldet');
  if (t.exp < Date.now() + 60e3) { await spToken({grant_type: 'refresh_token', refresh_token: t.rt, client_id: t.cid}); t = spTok(); }
  const r = await fetch('https://api.spotify.com/v1' + path, {method, headers: {Authorization: 'Bearer ' + t.at, ...(body ? {'Content-Type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : undefined});
  if (r.status === 401 && retry) { ls.set(SP_TOK, {...t, exp: 0}); return spApi(method, path, body, false); }
  if (r.status === 204 || r.status === 202) return null;
  const j = await r.json().catch(() => null);
  if (!r.ok) { const why = j?.error?.reason || ''; throw new Error(why === 'PREMIUM_REQUIRED' || r.status === 403 && /premium/i.test(j?.error?.message || '') ? 'Dafür braucht Spotify Premium'
    : why === 'NO_ACTIVE_DEVICE' || r.status === 404 ? 'Kein Spotify-Gerät aktiv: Spotify-App kurz öffnen' : 'Spotify: ' + (j?.error?.message || 'Fehler ' + r.status)); }
  return j;
}
async function spRefresh() {
  if (!spTok()) return;
  try { const [player, dev] = await Promise.all([spApi('GET', '/me/player'), spApi('GET', '/me/player/devices')]); S.spState = {player, devices: dev?.devices || []}; S.spErr = null; }
  catch (e) { S.spErr = e.message; if (/neu anmelden/.test(e.message)) ls.set(SP_TOK, null); }
  renderMusic();
}
let spTimer = null;
function spPoll() {  // nur abfragen, solange die Musik-Karte offen und die Seite sichtbar ist
  const on = spTok() && $('music').open && curView === 'heute' && !document.hidden;
  if (on && !spTimer) { spRefresh(); spTimer = setInterval(spRefresh, 5000); }
  if (!on && spTimer) { clearInterval(spTimer); spTimer = null; }
}
$('music').addEventListener('toggle', spPoll);
document.addEventListener('visibilitychange', spPoll);
const ico = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = {play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', next: 'M6 6l8.5 6L6 18zM16 6h2v12h-2z', prev: 'M18 6l-8.5 6 8.5 6zM6 6h2v12H6z'};
async function spAction(a, btn) {
  const st = S.spState || {}, p = st.player, dev = $('sp-dev')?.value || p?.device?.id;
  btn.disabled = true;
  try {
    if (a === 'toggle') await spApi('PUT', '/me/player/' + (p?.is_playing ? 'pause' : 'play') + (!p && dev ? '?device_id=' + dev : ''));
    else if (a === 'next' || a === 'prev') await spApi('POST', '/me/player/' + (a === 'next' ? 'next' : 'previous'));
    else if (a === 'pl') { const r = spotifyRef(S.sp.playlist); if (!r) { toast('Erst eine Playlist in den Einstellungen hinterlegen'); return; }
      await spApi('PUT', '/me/player/play' + (dev ? '?device_id=' + dev : ''), r.type === 'track' || r.type === 'episode' ? {uris: [`spotify:${r.type}:${r.id}`]} : {context_uri: `spotify:${r.type}:${r.id}`}); }
    else if (a === 'dev') { if (dev) await spApi('PUT', '/me/player', {device_ids: [dev], play: !!p?.is_playing}); }
    setTimeout(spRefresh, 400);
  } catch (e) { toast(e.message); } finally { btn.disabled = false; }
  if (a === 'ref') spRefresh();
}
$('mute-sw').addEventListener('click', () => { const on = !loud(); try { localStorage.setItem(LOUD_KEY, on ? '1' : '0'); } catch (e) {}
  $('mute-sw').setAttribute('aria-pressed', on);
  beep(990, 250); renderSettings(); toast(on ? 'Töne auch im Stummmodus' : 'Töne mischen sich in die Musik'); });
$('wake-sw').addEventListener('click', () => { const on = !wakeOn(); try { localStorage.setItem(WAKE_KEY, on ? '1' : '0'); } catch (e) {}
  $('wake-sw').setAttribute('aria-pressed', on); if (on) keepAwake(); else releaseAwake(); toast(on ? 'Bildschirm bleibt an' : 'Bildschirm sperrt sich wie gewohnt'); });
document.addEventListener('change', ev => { if (ev.target.id === 'pz-len') { try { localStorage.setItem(PAUSE_KEY, ev.target.value); } catch (e) {} toast(+ev.target.value ? 'Pause: ' + mmss(+ev.target.value) : 'Pausentimer aus'); } });
document.addEventListener('change', ev => { if (ev.target.id === 'sp-dev') S.spDev = ev.target.value; if (ev.target.id === 'sp-dev' && S.spState?.player) spAction('dev', ev.target); });
function renderMusic() {
  const box = $('mu-player'), sp = S.sp || {}, tok = spTok();
  if (tok) {
    const st = S.spState, p = st?.player, it = p?.item, devs = st?.devices || [];
    $('mu-sub').textContent = it ? (p.is_playing ? '♪ ' : '') + it.name : 'Spotify';
    if (!st) { box.innerHTML = '<p class="sub">Lade Spotify …</p>'; return; }
    const img = it?.album?.images?.slice(-1)[0]?.url || it?.images?.slice(-1)[0]?.url;
    const now = it ? `<div class="sp-now">${img ? `<img src="${esc(img)}" alt="" width="56" height="56">` : '<span class="sp-ph"></span>'}<div><b>${esc(it.name)}</b><small>${esc((it.artists || []).map(a => a.name).join(', ') || it.show?.name || '')}</small></div></div>` : '';
    // ohne aktives Gerät das Handy vorschlagen, sonst die Reihenfolge von Spotify
    const pre = devs.find(d => d.id === S.spDev) || devs.find(d => d.is_active) || devs.find(d => /smartphone/i.test(d.type || '')) || devs[0];
    const sel = devs.length ? `<label class="f sp-devl">Abspielen auf<select id="sp-dev">${devs.map(d => `<option value="${esc(d.id)}"${d === pre ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>` : '';
    const help = `<p class="sub sp-help">${devs.length ? 'Handy fehlt?' : 'Kein Spotify-Gerät aktiv.'} Spotify-App kurz öffnen, dann neu suchen. Kopfhörer wie AirPods laufen über das Handy. <a href="spotify:" rel="noopener">Spotify öffnen</a> · <button class="linkbtn" data-sp="ref">Neu suchen</button></p>`;
    box.innerHTML = now + (devs.length || p ? `<div class="sp-ctl"><button class="ic" data-sp="prev" aria-label="Zurück">${ico(IC.prev)}</button><button class="ic play" data-sp="toggle" aria-label="${p?.is_playing ? 'Pause' : 'Abspielen'}">${ico(p?.is_playing ? IC.pause : IC.play)}</button><button class="ic" data-sp="next" aria-label="Weiter">${ico(IC.next)}</button></div>` : '')
      + (devs.length ? `<div class="sp-row">${sel}${sp.playlist ? '<button class="btn3" data-sp="pl">Playlist starten</button>' : ''}</div>`
        : '') + help
      + (S.spErr ? `<p class="sub warn">${esc(S.spErr)}</p>` : '');
    return;
  }
  const src = spotifyEmbed(sp.playlist), cur = box.querySelector('iframe');
  $('mu-sub').textContent = src ? 'Spotify' : 'nicht eingerichtet';
  if (!src) { box.innerHTML = '<p class="sub">Playlist und Spotify-Anmeldung findest du in den <a href="#einstellungen">Einstellungen</a>.</p>'; return; }
  if (cur && cur.src === src) return;  // laufende Wiedergabe nicht unterbrechen
  box.innerHTML = `<iframe title="Spotify-Player" src="${esc(src)}" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe><p class="sub">Nur 30 Sekunden? <a href="#einstellungen">Spotify verbinden</a> für ganze Songs.</p>`;
}
function renderSettings() {
  renderKey();
  if (!S.ver) { S.ver = {}; api('GET', '/health').then(h => { S.ver = h; showVer(); showMark(); }).catch(() => {}); } else showVer();
  if (document.activeElement !== $('pz-len')) $('pz-len').value = String(pauseLen());
  $('mute-sw').setAttribute('aria-pressed', loud()); $('wake-sw').setAttribute('aria-pressed', wakeOn());
  $('mute-txt').textContent = loud() ? 'Töne auch im Stummmodus, Musik stoppt dabei kurz' : 'Töne laufen über die Musik, aber nicht im Stummmodus';
  const sp = S.sp || {}, tok = spTok();
  $('sp-short').textContent = tok ? 'verbunden' : sp.client_id ? 'nicht angemeldet' : 'nicht eingerichtet';
  $('sp-login').innerHTML = !sp.client_id ? '' : tok ? '<p class="sub">Auf diesem Gerät angemeldet.</p><button class="btn3" id="sp-out">Abmelden</button>'
    : '<button class="btn" id="sp-in">Bei Spotify anmelden</button>';
  if (document.activeElement !== $('sp-pl')) $('sp-pl').value = sp.playlist || '';
  if (document.activeElement !== $('sp-cid')) $('sp-cid').value = sp.client_id || '';
  $('sp-redir').textContent = SP_REDIR;
  if (S.spFor !== String(!!sp.client_id)) { $('sp-card').querySelector('.howto').open = !sp.client_id; S.spFor = String(!!sp.client_id); }
}
/* Versionslog: kleiner Hinweis ganz unten, Liste in „Changelog“ */
let VLOG = null;
const verText = () => { const h = S.ver || {}, d = h.built ? new Date(h.built) : null;
  if (d && !isNaN(d)) return 'Stand ' + fmt(d) + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  return VLOG && VLOG[0] ? 'Stand ' + fmt(parse(VLOG[0].d)) + parse(VLOG[0].d).getFullYear() + (VLOG[0].z ? ' ' + VLOG[0].z : '') : ''; };
function loadVlog() { if (VLOG) return Promise.resolve(VLOG); return fetch('versionen.json', {cache: 'no-cache'}).then(r => r.json()).then(j => { VLOG = j; showMark(); return j; }).catch(() => []); }
function showMark() { const t = verText(); $('vermark').textContent = t ? t + ' · Changelog' : 'Changelog'; }
function renderVlog() {
  $('vl-now').textContent = verText();
  loadVlog().then(j => { $('vlog').innerHTML = j.map(e => `<div class="vl"><b>${fmt(parse(e.d))}${parse(e.d).getFullYear()}</b><ul>${e.t.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join(''); });
}
loadVlog();
setTimeout(() => { if (!S.ver) { S.ver = {}; api('GET', '/health').then(h => { S.ver = h; showMark(); }).catch(() => {}); } }, 0);
function showVer() {  // Stand der Programme auf dem NAS, z. B. „Stand 12.12. 09:30“
  const h = S.ver || {}; if (!h.version) return;
  const d = h.built ? new Date(h.built) : null;
  $('ver').textContent = h.version === 'dev' ? 'selbst gebaut' : 'Stand ' + (d && !isNaN(d) ? fmt(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : h.version.slice(0, 7));
}
$('sp-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const body = {client_id: $('sp-cid').value.trim(), playlist: $('sp-pl').value.trim()};
  if (body.playlist && !spotifyRef(body.playlist)) { toast('Bitte einen Link von open.spotify.com einfügen'); return; }
  try { S.sp = await api('PUT', '/settings/spotify', body); S.spState = null; renderSettings(); renderMusic(); toast('Gespeichert'); }
  catch (e) { toast(e.message); }
});

/* ---------- Login & Start ---------- */
function showLogin() { $('app').classList.add('hidden'); $('login').classList.remove('hidden'); $('l-user').focus(); }
$('login-form').addEventListener('submit', async ev => {
  ev.preventDefault(); $('l-err').textContent = '';
  try { await api('POST', '/auth/login', {username: $('l-user').value, password: $('l-pw').value}); $('l-pw').value = ''; await start(); }
  catch (e) { $('l-err').textContent = e.message; }
});
$('key-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const btn = ev.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Prüfe …';
  try {
    const r = await api('PUT', '/garmin/key', {key: $('k-key').value.trim(), valid_days: +$('k-days').value});
    $('k-key').value = '';
    toast(r.sync && r.sync.ok ? 'Schlüssel gespeichert, Daten abgerufen' : 'Schlüssel gespeichert');
    S.gstatus = await api('GET', '/garmin/status'); await Promise.all([loadGarmin(), loadSources()]); renderAll();
  } catch (e) { toast(e.message); }
  btn.disabled = false; btn.textContent = 'Prüfen & speichern';
});
$('pw-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  try { await api('POST', '/auth/password', {current_password: $('pw-old').value, new_password: $('pw-new').value}); toast('Passwort geändert, bitte neu anmelden'); showLogin(); }
  catch (e) { toast(e.message); }
});
const VIEWS = ['heute', 'woche', 'verlauf', 'garmin', 'plan', 'einstellungen', 'versionen'];
let curView = null;
function route() {
  const v = (location.hash || '#heute').slice(1), ok = VIEWS.includes(v) ? v : 'heute';
  if (ok !== curView) {  // nur beim echten Wechsel umschalten und nach oben springen
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + ok));
    document.querySelectorAll('.tabs a, .gear').forEach(a => a.classList.toggle('on', a.dataset.v === ok));
    if (curView) window.scrollTo(0, 0);
    curView = ok;
  }
  if (ok === 'verlauf') renderHistory(); if (ok === 'garmin') renderGarmin(); if (ok === 'einstellungen') renderSettings(); if (ok === 'versionen') renderVlog();
  spPoll();
}
// Woche → Tag: Tag auswählen und in „Heute“ öffnen
function openDay(k) { S.sel = parse(k); renderToday(); if (location.hash !== '#heute') go('heute'); else window.scrollTo(0, 0); }
// Tipp auf „Heute“ führt immer zum heutigen Tag zurück
document.querySelector('.tabs a[data-v="heute"]').addEventListener('click', () => { if (S.sel && ymd(S.sel) !== ymd(today())) { S.sel = today(); renderToday(); } });
window.addEventListener('hashchange', route);
// Interne Links ohne echte Navigation wechseln: im installierten App-Fenster löst ein
// Anker-Sprung sonst ein sichtbares Neuzeichnen aus
/* Wischen nach links/rechts schaltet die Tabs durch (am Ende umlaufend) */
const TABS = VIEWS.slice(0, 5);
let SW = null;
document.addEventListener('touchstart', ev => {
  const t = ev.touches[0], el = ev.target;
  SW = ev.touches.length !== 1 || el.closest('input,select,textarea,.drag,.ov,#ov,.chart,svg,.step,.kg,iframe,.pause') ? null : {x: t.clientX, y: t.clientY, at: Date.now()};
}, {passive: true});
document.addEventListener('touchend', ev => {
  if (!SW || $('ov').classList.contains('on')) { SW = null; return; }
  const t = ev.changedTouches[0], dx = t.clientX - SW.x, dy = t.clientY - SW.y, ms = Date.now() - SW.at; SW = null;
  if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * .5 || ms > 700) return;
  const i = TABS.indexOf(curView), n = TABS.length, j = i < 0 ? (dx < 0 ? 0 : n - 1) : (i + (dx < 0 ? 1 : -1) + n) % n;
  go(TABS[j]);
}, {passive: true});
/* Höhe des festen Kopfbereichs für die Wochentage darunter */
const setHead = () => document.documentElement.style.setProperty('--hh', document.querySelector('header.top').offsetHeight + 'px');
if (window.ResizeObserver) new ResizeObserver(setHead).observe(document.querySelector('header.top')); else addEventListener('resize', setHead);
function go(v) { if (location.hash !== '#' + v) history.pushState(null, '', '#' + v); route(); }
window.addEventListener('popstate', route);
document.addEventListener('click', ev => {
  const a = ev.target.closest && ev.target.closest('a[href^="#"]'); if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey) return;
  const v = a.getAttribute('href').slice(1); if (!VIEWS.includes(v)) return;
  ev.preventDefault(); go(v);
}, true);
let lastDay = ymd(today());
window.addEventListener('online', () => refresh());
async function refresh() {  // beim Zurückkehren zur App neu laden (anderes Gerät, neuer Tag)
  if (document.hidden || $('app').classList.contains('hidden')) return;
  try { await loadAll(); if (ymd(today()) !== lastDay) { lastDay = ymd(today()); S.sel = today(); } renderAll(); } catch (e) {}
}
document.addEventListener('visibilitychange', refresh);
async function start() {
  S.sel = today();
  await loadAll();
  await spCallback();
  $('login').classList.add('hidden'); $('app').classList.remove('hidden');
  renderAll(); route();
}
// nach jedem Neuzeichnen Einheiten zusammenhalten
const withUnits = (f, id) => (...a) => { const r = f(...a); keepUnits($(id)); return r; };
renderBanner = withUnits(renderBanner, 'keybanner'); renderSettings = withUnits(renderSettings, 'v-einstellungen'); renderToday = withUnits(renderToday, 'v-heute'); renderWeek = withUnits(renderWeek, 'v-woche'); renderPlan = withUnits(renderPlan, 'v-plan'); renderHistory = withUnits(renderHistory, 'v-verlauf'); renderGarmin = withUnits(renderGarmin, 'v-garmin');
async function startOffline() {  // NAS nicht erreichbar: mit dem letzten Stand öffnen, später abgleichen
  S.sel = today(); $('offline').classList.remove('hidden');
  $('login').classList.add('hidden'); $('app').classList.remove('hidden');
  renderAll(); route();
  const t = setInterval(async () => { try { await api('GET', '/auth/me'); clearInterval(t); await loadAll(); renderAll(); } catch (e) { if (!e.offline) clearInterval(t); } }, 20000);
}
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => {
  try { await api('GET', '/auth/me'); await start(); }
  catch (e) { if (!$('app').classList.contains('hidden')) return; if (e.offline && fromCache()) startOffline(); else showLogin(); }
})();
}
