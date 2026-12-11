'use strict';
{
const $ = id => document.getElementById(id);
const DAYS = ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
const KINDS = {k:{l:'Kraft & Core',c:'var(--k)'},a:{l:'Ausdauer',c:'var(--a)'},o:{l:'Oberkörper',c:'var(--o)'},r:{l:'Regeneration',c:'var(--r)'}};
const TY = {reps:'Wiederholungen',sec:'Sekunden',dist:'Meter',cardio:'Ausdauer (Minuten)',sally:'Bring Sally Up'};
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
  catch (e) { $('offline').classList.remove('hidden'); throw e; }
  if (r.status === 401 && !path.startsWith('/auth/')) { showLogin(); throw new Error('Nicht angemeldet'); }
  if (!r.ok) { let m = 'Fehler ' + r.status; try { const j = await r.json(); if (typeof j.detail === 'string') m = j.detail; } catch (e) {} throw new Error(m); }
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
function cnt(date) { const d = dayPlan(date), k = ymd(date); let t = 0, n = 0; d.x.forEach(x => x.sets.forEach((_, s) => { t++; if (isDone(k, x, s)) n++; })); return {t, d: n}; }

async function loadAll() {
  const t = today(), from = addDays(mondayOf(t), -7 * 8), to = addDays(mondayOf(t), 13);
  const [plan, gym, days, log, gstatus] = await Promise.all([
    api('GET', '/plan?week=' + ymd(t)), api('GET', '/plan/gym'),
    api('GET', `/plan/days?start=${ymd(from)}&end=${ymd(to)}`),
    api('GET', `/log?start=${ymd(from)}&end=${ymd(to)}`), api('GET', '/garmin/status')]);
  S.base = plan.base; S.weeks = {}; if (plan.week) S.weeks[plan.week_start] = plan.week;
  S.gym = gym; S.days = days; S.gstatus = gstatus; S.log = {};
  log.forEach(e => { (S.log[e.day] = S.log[e.day] || {})[e.exercise] = {ty: e.ty, v: e.values}; });
  await Promise.all([loadWeek(S.wk), loadSources(), loadGarmin()]);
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
  await safe(api('PUT', '/log/' + date, {exercise: x.n, ty: x.ty, values: l.v}));
}

/* ---------- Heute ---------- */
function ring(p) { const r = 36, C = 2 * Math.PI * r; return `<svg class="ring" viewBox="0 0 88 88" aria-label="${Math.round(p * 100)} Prozent"><circle cx="44" cy="44" r="${r}" fill="none" stroke="var(--sf2)" stroke-width="8"/><circle cx="44" cy="44" r="${r}" fill="none" stroke="var(--ac)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C * p} ${C}" transform="rotate(-90 44 44)"/><text x="44" y="51" text-anchor="middle" fill="var(--ink)" font-family="Barlow Condensed" font-size="22" font-weight="700">${Math.round(p * 100)}%</text></svg>`; }
const chk = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--mu)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg>';
const clk = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--mu)" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg>';
const unit = x => x.ty === 'reps' ? 'Wdh.' : x.ty === 'dist' ? 'm' : x.ty === 'cardio' ? 'min' : 's';
const target = x => x.ty === 'cardio' ? x.sets[0] + ' min' : x.ty === 'sally' ? 'bis 3:30'
  : (x.lo ? x.lo + '–' : '') + (new Set(x.sets).size === 1 ? x.sets[0] : x.sets.join(' / ')) + ' ' + unit(x);
const setLine = x => x.ty === 'cardio' || x.ty === 'sally' ? target(x) : x.sets.length + ' × ' + target(x);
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

