/* Emlekezteto, ha egy ideje nem gyakoroltal.
 *
 * Ket ut:
 *   1. Web Push: a Cloudflare Worker (worker/) oranként ránéz, és ha a
 *      beallitott szamu napja nem volt aktivitas, ertesitest kuld. iPaden csak
 *      kezdokepernyore telepitett appbol mukodik (iPadOS 16.4+).
 *   2. Naptar (.ics): ismetlodo esemeny riasztassal, szerver nelkul.
 */
(function (global) {
  'use strict';

  var WORKER_URL = 'https://keresztrejtveny-emlekezteto.nyugatioldalon.workers.dev';
  var PING_KULCS = 'angol-keresztrejtveny-utolso-ping';
  var PING_KOZ = 60 * 60 * 1000;   // legfeljebb orankent szolunk a szervernek

  function telepitve() {
    return !!(window.navigator.standalone ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
  }

  function iOS() {
    var ua = navigator.userAgent;
    return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  }

  /* Allapot a felulethez: tamogatott-e, es ha nem, miert. */
  function allapot() {
    if (window.ARTIFACT_MOD) {
      return { tamogatott: false, ok: 'Ebből a nézetből nem jöhet push-értesítés: az artifact nem futtathat háttérszolgáltatást, ez az emlékeztető alapja.' };
    }
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') {
      return { tamogatott: false, ok: 'Az értesítéshez az appot http(s) címről kell megnyitni.' };
    }
    if (!('PushManager' in window) || !('Notification' in window)) {
      if (iOS() && !telepitve()) {
        return { tamogatott: false, telepitendo: true, ok: '' };
      }
      return { tamogatott: false, ok: 'Ez a böngésző nem támogatja a push-értesítéseket.' };
    }
    if (Notification.permission === 'denied') {
      return { tamogatott: true, tiltva: true, ok: 'Az értesítések le vannak tiltva. A Beállítások → Értesítések menüben engedélyezheted őket az appnak.' };
    }
    return { tamogatott: true };
  }

  function kuld(ut, test) {
    return fetch(WORKER_URL + ut, {
      method: test === undefined ? 'GET' : 'POST',
      headers: test === undefined ? {} : { 'Content-Type': 'application/json' },
      body: test === undefined ? undefined : JSON.stringify(test),
      keepalive: true
    }).then(function (v) {
      return v.json().catch(function () { return {}; }).then(function (j) {
        if (!v.ok) {
          var hiba = new Error(j.error || ('Szerverhiba (' + v.status + ')'));
          hiba.status = v.status;
          throw hiba;
        }
        return j;
      });
    });
  }

  function base64urlBajtok(s) {
    var b = s.replace(/-/g, '+').replace(/_/g, '/');
    b += '===='.slice((b.length % 4) || 4);
    var nyers = atob(b);
    var t = new Uint8Array(nyers.length);
    for (var i = 0; i < nyers.length; i++) t[i] = nyers.charCodeAt(i);
    return t;
  }

  function idozona() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Budapest'; }
    catch (e) { return 'Europe/Budapest'; }
  }

  function ujAzonosito() {
    if (crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  /* A push-szolgaltatohoz kapcsolodas neha elakad (pl. halozat nelkul):
   * idokorlat nelkul a gomb orokre "folyamatban" maradna. */
  function idokorlat(igeret, ms, uzenet) {
    return new Promise(function (ok, hiba) {
      var t = setTimeout(function () { hiba(new Error(uzenet)); }, ms);
      igeret.then(function (v) { clearTimeout(t); ok(v); }, function (h) { clearTimeout(t); hiba(h); });
    });
  }

  function feliratkozas() {
    return idokorlat(navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (meglevo) {
        if (meglevo) return meglevo;
        return kuld('/vapid-public-key').then(function (j) {
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64urlBajtok(j.publicKey)
          });
        });
      });
    }), 20000, 'Nem sikerült kapcsolódni az értesítési szolgáltatáshoz. Van internet? Próbáld újra.');
  }

  function regisztral(beall, sub, utolsoAktivitas) {
    return kuld('/subscribe', {
      id: beall.id,
      subscription: sub.toJSON(),
      reminderDays: beall.emlekeztetoNap,
      hour: beall.ora,
      tz: idozona(),
      lastActive: utolsoAktivitas || Date.now(),
      reviewCounts: global.Tarolo.ismetlesGorbe(utolsoAktivitas || Date.now())
    });
  }

  /* Bekapcsolas: engedelykeres (felhasznaloi kattintasbol kell hivni!). */
  function bekapcsol(utolsoAktivitas) {
    var a = allapot();
    if (!a.tamogatott || a.tiltva) return Promise.reject(new Error(a.ok));
    return Notification.requestPermission().then(function (eng) {
      if (eng !== 'granted') throw new Error('Az értesítéseket nem engedélyezted.');
      return feliratkozas();
    }).then(function (sub) {
      var beall = global.Tarolo.beallitasok();
      if (!beall.id) beall = global.Tarolo.beallitastMent({ id: ujAzonosito() });
      return regisztral(beall, sub, utolsoAktivitas).then(function () {
        global.Tarolo.beallitastMent({ ertesites: true });
      });
    });
  }

  function kikapcsol() {
    var beall = global.Tarolo.beallitasok();
    global.Tarolo.beallitastMent({ ertesites: false });
    var leiratkozas = ('serviceWorker' in navigator)
      ? navigator.serviceWorker.ready.then(function (reg) {
          return reg.pushManager.getSubscription();
        }).then(function (sub) { return sub && sub.unsubscribe(); }).catch(function () {})
      : Promise.resolve();
    return leiratkozas.then(function () {
      if (beall.id) return kuld('/unsubscribe', { id: beall.id }).catch(function () {});
    });
  }

  /* Beallitas-valtozaskor (napok, ora) ujra elkuldjuk a feliratkozast. */
  function frissit(utolsoAktivitas) {
    var beall = global.Tarolo.beallitasok();
    if (!beall.ertesites || !beall.id) return Promise.resolve();
    return feliratkozas().then(function (sub) { return regisztral(beall, sub, utolsoAktivitas); });
  }

  function proba() {
    var beall = global.Tarolo.beallitasok();
    if (!beall.ertesites || !beall.id) return Promise.reject(new Error('Előbb kapcsold be az értesítéseket.'));
    return kuld('/test', { id: beall.id });
  }

  /* Aktivitas jelzese a szervernek (orankent legfeljebb egyszer). */
  function ping(utolsoAktivitas, kenyszer) {
    var beall = global.Tarolo.beallitasok();
    if (!beall.ertesites || !beall.id || !navigator.onLine) return;
    var utolso = 0;
    try { utolso = Number(localStorage.getItem(PING_KULCS)) || 0; } catch (e) { /* */ }
    if (!kenyszer && Date.now() - utolso < PING_KOZ) return;
    try { localStorage.setItem(PING_KULCS, String(Date.now())); } catch (e) { /* */ }
    var ido = utolsoAktivitas || Date.now();
    kuld('/ping', { id: beall.id, lastActive: ido, reviewCounts: global.Tarolo.ismetlesGorbe(ido) }).catch(function (h) {
      // Ha a szerver mar nem ismeri a feliratkozast, csendben ujraregisztralunk.
      if (h.status === 404) frissit(utolsoAktivitas).catch(function () {});
    });
  }

  /* Ha az engedelyt kozben visszavontak, a bekapcsolt allapotot is igazitjuk. */
  function ellenoriz() {
    var beall = global.Tarolo.beallitasok();
    if (!beall.ertesites) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      global.Tarolo.beallitastMent({ ertesites: false });
    }
  }

  function ikonJelvenyTorol() {
    try {
      if (navigator.clearAppBadge) navigator.clearAppBadge();
    } catch (e) { /* nem tamogatott */ }
  }

  /* ---------- Naptar (.ics) ---------- */

  function ketJegy(n) { return (n < 10 ? '0' : '') + n; }

  function icsDatum(d) {
    return d.getFullYear() + ketJegy(d.getMonth() + 1) + ketJegy(d.getDate()) +
      'T' + ketJegy(d.getHours()) + ketJegy(d.getMinutes()) + '00';
  }

  function icsSzoveg(napok, ora) {
    var kezdes = new Date();
    kezdes.setHours(ora, 0, 0, 0);
    if (kezdes.getTime() < Date.now()) kezdes.setDate(kezdes.getDate() + 1);
    var vege = new Date(kezdes.getTime() + 15 * 60 * 1000);
    var most = new Date();
    var utc = most.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var appUrl = location.href.split('#')[0].split('?')[0];
    var sorok = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//angol-keresztrejtveny//HU',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:keresztrejtveny-' + utc + '@angol-keresztrejtveny',
      'DTSTAMP:' + utc,
      'DTSTART:' + icsDatum(kezdes),
      'DTEND:' + icsDatum(vege),
      'RRULE:FREQ=DAILY;INTERVAL=' + napok,
      'SUMMARY:Angol keresztrejtvény 🔤',
      'DESCRIPTION:Egy gyors rejtvény az angol szókincshez: ' + appUrl,
      'URL:' + appUrl,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Angol keresztrejtvény',
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ];
    return sorok.join('\r\n') + '\r\n';
  }

  /* Telepitett iOS-appbol a blob-letoltes nem mukodik megbizhatoan, ezert ott
   * a Worker altal kiszolgalt .ics-t nyitjuk meg (Safari felajanlja a naptarba
   * vetelt); mashol helyben generalt fajlt toltunk le. */
  function naptarLetolt(napok, ora) {
    if (iOS()) {
      window.location.href = WORKER_URL + '/naptar.ics?napok=' + napok + '&ora=' + ora +
        '&tz=' + encodeURIComponent(idozona());
      return;
    }
    var blob = new Blob([icsSzoveg(napok, ora)], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'keresztrejtveny-emlekezteto.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  global.Emlekezteto = {
    WORKER_URL: WORKER_URL,
    allapot: allapot,
    telepitve: telepitve,
    bekapcsol: bekapcsol,
    kikapcsol: kikapcsol,
    frissit: frissit,
    proba: proba,
    ping: ping,
    ellenoriz: ellenoriz,
    ikonJelvenyTorol: ikonJelvenyTorol,
    icsSzoveg: icsSzoveg,
    naptarLetolt: naptarLetolt
  };
})(window);
