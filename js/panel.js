/* Az Eredmenyek panel: osszesites, naplo, atismetlendo szavak, emlekezteto
 * beallitasa es biztonsagi mentes. */
(function () {
  'use strict';

  var Tarolo = window.Tarolo;
  var Emlekezteto = window.Emlekezteto;
  var App = window.App;

  var $ = function (id) { return document.getElementById(id); };
  var panel = $('panel');

  var MAGYAR = {};
  window.SZOSZEDET.forEach(function (p) { if (!MAGYAR[p[0]]) MAGYAR[p[0]] = p[1]; });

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
    var nehez = Tarolo.nehezSzavak(12);
    nehez.forEach(function (sz) {
      var li = document.createElement('li');
      var angol = document.createElement('strong');
      angol.textContent = sz.szo.toLowerCase();
      var magyar = document.createElement('span');
      magyar.textContent = MAGYAR[sz.szo] || '';
      var db = document.createElement('span');
      db.className = 'nehez-db';
      db.textContent = sz.felfedve + '× felfedve';
      li.appendChild(angol);
      li.appendChild(magyar);
      li.appendChild(db);
      lista.appendChild(li);
    });
    $('p-nehez-ures').hidden = nehez.length > 0;
  }

  function emlekeztetoKirajzol(uzenet) {
    var beall = Tarolo.beallitasok();
    $('p-napok').value = String(beall.emlekeztetoNap);
    $('p-ora').value = String(beall.ora);

    var a = Emlekezteto.allapot();
    var gomb = $('p-ertesites-gomb');
    var proba = $('p-proba-gomb');
    var szoveg = $('p-ertesites-allapot');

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
        'Kikapcsolva. Bekapcsolás után az app akkor is szól, ha be van zárva.';
    }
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
    if (!window.confirm('Biztosan törlöd az összes mentett eredményt és szóstatisztikát? Ezt nem lehet visszavonni. (Előtte érdemes fájlba menteni.)')) return;
    Tarolo.mindentTorol();
    osszesitesKirajzol();
    App.statisztikatKiir();
    $('p-mentes-uzenet').textContent = 'Az eredményeket töröltük.';
  });
})();