function setRow(d, date, x, e, s, t) {
  const v = val(date, x, s), k = date + '|' + e + '|' + s, dn = v != null;
  const cur = num(v) ?? S.draft[k] ?? t;
  const low = dn && (x.ty === 'reps' || x.ty === 'sec' || x.ty === 'dist') && num(v) < (x.lo || t);
  const kg = x.kg ? ((v && typeof v === 'object' ? v.kg : null) ?? S.draft[k + '|kg'] ?? lastKg(date, x, s)) : null;
  return `<div class="set${dn ? ' done' : ''}" style="--c:${col(d.k)}"><div class="lbl"><b>${x.ty === 'sally' ? 'Lauf' : 'Satz ' + (s + 1)}</b>Ziel ${x.ty === 'sally' ? '3:30' : (x.lo ? x.lo + '–' : '') + t}${low ? '<div class="below">unter Ziel</div>' : ''}</div>
   <div><div class="step"><button data-st="${e}|${s}|-1" aria-label="weniger">−</button><output>${showVal(x, cur)}</output><button data-st="${e}|${s}|1" aria-label="mehr">+</button></div>
   ${x.kg ? `<div class="kgrow" style="margin-top:6px"><span class="kgl">Gewicht</span> <div class="kg"><button data-kg="${e}|${s}|-1" aria-label="leichter">−</button><output>${kg != null ? de(kg, kg % 1 ? 1 : 0) + ' kg' : '– kg'}</output><button data-kg="${e}|${s}|1" aria-label="schwerer">+</button></div></div>` : ''}</div>
   ${x.ty === 'sec' || x.ty === 'sally' ? `<button class="tmr" data-t="${e}" data-s="${s}" aria-label="Timer">${clk}</button>` : '<span></span>'}
   <button class="chk" data-ck="${e}|${s}" aria-pressed="${dn}" aria-label="Satz erledigt">${chk}</button></div>`;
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
  h.style.setProperty('--c', col(d.k));
  const isToday = k === ymd(today()), gymOn = !!S.days[k];
  let html = `<div class="hero-top"><div><p class="note" style="margin:0 0 4px">${isToday ? 'Heute, ' : ''}${DAYS[(date.getDay() + 6) % 7]} ${fmt(date)}</p><h2>${esc(d.t)}</h2></div>${d.x.length ? ring(c.t ? c.d / c.t : 0) : ''}</div>
    <div class="mode" role="group" aria-label="Ort"><button data-mode="home" class="${gymOn ? '' : 'on'}">Zuhause</button><button data-mode="gym" class="${gymOn ? 'on' : ''}">Kraftraum</button></div>`;
  if (!d.x.length) html += '<p class="rest-msg">Regeneration. Kein festes Training: Spazieren, Dehnen und guter Schlaf zählen auch.</p>';
  d.x.forEach((x, e) => {
    const fk = k + '|' + x.n, dn = exDone(k, x);
    if (dn && !S.open[fk]) {  // erledigt: eingeklappt, zum Ansehen wieder aufklappbar
      html += `<div class="ex fold" style="--c:${col(d.k)}"><button class="ex-sum" data-fold="${esc(fk)}" aria-expanded="false"><span class="okc">${chk}</span><span class="nm"><b>${esc(x.n)}</b><small>${esc(short(x, k) || 'erledigt')}</small></span><span class="chev" aria-hidden="true">▾</span></button></div>`;
      return;
    }
    html += `<div class="ex${dn ? ' open' : ''}" style="--c:${col(d.k)}"><div class="ex-h"><h3>${esc(x.n)}</h3><p>${esc(setLine(x))}${x.note ? ' · ' + esc(x.note) : ''}</p>${x.ty === 'sally' ? (SONG_OK ? '<span class="song">♪ Lied startet mit dem Timer</span>' : `<a class="song" href="${SALLY_URL}" target="_blank" rel="noopener">♪ Lied öffnen</a>`) : ''}${dn ? `<button class="btn2 ex-close" data-fold="${esc(fk)}" aria-expanded="true">Einklappen ▴</button>` : ''}</div>`;
    if (x.ty === 'cardio') {
      const v = val(k, x, 0) || {}, src = merged(sourcesFor(k));
      html += `<div class="cardio" data-e="${e}"><label class="f">Minuten<input type="number" inputmode="numeric" data-c="min" value="${esc(v.min ?? '')}" placeholder="${x.sets[0]}"></label><label class="f">Meter<input type="number" inputmode="numeric" data-c="m" value="${esc(v.m ?? '')}" placeholder="z. B. 6500"></label><label class="f">Ø Puls<input type="number" inputmode="numeric" data-c="hf" value="${esc(v.hf ?? '')}" placeholder="bpm"></label><button class="tmr" data-t="${e}" data-s="0" title="Timer" aria-label="Timer">${clk}</button><button class="chk${v.done ? ' on' : ''}" data-cd="${e}" aria-pressed="${!!v.done}" aria-label="Einheit erledigt">${chk}</button></div>`;
      if (v.src) html += `<div class="src"><span><strong>Übernommen</strong> (${v.src.replace('rower', 'Rudergerät').replace('garmin', 'Garmin').replace('+', ' + ')})${v.spm ? ' · ' + de(v.spm) + ' Schläge/min' : ''}${v.watt ? ' · Ø ' + de(v.watt) + ' W' : ''}</span></div>`;
      else if (src) html += `<div class="src"><span><strong>${src.src.includes('rower') ? 'Rudergerät' : 'Garmin'}${src.src.includes('+') ? ' + Garmin' : ''}:</strong> ${src.min} min${src.m ? ' · ' + de(src.m) + ' m' : ''}${src.hf ? ' · ' + src.hf + ' bpm' : ''}</span><button class="btn2" data-g="${e}">Übernehmen</button></div>`;
    } else x.sets.forEach((t, s) => { html += setRow(d, k, x, e, s, t); });
    html += '</div>';
  });
  h.innerHTML = html;
  const mon = mondayOf(date);
  $('strip').innerHTML = DAYS.map((n, i) => { const dd = addDays(mon, i), q = dayPlan(dd), kk = cnt(dd); const cl = !q.x.length ? 'rest' : kk.d === kk.t ? 'full' : kk.d ? 'part' : ''; const tk = ymd(dd) === ymd(today());
    return `<button class="${ymd(dd) === k ? 'on' : ''} ${tk ? 'td' : ''}" data-i="${ymd(dd)}">${tk ? 'Heute' : n.slice(0, 2)}<i class="${cl}"></i></button>`; }).join('');
  const wd = DAYS.map((_, i) => addDays(mon, i)), tr = wd.filter(x => dayPlan(x).x.length).length, ses = wd.filter(x => { const q = cnt(x); return q.t && q.d === q.t; }).length;
  $('wkmini').innerHTML = `<h3>${ymd(mon) === ymd(mondayOf(today())) ? 'Diese Woche' : 'Woche ' + kw(mon)}</h3><p style="margin:0;color:var(--mu)"><strong style="font-family:'Barlow Condensed';font-size:34px;color:var(--ac)">${ses} / ${tr}</strong> Einheiten erledigt</p><p class="note" style="margin:6px 0 0">Serie: ${streak()} ${streak() === 1 ? 'Woche' : 'Wochen'} in Folge mit mindestens 4 Einheiten.</p>`;
  let n = addDays(today(), 1), guard = 0; while (!dayPlan(n).x.length && guard++ < 7) n = addDays(n, 1);
  const np = dayPlan(n);
  $('next').innerHTML = `<h3>Als Nächstes: ${DAYS[(n.getDay() + 6) % 7]}</h3><p class="note" style="margin:0 0 6px">${esc(np.t)}</p><ul>${np.x.map(x => `<li>${esc(x.n)}: ${esc(setLine(x))}</li>`).join('')}</ul>`;
}

