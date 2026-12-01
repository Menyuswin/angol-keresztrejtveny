/* Az Eredmenyek panel: osszesites, naplo, atismetlendo szavak, emlekezteto
 * beallitasa es biztonsagi mentes. */
(function () {
  'use strict';

  var Tarolo = window.Tarolo;
  var Emlekezteto = window.Emlekezteto;
  var App = window.App;

  var $ = function (id) { return document.getElementById(id); };
  var panel = $('panel');


  function szintNev(k) { return (App.SZINTEK[k] && App.SZINTEK[k].nev) || k; }

  function relativDatum(ms) {
    if (!ms) return '–';
    var nap = 24 * 3600 * 1000;
    var ma = new Date(); ma.setHours(0, 0, 0, 0);
    var d = new Date(ms);
    var ora = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    if (ms >= ma.getTime()) return 'ma ' + ora;
    if (ms >= ma.getTime() - nap) return 'tegnap ' + ora;
    var kulonbseg = Math.floor((ma.getTime() - ms) / nap) + 1;
    if (kulonbseg < 7) return kulonbseg + ' napja';
    return d.toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function cella(tr, szoveg, osztaly) {
    var td = document.createElement('td');
    td.textContent = szoveg;
    if (osztaly) td.className = osztaly;
    tr.appendChild(td);
    return td;
  }

  /* ---------- Kirajzolas ---------- */

  function osszesitesKirajzol() {
    var adat = Tarolo.olvas();
    var megoldottak = adat.eredmenyek.filter(function (e) { return !e.feladva; });
    var sorozat = Tarolo.sorozat();

    $('p-megoldva').textContent = Tarolo.megoldottSzam();
    $('p-sorozat').textContent = sorozat + ' nap';
    $('p-segitseg-nelkul').textContent = megoldottak.filter(function (e) { return !e.segitseg; }).length;
    var utolso = adat.eredmenyek.length ? adat.eredmenyek[adat.eredmenyek.length - 1].datum : 0;
    $('p-utoljara').textContent = relativDatum(utolso || adat.utolsoAktivitas);

    // Szintenkent
    var o = Tarolo.szintOsszesites();
    var tbody = $('p-szintek');
    tbody.innerHTML = '';
    Object.keys(App.SZINTEK).forEach(function (k) {
      var s = o[k];
      var tr = document.createElement('tr');
      cella(tr, szintNev(k));
      cella(tr, s ? s.darab : 0, 'szam');
      cella(tr, s ? App.idoSzoveg(s.legjobb) : '–', 'szam');
      cella(tr, s ? App.idoSzoveg(s.atlag) : '–', 'szam');
      cella(tr, s ? s.segitsegNelkul : 0, 'szam');
      tbody.appendChild(tr);
    });

    // Naplo (legutobbi 20)
    var naplo = $('p-naplo');
    naplo.innerHTML = '';
    var utolsok = adat.eredmenyek.slice(-20).reverse();
    utolsok.forEach(function (e) {
      var tr = document.createElement('tr');
      cella(tr, relativDatum(e.datum));
      cella(tr, szintNev(e.szint));
      cella(tr, App.idoSzoveg(e.ido), 'szam');
      cella(tr, e.segitseg, 'szam');
      var td = cella(tr, e.feladva ? 'feladva' : (e.segitseg ? 'megoldva' : 'hibátlan ★'));
      td.className = e.feladva ? 'cimke-feladva' : 'cimke-megoldva';
      naplo.appendChild(tr);
    });
    $('p-naplo-ures').hidden = utolsok.length > 0;
    naplo.closest('.tabla-burok').hidden = utolsok.length === 0;

    // Atismetlendo szavak
    var lista = $('p-nehez');
    lista.innerHTML = '';
    // Csak a szokeszletben (meg) szereplo szavak, pl. egy torolt sajat szo nem.
    var ismetlendo = Tarolo.ismetlendoSzavak().filter(function (x) { return App.magyarJelentes(x.szo); });
    var esedekes = ismetlendo.filter(function (x) { return x.most; }).length;
    var megtanult = Tarolo.megtanultSzam();
    $('p-ismetles-osszegzes').textContent = ismetlendo.length || megtanult
      ? esedekes + ' szó esedékes most · ' + (ismetlendo.length - esedekes) + ' később · ' +
        megtanult + ' megtanulva'
      : '';
    ismetlendo.slice(0, 16).forEach(function (sz) {
      var li = document.createElement('li');
      var angol = document.createElement('strong');
      angol.textContent = sz.szo.toLowerCase();
      var magyar = document.createElement('span');
      magyar.textContent = App.magyarJelentes(sz.szo);
      var allas = document.createElement('span');
      allas.className = 'nehez-db' + (sz.most ? ' esedekes' : '');
      // A dobozok jelzik, hol tart a szo a megtanulas fele.
      var pottyok = '';
      for (var i = 0; i < Tarolo.DOBOZ_SZAM; i++) pottyok += i < sz.doboz ? '●' : '○';
      allas.textContent = pottyok + ' ' + (sz.most ? 'esedékes' : App.relativNap(sz.esedekes));
      allas.title = sz.doboz + '/' + Tarolo.DOBOZ_SZAM + ' lépés a megtanulásig';
      li.appendChild(angol);
      li.appendChild(magyar);
      li.appendChild(allas);
      lista.appendChild(li);
    });
    $('p-nehez-ures').hidden = ismetlendo.length > 0;
    $('p-gyakorlo-gomb').disabled = esedekes === 0;
    $('p-gyakorlo-gomb').textContent = esedekes
      ? 'Gyakorló rejtvény indítása (' + esedekes + ' szó)'
      : 'Most nincs esedékes szó';
    sajatListaKirajzol();
  }

  /* ---------- Sajat szavak ---------- */

  function sajatListaKirajzol() {
    var lista = $('p-sajat-lista');
    lista.innerHTML = '';
    Tarolo.sajatSzavak().slice().reverse().forEach(function (p) {
      var li = document.createElement('li');
      var angol = document.createElement('strong');
      angol.textContent = p[0].toLowerCase();
      var magyar = document.createElement('span');
      magyar.textContent = p[1];
      var torles = document.createElement('button');
      torles.type = 'button';
      torles.className = 'gomb gomb-kicsi gomb-halvany';
      torles.textContent = 'Törlés';
      torles.setAttribute('aria-label', p[0].toLowerCase() + ' törlése');
      torles.addEventListener('click', function () {
        Tarolo.sajatSzotTorol(p[0]);
        App.szokeszletFrissit();
        sajatListaKirajzol();
        $('p-uj-uzenet').textContent = p[0].toLowerCase() + ' törölve.';
      });
      li.appendChild(angol);
      li.appendChild(magyar);
      li.appendChild(torles);
      lista.appendChild(li);
    });
  }

  $('p-uj-urlap').addEventListener('submit', function (e) {
    e.preventDefault();
    var uzenet = $('p-uj-uzenet');
    var angol = $('p-uj-angol').value.trim().toUpperCase();
    var magyar = $('p-uj-magyar').value.trim().replace(/\s+/g, ' ');
    if (!/^[A-Z]+$/.test(angol)) {
      uzenet.textContent = 'Az angol szó csak betűkből állhat (szóköz, kötőjel és ékezet nélkül).';
      return;
    }
    if (angol.length < 3 || angol.length > 14) {
      uzenet.textContent = 'Az angol szó 3–14 betűs lehet, hogy beférjen a rácsba.';
      return;
    }
    if (!magyar) {
      uzenet.textContent = 'Írj hozzá magyar meghatározást is.';
      return;
    }
    var meglevo = App.magyarJelentes(angol);
    if (meglevo) {
      uzenet.textContent = 'Ez a szó már szerepel a szószedetben: „' + meglevo + '”.';
      return;
    }
    Tarolo.sajatSzotHozzaad(angol, magyar);
    App.szokeszletFrissit();
    sajatListaKirajzol();
    $('p-uj-angol').value = '';
    $('p-uj-magyar').value = '';
    uzenet.textContent = angol.toLowerCase() + ' felvéve. A következő rejtvényekben már szerepelhet.';
    $('p-uj-angol').focus();
  });

  $('p-gyakorlo-gomb').addEventListener('click', function () {
    bezar();
    App.gyakorloInditas();
  });

  function emlekeztetoKirajzol(uzenet) {
    var beall = Tarolo.beallitasok();
    $('p-napok').value = String(beall.emlekeztetoNap);
    $('p-ora').value = String(beall.ora);

    var a = Emlekezteto.allapot();
    var gomb = $('p-ertesites-gomb');
    var proba = $('p-proba-gomb');
    var szoveg = $('p-ertesites-allapot');

    // iPad/iPhone Safariban nincs push: a halott gomb helyett utmutato.
    $('p-telepites-tipp').hidden = !a.telepitendo || !!beall.ertesites;
    if (!window.ARTIFACT_MOD) gomb.hidden = !!a.telepitendo && !beall.ertesites;

    if (beall.ertesites) {
      gomb.textContent = 'Értesítések kikapcsolása';
      gomb.classList.remove('gomb-elsodleges');
      gomb.disabled = false;
      proba.hidden = false;
      szoveg.textContent = uzenet || ('Bekapcsolva: ha ' + napSzoveg(beall.emlekeztetoNap) +
        ' nem gyakoroltál, ' + beall.ora + ' óra körül szólunk.');
    } else {
      gomb.textContent = 'Értesítések bekapcsolása';
      gomb.classList.add('gomb-elsodleges');
      gomb.disabled = !a.tamogatott || !!a.tiltva;
      proba.hidden = true;
      szoveg.textContent = uzenet || a.ok ||
        (a.telepitendo ? '' : 'Kikapcsolva. Bekapcsolás után az app akkor is szól, ha be van zárva.');
    }
    szoveg.hidden = !szoveg.textContent;
  }

  function napSzoveg(n) {
    if (n === 7) return 'egy hete';
    if (n === 14) return 'két hete';
    return n + ' napja';
  }

  function megnyit() {
    osszesitesKirajzol();
    emlekeztetoKirajzol();
    $('p-mentes-uzenet').textContent = '';
    if (panel.showModal) panel.showModal(); else panel.setAttribute('open', '');
  }

  function bezar() {
    if (panel.close) panel.close(); else panel.removeAttribute('open');
  }

  /* ---------- Esemenyek ---------- */

  // Ora-valaszto 6 es 22 kozott.
  for (var h = 6; h <= 22; h++) {
    var opt = document.createElement('option');
    opt.value = String(h);
    opt.textContent = h + ':00';
    $('p-ora').appendChild(opt);
  }

  $('eredmeny-gomb').addEventListener('click', megnyit);
  $('panel-bezar').addEventListener('click', bezar);
  panel.addEventListener('click', function (e) {
    if (e.target === panel) bezar();   // kattintas a hatterre
  });

  function beallitasValtozott() {
    Tarolo.beallitastMent({
      emlekeztetoNap: Number($('p-napok').value),
      ora: Number($('p-ora').value)
    });
    var beall = Tarolo.beallitasok();
    if (!beall.ertesites) { emlekeztetoKirajzol(); return; }
    Emlekezteto.frissit(Tarolo.olvas().utolsoAktivitas)
      .then(function () { emlekeztetoKirajzol(); })
      .catch(function (h) { emlekeztetoKirajzol('Nem sikerült menteni a szerveren: ' + h.message); });
  }
  $('p-napok').addEventListener('change', beallitasValtozott);
  $('p-ora').addEventListener('change', beallitasValtozott);

  $('p-ertesites-gomb').addEventListener('click', function () {
    var gomb = this;
    gomb.disabled = true;
    $('p-ertesites-allapot').textContent = 'Egy pillanat…';
    var muvelet = Tarolo.beallitasok().ertesites
      ? Emlekezteto.kikapcsol().then(function () { return 'Kikapcsolva.'; })
      : Emlekezteto.bekapcsol(Tarolo.olvas().utolsoAktivitas).then(function () { return null; });
    muvelet
      .then(function (u) { emlekeztetoKirajzol(u); })
      .catch(function (h) { emlekeztetoKirajzol(h.message); })
      .then(function () { gomb.disabled = false; });
  });

  $('p-proba-gomb').addEventListener('click', function () {
    var gomb = this;
    gomb.disabled = true;
    Emlekezteto.proba()
      .then(function () { emlekeztetoKirajzol('Próba-értesítés elküldve, pár másodpercen belül meg kell jelennie.'); })
      .catch(function (h) { emlekeztetoKirajzol(h.message); })
      .then(function () { gomb.disabled = false; });
  });

  $('p-naptar-gomb').addEventListener('click', function () {
    var beall = Tarolo.beallitasok();
    Emlekezteto.naptarLetolt(beall.emlekeztetoNap, beall.ora);
  });

  // Mentes fajlba
  $('p-export-gomb').addEventListener('click', function () {
    var szoveg = Tarolo.exportSzoveg();
    var nev = 'keresztrejtveny-eredmenyek-' + new Date().toISOString().slice(0, 10) + '.json';
    if (window.ARTIFACT_MOD) { artifactMentes(nev, szoveg); return; }
    var fajl;
    try { fajl = new File([szoveg], nev, { type: 'application/json' }); } catch (e) { fajl = null; }

    // iPaden a megosztas-lap a legkenyelmesebb (Fajlokba mentes, AirDrop, e-mail).
    if (fajl && navigator.canShare && navigator.canShare({ files: [fajl] })) {
      navigator.share({ files: [fajl], title: 'Keresztrejtvény eredmények' })
        .then(function () { $('p-mentes-uzenet').textContent = 'Mentés kész.'; })
        .catch(function () { /* a felhasznalo megszakitotta */ });
      return;
    }
    var url = URL.createObjectURL(new Blob([szoveg], { type: 'application/json' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = nev;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    $('p-mentes-uzenet').textContent = 'Letöltve: ' + nev;
  });

  var MENTES_HIBAK = {
    declined: 'A mentést megszakítottad.',
    rate_limited: 'Már nyitva van egy mentési ablak. Próbáld újra egy kicsit később.',
    host_unavailable: 'Ebben az appban nem lehet fájlt menteni. Nyisd meg az oldalt böngészőben vagy számítógépen.'
  };

  function artifactMentes(nev, szoveg) {
    var uzenet = $('p-mentes-uzenet');
    var cl = window.claude;
    var igeret = cl && cl.use ? cl.use('downloads') : Promise.resolve(null);
    igeret.then(function (letoltes) {
      if (!letoltes) { uzenet.textContent = 'Itt nem érhető el a fájlmentés.'; return; }
      return letoltes.save({ filename: nev, data: szoveg }).then(function () {
        uzenet.textContent = 'Elmentve: ' + nev;
      });
    }).catch(function (h) {
      uzenet.textContent = MENTES_HIBAK[h && h.code] || 'A mentés nem sikerült.';
    });
  }

  $('p-import-gomb').addEventListener('click', function () { $('p-import-fajl').click(); });
  $('p-import-fajl').addEventListener('change', function () {
    var fajl = this.files && this.files[0];
    var input = this;
    if (!fajl) return;
    fajl.text().then(function (szoveg) {
      var uj = Tarolo.importSzoveg(szoveg);
      $('p-mentes-uzenet').textContent = uj
        ? uj + ' új eredményt töltöttünk vissza.'
        : 'Nem volt új eredmény a fájlban (a szóstatisztikát frissítettük).';
      osszesitesKirajzol();
      App.statisztikatKiir();
    }).catch(function (h) {
      $('p-mentes-uzenet').textContent = h.message;
    }).then(function () { input.value = ''; });
  });

  $('p-torles-gomb').addEventListener('click', function () {
    window.Megerosit('Biztosan törlöd az összes mentett eredményt és szóstatisztikát? Ezt nem lehet visszavonni, előtte érdemes fájlba menteni.',
      'Törlés').then(function (igen) {
      if (!igen) return;
      Tarolo.mindentTorol();
      osszesitesKirajzol();
      App.statisztikatKiir();
      $('p-mentes-uzenet').textContent = 'Az eredményeket töröltük.';
    });
  });

  /* ---------- Artifact-nezet ---------- */
  // Ott nem fut service worker (nincs push), a fajlmentes a platform
  // mento-funkciojan megy, a naptarfajlt pedig a Worker cimerol nyitjuk meg.
  if (window.ARTIFACT_MOD) {
    $('p-ertesites-gomb').hidden = true;
    $('p-proba-gomb').hidden = true;
    $('p-naptar-gomb').hidden = true;
    $('p-artifact-tipp').hidden = false;
    var link = $('p-naptar-link');
    link.hidden = false;
    var linkFrissit = function () {
      var b = Tarolo.beallitasok();
      var tz = 'Europe/Budapest';
      try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (e) { /* */ }
      link.href = Emlekezteto.WORKER_URL + '/naptar.ics?napok=' + b.emlekeztetoNap +
        '&ora=' + b.ora + '&tz=' + encodeURIComponent(tz);
    };
    linkFrissit();
    $('p-napok').addEventListener('change', linkFrissit);
    $('p-ora').addEventListener('change', linkFrissit);
  }
})();
