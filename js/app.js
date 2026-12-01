/* A keresztrejtveny-gyakorlo felulete. */
(function () {
  'use strict';

  var SZINTEK = {
    konnyu:  { darab: 12, meret: 15, nev: 'Könnyű' },
    kozepes: { darab: 18, meret: 17, nev: 'Közepes' },
    nehez:   { darab: 26, meret: 21, nev: 'Nehéz' },
    profi:   { darab: 34, meret: 25, nev: 'Profi' }
  };

  var allapot = {
    feladvany: null,
    szint: 'kozepes',
    bevitelek: {},      // "sor,oszlop" -> input elem
    aktivSzo: null,
    vizszintesIrany: true,
    segitsegek: 0,
    felfedettSzavak: {}, // szo-id -> true, ha segitseggel lett meg
    elteltMs: 0,         // a mar lezart futasi szakaszok osszege
    futasKezdete: null,  // az aktualis futasi szakasz kezdete (null = all az ora)
    idozito: null,
    kesz: false,
    mod: 'veletlen',     // veletlen | gyakorlo | napi
    napiDatum: null
  };

  var MODOK = { veletlen: true, gyakorlo: true, napi: true };
  function ervenyesMod(m) { return MODOK[m] ? m : 'veletlen'; }

  var elem = {};
  ['racs-burok', 'vizszintes-lista', 'fuggoleges-lista', 'ido', 'haladas',
   'segitseg-szam', 'statisztika', 'nehezseg', 'uj-gomb', 'ellenoriz-gomb',
   'betu-gomb', 'szo-gomb', 'megold-gomb', 'torol-gomb', 'nyomtat-gomb',
   'siker', 'siker-szoveg', 'siker-gomb', 'aktualis-definicio',
   'aktualis-jeloles', 'aktualis-szoveg', 'szoszedet-meret', 'verzio',
   'udvozlo', 'udvozlo-szoveg', 'udvozlo-bezar', 'szoforras', 'mod',
   'mod-jelzes', 'mod-cimke', 'mod-ertek', 'siker-cim', 'siker-szavak',
   'siker-megosztas', 'siker-megosztas-uzenet', 'siker-bezar'
  ].forEach(function (id) {
    elem[id] = document.getElementById(id);
  });

  /* ---------- Statisztika ---------- */

  function statisztikatKiir() {
    elem['statisztika'].textContent = window.Tarolo.megoldottSzam();
  }

  /* Aktivitas rogzitese helyben es (ha be van kapcsolva) a szerveren. */
  var utolsoAktivitasJelzes = 0;
  function aktivitastJelez(kenyszer) {
    if (!kenyszer && Date.now() - utolsoAktivitasJelzes < 60 * 1000) return;
    utolsoAktivitasJelzes = Date.now();
    var ido = window.Tarolo.aktivitas();
    window.Emlekezteto.ping(ido, kenyszer);
  }

  /* ---------- Ido ---------- */

  function elteltMasodperc() {
    var ms = allapot.elteltMs;
    if (allapot.futasKezdete) ms += Date.now() - allapot.futasKezdete;
    return Math.floor(ms / 1000);
  }

  function idoSzoveg(mp) {
    var perc = String(Math.floor(mp / 60)).padStart(2, '0');
    var masodperc = String(mp % 60).padStart(2, '0');
    return perc + ':' + masodperc;
  }

  function idotIndit(elteltMp) {
    allapot.elteltMs = (elteltMp || 0) * 1000;
    allapot.futasKezdete = Date.now();
    if (allapot.idozito) clearInterval(allapot.idozito);
    allapot.idozito = setInterval(idotFrissit, 1000);
    idotFrissit();
  }

  function idotFrissit() {
    elem['ido'].textContent = idoSzoveg(elteltMasodperc());
  }

  function idotMegallit() {
    if (allapot.futasKezdete) {
      allapot.elteltMs += Date.now() - allapot.futasKezdete;
      allapot.futasKezdete = null;
    }
    if (allapot.idozito) clearInterval(allapot.idozito);
    allapot.idozito = null;
    idotFrissit();
  }

  /* Hatterbe kerulve megall az ora (es mentunk), visszaterve folytatodik. */
  function idotFolytat() {
    if (allapot.kesz || allapot.futasKezdete || !allapot.feladvany) return;
    allapot.futasKezdete = Date.now();
    if (!allapot.idozito) allapot.idozito = setInterval(idotFrissit, 1000);
  }

  /* ---------- Mentes / folytatas ---------- */

  var mentesIdozito = null;

  function allapototMent() {
    clearTimeout(mentesIdozito);
    mentesIdozito = null;
    if (!allapot.feladvany || allapot.kesz) return;
    var betuk = {};
    var felfedett = [];
    Object.keys(allapot.bevitelek).forEach(function (k) {
      var inp = allapot.bevitelek[k];
      if (inp.value) betuk[k] = inp.value;
      if (inp.parentNode.classList.contains('felfedett')) felfedett.push(k);
    });
    window.Tarolo.folyamatbanMent({
      szint: allapot.szint,
      szoforras: allapot.szoforras,
      mod: allapot.mod,
      napiDatum: allapot.napiDatum,
      feladvany: allapot.feladvany,
      betuk: betuk,
      felfedettCellak: felfedett,
      felfedettSzavak: Object.keys(allapot.felfedettSzavak).map(Number),
      segitsegek: allapot.segitsegek,
      eltelt: elteltMasodperc(),
      mentve: Date.now()
    });
  }

  function mentestUtemez() {
    clearTimeout(mentesIdozito);
    mentesIdozito = setTimeout(allapototMent, 800);
  }

  function ervenyesMentes(m) {
    return m && m.feladvany && Array.isArray(m.feladvany.szavak) && m.feladvany.szavak.length &&
      Array.isArray(m.feladvany.racs) && SZINTEK[m.szint];
  }

  function rejtvenytFolytat(m) {
    allapot.szint = m.szint;
    elem['nehezseg'].value = m.szint;
    allapot.szoforras = ervenyesForras(m.szoforras || window.Tarolo.beallitasok().szoforras);
    elem['szoforras'].value = allapot.szoforras;
    allapot.mod = ervenyesMod(m.mod);
    allapot.napiDatum = m.napiDatum || null;
    elem['mod'].value = allapot.mod;
    elem['szoforras'].disabled = allapot.mod === 'napi';
    allapot.feladvany = m.feladvany;
    allapot.bevitelek = {};
    allapot.aktivSzo = null;
    allapot.segitsegek = m.segitsegek || 0;
    allapot.felfedettSzavak = {};
    (m.felfedettSzavak || []).forEach(function (id) { allapot.felfedettSzavak[id] = true; });
    allapot.kesz = false;

    elem['siker'].hidden = true;
    elem['segitseg-szam'].textContent = allapot.segitsegek;

    racsotKirajzol();
    Object.keys(m.betuk || {}).forEach(function (k) {
      var inp = allapot.bevitelek[k];
      if (inp) inp.value = String(m.betuk[k]).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
    });
    (m.felfedettCellak || []).forEach(function (k) {
      var inp = allapot.bevitelek[k];
      if (inp) inp.parentNode.classList.add('felfedett');
    });
    definiciokatKirajzol();
    haladastFrissit();
    idotIndit(m.eltelt || 0);
    modJelzesFrissit();

    var elso = allapot.feladvany.szavak.find(function (sz) { return !szoKesz(sz); }) ||
      allapot.feladvany.szavak[0];
    szotKivalaszt(elso);
  }

  /* ---------- Rejtveny felepitese ---------- */

  function kulcs(sor, oszlop) { return sor + ',' + oszlop; }

  /* Van-e mar beirt betu a futo (befejezetlen) rejtvenyben? */
  function vanBeirtBetu() {
    if (!allapot.feladvany || allapot.kesz) return false;
    return Object.keys(allapot.bevitelek).some(function (k) {
      return !!allapot.bevitelek[k].value;
    });
  }

  /* A valasztott szoforras szerinti keszlet (mind / csak sajat / csak gyakori). */
  var SZOFORRASOK = {
    mind: function () { return window.SZOSZEDET; },
    sajat: function () { return window.SZOSZEDET_SAJAT || window.SZOSZEDET; },
    gyakori: function () { return window.SZOSZEDET_GYAKORI || window.SZOSZEDET; }
  };

  function ervenyesForras(f) { return SZOFORRASOK[f] ? f : 'mind'; }

  /* Helyi datum EEEE-HH-NN alakban (a napi rejtveny kulcsa). */
  function maiDatum() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function datumSzoveg(datum) {
    var r = datum.split('-').map(Number);
    return new Date(r[0], r[1] - 1, r[2]).toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' });
  }

  /* FNV-1a: a datumbol es a szintbol mindenkinel ugyanaz a mag. */
  function hash32(szoveg) {
    var h = 0x811c9dc5;
    for (var i = 0; i < szoveg.length; i++) {
      h ^= szoveg.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  }

  /* Az esedekes ismetlendo szavak, a valasztott szoforrasra szukitve. */
  function esedekesForrasbol(forras) {
    var bent = {};
    SZOFORRASOK[forras]().forEach(function (p) { bent[p[0]] = true; });
    return window.Tarolo.esedekesSzavak().filter(function (x) { return bent[x.szo]; });
  }

  function ujRejtveny() {
    var szintKulcs = SZINTEK[elem['nehezseg'].value] ? elem['nehezseg'].value : 'kozepes';
    var szint = SZINTEK[szintKulcs];
    var forras = ervenyesForras(elem['szoforras'].value);
    var mod = ervenyesMod(elem['mod'].value);

    allapot.szint = szintKulcs;
    allapot.szoforras = forras;
    allapot.mod = mod;
    allapot.napiDatum = null;
    window.Tarolo.beallitastMent({ szoforras: forras, mod: mod });
    elem['szoforras'].disabled = mod === 'napi';

    var beallitas = { szavak: SZOFORRASOK[forras](), darab: szint.darab, meret: szint.meret };
    var uzenet = null;
    if (mod === 'napi') {
      // Mindenkinek ugyanaz: a datum es a szint adja a magot, a szokeszlet az alap szoszedet.
      allapot.napiDatum = maiDatum();
      beallitas.szavak = window.SZOSZEDET_ALAP || window.SZOSZEDET;
      beallitas.mag = hash32(allapot.napiDatum + '|' + szintKulcs);
      var korabbi = window.Tarolo.napiEredmeny(allapot.napiDatum, szintKulcs);
      if (korabbi) {
        uzenet = 'A mai napi rejtvényt ezen a szinten már megfejtetted ' +
          idoSzoveg(korabbi.ido) + ' alatt. Újra is játszhatod.';
      }
    } else if (mod === 'gyakorlo') {
      var esedekes = esedekesForrasbol(forras);
      beallitas.elonyben = esedekes.slice(0, szint.darab).map(function (x) { return x.szo; });
      if (!esedekes.length) {
        var kovetkezo = window.Tarolo.ismetlendoSzavak()[0];
        uzenet = 'Most nincs esedékes ismétlendő szó' +
          (kovetkezo ? ' (a következő ' + relativNap(kovetkezo.esedekes) + ' lesz esedékes)' : '') +
          ', ezért vegyes rejtvény készült.';
      }
    }
    allapot.feladvany = window.Keresztrejtveny.general(beallitas);
    allapot.bevitelek = {};
    allapot.aktivSzo = null;
    allapot.segitsegek = 0;
    allapot.felfedettSzavak = {};
    allapot.kesz = false;

    elem['siker'].hidden = true;
    elem['segitseg-szam'].textContent = '0';

    racsotKirajzol();
    definiciokatKirajzol();
    haladastFrissit();
    idotIndit(0);
    allapototMent();
    aktivitastJelez();
    modJelzesFrissit();
    if (uzenet) infoSav(uzenet); else if (elem['udvozlo'].dataset.info) elem['udvozlo'].hidden = true;

    if (allapot.feladvany.szavak.length) szotKivalaszt(allapot.feladvany.szavak[0]);
  }

  function relativNap(ms) {
    var napok = Math.ceil((ms - Date.now()) / (24 * 3600 * 1000));
    if (napok <= 0) return 'most';
    if (napok === 1) return 'holnap';
    return napok + ' nap múlva';
  }

  /* Az allapotsor mod-jelzese es a Mod valaszto feliratai. */
  function modJelzesFrissit() {
    var j = elem['mod-jelzes'];
    if (allapot.mod === 'napi' && allapot.napiDatum) {
      elem['mod-cimke'].textContent = 'Napi';
      elem['mod-ertek'].textContent = datumSzoveg(allapot.napiDatum);
      j.hidden = false;
    } else if (allapot.mod === 'gyakorlo' && allapot.feladvany) {
      var db = allapot.feladvany.szavak.filter(function (sz) { return sz.ismetles; }).length;
      elem['mod-cimke'].textContent = 'Ismétlés';
      elem['mod-ertek'].textContent = db + ' szó';
      j.hidden = false;
    } else {
      j.hidden = true;
    }
    var esedekes = esedekesForrasbol(ervenyesForras(elem['szoforras'].value)).length;
    elem['mod'].options[1].textContent = 'Gyakorló (' + esedekes + ' esedékes)';
  }

  /* Tajekoztato sav (ugyanaz a helye, mint az udvozlo savnak). */
  function infoSav(szoveg) {
    elem['udvozlo-szoveg'].textContent = szoveg;
    elem['udvozlo'].dataset.info = '1';
    elem['udvozlo'].hidden = false;
  }

  /* Uj rejtveny kerese: ha a mostaniban mar van munka, elobb rakerdezunk. */
  function ujRejtvenyKerdessel() {
    if (!vanBeirtBetu()) { ujRejtveny(); return; }
    var kertSzint = elem['nehezseg'].value;
    var kertForras = elem['szoforras'].value;
    var kertMod = elem['mod'].value;
    elem['nehezseg'].value = allapot.szint;
    elem['szoforras'].value = allapot.szoforras || 'mind';
    elem['mod'].value = allapot.mod || 'veletlen';
    window.Megerosit('A mostani rejtvény még nincs kész. Biztosan újat kezdesz? A félbehagyott rácsot nem őrizzük meg.',
      'Új rejtvény').then(function (igen) {
      if (!igen) return;
      elem['nehezseg'].value = kertSzint;
      elem['szoforras'].value = kertForras;
      elem['mod'].value = kertMod;
      ujRejtveny();
    });
  }

  function racsotKirajzol() {
    var f = allapot.feladvany;
    var tabla = document.createElement('table');
    tabla.className = 'racs';

    // A cellameret a rendelkezesre allo szelessegbol jon, hogy ne kelljen gorgetni.
    var hely = elem['racs-burok'].clientWidth || 620;
    var cellaMeret = Math.max(22, Math.min(42, Math.floor((hely - 4) / Math.max(f.oszlopok, 1))));
    tabla.style.setProperty('--cella', cellaMeret + 'px');

    for (var r = 0; r < f.sorok; r++) {
      var tr = document.createElement('tr');
      for (var c = 0; c < f.oszlopok; c++) {
        var td = document.createElement('td');
        var betu = f.racs[r][c];

        if (betu == null) {
          tr.appendChild(td);
          continue;
        }

        td.className = 'betu';
        td.dataset.sor = r;
        td.dataset.oszlop = c;

        var szam = f.szamok[kulcs(r, c)];
        if (szam) {
          var jel = document.createElement('span');
          jel.className = 'szam';
          jel.textContent = szam;
          td.appendChild(jel);
        }

        var input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 1;
        input.autocapitalize = 'characters';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.inputMode = 'text';
        input.dataset.sor = r;
        input.dataset.oszlop = c;
        input.setAttribute('aria-label', (r + 1) + '. sor ' + (c + 1) + '. oszlop');

        input.addEventListener('focus', cellaFokusz);
        input.addEventListener('input', cellaBevitel);
        input.addEventListener('keydown', cellaBillentyu);
        input.addEventListener('mousedown', cellaEgerKattintas);

        td.appendChild(input);
        allapot.bevitelek[kulcs(r, c)] = input;
        tr.appendChild(td);
      }
      tabla.appendChild(tr);
    }

    elem['racs-burok'].innerHTML = '';
    elem['racs-burok'].appendChild(tabla);
  }

  function definiciokatKirajzol() {
    var f = allapot.feladvany;
    elem['vizszintes-lista'].innerHTML = '';
    elem['fuggoleges-lista'].innerHTML = '';

    f.szavak.forEach(function (sz) {
      var li = document.createElement('li');
      li.dataset.id = sz.id;

      var szam = document.createElement('span');
      szam.className = 'def-szam';
      szam.textContent = sz.szam + '.';

      var szoveg = document.createElement('span');
      szoveg.className = 'def-szoveg';
      szoveg.textContent = sz.definicio + ' ';

      var hossz = document.createElement('span');
      hossz.className = 'def-hossz';
      hossz.textContent = '(' + sz.szo.length + ' betű)';
      szoveg.appendChild(hossz);
      if (sz.ismetles) {
        var jel = document.createElement('span');
        jel.className = 'def-ismetles';
        jel.textContent = 'ismétlés';
        jel.title = 'Korábban felfedett szó, most ismétlésre került';
        szoveg.appendChild(jel);
      }

      li.appendChild(szam);
      li.appendChild(szoveg);
      li.addEventListener('click', function () { szotKivalaszt(sz, true); });

      (sz.vizszintes ? elem['vizszintes-lista'] : elem['fuggoleges-lista']).appendChild(li);
    });
  }

  /* ---------- Szo kivalasztasa, kiemelesek ---------- */

  function szoCellai(sz) {
    var cellak = [];
    for (var i = 0; i < sz.szo.length; i++) {
      cellak.push(sz.vizszintes
        ? { sor: sz.sor, oszlop: sz.oszlop + i }
        : { sor: sz.sor + i, oszlop: sz.oszlop });
    }
    return cellak;
  }

  function szavakEgyCellaban(sor, oszlop) {
    return allapot.feladvany.szavak.filter(function (sz) {
      return szoCellai(sz).some(function (p) {
        return p.sor === sor && p.oszlop === oszlop;
      });
    });
  }

  function szotKivalaszt(sz, fokuszal) {
    allapot.aktivSzo = sz;
    allapot.vizszintesIrany = sz.vizszintes;
    kiemelesFrissit();

    if (fokuszal !== false) {
      // Az elso ures cellara ugrunk, ha van.
      var cellak = szoCellai(sz);
      var cel = cellak.find(function (p) {
        var inp = allapot.bevitelek[kulcs(p.sor, p.oszlop)];
        return inp && !inp.value;
      }) || cellak[0];
      var input = allapot.bevitelek[kulcs(cel.sor, cel.oszlop)];
      if (input) input.focus();
    }
  }

  function kiemelesFrissit() {
    var tablaCellak = elem['racs-burok'].querySelectorAll('td.betu');
    Array.prototype.forEach.call(tablaCellak, function (td) {
      td.classList.remove('szo-kiemelt', 'cella-kiemelt');
    });

    var sz = allapot.aktivSzo;
    if (!sz) {
      elem['aktualis-definicio'].hidden = true;
      return;
    }

    szoCellai(sz).forEach(function (p) {
      var input = allapot.bevitelek[kulcs(p.sor, p.oszlop)];
      if (input) input.parentNode.classList.add('szo-kiemelt');
    });

    var aktiv = document.activeElement;
    if (aktiv && aktiv.dataset && aktiv.dataset.sor != null) {
      aktiv.parentNode.classList.remove('szo-kiemelt');
      aktiv.parentNode.classList.add('cella-kiemelt');
    }

    elem['aktualis-definicio'].hidden = false;
    elem['aktualis-jeloles'].textContent =
      sz.szam + '. ' + (sz.vizszintes ? 'Vízszintes' : 'Függőleges');
    elem['aktualis-szoveg'].textContent =
      sz.definicio + ' (' + sz.szo.length + ' betű)';

    var listaElemek = document.querySelectorAll('.definicio-lista li');
    Array.prototype.forEach.call(listaElemek, function (li) {
      li.classList.toggle('kivalasztott', Number(li.dataset.id) === sz.id);
    });
  }

  /* ---------- Bevitel kezelese ---------- */

  function cellaEgerKattintas(esemeny) {
    var input = esemeny.currentTarget;
    // Ha ugyanarra a cellara kattintunk ujra, iranyt valtunk.
    if (document.activeElement === input) {
      iranytValt();
      esemeny.preventDefault();
    }
  }

  function cellaFokusz(esemeny) {
    var input = esemeny.currentTarget;
    var sor = Number(input.dataset.sor);
    var oszlop = Number(input.dataset.oszlop);
    var jeloltek = szavakEgyCellaban(sor, oszlop);
    if (!jeloltek.length) return;

    var kivalasztott =
      jeloltek.find(function (sz) { return sz.vizszintes === allapot.vizszintesIrany; }) ||
      jeloltek[0];

    allapot.aktivSzo = kivalasztott;
    allapot.vizszintesIrany = kivalasztott.vizszintes;
    input.select();
    kiemelesFrissit();
  }

  function iranytValt() {
    var aktiv = document.activeElement;
    if (!aktiv || aktiv.dataset.sor == null) return;
    var sor = Number(aktiv.dataset.sor);
    var oszlop = Number(aktiv.dataset.oszlop);
    var jeloltek = szavakEgyCellaban(sor, oszlop);
    var masik = jeloltek.find(function (sz) { return sz.vizszintes !== allapot.vizszintesIrany; });
    if (masik) {
      allapot.vizszintesIrany = masik.vizszintes;
      allapot.aktivSzo = masik;
      kiemelesFrissit();
    }
  }

  function cellaBevitel(esemeny) {
    var input = esemeny.currentTarget;
    var ertek = (input.value || '').toUpperCase().replace(/[^A-Z]/g, '');
    input.value = ertek.slice(-1);
    input.parentNode.classList.remove('hibas');

    if (input.value) kovetkezoCella(input, 1);
    haladastFrissit();
    keszEllenorzes();
    mentestUtemez();
    aktivitastJelez();
  }

  function cellaBillentyu(esemeny) {
    var input = esemeny.currentTarget;
    var sor = Number(input.dataset.sor);
    var oszlop = Number(input.dataset.oszlop);
    var k = esemeny.key;

    if (k === ' ') { esemeny.preventDefault(); iranytValt(); return; }

    if (k === 'Backspace') {
      esemeny.preventDefault();
      input.parentNode.classList.remove('hibas', 'felfedett');
      if (input.value) {
        input.value = '';
      } else {
        kovetkezoCella(input, -1);
        var elozo = document.activeElement;
        if (elozo && elozo.dataset.sor != null) {
          elozo.value = '';
          elozo.parentNode.classList.remove('hibas', 'felfedett');
        }
      }
      haladastFrissit();
      mentestUtemez();
      return;
    }

    if (k === 'Delete') {
      esemeny.preventDefault();
      input.value = '';
      input.parentNode.classList.remove('hibas', 'felfedett');
      haladastFrissit();
      mentestUtemez();
      return;
    }

    if (k === 'Enter' || k === 'Tab') {
      esemeny.preventDefault();
      kovetkezoSzo(esemeny.shiftKey ? -1 : 1);
      return;
    }

    var iranyok = {
      ArrowUp:    { dr: -1, dc: 0, vizszintes: false },
      ArrowDown:  { dr: 1,  dc: 0, vizszintes: false },
      ArrowLeft:  { dr: 0,  dc: -1, vizszintes: true },
      ArrowRight: { dr: 0,  dc: 1,  vizszintes: true }
    };
    if (iranyok[k]) {
      esemeny.preventDefault();
      var i = iranyok[k];
      // Ha mas iranyba lepnenk, elobb valtsunk iranyt.
      if (allapot.vizszintesIrany !== i.vizszintes) {
        allapot.vizszintesIrany = i.vizszintes;
        var jeloltek = szavakEgyCellaban(sor, oszlop);
        var egyezo = jeloltek.find(function (sz) { return sz.vizszintes === i.vizszintes; });
        if (egyezo) allapot.aktivSzo = egyezo;
      }
      lepj(sor + i.dr, oszlop + i.dc, i.dr, i.dc);
      return;
    }
  }

  /* Elmozdulas a racson; ures cellakat atugorva keressuk a kovetkezo betuhelyet. */
  function lepj(sor, oszlop, dr, dc) {
    var f = allapot.feladvany;
    var r = sor, c = oszlop;
    while (r >= 0 && c >= 0 && r < f.sorok && c < f.oszlopok) {
      var input = allapot.bevitelek[kulcs(r, c)];
      if (input) { input.focus(); kiemelesFrissit(); return; }
      r += dr; c += dc;
    }
  }

  /* Lepes a szon belul elore (+1) vagy hatra (-1). */
  function kovetkezoCella(input, irany) {
    var sz = allapot.aktivSzo;
    if (!sz) return;
    var cellak = szoCellai(sz);
    var sor = Number(input.dataset.sor);
    var oszlop = Number(input.dataset.oszlop);
    var index = cellak.findIndex(function (p) {
      return p.sor === sor && p.oszlop === oszlop;
    });
    var uj = index + irany;
    if (uj < 0 || uj >= cellak.length) return;
    var cel = allapot.bevitelek[kulcs(cellak[uj].sor, cellak[uj].oszlop)];
    if (cel) { cel.focus(); kiemelesFrissit(); }
  }

  /* Ugras a kovetkezo (vagy elozo) meghatarozasra. */
  function kovetkezoSzo(irany) {
    var f = allapot.feladvany;
    if (!f.szavak.length) return;
    var n = f.szavak.length;
    var mod = function (x) { return ((x % n) + n) % n; };
    var mostani = allapot.aktivSzo ? f.szavak.indexOf(allapot.aktivSzo) : -1;

    // Elsodlegesen a kovetkezo meg befejezetlen szora ugrunk.
    for (var lepes = 1; lepes <= n; lepes++) {
      var jelolt = f.szavak[mod(mostani + irany * lepes)];
      if (!szoKesz(jelolt)) { szotKivalaszt(jelolt); return; }
    }
    // Ha mar minden kesz, egyszeruen a szomszedosra lepunk.
    szotKivalaszt(f.szavak[mod(mostani + irany)]);
  }

  /* ---------- Allapot ---------- */

  function cellaErtek(sor, oszlop) {
    var input = allapot.bevitelek[kulcs(sor, oszlop)];
    return input ? (input.value || '').toUpperCase() : '';
  }

  function szoBeirt(sz) {
    return szoCellai(sz).map(function (p) { return cellaErtek(p.sor, p.oszlop) || ' '; }).join('');
  }

  function szoKesz(sz) {
    return szoBeirt(sz) === sz.szo;
  }

  function haladastFrissit() {
    var f = allapot.feladvany;
    if (!f) return;
    var kesz = f.szavak.filter(szoKesz).length;
    elem['haladas'].textContent = kesz + ' / ' + f.szavak.length;

    var listaElemek = document.querySelectorAll('.definicio-lista li');
    Array.prototype.forEach.call(listaElemek, function (li) {
      var sz = f.szavak[Number(li.dataset.id)];
      li.classList.toggle('kesz', sz && szoKesz(sz));
    });
  }

  function keszEllenorzes() {
    var f = allapot.feladvany;
    if (!f || allapot.kesz) return;
    var mind = f.szavak.every(szoKesz);
    if (!mind) return;

    allapot.kesz = true;
    idotMegallit();
    eredmenytRogzit(false);
    statisztikatKiir();

    var sorozat = window.Tarolo.sorozat();
    var ismetelt = f.szavak.filter(function (sz) {
      return sz.ismetles && !allapot.felfedettSzavak[sz.id];
    }).length;
    sikerMutat(false,
      f.szavak.length + ' szó megfejtve ' + elem['ido'].textContent + ' alatt, ' +
      (allapot.segitsegek ? allapot.segitsegek + ' segítséggel.' : 'segítség nélkül.') +
      (ismetelt ? ' ' + ismetelt + ' ismétlendő szót segítség nélkül fejtettél meg.' : '') +
      (sorozat > 1 ? ' Sorozat: ' + sorozat + ' nap egymás után.' : '') +
      ' Az eredményt elmentettük.');
  }

  /* ---------- Siker / megoldas ablak: szolista kiejtessel, megosztas ---------- */

  var beszed = ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window)
    ? window.speechSynthesis : null;

  function angolHang() {
    var hangok = beszed.getVoices() || [];
    return hangok.find(function (v) { return /^en[-_]GB/i.test(v.lang); }) ||
      hangok.find(function (v) { return /^en/i.test(v.lang); }) || null;
  }

  function kiejt(szo) {
    if (!beszed) return;
    try {
      beszed.cancel();
      var u = new SpeechSynthesisUtterance(szo.toLowerCase());
      u.lang = 'en-GB';
      var hang = angolHang();
      if (hang) u.voice = hang;
      u.rate = 0.9;
      beszed.speak(u);
    } catch (e) { /* nincs beszedszintezis */ }
  }
  if (beszed && beszed.getVoices) beszed.getVoices();   // a hanglista betoltesenek elinditasa

  var HANGSZORO_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';

  function sikerSzolista() {
    var lista = elem['siker-szavak'];
    lista.innerHTML = '';
    allapot.feladvany.szavak.slice().sort(function (a, b) {
      return (b.vizszintes - a.vizszintes) || (a.szam - b.szam);
    }).forEach(function (sz) {
      var li = document.createElement('li');
      if (beszed) {
        var gomb = document.createElement('button');
        gomb.type = 'button';
        gomb.className = 'kiejtes-gomb';
        gomb.innerHTML = HANGSZORO_SVG;
        gomb.setAttribute('aria-label', 'Kiejtés: ' + sz.szo.toLowerCase());
        gomb.addEventListener('click', function () { kiejt(sz.szo); });
        li.appendChild(gomb);
      }
      var angol = document.createElement('strong');
      angol.textContent = sz.szo.toLowerCase();
      var magyar = document.createElement('span');
      magyar.className = 'siker-magyar';
      magyar.textContent = sz.definicio;
      li.appendChild(angol);
      li.appendChild(magyar);
      if (allapot.felfedettSzavak[sz.id]) {
        var c = document.createElement('span');
        c.className = 'szo-cimke szo-cimke-felfedve';
        c.textContent = 'ismétlésre kerül';
        li.appendChild(c);
      } else if (sz.ismetles) {
        var c2 = document.createElement('span');
        c2.className = 'szo-cimke szo-cimke-jo';
        c2.textContent = 'ismétlés ✓';
        li.appendChild(c2);
      }
      lista.appendChild(li);
    });
  }

  function sikerMutat(feladva, szoveg) {
    elem['siker-cim'].textContent = feladva ? 'A megoldás' : 'Megvan! 🎉';
    elem['siker-szoveg'].textContent = szoveg;
    elem['siker-megosztas-uzenet'].textContent = '';
    elem['siker-megosztas'].hidden = feladva || allapot.mod !== 'napi';
    sikerSzolista();
    elem['siker'].hidden = false;
    modJelzesFrissit();
  }

  function megosztasSzoveg() {
    var szint = SZINTEK[allapot.szint].nev;
    var r = allapot.napiDatum.split('-');
    return 'Angol keresztrejtvény – napi rejtvény, ' + r[0] + '. ' + r[1] + '. ' + r[2] + '., ' + szint + '\n' +
      allapot.feladvany.szavak.length + ' szó · ' + idoSzoveg(elteltMasodperc()) + ' · ' +
      (allapot.segitsegek ? allapot.segitsegek + ' segítség' : 'segítség nélkül') + '\n' +
      'https://menyuswin.github.io/angol-keresztrejtveny/';
  }

  function eredmenytMegoszt() {
    var szoveg = megosztasSzoveg();
    var uzenet = elem['siker-megosztas-uzenet'];
    if (navigator.share && !window.ARTIFACT_MOD) {
      navigator.share({ text: szoveg }).catch(function () { /* megszakitva */ });
      return;
    }
    var kiir = function () { uzenet.textContent = szoveg; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(szoveg).then(function () {
        uzenet.textContent = 'Az eredményt a vágólapra másoltuk, beillesztheted egy üzenetbe.';
      }, kiir);
    } else {
      kiir();
    }
  }

  /* A kesz (vagy feladott) rejtveny eredmenye es szavankenti kimenete. */
  function eredmenytRogzit(feladva) {
    var f = allapot.feladvany;
    window.Tarolo.eredmenytRogzit({
      szint: allapot.szint,
      szoSzam: f.szavak.length,
      ido: elteltMasodperc(),
      segitseg: allapot.segitsegek,
      feladva: feladva,
      mod: allapot.mod,
      napiDatum: allapot.mod === 'napi' ? allapot.napiDatum : undefined
    }, f.szavak.map(function (sz) {
      return { szo: sz.szo, felfedve: !!allapot.felfedettSzavak[sz.id] };
    }));
    aktivitastJelez(true);
  }

  /* ---------- Segito gombok ---------- */

  function ellenoriz() {
    var f = allapot.feladvany;
    var hiba = 0;
    f.szavak.forEach(function (sz) {
      szoCellai(sz).forEach(function (p, i) {
        var input = allapot.bevitelek[kulcs(p.sor, p.oszlop)];
        if (!input || !input.value) return;
        var helyes = input.value.toUpperCase() === sz.szo[i];
        if (!helyes) { input.parentNode.classList.add('hibas'); hiba++; }
      });
    });
    if (!hiba) {
      elem['ellenoriz-gomb'].textContent = 'Eddig hibátlan ✓';
      setTimeout(function () { elem['ellenoriz-gomb'].textContent = 'Ellenőrzés'; }, 1600);
    }
  }

  function betutFelfed() {
    var aktiv = document.activeElement;
    var sz = allapot.aktivSzo;
    if (!sz) return;

    var cellak = szoCellai(sz);
    var index = 0;
    if (aktiv && aktiv.dataset.sor != null) {
      var i = cellak.findIndex(function (p) {
        return p.sor === Number(aktiv.dataset.sor) && p.oszlop === Number(aktiv.dataset.oszlop);
      });
      if (i >= 0) index = i;
    }
    // Ha az aktualis cella mar helyes, az elso hibas/ures cellat keressuk.
    if (cellaErtek(cellak[index].sor, cellak[index].oszlop) === sz.szo[index]) {
      var uj = cellak.findIndex(function (p, j) {
        return cellaErtek(p.sor, p.oszlop) !== sz.szo[j];
      });
      if (uj < 0) return;
      index = uj;
    }

    var input = allapot.bevitelek[kulcs(cellak[index].sor, cellak[index].oszlop)];
    input.value = sz.szo[index];
    input.parentNode.classList.remove('hibas');
    input.parentNode.classList.add('felfedett');
    allapot.segitsegek++;
    allapot.felfedettSzavak[sz.id] = true;
    elem['segitseg-szam'].textContent = allapot.segitsegek;
    haladastFrissit();
    keszEllenorzes();
    mentestUtemez();
  }

  function szotFelfed() {
    var sz = allapot.aktivSzo;
    if (!sz) return;
    szoCellai(sz).forEach(function (p, i) {
      var input = allapot.bevitelek[kulcs(p.sor, p.oszlop)];
      if (input.value.toUpperCase() !== sz.szo[i]) {
        input.value = sz.szo[i];
        input.parentNode.classList.remove('hibas');
        input.parentNode.classList.add('felfedett');
      }
    });
    allapot.segitsegek++;
    allapot.felfedettSzavak[sz.id] = true;
    elem['segitseg-szam'].textContent = allapot.segitsegek;
    haladastFrissit();
    keszEllenorzes();
    mentestUtemez();
  }

  function mindentFelfed() {
    if (allapot.kesz) return;
    window.Megerosit('Megmutassuk a teljes megoldást? Az eredmény „feladva” jelöléssel kerül a naplóba.',
      'Megoldás mutatása').then(function (igen) { if (igen) megoldastMutat(); });
  }

  function megoldastMutat() {
    if (allapot.kesz) return;
    allapot.feladvany.szavak.forEach(function (sz) {
      if (!szoKesz(sz)) allapot.felfedettSzavak[sz.id] = true;
    });
    allapot.feladvany.szavak.forEach(function (sz) {
      szoCellai(sz).forEach(function (p, i) {
        var input = allapot.bevitelek[kulcs(p.sor, p.oszlop)];
        if (input.value.toUpperCase() !== sz.szo[i]) {
          input.value = sz.szo[i];
          input.parentNode.classList.remove('hibas');
          input.parentNode.classList.add('felfedett');
        }
      });
    });
    allapot.kesz = true;   // megoldva-szamlalot ne novelje
    idotMegallit();
    haladastFrissit();
    eredmenytRogzit(true);
    sikerMutat(true, 'Feladva. A nem megfejtett szavak bekerültek az ismétlendők közé, a Gyakorló mód visszahozza őket.');
  }

  function mindentTorol() {
    Object.keys(allapot.bevitelek).forEach(function (k) {
      var input = allapot.bevitelek[k];
      input.value = '';
      input.parentNode.classList.remove('hibas', 'felfedett');
    });
    haladastFrissit();
    mentestUtemez();
  }

  /* ---------- Indulas ---------- */

  elem['uj-gomb'].addEventListener('click', ujRejtvenyKerdessel);
  elem['siker-gomb'].addEventListener('click', ujRejtveny);
  elem['nehezseg'].addEventListener('change', ujRejtvenyKerdessel);
  elem['szoforras'].addEventListener('change', ujRejtvenyKerdessel);
  elem['mod'].addEventListener('change', ujRejtvenyKerdessel);
  elem['siker-bezar'].addEventListener('click', function () { elem['siker'].hidden = true; });
  elem['siker-megosztas'].addEventListener('click', eredmenytMegoszt);
  elem['ellenoriz-gomb'].addEventListener('click', ellenoriz);
  elem['betu-gomb'].addEventListener('click', betutFelfed);
  elem['szo-gomb'].addEventListener('click', szotFelfed);
  elem['megold-gomb'].addEventListener('click', mindentFelfed);
  elem['torol-gomb'].addEventListener('click', mindentTorol);
  elem['nyomtat-gomb'].addEventListener('click', function () { window.print(); });
  // Az artifact-nezet nem tud nyomtatni, ott a gomb sem latszik.
  if (window.ARTIFACT_MOD) elem['nyomtat-gomb'].hidden = true;

  // Atmeretezeskor csak a cellameretet igazitjuk, a feladvany marad.
  var atmeretezesIdozito = null;
  window.addEventListener('resize', function () {
    clearTimeout(atmeretezesIdozito);
    atmeretezesIdozito = setTimeout(function () {
      var tabla = elem['racs-burok'].querySelector('table.racs');
      if (!tabla || !allapot.feladvany) return;
      var hely = elem['racs-burok'].clientWidth || 620;
      var meret = Math.max(22, Math.min(42,
        Math.floor((hely - 4) / Math.max(allapot.feladvany.oszlopok, 1))));
      tabla.style.setProperty('--cella', meret + 'px');
    }, 150);
  });

  /* A szokeszlet osszeallitasa: alap szoszedet + az appban felvett szavak. */
  var magyarTerkep = null;
  function szokeszletFrissit() {
    var felvett = window.Tarolo.sajatSzavak();
    var alapSajat = window.SZOSZEDET_SAJAT_ALAP || window.SZOSZEDET_SAJAT || [];
    window.SZOSZEDET_SAJAT = alapSajat.concat(felvett);
    window.SZOSZEDET = window.SZOSZEDET_SAJAT.concat(window.SZOSZEDET_GYAKORI || []);
    magyarTerkep = null;

    var sajatSzam = window.SZOSZEDET_SAJAT.length;
    var gyakoriSzam = (window.SZOSZEDET_GYAKORI || []).length;
    elem['szoszedet-meret'].textContent =
      'A szószedet ' + window.SZOSZEDET.length + ' szót tartalmaz.';
    elem['verzio'].textContent = alapSajat.length + ' saját mentett fordítás + ' +
      (felvett.length ? felvett.length + ' appban felvett + ' : '') +
      gyakoriSzam + ' gyakran használt szó';
    // Az opciokban is latszodjon, hany szo van az egyes forrasokban.
    elem['szoforras'].options[0].textContent = 'Mind (' + window.SZOSZEDET.length + ')';
    elem['szoforras'].options[1].textContent = 'Csak a saját szavaim (' + sajatSzam + ')';
    elem['szoforras'].options[2].textContent = 'Csak a gyakori szavak (' + gyakoriSzam + ')';
  }

  function magyarJelentes(szo) {
    if (!magyarTerkep) {
      magyarTerkep = {};
      window.SZOSZEDET.forEach(function (p) { if (!magyarTerkep[p[0]]) magyarTerkep[p[0]] = p[1]; });
    }
    return magyarTerkep[szo] || '';
  }

  szokeszletFrissit();
  elem['szoforras'].value = ervenyesForras(window.Tarolo.beallitasok().szoforras);
  elem['mod'].value = ervenyesMod(window.Tarolo.beallitasok().mod);
  elem['szoforras'].disabled = elem['mod'].value === 'napi';

  // Hatterbe kerules (appvaltas, kepernyozar, bezaras): mentes es oramegallitas.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      idotMegallit();
      allapototMent();
    } else {
      idotFolytat();
      window.Emlekezteto.ikonJelvenyTorol();
      aktivitastJelez();
    }
  });
  window.addEventListener('pagehide', allapototMent);

  /* Udvozlo sav, ha regen jartal itt. */
  function udvozloSav(utolso) {
    if (!utolso) return;
    var napok = Math.floor((Date.now() - utolso) / (24 * 3600 * 1000));
    if (napok < 2) return;
    var sorozatSzoveg = window.Tarolo.megoldottSzam()
      ? ' Eddig ' + window.Tarolo.megoldottSzam() + ' rejtvényt oldottál meg.'
      : '';
    var esedekes = window.Tarolo.esedekesSzavak().length;
    elem['udvozlo-szoveg'].textContent =
      'Üdv újra! ' + napok + ' napja nem gyakoroltál.' + sorozatSzoveg +
      (esedekes ? ' ' + esedekes + ' szó vár ismétlésre, a Gyakorló mód előveszi őket.' : '');
    delete elem['udvozlo'].dataset.info;
    elem['udvozlo'].hidden = false;
  }
  elem['udvozlo-bezar'].addEventListener('click', function () {
    elem['udvozlo'].hidden = true;
    delete elem['udvozlo'].dataset.info;
  });

  // Az eredmenypanel (js/panel.js) ezeket hasznalja.
  window.App = {
    statisztikatKiir: statisztikatKiir,
    idoSzoveg: idoSzoveg,
    SZINTEK: SZINTEK,
    szokeszletFrissit: szokeszletFrissit,
    magyarJelentes: magyarJelentes,
    relativNap: relativNap,
    modJelzesFrissit: modJelzesFrissit,
    /* Gyakorlo rejtveny inditasa a panelrol. */
    gyakorloInditas: function () {
      elem['mod'].value = 'gyakorlo';
      ujRejtvenyKerdessel();
    }
  };

  var elozoAktivitas = window.Tarolo.olvas().utolsoAktivitas;
  window.Tarolo.tartosTarhely();
  window.Emlekezteto.ellenoriz();
  window.Emlekezteto.ikonJelvenyTorol();
  statisztikatKiir();

  var mentett = window.Tarolo.folyamatban();
  if (ervenyesMentes(mentett)) {
    try {
      rejtvenytFolytat(mentett);
    } catch (e) {
      ujRejtveny();
    }
  } else {
    ujRejtveny();
  }
  udvozloSav(elozoAktivitas);
  aktivitastJelez(true);
})();
