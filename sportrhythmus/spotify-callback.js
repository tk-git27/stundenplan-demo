'use strict';
/* Zwischenstation für die Spotify-Anmeldung.
   Spotify erlaubt als Rücksprung-Adresse nur HTTPS, das NAS läuft aber unter http://.
   Diese Seite liegt deshalb auf GitHub Pages (HTTPS) und reicht den Code an die Seite
   zurück, von der die Anmeldung gestartet wurde. Der Code allein nützt nichts: Einlösen
   kann ihn nur die startende Seite, denn nur sie kennt den geheimen PKCE-Prüfwert. */
(function () {
  const q = new URLSearchParams(location.search), state = q.get('state') || '';
  const msg = t => { document.getElementById('msg').textContent = t; };
  let back = '';
  try { back = atob(state.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')); } catch (e) {}
  let u = null; try { u = new URL(back); } catch (e) {}
  // nur zurück ins Heimnetz, über Tailscale oder zur Testversion
  const okHost = h => /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.\d+\.\d+\.\d+|[a-z0-9-]+|[a-z0-9.-]+\.(local|lan|home|ts\.net)|tk-git27\.github\.io)$/i.test(h);
  if (!u || !/^https?:$/.test(u.protocol) || !okHost(u.hostname)) { msg('Unbekannte Rücksprung-Adresse. Bitte die Anmeldung in der Sportseite neu starten.'); return; }
  const p = new URLSearchParams({state});
  if (q.get('code')) p.set('code', q.get('code')); else p.set('error', q.get('error') || 'abgebrochen');
  location.replace(u.origin + u.pathname + '#spcb&' + p.toString());
})();