/* ---------- Woche ---------- */
function short(x, date) {
  const l = L(date, x); if (!l) return '';
  if (x.ty === 'cardio') { const v = l.v[0]; return v ? (v.m ? de(v.m) + ' m' : v.min + ' min') : ''; }
  if (x.ty === 'sally') return l.v[0] != null ? mmss(num(l.v[0])) : '';
  return l.v.map(a => a == null ? '–' : num(a) + (x.ty === 'sec' ? 's' : '') + (a && typeof a === 'object' && a.kg != null ? '@' + de(a.kg, a.kg % 1 ? 1 : 0) : '')).join(' / ');
}
function renderWeek() {
  const mon = wkStart(), last = addDays(mon, 6), cur = S.wk === 0;
  $('wk-title').textContent = cur ? 'Diese Woche' : 'Woche ' + kw(mon);
  $('wk-range').textContent = fmt(mon) + ' – ' + fmt(last) + last.getFullYear() + (S.weeks[ymd(mon)] ? ' · mit Änderungen nur für diese Woche' : '');
  $('week').innerHTML = DAYS.map((n, i) => { const dd = addDays(mon, i), d = dayPlan(dd), c = cnt(dd), k = ymd(dd), td = k === ymd(today());
    return `<button class="day${td ? ' td' : ''}${d.x.length ? '' : ' rest'}" data-day="${k}" style="--c:${col(d.k)}"><div style="display:flex;justify-content:space-between;gap:6px;align-items:baseline"><h3>${n}</h3><small>${fmt(dd)}</small></div><span class="pill">${esc(d.t)}</span>${d.special ? '<span class="ovr">nur an diesem Tag</span>' : ''}
    ${d.x.length ? `<ul>${d.x.map(x => `<li>${esc(x.n)}<span>${esc(setLine(x))}</span>${short(x, k) ? `<em>${esc(short(x, k))}</em>` : ''}</li>`).join('')}</ul><div class="prog"><span style="width:${c.t ? c.d / c.t * 100 : 0}%"></span></div>` : '<p class="rest-msg" style="font-size:14px">Kein festes Training</p>'}</button>`; }).join('');
}

/* ---------- Verlauf ---------- */
function weekStats(w) {
  const mon = addDays(mondayOf(today()), 7 * w); let tr = 0, ses = 0;
  for (let i = 0; i < 7; i++) { const dd = addDays(mon, i), d = dayPlan(dd); if (!d.x.length) continue; tr++; const l = S.log[ymd(dd)]; if (l && Object.keys(l).length) ses++; }
  return {tr, ses};
}
function streak() { let n = 0; for (let w = -1; w >= -8; w--) { if (weekStats(w).ses >= 4) n++; else break; } return n; }
function series(name, f) { const out = []; Object.keys(S.log).sort().forEach(d => { const l = S.log[d][name]; if (l) { const v = f(l); if (v != null) out.push({d, v}); } }); return out; }
const ros = {};
function line(id, pts, unit, goal) {
  const s = $(id);
  const draw = () => { const W = s.clientWidth, H = s.clientHeight; if (!W) return;
    if (!pts.length) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#6a8574" font-size="14">Noch keine Einträge</text>`; return; }
    const P = {l: 44, r: 12, t: 12, b: 24}, vs = pts.map(p => p.v).concat(goal ? [goal] : []), lo = Math.min(...vs) * .95, hi = Math.max(...vs) * 1.03;
    const X = i => P.l + (W - P.l - P.r) * (pts.length < 2 ? .5 : i / (pts.length - 1)), Y = v => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo || 1));
    const lab = v => unit === 't' ? mmss(v) : de(v);
    let g = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#22382b"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#6a8574">${lab(v)}</text>`).join('');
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
  const ws = []; for (let w = -7; w <= 0; w++) ws.push({w, ...weekStats(w)});
  const tot = ws.reduce((a, b) => a + b.ses, 0), last = a => a.length ? a[a.length - 1].v : null, first = a => a.length ? a[0].v : null;
  $('kpis').innerHTML = [[streak() + ' Wo.', 'Serie', 'mind. 4 Einheiten pro Woche'], [tot, 'Einheiten', 'in 8 Wochen'],
    [last(row) ? de(last(row)) + ' m' : '–', 'Rudern zuletzt', row.length > 1 ? (last(row) - first(row) >= 0 ? '+' : '') + de(last(row) - first(row)) + ' m seit Beginn' : ''],
    [last(sa) != null ? mmss(last(sa)) : '–', 'Sally Up zuletzt', sa.length > 1 ? 'Start: ' + mmss(first(sa)) : '']]
    .map(k => `<div class="card kpi"><strong>${k[0]}</strong><span>${k[1]}</span><small>${k[2]}</small></div>`).join('');
  $('wbars').innerHTML = ws.map(x => `<div class="bar"><span>${x.w === 0 ? 'aktuell' : 'KW ' + kw(addDays(mondayOf(today()), 7 * x.w))}</span><div><span style="width:${x.tr ? x.ses / x.tr * 100 : 0}%"></span></div><b>${x.ses}/${x.tr}</b></div>`).join('');
  line('c-row', row, 'm'); line('c-plank', pl, 's', 45); line('c-sally', sa, 't', 210);
}

