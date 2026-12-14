'use strict';
/* Testversion: ersetzt das Backend im Browser. Alle /api-Aufrufe werden hier beantwortet,
   Daten liegen im localStorage. Garmin und Rudergerät sind Beispieldaten. */
{
const KEY = 'sportrhythmus-demo-v1';
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

const kraft = () => [
  {n: 'Ausfallschritte', ty: 'reps', sets: [10, 10, 10], note: 'pro Seite', sides: true},
  {n: 'Seitstütz', ty: 'sec', sets: [45, 45, 45], lo: 30, note: 'pro Seite', sides: true},
  {n: 'Bauchroller', ty: 'reps', sets: [12, 10, 8], note: ''}];
const ROW = () => ({n: 'Indoor Rudern', ty: 'cardio', sets: [30], note: 'Gleichmäßiges Tempo, mittlere Intensität'});
const SALLY = () => ({n: 'Bring Sally Up', ty: 'sally', sets: [210], note: 'mit Liegestütz, 1 Durchgang'});
const YOGA = () => ({n: 'Yoga', ty: 'check', sets: [1], note: ''});
const withYoga = d => (d.x.some(x => x.n === 'Yoga') ? d : {...d, x: [YOGA(), ...d.x]});
const defaultPlan = () => ({days: [
  {t: 'Kraft & Core', k: 'k', x: kraft()}, {t: 'Ausdauer', k: 'a', x: [ROW()]}, {t: 'Regeneration', k: 'r', x: []},
  {t: 'Kraft & Core', k: 'k', x: kraft()}, {t: 'Ausdauer & Oberkörper', k: 'a', x: [ROW(), SALLY()]},
  {t: 'Regeneration', k: 'r', x: []},
  {t: 'Oberkörper & Core', k: 'o', x: [SALLY(), {n: 'Seitstütz', ty: 'sec', sets: [45, 45], lo: 30, note: 'pro Seite', sides: true}]}].map(withYoga)});
const defaultGym = () => withYoga({t: 'Kraftraum', k: 'k', x: [
  {n: 'Ausfallschritte', ty: 'reps', sets: [10, 10, 10], note: 'pro Bein', kg: true, sides: true},
  {n: 'Rumänisches Kreuzheben', ty: 'reps', sets: [12, 12, 12], lo: 10, note: 'unterer Rücken & Gesäß', kg: true},
  {n: 'Einarmiges Rudern', ty: 'reps', sets: [12, 12, 12], lo: 10, note: 'abgestützt, pro Arm', kg: true, sides: true},
  {n: 'Suitcase Carry', ty: 'dist', sets: [30, 30, 30], lo: 20, note: 'Koffertragen, pro Seite', kg: true, sides: true},
  {n: 'Seitstütz', ty: 'sec', sets: [30, 30, 30], note: 'pro Seite', sides: true}]});

function seed() {
  let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const db = {plan: null, gym: null, weeks: {}, days: {}, log: {}, dailies: {}, acts: [], rower: [], lastSync: new Date().toISOString()};
  const plan = defaultPlan();
  // Verlauf der letzten 7 Wochen (Beispiel)
  for (let w = -7; w < 0; w++) { const g = (w + 8) / 8;
    plan.days.forEach((d, i) => { if (!d.x.some(x => x.ty !== 'check') || r() < .12) return; const day = ymd(addDays(monday(today), 7 * w + i)); db.log[day] = {};
      d.x.forEach(x => { const v = x.ty === 'check' ? [1] : x.ty === 'cardio' ? [{min: 30, m: Math.round(6150 + 650 * g + r() * 180), hf: Math.round(138 + r() * 8), src: 'rower+garmin', done: true}]
        : x.ty === 'sally' ? [Math.round(95 + 90 * g + r() * 25)] : x.ty === 'sec' ? x.sets.map(() => Math.round(30 + 12 * g + r() * 5))
        : x.sets.map(t => Math.max(1, t - Math.round(r() * 2 * (1 - g)))); db.log[day][x.n] = {ty: x.ty, v}; }); }); }
  // Garmin: 60 Tage Gesundheitswerte, Aktivitäten passend zum Plan
  let id = 900000;
  for (let k = 60; k >= 0; k--) { const d = addDays(today, -k), day = ymd(d), wd = (d.getDay() + 6) % 7;
    db.dailies[day] = {day, steps: k === 0 ? Math.round(3000 + r() * 2500) : Math.round(5200 + r() * 6500), steps_goal: 8000,
      resting_hr: Math.round(58 - 4 * (1 - k / 60) + r() * 3), bb_max: Math.round(60 + r() * 35), bb_min: Math.round(15 + r() * 15),
      im_moderate: Math.round(r() * 40), im_vigorous: Math.round(r() * 25), stress: Math.round(20 + r() * 20),
      sleep_s: Math.round((6.1 + r() * 1.9) * 3600), sleep_score: Math.round(60 + r() * 30), deep_s: Math.round(4000 + r() * 2500), rem_s: Math.round(5000 + r() * 2500)};
    if (k === 0) continue;
    const p = plan.days[wd];
    if (p.x.some(x => x.ty === 'cardio')) db.acts.push({id: id++, day, start: day + ' 18:30:00', type: 'indoor_rowing', name: 'Indoor Rudern', duration_s: 1800 + Math.round(r() * 30), distance_m: Math.round(6200 + r() * 800), avg_hr: Math.round(136 + r() * 10), max_hr: 162, calories: 300, rowing: true});
    if (p.k === 'k' || p.k === 'o') db.acts.push({id: id++, day, start: day + ' 18:00:00', type: 'strength_training', name: 'Krafttraining', duration_s: 1300 + Math.round(r() * 500), distance_m: null, avg_hr: Math.round(105 + r() * 15), max_hr: 140, calories: 180, rowing: false});
    if (r() < .6) db.acts.push({id: id++, day, start: day + ' 06:45:00', type: 'yoga', name: 'Yoga', duration_s: 1200 + Math.round(r() * 900), distance_m: null, avg_hr: Math.round(80 + r() * 10), max_hr: 100, calories: 60, rowing: false});
    if (r() < .3) db.acts.push({id: id++, day, start: day + ' 12:15:00', type: 'walking', name: 'Gehen', duration_s: 1800 + Math.round(r() * 1800), distance_m: Math.round(2500 + r() * 2500), avg_hr: 98, max_hr: 115, calories: 150, rowing: false});
  }
  // Heute morgen: Yoga von der Uhr, zum Ausprobieren des Verknüpfens
  db.acts.push({id: id++, day: ymd(today), start: ymd(today) + ' 06:45:00', type: 'yoga', name: 'Yoga', duration_s: 1260, distance_m: null, avg_hr: 84, max_hr: 101, calories: 65, rowing: false});
  // Heute: falls Rudern geplant, liegt schon eine Einheit von Rudergerät und Uhr bereit
  if (plan.days[(today.getDay() + 6) % 7].x.some(x => x.ty === 'cardio')) {
    const day = ymd(today);
    db.rower.push({id: 1, started_at: new Date(today.getTime() + 7 * 3600e3).toISOString(), day, duration_s: 1812, distance_m: 6890, strokes: 790, avg_spm: 26, avg_watt: 121, kcal: 315});
    db.acts.push({id: id++, day, start: day + ' 07:00:00', type: 'indoor_rowing', name: 'Indoor Rudern', duration_s: 1815, distance_m: 6700, avg_hr: 141, max_hr: 163, calories: 310, rowing: true});
  }
  return db;
}
let DB;
try { DB = JSON.parse(localStorage.getItem(KEY)); } catch (e) { DB = null; }
if (!DB) DB = seed();
// Ältere Testdaten: übernommene Ruder-Einheiten galten als erledigt
for (const day of Object.values(DB.log || {})) for (const l of Object.values(day)) for (const v of (l.v || [])) if (v && typeof v === 'object' && v.src && v.done == null) v.done = true;
// Umbenennung: alte Testdaten von „Fitnessstudio“ auf „Kraftraum“
for (const q of [DB.gym, ...Object.values(DB.days || {})]) if (q && q.t === 'Fitness' + 'studio') q.t = 'Kraftraum';
// Yoga jeden Morgen als Erstes (ältere Testdaten nachziehen)
if (!DB.yoga) { if (DB.plan) DB.plan.days = DB.plan.days.map(withYoga); if (DB.gym) DB.gym = withYoga(DB.gym);
  for (const w of Object.values(DB.weeks || {})) w.days = w.days.map(withYoga); for (const k of Object.keys(DB.days || {})) DB.days[k] = withYoga(DB.days[k]); DB.yoga = 1; }
// Yoga ohne Untertitel (Tim)
if (DB.yoga < 2) { const strip = d => { if (d && d.x) d.x.forEach(x => { if (x.n === 'Yoga' && x.note === 'als Erstes am Morgen') x.note = ''; }); };
  (DB.plan?.days || []).forEach(strip); strip(DB.gym); Object.values(DB.weeks || {}).forEach(w => w.days.forEach(strip)); Object.values(DB.days || {}).forEach(strip); DB.yoga = 2; }
// Zweiseitige Übungen markieren (links/rechts)
if (!DB.sides) { const mark = d => { if (d && d.x) d.x.forEach(x => { if (/pro (Seite|Bein|Arm)/.test(x.note || '')) x.sides = true; }); };
  (DB.plan?.days || []).forEach(mark); mark(DB.gym); Object.values(DB.weeks || {}).forEach(w => w.days.forEach(mark)); Object.values(DB.days || {}).forEach(mark); DB.sides = 1; }
// Beispiel: Schlüssel läuft in 12 Tagen ab, damit man die Erinnerung sieht
if (!DB.key) DB.key = {hint: '…a7Q2', expires_on: ymd(addDays(today, 12))};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) {} };
save();

