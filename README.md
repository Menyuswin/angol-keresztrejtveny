# Angol szókincs keresztrejtvény

Keresztrejtvény-gyakorló a saját mentett angol–magyar szószedetemből. A magyar
meghatározáshoz az **angol** szót kell beírni a rácsba. Minden indításnál új,
véletlenszerűen generált feladvány készül a **1274 szavas** szótárból, így
ugyanaz a szókészlet sokszor átgyakorolható.

Nincs build-lépés, nincs függőség: sima HTML + CSS + JavaScript.

## Indítás localhoston

```bash
./serve.sh          # http://localhost:8000
./serve.sh 9000     # másik porton
```

Vagy közvetlenül:

```bash
python3 -m http.server 8000
```

Ezután nyisd meg: <http://localhost:8000>

> A `file://` megnyitás is működik (nincs `fetch`, minden adat be van ágyazva),
> de a helyi kiszolgáló a javasolt út.

## Telepítés iPadre (PWA)

Az app Progressive Web App: iPadről telepíthető, utána teljes képernyőn,
internet nélkül is fut, saját ikonnal a kezdőképernyőn.

1. Nyisd meg az oldalt a **Safariban** (fontos: nem Chrome-ban — a
   „Kezdőképernyőhöz adás” PWA-telepítést csak a Safari támogatja iPadOS-on).
   Ehhez az oldalnak `http(s)://` címen kell elérhetőnek lennie (pl. a
   `./serve.sh`-sal elindított helyi kiszolgálóról, vagy egy közzétett
   webcímről) — `file://`-ról nem települ.
2. Koppints a megosztás ikonra (□↑), majd **„Kezdőképernyőhöz adás”**.
3. Az így létrejött ikon önálló appként nyílik meg (nincs Safari-sáv),
   és az első megnyitás után internet nélkül is használható — a rejtvények
   helyben, a beépített szószedetből generálódnak.

## Használat

| Művelet | Billentyű |
|---|---|
| Betű beírása | betűbillentyűk |
| Irányváltás (vízszintes ⇄ függőleges) | `Szóköz`, vagy kattintás az aktív cellára |
| Mozgás a rácson | `↑` `↓` `←` `→` |
| Törlés / visszalépés | `Backspace`, `Delete` |
| Következő meghatározás | `Enter` vagy `Tab` (`Shift` = vissza) |

Gombok: **Ellenőrzés** (a hibás betűket pirossal jelöli), **Betű felfedése**,
**Szó felfedése**, **Teljes megoldás**, **Törlés**, **Nyomtatás** (üres rácsot
nyomtat a meghatározásokkal, papíros kitöltéshez).

Négy nehézségi szint: Könnyű (12 szó), Közepes (18), Nehéz (26), Profi (34).

**Szavak** választó a fejlécben: *Mind*, *Csak a saját szavaim* (a mentett
fordításaid) vagy *Csak a gyakori szavak*. A választás megmarad, a félbehagyott
rejtvény pedig a saját forrásával folytatódik.

## Módok

- **Véletlen:** minden indításnál új, véletlen rejtvény (eddigi működés).
- **Gyakorló (ismétlés):** a korábban felfedett szavakat teszi a rejtvénybe,
  amikor esedékesek. Egy felfedett szó ismétlésre kerül. Ha egymás után
  segítség nélkül megfejted 1, 3, majd 7 nap elteltével, megtanultnak számít
  (Leitner-módszer). Egy újabb felfedés visszadobja az elejére. A rácsban
  „ismétlés” címke jelzi ezeket a szavakat.
- **Napi rejtvény:** a dátumból és a szintből generált rejtvény, mindenkinek
  ugyanaz (az alap szószedetből, az appban felvett szavak nélkül). Megoldás
  után az eredmény megosztható, iPaden a megosztás-lappal, máshol a
  vágólapon át.

Minden rejtvény végén megjelenik a szavak listája a magyar jelentéssel, és a
hangszóró gombra az eszköz kiejti az angol szót (a böngésző beépített
beszédhangjával, internet nélkül is).

## Eredmények és mentés

- **Félbehagyott rejtvény:** a rács minden beírás után elmentődik. Az app
  bezárása vagy újratöltése után ugyanott folytatódik, az óra is (háttérben
  nem jár).
- **Eredménynapló:** minden kész rejtvény bekerül a naplóba (szint, idő,
  segítségek száma). A „Teljes megoldás” „feladva” jelölést kap, és nem
  számít bele a megoldottakba.
- **Eredmények panel** (fejléc → *Eredmények*): összesítés, napi sorozat,
  szintenkénti legjobb és átlagos idő, a legutóbbi 20 rejtvény, valamint az
  *Ismételd át* lista, vagyis a legtöbbször felfedett szavak magyar
  jelentéssel.