/* ---------- Garmin ---------- */
function cols(id, arr, goal, fmtv) {
  const el = $(id), vals = arr.map(a => a.v).filter(v => v != null);
  if (!vals.length) { el.innerHTML = '<p class="empty">Noch keine Daten</p>'; return; }
  const max = Math.max(...vals, goal || 0) * 1.05;
  el.innerHTML = (goal ? `<span class="goal" style="bottom:calc(18px + (100% - 36px) * ${goal / max})"></span>` : '') + arr.map(a => `<div title="${fmt(a.d)}: ${a.v == null ? 'keine Daten' : fmtv(a.v)}"><i class="${goal ? (a.v >= goal ? 'hit' : 'lo') : ''}" style="height:calc((100% - 18px) * ${(a.v || 0) / max})"></i>${'MDMDFSS'[(a.d.getDay() + 6) % 7]}</div>`).join('');
}
function renderGarmin() {
  const st = S.gstatus || {}, g = S.garmin || {dailies: [], activities: []};
  $('g-sync').textContent = !st.configured ? 'Noch nicht verbunden' : st.error ? 'Letzter Abruf fehlgeschlagen: ' + st.error : st.last_ok ? 'Zuletzt abgerufen ' + new Date(st.last_ok).toLocaleString('de-DE', {dateStyle: 'short', timeStyle: 'short'}) + ' Uhr · automatisch alle ' + st.interval_minutes + ' min' : 'Erster Abruf läuft gleich';
  $('g-now').classList.toggle('hidden', !st.configured);
  const fmtD = x => fmt(parse(x)) + parse(x).getFullYear();
  $('g-keyinfo').innerHTML = !st.configured ? 'Noch kein Schlüssel eingetragen. Füge ihn hier ein, die Daten werden danach sofort abgerufen.'
    : (st.key_source === 'env' ? 'Schlüssel aus der .env-Datei. Ablaufdatum unbekannt: füge ihn hier ein, dann erinnert dich das Dashboard rechtzeitig.'
    : `Schlüssel ${esc(st.key_hint || '')} gültig bis <b>${fmtD(st.expires_on)}</b> (noch ${st.days_left} Tage). Kurz vorher erscheint hier und oben ein Hinweis.`);
  const empty = !st.configured && !g.dailies.length;
  $('g-body').classList.toggle('hidden', empty);
  if (empty) return;
  const byDay = {}; g.dailies.forEach(d => byDay[d.day] = d);
  const t = today(), days = n => Array.from({length: n}, (_, i) => addDays(t, i - n + 1));
  const lastWith = f => { for (let i = 0; i < 7; i++) { const d = byDay[ymd(addDays(t, -i))]; if (d && f(d) != null) return d; } return null; };
  const rhr = lastWith(d => d.resting_hr), sl = lastWith(d => d.sleep_s), stp = byDay[ymd(t)], bb = lastWith(d => d.bb_max);
  const wk = (g.activities || []).filter(a => parse(a.day) >= mondayOf(t)), mins = Math.round(wk.reduce((s, a) => s + (a.duration_s || 0), 0) / 60);
  $('g-kpis').innerHTML = [[rhr ? rhr.resting_hr + ' bpm' : '–', 'Ruhepuls', rhr ? fmt(parse(rhr.day)) : ''],
    [sl ? de(sl.sleep_s / 3600, 1) + ' h' : '–', 'Schlaf', sl ? (sl.sleep_score ? 'Score ' + sl.sleep_score : '') + (sl.deep_s ? ' · Tief ' + de(sl.deep_s / 3600, 1) + ' h' : '') : ''],
    [stp?.steps != null ? de(stp.steps) : '–', 'Schritte heute', stp?.steps_goal ? 'Ziel ' + de(stp.steps_goal) : ''],
    [mins + ' min', 'Aktiv (Woche)', wk.length + ' Aktivitäten' + (bb ? ' · Body Battery max. ' + bb.bb_max : '')]]
    .map(k => `<div class="card kpi"><strong>${k[0]}</strong><span>${k[1]}</span><small>${esc(k[2])}</small></div>`).join('');
  line('g-rhr', days(28).map(d => ({d: ymd(d), v: byDay[ymd(d)]?.resting_hr})).filter(p => p.v != null), 'bpm');
  cols('g-sleep', days(14).map(d => ({d, v: byDay[ymd(d)]?.sleep_s != null ? byDay[ymd(d)].sleep_s / 3600 : null})), 7, v => de(v, 1) + ' h');
  const goal = stp?.steps_goal || lastWith(d => d.steps_goal)?.steps_goal || 8000;
  cols('g-steps', days(14).map(d => ({d, v: byDay[ymd(d)]?.steps ?? null})), goal, v => de(v) + ' Schritte');
  const weeks = [-3, -2, -1, 0].map(w => { const m = addDays(mondayOf(t), 7 * w); let mo = 0, vi = 0; for (let i = 0; i < 7; i++) { const d = byDay[ymd(addDays(m, i))]; if (d) { mo += d.im_moderate || 0; vi += d.im_vigorous || 0; } } return {w, m, mo, vi}; });
  const imax = Math.max(150, ...weeks.map(w => w.mo + 2 * w.vi));
  $('g-im').innerHTML = weeks.map(w => `<div class="bar"><span>${w.w === 0 ? 'aktuell' : 'KW ' + kw(w.m)}</span><div class="zone"><span style="width:${w.mo / imax * 100}%;background:#2dd4bf" title="mäßig: ${w.mo} min"></span><span style="width:${2 * w.vi / imax * 100}%;background:#4ade80" title="hoch: ${w.vi} min (×2)"></span></div><b>${w.mo + 2 * w.vi}′</b></div>`).join('') + '<div class="zl"><span style="--z:#2dd4bf">mäßig</span><span style="--z:#4ade80">hoch (×2)</span></div>';
  const acts = (g.activities || []).filter(a => parse(a.day) > addDays(t, -28));
  $('g-acts').innerHTML = acts.length ? '<thead><tr><th>Datum</th><th>Aktivität</th><th class="n">Dauer</th><th class="n">Distanz</th><th class="n">Ø Puls</th><th>Im Plan</th></tr></thead><tbody>' + acts.map(a => { const dd = parse(a.day), p = dayPlan(dd);
    const match = a.rowing ? p.x.find(x => x.ty === 'cardio') : /strength|training|fitness/.test(a.type || '') && p.k !== 'r' ? {n: p.t} : null;
    return `<tr><td>${DAYS[(dd.getDay() + 6) % 7].slice(0, 2)}, ${fmt(dd)}</td><td>${esc(a.name || a.type)}</td><td class="n">${Math.round((a.duration_s || 0) / 60)} min</td><td class="n${a.distance_m ? '' : ' e'}">${a.distance_m ? de(a.distance_m / 1000, 2) + ' km' : '–'}</td><td class="n${a.avg_hr ? '' : ' e'}">${a.avg_hr ? Math.round(a.avg_hr) + ' bpm' : '–'}</td><td>${match ? '<span class="pill" style="--c:var(--ac)">' + esc(match.n) + '</span>' : '<span style="color:var(--sub)">zusätzlich</span>'}</td></tr>`; }).join('') + '</tbody>' : '<tbody><tr><td class="empty">Noch keine Aktivitäten abgerufen.</td></tr></tbody>';
}