const ok = (body, status = 200) => Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}}));
const err = (status, detail) => ok({detail}, status);
const plan = () => DB.plan || defaultPlan();
const inRange = (d, q) => d >= q.get('start') && d <= q.get('end');
const valid = p => p && Array.isArray(p.days) && p.days.length === 7;

function handle(method, path, q, body) {
  let m;
  if (path === '/auth/me') return ok({id: 1, username: 'tim'});
  if (path === '/auth/login') return ok({id: 1, username: 'tim'});
  if (path === '/auth/logout') { setTimeout(() => location.reload(), 300); return ok(null, 204); }
  if (path === '/auth/password') return err(400, 'In der Testversion gibt es kein Passwort');
  if (path === '/plan' && method === 'GET') { const w = q.get('week') ? ymd(monday(parse(q.get('week')))) : null; return ok({base: plan(), week: w ? DB.weeks[w] || null : null, week_start: w}); }
  if (path === '/plan' && method === 'PUT') { if (!valid(body)) return err(422, 'Plan ungültig'); DB.plan = body; save(); return ok(body); }
  if (path === '/plan/reset') { DB.plan = null; save(); return ok(defaultPlan()); }
  if ((m = path.match(/^\/plan\/week\/(\d{4}-\d\d-\d\d)$/))) { if (method === 'DELETE') delete DB.weeks[m[1]]; else { if (!valid(body)) return err(422, 'Plan ungültig'); DB.weeks[m[1]] = body; } save(); return method === 'DELETE' ? ok(null, 204) : ok(body); }
  if (path === '/plan/gym') { if (method === 'PUT') { DB.gym = body; save(); } return ok(DB.gym || defaultGym()); }
  if (path === '/plan/days') { const out = {}; Object.keys(DB.days).filter(d => inRange(d, q)).forEach(d => out[d] = DB.days[d]); return ok(out); }
  if ((m = path.match(/^\/plan\/day\/(\d{4}-\d\d-\d\d)$/))) { if (method === 'DELETE') delete DB.days[m[1]]; else DB.days[m[1]] = body; save(); return method === 'DELETE' ? ok(null, 204) : ok(body); }
  if (path === '/log' && method === 'GET') { const out = []; Object.keys(DB.log).sort().filter(d => inRange(d, q)).forEach(d => Object.entries(DB.log[d]).forEach(([n, e]) => out.push({day: d, exercise: n, ty: e.ty, values: e.v}))); return ok(out); }
  if ((m = path.match(/^\/log\/(\d{4}-\d\d-\d\d)$/))) { const d = m[1]; DB.log[d] = DB.log[d] || {};
    if (body.values.every(v => v == null)) { delete DB.log[d][body.exercise]; save(); return ok(null); }
    DB.log[d][body.exercise] = {ty: body.ty, v: body.values}; save(); return ok({day: d, exercise: body.exercise, ty: body.ty, values: body.values}); }
  if (path === '/garmin/status') { const left = Math.round((parse(DB.key.expires_on) - today) / 864e5);
    return ok({configured: true, key_source: 'dashboard', key_hint: DB.key.hint, expires_on: DB.key.expires_on, days_left: left, remind: left <= 14, last_ok: DB.lastSync, error: null, interval_minutes: 60}); }
  if (path === '/garmin/key' && method === 'PUT') { if (!body || (body.key || '').length < 10) return err(400, 'Garmin-Schlüssel ungültig oder abgelaufen (in der Testversion: mindestens 10 Zeichen)');
    DB.key = {hint: '…' + body.key.slice(-4), expires_on: ymd(addDays(today, body.valid_days || 365))}; DB.lastSync = new Date().toISOString(); save();
    return ok({saved: true, expires_on: DB.key.expires_on, sync: {ok: true}}); }
  if (path === '/garmin/sync') { DB.lastSync = new Date().toISOString(); save(); return ok({ok: true, days: 3, sleeps: 3, activities: 0}); }
  if (path === '/garmin/dashboard') { const end = q.get('end'), start = ymd(addDays(parse(end), -(+q.get('days') || 28) + 1));
    return ok({dailies: Object.values(DB.dailies).filter(d => d.day >= start && d.day <= end).sort((a, b) => a.day < b.day ? -1 : 1),
      activities: DB.acts.filter(a => a.day >= start && a.day <= end).sort((a, b) => a.start < b.start ? 1 : -1).map(a => ({...a, strength: /strength/.test(a.type || '')}))}); }
  if ((m = path.match(/^\/garmin\/activities\/(\d+)\/sets$/))) { const a = DB.acts.find(a => a.id === +m[1]); if (!a) return err(404, 'Aktivität nicht gefunden');
    // Beispiel: so liest das NAS die Sätze aus der Garmin-Datei
    return ok({id: a.id, blocks: [
      {name: 'Ausfallschritte', cat: 'lunge', sub: 'lunge', sets: [{reps: 10, sec: 40}, {reps: 10, sec: 38}, {reps: 9, sec: 37}]},
      {name: 'Seitstütz', cat: 'plank', sub: 'side_plank', sets: [{sec: 45}, {sec: 42}, {sec: 40}]},
      {name: 'Crunch', cat: 'crunch', sub: 'crunch', sets: [{reps: 12}, {reps: 10}, {reps: 8}]}]}); }
  if (path === '/log/bests') { const out = {}, n = v => v && typeof v === 'object' ? (v.v ?? v.m) : v;
    Object.keys(DB.log).sort().forEach(d => Object.entries(DB.log[d]).forEach(([ex, e]) => { const vs = e.v || []; let b = null;
      if (e.ty === 'watch') return;
      if (e.ty === 'cardio') { const c = vs[0] || {}; b = c.m > 0 ? [c.m, 'm'] : c.min > 0 ? [c.min, 'min'] : null; }
      else { const kg = vs.filter(v => v && typeof v === 'object' && typeof v.kg === 'number').map(v => v.kg); const ns = vs.map(n).filter(v => typeof v === 'number' && v > 0);
        b = kg.length && Math.max(...kg) > 0 ? [Math.max(...kg), 'kg'] : ns.length ? [Math.max(...ns), e.ty === 'reps' ? 'Wdh.' : e.ty === 'dist' ? 'm' : 's'] : null; }
      if (!b) return; const c = out[ex];
      if (!c || (b[1] === c.unit && b[0] > c.v) || (b[1] === 'kg' && c.unit !== 'kg')) out[ex] = {exercise: ex, ty: e.ty, v: b[0], unit: b[1], day: d}; }));
    return ok(Object.values(out)); }
  if (path === '/settings/spotify') { if (method === 'PUT') { if (body.client_id && !/^[0-9a-fA-F]{32}$/.test(body.client_id)) return err(422, 'Client-ID besteht aus 32 Zeichen (0–9, a–f)'); DB.spotify = {client_id: body.client_id || '', playlist: body.playlist || ''}; save(); } return ok(DB.spotify || {client_id: '', playlist: ''}); }
  if (path === '/rower/sessions') return ok(DB.rower.filter(r => inRange(r.day, q)));
  return err(404, 'Unbekannt in der Testversion: ' + path);
}

const realFetch = window.fetch.bind(window);
window.fetch = (url, opt = {}) => {
  const u = new URL(url, location.href);
  if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) return realFetch(url, opt);
  let body = null; try { body = opt.body ? JSON.parse(opt.body) : null; } catch (e) {}
  return handle((opt.method || 'GET').toUpperCase(), u.pathname.slice(4), u.searchParams, body);
};

// Hinweisleiste mit Zurücksetzen
document.addEventListener('DOMContentLoaded', () => {
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  bar.innerHTML = 'Testversion · Daten nur in diesem Browser <button type="button" id="demo-reset">Zurücksetzen</button>';
  document.body.prepend(bar);
  const exp = document.querySelector('a[href="/api/export"]'); if (exp) exp.remove();
  document.getElementById('demo-reset').addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); });
});
}
