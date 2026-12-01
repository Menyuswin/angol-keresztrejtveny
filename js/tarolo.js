/* Az eredmenyek, a felbehagyott rejtveny es a beallitasok helyi tarolasa.
 *
 * Minden adat egyetlen localStorage-kulcs alatt, JSON-kent van. A korabbi
 * (csak megoldott-szamlalot tarolo) kulcsot az elso inditaskor atvesszuk.
 */
(function (global) {
  'use strict';

  var KULCS = 'angol-keresztrejtveny-adatok';
  var REGI_KULCS = 'angol-keresztrejtveny-statisztika';
  var MAX_EREDMENY = 1000;
  var NAP = 24 * 3600 * 1000;

  function alapAdat() {
    return {
      verzio: 2,
      eredmenyek: [],        // { id, datum, szint, szoSzam, ido, segitseg, feladva }
      szavak: {},            // ANGOL -> { megfejtve, felfedve, utoljara }
      folyamatban: null,     // a felbehagyott rejtveny teljes allapota
      utolsoAktivitas: 0,
      regiMegoldva: 0,
      beallitasok: {
        szoforras: 'mind',   // mind | sajat | gyakori
        emlekeztetoNap: 3,
        ora: 18,
        ertesites: false,    // push-feliratkozas el
        id: null             // a feliratkozas veletlen azonositoja
      }
    };
  }

  function egyesit(alap, betoltott) {
    var a = alapAdat();
    if (!betoltott || typeof betoltott !== 'object') return a;
    Object.keys(a).forEach(function (k) {
      if (betoltott[k] !== undefined) a[k] = betoltott[k];
    });
    a.beallitasok = Object.assign(alapAdat().beallitasok, betoltott.beallitasok || {});
    if (!Array.isArray(a.eredmenyek)) a.eredmenyek = [];
    if (!a.szavak || typeof a.szavak !== 'object') a.szavak = {};
    return a;
  }

  var gyorsitotar = null;

  function olvas() {
    if (gyorsitotar) return gyorsitotar;
    var adat = null;
    try { adat = JSON.parse(localStorage.getItem(KULCS)); } catch (e) { adat = null; }
    adat = egyesit(alapAdat(), adat);

    // Atvetel a regi formatumbol.
    try {
      var regi = JSON.parse(localStorage.getItem(REGI_KULCS));
      if (regi && regi.megoldva) {
        adat.regiMegoldva = (adat.regiMegoldva || 0) + Number(regi.megoldva || 0);
        localStorage.removeItem(REGI_KULCS);
        ment(adat);
      }
    } catch (e) { /* nincs regi adat */ }

    gyorsitotar = adat;
    return adat;
  }

  function ment(adat) {
    gyorsitotar = adat || gyorsitotar;
    try {
      localStorage.setItem(KULCS, JSON.stringify(gyorsitotar));
      return true;
    } catch (e) {
      return false;  // privat mod vagy megtelt tarhely
    }
  }

  /* Megkeri a bongeszot, hogy ne torolje magatol az adatokat. */
  function tartosTarhely() {
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    } catch (e) { /* nem tamogatott */ }
  }

  /* ---------- Eredmenyek ---------- */

  function eredmenytRogzit(e, szoEredmenyek) {
    var adat = olvas();
    var most = Date.now();
    adat.eredmenyek.push({
      id: most.toString(36) + Math.random().toString(36).slice(2, 6),
      datum: most,
      szint: e.szint,
      szoSzam: e.szoSzam,
      ido: e.ido,
      segitseg: e.segitseg,
      feladva: !!e.feladva
    });
    if (adat.eredmenyek.length > MAX_EREDMENY) {
      adat.eredmenyek = adat.eredmenyek.slice(-MAX_EREDMENY);
    }
    (szoEredmenyek || []).forEach(function (sz) {
      var s = adat.szavak[sz.szo] || { megfejtve: 0, felfedve: 0 };
      if (sz.felfedve) s.felfedve++; else s.megfejtve++;
      s.utoljara = most;
      adat.szavak[sz.szo] = s;
    });
    adat.folyamatban = null;
    adat.utolsoAktivitas = most;
    ment(adat);
  }

  function megoldottSzam() {
    var adat = olvas();
    return (adat.regiMegoldva || 0) +
      adat.eredmenyek.filter(function (e) { return !e.feladva; }).length;
  }

  function napKulcs(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  /* Hany egymast koveto napon volt megoldott rejtveny (ma vagy tegnap vegzodve). */
  function sorozat() {
    var napok = {};
    olvas().eredmenyek.forEach(function (e) {
      if (!e.feladva) napok[napKulcs(e.datum)] = true;
    });
    var nap = new Date();
    nap.setHours(12, 0, 0, 0);
    if (!napok[napKulcs(nap.getTime())]) nap = new Date(nap.getTime() - NAP);
    var db = 0;
    while (napok[napKulcs(nap.getTime())]) {
      db++;
      nap = new Date(nap.getTime() - NAP);
    }
    return db;
  }

  /* Szintenkenti osszesites: darab, legjobb es atlagos ido (feladottak nelkul). */
  function szintOsszesites() {
    var o = {};
    olvas().eredmenyek.forEach(function (e) {
      if (e.feladva) return;
      var s = o[e.szint] || (o[e.szint] = { darab: 0, osszIdo: 0, legjobb: null, segitsegNelkul: 0 });
      s.darab++;
      s.osszIdo += e.ido;
      if (s.legjobb == null || e.ido < s.legjobb) s.legjobb = e.ido;
      if (!e.segitseg) s.segitsegNelkul++;
    });
    Object.keys(o).forEach(function (k) { o[k].atlag = Math.round(o[k].osszIdo / o[k].darab); });
    return o;
  }

  /* A legtobbszor felfedett szavak: ezeket erdemes atismetelni. */
  function nehezSzavak(db) {
    var szavak = olvas().szavak;
    return Object.keys(szavak)
      .filter(function (k) { return szavak[k].felfedve > 0; })
      .map(function (k) { return { szo: k, felfedve: szavak[k].felfedve, megfejtve: szavak[k].megfejtve }; })
      .sort(function (a, b) {
        return (b.felfedve - a.felfedve) || (a.megfejtve - b.megfejtve) || a.szo.localeCompare(b.szo);
      })
      .slice(0, db || 12);
  }

  /* ---------- Felbehagyott rejtveny ---------- */

  function folyamatbanMent(f) {
    var adat = olvas();
    adat.folyamatban = f;
    ment(adat);
  }

  function folyamatban() { return olvas().folyamatban; }

  /* ---------- Aktivitas, beallitasok ---------- */

  function aktivitas() {
    var adat = olvas();
    adat.utolsoAktivitas = Date.now();
    ment(adat);
    return adat.utolsoAktivitas;
  }

  function beallitasok() { return olvas().beallitasok; }

  function beallitastMent(valtozas) {
    var adat = olvas();
    Object.assign(adat.beallitasok, valtozas);
    ment(adat);
    return adat.beallitasok;
  }

  /* ---------- Biztonsagi mentes ---------- */

  function exportSzoveg() {
    var adat = JSON.parse(JSON.stringify(olvas()));
    adat.exportalva = new Date().toISOString();
    adat.folyamatban = null;    // a felbehagyott racs nem resze a mentesnek
    return JSON.stringify(adat, null, 1);
  }

  /* Osszefesuli a betoltott mentest a meglevo adatokkal (duplikatumok nelkul). */
  function importSzoveg(szoveg) {
    var be;
    try { be = JSON.parse(szoveg); } catch (e) { throw new Error('A fájl nem érvényes JSON.'); }
    if (!be || be.verzio !== 2 || !Array.isArray(be.eredmenyek)) {
      throw new Error('Ez nem a keresztrejtvény mentésfájlja.');
    }
    var adat = olvas();
    var meglevo = {};
    adat.eredmenyek.forEach(function (e) { meglevo[e.id] = true; });

    var uj = 0;
    be.eredmenyek.forEach(function (e) {
      if (!e || typeof e.id !== 'string' || meglevo[e.id]) return;
      if (typeof e.datum !== 'number' || typeof e.ido !== 'number') return;
      adat.eredmenyek.push({
        id: e.id, datum: e.datum, szint: String(e.szint || ''),
        szoSzam: Number(e.szoSzam) || 0, ido: e.ido,
        segitseg: Number(e.segitseg) || 0, feladva: !!e.feladva
      });
      meglevo[e.id] = true;
      uj++;
    });
    adat.eredmenyek.sort(function (a, b) { return a.datum - b.datum; });

    // Szostatisztika: a nagyobb ertekeket tartjuk meg, igy ujraimport sem duplaz.
    Object.keys(be.szavak || {}).forEach(function (k) {
      var b = be.szavak[k];
      if (!/^[A-Z]{1,20}$/.test(k) || !b) return;
      var s = adat.szavak[k] || { megfejtve: 0, felfedve: 0 };
      s.megfejtve = Math.max(s.megfejtve, Number(b.megfejtve) || 0);
      s.felfedve = Math.max(s.felfedve, Number(b.felfedve) || 0);
      s.utoljara = Math.max(s.utoljara || 0, Number(b.utoljara) || 0);
      adat.szavak[k] = s;
    });
    adat.regiMegoldva = Math.max(adat.regiMegoldva || 0, Number(be.regiMegoldva) || 0);
    adat.utolsoAktivitas = Math.max(adat.utolsoAktivitas || 0, Number(be.utolsoAktivitas) || 0);
    ment(adat);
    return uj;
  }

  function mindentTorol() {
    var beall = olvas().beallitasok;
    gyorsitotar = alapAdat();
    gyorsitotar.beallitasok = beall;   // az ertesites-feliratkozas maradjon meg
    ment(gyorsitotar);
  }

  global.Tarolo = {
    olvas: olvas,
    ment: ment,
    tartosTarhely: tartosTarhely,
    eredmenytRogzit: eredmenytRogzit,
    megoldottSzam: megoldottSzam,
    sorozat: sorozat,
    szintOsszesites: szintOsszesites,
    nehezSzavak: nehezSzavak,
    folyamatbanMent: folyamatbanMent,
    folyamatban: folyamatban,
    aktivitas: aktivitas,
    beallitasok: beallitasok,
    beallitastMent: beallitastMent,
    exportSzoveg: exportSzoveg,
    importSzoveg: importSzoveg,
    mindentTorol: mindentTorol
  };
})(window);