/* ---------- Plan ---------- */
const GYM = 7;  // Eintrag "Kraftraum" in der Tagesliste
function edTarget() { if (S.edSel === GYM) return S.gym; const p = S.scope === 'week' ? (S.weeks[ymd(wkStart(0))] || S.base) : S.base; return p.days[S.edSel]; }
function renderPlan() {
  document.querySelectorAll('#scope button').forEach(b => b.classList.toggle('on', b.dataset.s === S.scope));
  const wk = ymd(wkStart(0)), p = S.scope === 'week' ? (S.weeks[wk] || S.base) : S.base;
  $('scope-info').innerHTML = S.edSel === GYM ? 'Vorlage für Kraftraum-Tage (in „Heute“ umschalten)' : S.scope === 'week' ? `Woche ${fmt(wkStart(0))}–${fmt(addDays(wkStart(0), 6))}${S.weeks[wk] ? ' · <button class="btn2" id="drop" style="min-height:36px;padding:4px 10px">Wochenänderungen verwerfen</button>' : ''}` : 'ab sofort für alle Wochen';
  $('scope').classList.toggle('hidden', S.edSel === GYM);
  $('dlist').innerHTML = p.days.map((q, i) => `<button class="${i === S.edSel ? 'on' : ''}" data-ei="${i}" style="--c:${col(q.k)}"><span>${DAYS[i]}</span><small>${esc(q.t)}</small></button>`).join('') + `<button class="${S.edSel === GYM ? 'on' : ''}" data-ei="${GYM}" style="--c:var(--o)"><span>Kraftraum</span><small>Vorlage</small></button>`;
  const d = S.edSel === GYM ? S.gym : p.days[S.edSel];
  $('editor').innerHTML = `<h2 style="font-size:30px;margin-bottom:14px">${S.edSel === GYM ? 'Kraftraum' : DAYS[S.edSel]}</h2>
  <div class="frow"><label class="f">Bezeichnung<input type="text" id="e-t" value="${esc(d.t)}" maxlength="60"></label><label class="f">Art (Farbe)<select id="e-k">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}"${k === d.k ? ' selected' : ''}>${v.l}</option>`).join('')}</select></label></div>
  ${d.x.map((x, e) => `<div class="erow" data-e="${e}"><button type="button" class="drag" data-drag="${e}" aria-label="${esc(x.n)} verschieben (ziehen oder Pfeiltasten)" title="Ziehen zum Verschieben">⠿</button><label class="f">Übung<input type="text" data-f="n" value="${esc(x.n)}" maxlength="100"></label>
   <label class="f">Typ<select data-f="ty">${Object.entries(TY).map(([k, v]) => `<option value="${k}"${k === x.ty ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
   <label class="f">Ziel je Satz<input type="text" data-f="sets" value="${esc(x.sets.join(' / '))}" placeholder="12 / 10 / 8"></label>
   <label class="f">ab<input type="number" data-f="lo" value="${esc(x.lo ?? '')}" placeholder="–" title="Untergrenze, z. B. 30 bei 30–45 s"></label>
   <label class="f">Hinweis<input type="text" data-f="note" value="${esc(x.note || '')}" placeholder="pro Seite …" maxlength="200"></label>
   <label class="chk2"><input type="checkbox" data-f="kg"${x.kg ? ' checked' : ''}> kg</label>
   <button class="x" data-del="${e}" aria-label="Übung entfernen">×</button></div>`).join('') || '<p class="rest-msg">Keine Übungen, der Tag gilt als Regeneration.</p>'}
  <p class="note" style="margin:10px 0 0">Reihenfolge: Übung am Griff ⠿ ziehen. Ziel je Satz: ein Wert pro Satz, z. B. „12 / 10 / 8“. „ab“ ist die Untergrenze eines Bereichs (10–12 Wdh., 30–45 s). „kg“ fragt bei jedem Satz das Gewicht ab.</p>
  <div class="acts"><button class="btn" id="add">+ Übung</button>${S.edSel === GYM ? '' : `<label class="f" style="display:flex;gap:8px;align-items:center">Tag tauschen mit <select id="sw" style="width:auto">${DAYS.map((n, i) => i === S.edSel ? '' : `<option value="${i}">${n}</option>`).join('')}</select></label><button class="btn2" id="dosw">Tauschen</button><button class="btn2" id="reset">Standardplan</button>`}</div>`;
}
async function savePlan() {
  if (S.edSel === GYM) { await safe(api('PUT', '/plan/gym', S.gym)); return; }
  if (S.scope === 'week') { const k = ymd(wkStart(0)); await safe(api('PUT', '/plan/week/' + k, S.weeks[k])); }
  else await safe(api('PUT', '/plan', S.base));
}
async function moveEx(from, to) {  // Reihenfolge der Übungen ändern
  const q = editable(); if (to < 0 || to >= q.x.length || from === to) return;
  const [x] = q.x.splice(from, 1); q.x.splice(to, 0, x); renderAll(); await savePlan();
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
  if (bad || expired) b.innerHTML = '<b>Garmin-Schlüssel abgelaufen oder ungültig.</b> Neuen Schlüssel in Garmin Connect erzeugen und im Tab „Garmin“ einfügen.';
  else if (st.remind) b.innerHTML = `<b>Garmin-Schlüssel läuft in ${st.days_left} ${st.days_left === 1 ? 'Tag' : 'Tagen'} ab.</b> Jetzt einen neuen erzeugen und im Tab „Garmin“ einfügen.`;
}
// Zahl und Einheit nicht trennen (z. B. „1,7 h“), damit nichts einzeln umbricht
function keepUnits(root) {
  const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT), re = /(\d) (h|min|m|km|s|bpm|kg|W|Wdh\.|Tage?n?|Wochen?|Schläge|Aktivitäten|Einheiten)(?=[\s.,·)/]|$)/g;
  for (let n; (n = w.nextNode());) if (re.test(n.data)) { re.lastIndex = 0; n.data = n.data.replace(re, '$1\u00a0$2'); }
}
const renderAll = () => { renderBanner(); renderToday(); renderWeek(); renderPlan(); const v = (location.hash || '#heute').slice(1); if (v === 'verlauf') renderHistory(); if (v === 'garmin') renderGarmin(); };