- **Saját szó felvétele** (Eredmények panel): angol szó (3–14 betű) és magyar
  meghatározás. A felvett szavak a saját szavak közé kerülnek, csak az adott
  eszközön, és a biztonsági mentés részei.
- **Biztonsági mentés:** *Mentés fájlba* (iPaden a megosztás-lapra kerül:
  Fájlok, AirDrop, e-mail) és *Visszatöltés fájlból*. Ez összefésül, így
  duplikátum nem keletkezik. Az adatok csak az adott eszközön, a böngészőben
  vannak.

## Emlékeztető

Az *Eredmények* panelen beállítható, hány nap kihagyás után és hány órakor
szóljon az app.

- **Push-értesítés:** akkor is megjelenik, ha az app zárva van, és megírja,
  hány szó vár ismétlésre. iPaden csak a
  kezdőképernyőre telepített appból működik (iPadOS 16.4 vagy újabb). Az
  ellenőrzést és a küldést egy kis Cloudflare Worker végzi (`worker/`, lásd
  a [worker/README.md](worker/README.md) fájlt). Ez csak egy véletlen
  azonosítót, a push-címet, a beállításokat és az utolsó játék idejét tárolja.
- **Naptár-emlékeztető (.ics):** ismétlődő esemény riasztással a Naptár
  appba, szerver nélkül. Ez nem figyeli, hogy közben játszottál-e.
- **Üdvözlősáv:** ha legalább 2 napja nem nyitottad meg, az app jelzi
  induláskor.

## Felépítés

```
index.html         a felület váza
css/style.css      megjelenés (világos/sötét mód, nyomtatási nézet)
js/data.js         a saját szószedet: 1274 [ANGOL, magyar] pár
js/data-gyakori.js gyakran használt szavak kiegészítésként
js/crossword.js    a rácsgeneráló motor
js/app.js          a játéklogika és a felhasználói felület
js/tarolo.js       eredmények, félbehagyott rejtvény, beállítások (localStorage)
js/emlekezteto.js  push-feliratkozás és naptár-emlékeztető
js/panel.js        az Eredmények panel
serve.sh           helyi kiszolgáló
manifest.json      PWA-metaadatok (név, ikonok, színek)
sw.js              service worker: offline gyorsítótár, push fogadása
worker/            Cloudflare Worker: emlékeztető push-értesítések
icons/             app-ikonok (kezdőképernyő, PWA manifest)
```

### A rácsgenerálás

1. Bő jelöltlistát húz a szószedetből, és hossz szerint csökkenő sorrendbe rakja.
2. Az első (leghosszabb) szó a rács közepére kerül vízszintesen.
3. Minden további szót a már lerakott szavakkal alkotott **betűmetszésekbe**
   próbál illeszteni; a jelölt helyeket a metszések száma és a rács közepétől
   mért távolság alapján pontozza.
4. Egy elhelyezés csak akkor érvényes, ha a szó előtt és után üres a cella, és
   az újonnan beírt betűk merőleges szomszédai is üresek — így nem keletkezik
   véletlen, értelmetlen betűsor a rácsban.
5. A kész rácsot a ténylegesen használt területre vágja és megszámozza.

A generátor addig rak le szavakat, amíg el nem éri a szint célszámát, és több
próbálkozásból a legjobbat tartja meg. A négy szint mindegyike a tesztekben
100%-ban kitöltött, érvényes rácsot adott.

## A szószedet

A `js/data.js` a mentett fordításokat tartalmazó táblázatból készült. A
feldolgozás:

- oszloponként eldönti, melyik oldal az angol és melyik a magyar (a rendszer
  angol szótárával, a magyar ékezetes karakterekkel korrigálva) — a forrásban
  ugyanis mindkét irány előfordul;
- csak az egyszavas, tisztán betűkből álló, 3–14 karakteres angol megfejtéseket
  tartja meg, amelyek valódi szótári alakok (így a forrás elgépelései kiesnek);
- a duplikátumokat kiszűri.

Az 1891 eredeti sorból így 1274 keresztrejtvénybe illő szó maradt. A kihagyottak
többsége egész mondat vagy többszavas kifejezés, amely rácsba nem fér bele.

### Gyakran használt szavak (`js/data-gyakori.js`)

A saját szószedetet 734 gyakran használt, középhaladó–haladó szintű szó egészíti
ki. Forrásuk egy filmfelirat-alapú angol gyakorisági lista
([hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords)),
amelynek kb. az 1500–9000. helye közötti sávjából kézzel válogattunk. Ez ugyanaz
a sáv, ahová a saját szavak mediánja esik. Kimaradtak a nevek, a trágár szavak,
a felirat-hangeffektek, a ragozott alakok és az alapszavak. A magyar
meghatározások úgy készültek, hogy ne árulják el a megfejtést, ezért például a
*galaxis* → GALAXY típusú szavak kimaradtak.

## Licenc

MIT — lásd a [LICENSE](LICENSE) fájlt.