/* ---------- Timer ---------- */
let T = null;
function beep(f = 880, ms = 150) { try { const a = beep.ctx = beep.ctx || new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.2, a.currentTime); o.start(); o.stop(a.currentTime + ms / 1000); } catch (e) {} }
function openTimer(e, s) {
  const x = dayPlan(S.sel).x[e], up = x.ty === 'sally', total = x.ty === 'cardio' ? x.sets[0] * 60 : x.ty === 'sally' ? 210 : x.sets[s];
  T = {x, e, s, up, total, el: 0, run: null, date: ymd(S.sel), audio: up && SONG_OK ? new Audio(SONG) : null};
  if (T.audio) { T.audio.preload = 'auto'; T.audio.addEventListener('ended', () => { if (T && T.run) finish(false); }); }
  $('t-title').textContent = x.n + (x.ty === 'sec' ? ' · Satz ' + (s + 1) : '');
  $('t-sub').textContent = up ? (T.audio ? 'Das Lied startet mit „Start“. ' : '') + 'Hoch bei „Bring Sally Up“, halten bei „Bring Sally Down“. Stopp, wenn du absetzt.' : x.ty === 'sec' ? 'Ziel ' + target(x) + (x.note ? ' ' + x.note : '') : 'Countdown ' + x.sets[0] + ' Minuten';
  $('t-go').textContent = 'Start'; tick(); $('ov').classList.add('on'); $('t-go').focus();
}
function tick() {
  $('t-clock').textContent = mmss(T.up ? T.el : Math.max(0, T.total - T.el));
  $('t-bar').style.width = Math.min(100, T.el / T.total * 100) + '%';
  let cue = ''; if (T.up && T.audio) cue = T.el ? 'Folge dem Lied' : ''; else if (T.up) cue = T.el ? (Math.floor(T.el / 15) % 2 ? 'Runter & halten' : 'Hoch') : ''; else if (T.x.ty === 'sec' && T.x.lo && T.el >= T.x.lo) cue = 'Minimum geschafft';
  $('t-cue').textContent = cue;
}
function startStop() {
  if (T.run) { clearInterval(T.run); T.run = null; if (T.audio) T.audio.pause(); $('t-go').textContent = 'Weiter'; return; }
  if (T.audio) T.audio.play().catch(() => { T.audio = null; tick(); }); else beep(660);
  $('t-go').textContent = 'Pause';
  T.run = setInterval(() => { T.el++; if (!T.up && T.total - T.el <= 3 && T.total - T.el > 0) beep(520, 90); if (T.x.ty === 'sec' && T.x.lo === T.el) beep(990, 120); tick(); if (T.el >= T.total) finish(true); }, 1000);
}
function closeTimer() { if (T) { clearInterval(T.run); if (T.audio) T.audio.pause(); } T = null; $('ov').classList.remove('on'); }
function finish(full) {
  if (!T) return; clearInterval(T.run); const t = T; closeTimer();
  if (full) beep(1100, 400);
  if (t.el > 0 || full) {
    if (t.x.ty === 'cardio') { const v = Object.assign({}, val(t.date, t.x, 0) || {}); v.min = Math.round(t.el / 60) || v.min; if (full) v.done = true; putLog(t.date, t.x, 0, v); }
    else { const old = val(t.date, t.x, t.s); putLog(t.date, t.x, t.s, old && typeof old === 'object' ? {...old, v: t.el} : t.x.kg ? {v: t.el, kg: lastKg(t.date, t.x, t.s)} : t.el); }
    toast(full ? 'Geschafft!' : 'Eingetragen: ' + mmss(t.el));
  }
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b || b.closest('form')) return;
  const date = ymd(S.sel), d = dayPlan(S.sel);
  if (b.dataset.i && b.closest('#strip')) { S.sel = parse(b.dataset.i); renderToday(); return; }
  if (b.dataset.day) { S.sel = parse(b.dataset.day); location.hash = 'heute'; renderToday(); return; }
  if (b.dataset.mode) {
    if (b.dataset.mode === 'gym' && !S.days[date]) { S.days[date] = clone(S.gym); renderAll(); await safe(api('PUT', '/plan/day/' + date, S.days[date])); toast('Heute: Kraftraum'); }
    if (b.dataset.mode === 'home' && S.days[date]) { delete S.days[date]; renderAll(); await safe(api('DELETE', '/plan/day/' + date)); }
    return;
  }
  if (b.dataset.st) { const [e, s, dir] = b.dataset.st.split('|').map(Number), x = d.x[e], k = date + '|' + e + '|' + s, v = val(date, x, s);
    const cur = num(v) ?? S.draft[k] ?? x.sets[s], nv = Math.max(0, cur + dir * stepOf(x));
    if (v != null) putLog(date, x, s, typeof v === 'object' ? {...v, v: nv} : nv); else { S.draft[k] = nv; renderToday(); } return; }
  if (b.dataset.kg) { const [e, s, dir] = b.dataset.kg.split('|').map(Number), x = d.x[e], k = date + '|' + e + '|' + s, v = val(date, x, s);
    const cur = (v && typeof v === 'object' ? v.kg : null) ?? S.draft[k + '|kg'] ?? lastKg(date, x, s) ?? 0, nv = Math.max(0, Math.round((cur + dir * 2.5) * 10) / 10);
    if (v != null) putLog(date, x, s, {v: num(v), kg: nv}); else { S.draft[k + '|kg'] = nv; renderToday(); } return; }
  if (b.dataset.fold) { const f = b.dataset.fold; if (S.open[f]) delete S.open[f]; else S.open[f] = true; renderToday(); return; }
  if (b.dataset.cd != null) { const x = d.x[+b.dataset.cd], v = Object.assign({}, val(date, x, 0) || {});
    if (v.done) delete v.done; else { v.done = true; if (v.min == null) v.min = x.sets[0]; delete S.open[date + '|' + x.n]; }
    putLog(date, x, 0, v); return; }
  if (b.dataset.ck) { const [e, s] = b.dataset.ck.split('|').map(Number), x = d.x[e], k = date + '|' + e + '|' + s;
    delete S.open[date + '|' + x.n];  // letzter Satz abgehakt → Übung klappt ein
    if (val(date, x, s) != null) putLog(date, x, s, null);
    else { const v = S.draft[k] ?? x.sets[s]; putLog(date, x, s, x.kg ? {v, kg: S.draft[k + '|kg'] ?? lastKg(date, x, s)} : v); }
    return; }
  if (b.dataset.t != null) { openTimer(+b.dataset.t, +b.dataset.s); return; }
  if (b.dataset.g != null) { const x = d.x[+b.dataset.g], m = merged(sourcesFor(date)); if (m) { putLog(date, x, 0, m); toast('Werte übernommen'); } return; }
  if (b.id === 't-go') { startStop(); return; } if (b.id === 't-stop') { finish(false); return; } if (b.id === 't-x') { closeTimer(); return; }
  if (b.id === 'wk-prev' || b.id === 'wk-next' || b.id === 'wk-now') { S.wk = b.id === 'wk-now' ? 0 : S.wk + (b.id === 'wk-next' ? 1 : -1); try { await loadWeek(S.wk); } catch (e) {} renderWeek(); return; }
  if (b.id === 'g-now') { b.disabled = true; try { const r = await api('POST', '/garmin/sync'); toast(r.ok ? 'Garmin abgerufen' : 'Fehler: ' + r.error); S.gstatus = await api('GET', '/garmin/status'); await Promise.all([loadGarmin(), loadSources()]); renderAll(); } catch (e) { toast(e.message); } b.disabled = false; return; }
  if (b.id === 'logout') { try { await api('POST', '/auth/logout'); } catch (e) {} showLogin(); return; }
  if (b.closest('#scope')) { S.scope = b.dataset.s; renderPlan(); return; }
  if (b.id === 'drop') { const k = ymd(wkStart(0)); delete S.weeks[k]; renderAll(); await safe(api('DELETE', '/plan/week/' + k)); toast('Wieder der normale Plan'); return; }
  if (b.dataset.ei != null) { S.edSel = +b.dataset.ei; renderPlan(); return; }
  if (b.id === 'add') { const q = editable(); q.x.push({n: 'Neue Übung', ty: 'reps', sets: [10, 10, 10], note: ''}); if (q.k === 'r') { q.k = 'k'; if (q.t === 'Regeneration') q.t = 'Training'; } renderAll(); await savePlan(); return; }
  if (b.dataset.del != null) { editable().x.splice(+b.dataset.del, 1); renderAll(); await savePlan(); return; }
  if (b.id === 'dosw') { editable(); const p = S.scope === 'week' ? S.weeks[ymd(wkStart(0))] : S.base, j = +$('sw').value; [p.days[S.edSel], p.days[j]] = [p.days[j], p.days[S.edSel]]; renderAll(); await savePlan(); toast(DAYS[S.edSel] + ' ⇄ ' + DAYS[j] + (S.scope === 'week' ? ' (nur diese Woche)' : '')); return; }
  if (b.id === 'reset') { if (S.scope === 'week') { const k = ymd(wkStart(0)); delete S.weeks[k]; await safe(api('DELETE', '/plan/week/' + k)); } else { S.base = await safe(api('POST', '/plan/reset')); } renderAll(); toast('Standardplan wiederhergestellt'); return; }
});
document.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.dataset.c) { const date = ymd(S.sel), x = dayPlan(S.sel).x[+el.closest('.cardio').dataset.e], v = Object.assign({}, val(date, x, 0) || {}), n = el.value === '' ? null : +el.value;
    if (n == null) delete v[el.dataset.c]; else v[el.dataset.c] = n; delete v.src; putLog(date, x, 0, Object.keys(v).length ? v : null); return; }
  if (!el.closest('#editor')) return;
  const d = editable();
  if (el.id === 'e-t') d.t = el.value.trim() || d.t; else if (el.id === 'e-k') d.k = el.value;
  else if (el.dataset.f) { const x = d.x[+el.closest('.erow').dataset.e], f = el.dataset.f;
    if (f === 'n') x.n = el.value.trim() || x.n; if (f === 'note') x.note = el.value.trim();
    if (f === 'kg') x.kg = el.checked;
    if (f === 'lo') { const n = parseInt(el.value, 10); if (n > 0) x.lo = n; else delete x.lo; }
    if (f === 'ty') { x.ty = el.value; x.sets = x.ty === 'cardio' ? [30] : x.ty === 'sally' ? [210] : x.ty === 'sec' ? [45, 45, 45] : x.ty === 'dist' ? [30, 30, 30] : [10, 10, 10]; delete x.lo; }
    if (f === 'sets') { const n = el.value.split(/[\/,;]/).map(s => parseInt(s, 10)).filter(n => n > 0 && n <= 10000).slice(0, 10); if (n.length) x.sets = n; } }
  renderAll(); await savePlan();
});
document.addEventListener('keydown', ev => { if (T && ev.key === 'Escape') closeTimer(); });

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
function route() {
  const v = (location.hash || '#heute').slice(1), ok = ['heute', 'woche', 'verlauf', 'garmin', 'plan'].includes(v) ? v : 'heute';
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + ok));
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === ok));
  if (ok === 'verlauf') renderHistory(); if (ok === 'garmin') renderGarmin();
}
window.addEventListener('hashchange', route);
let lastDay = ymd(today());
async function refresh() {  // beim Zurückkehren zur App neu laden (anderes Gerät, neuer Tag)
  if (document.hidden || $('app').classList.contains('hidden')) return;
  try { await loadAll(); if (ymd(today()) !== lastDay) { lastDay = ymd(today()); S.sel = today(); } renderAll(); } catch (e) {}
}
document.addEventListener('visibilitychange', refresh);
async function start() {
  S.sel = today();
  await loadAll();
  $('login').classList.add('hidden'); $('app').classList.remove('hidden');
  renderAll(); route();
}
// nach jedem Neuzeichnen Einheiten zusammenhalten
const withUnits = f => (...a) => { const r = f(...a); keepUnits($('app')); return r; };
renderToday = withUnits(renderToday); renderWeek = withUnits(renderWeek); renderPlan = withUnits(renderPlan); renderHistory = withUnits(renderHistory); renderGarmin = withUnits(renderGarmin);
(async () => { try { await api('GET', '/auth/me'); await start(); } catch (e) { if (!$('app').classList.contains('hidden')) return; showLogin(); } })();
}
