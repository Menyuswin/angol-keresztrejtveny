# Angol keresztrejtvény – Web Push emlékeztető

**Élő cím:** <https://keresztrejtveny-emlekezteto.nyugatioldalon.workers.dev> (a kliens `js/emlekezteto.js` fájlja erre hivatkozik). A KV-névtér, a nyilvános kulcs és a `VAPID_PRIVATE_KEY` titok már be van állítva, kódváltozás után elég egy `npx wrangler deploy` a `worker/` mappából.

A Worker a `SUBS` KV-névtérben tárolja a feliratkozásokat. Óránként ellenőrzi a játékos helyi idejét és utolsó aktivitását. A titkosítást és a VAPID-aláírást a WebCrypto végzi, a Workerhez és a tesztekhez nincs telepítendő programkönyvtár. [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291.html) · [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292.html)

## Teszt és telepítés

1. A projekt gyökeréből futtasd a teszteket Node.js 24.2 vagy újabb verzióval, majd lépj a Worker könyvtárába.

   ```sh
   node --test worker/test
   cd worker
   ```

2. Jelentkezz be a Wrangler CLI-vel, és hozz létre egy KV-névteret. A kapott azonosítóval töltsd ki a `wrangler.toml` fájlban a `SUBS` binding `id` mezőjét.

   ```sh
   npx wrangler@4 login
   npx wrangler@4 kv namespace create SUBS
   ```

3. Generálj egyszer VAPID-kulcspárt egy saját terminálban.

   ```sh
   node scripts/vapid-keys.mjs
   ```

   A parancs mindkét kulcsot kiírja. A `VAPID_PUBLIC_KEY` értéke a tömörítetlen, 65 bájtos P-256 pont, a `VAPID_PRIVATE_KEY` a 32 bájtos privát skalár (JWK `d`). Mindkettő kitöltés nélküli base64url. Őrizd meg a kulcspárt, mert az új nyilvános kulcsra váltás a kliensek újrafeliratkozását igényli.

4. Másold a nyilvános kulcsot a `wrangler.toml` fájl `[vars]` szakaszába. A `VAPID_SUBJECT` mezőbe az app webcímét (`https://…`) vagy egy kapcsolattartói e-mail-címet írj. A `mailto:`/`https:` előtaggal kezdődő érték változatlanul megy, a puszta e-mail-cím elé a Worker `mailto:` előtagot tesz. Élesben az app webcíme szerepel, így nem kerül e-mail-cím a push-szolgáltatókhoz. A privát kulcsot az alábbi parancs bekérésekor add meg. Ha a Wrangler az első alkalommal felajánlja a Worker létrehozását, fogadd el, majd telepítsd a kódot és az óránkénti triggert.

   ```sh
   npx wrangler@4 secret put VAPID_PRIVATE_KEY
   npx wrangler@4 deploy
   ```

5. Ellenőrizd a telepített Worker címén a `GET /vapid-public-key` választ. A `publicKey` mezőnek a generált nyilvános kulcsot kell tartalmaznia.

## A PWA csatlakoztatása

iPadOS 16.4-től a kezdőképernyőre telepített webapp egy felhasználói műveletre, például gombnyomásra kérhet értesítési engedélyt. A kliens a Worker nyilvános kulcsát bájtsorozattá alakítva adja át a `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` hívásnak. A PWA service workerében a `push` eseménynél az `event.waitUntil()` híváson belül kell megjeleníteni a kapott címet és szöveget a `showNotification()` metódussal. Koppintáskor a payload relatív `./` címét a PWA regisztrációs hatóköréhez viszonyítva nyisd meg. [WebKit – Web Push iOS-en és iPadOS-en](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

A kliens telepítésenként egyszer hozzon létre azonosítót a `crypto.randomUUID()` hívással, és őrizze meg. Az azonosító birtokában a feliratkozás módosítható és törölhető. A POST-kéréseket JSON-ként küldd, legfeljebb 4096 bájt méretben. Az engedélyezett böngészős originek a `https://menyuswin.github.io`, valamint HTTP-n a `localhost`, `127.0.0.1` és `[::1]`, tetszőleges porttal.

| Végpont | Kérés és eredmény |
| --- | --- |
| `GET /vapid-public-key` | `{ "publicKey": "…" }` |
| `POST /subscribe` | `{ id, subscription, reminderDays, hour, tz, lastActive }`. A `subscription` a `PushSubscription.toJSON()` eredménye. A napok száma 1–30, az óra 0–23 (alapérték 18). Hiányzó vagy hibás időzónánál a Worker a `Europe/Budapest` zónát használja. |
| `POST /ping` | `{ id, lastActive }`, játék után. Az időpont ezredmásodperces Unix-idő. A későn érkező ping megőrzi az újabb aktivitást, a jövőbeli értéket a Worker a kérés idejére korlátozza. Ismeretlen azonosítónál 404. |
| `POST /test` | `{ id }`. Öt percenként egy küldési kísérlet. Korai ismétlésnél 429, megszűnt feliratkozásnál 410. |
| `POST /unsubscribe` | `{ id }`. Ismételhető törlés. |
| `GET /naptar.ics?napok=N&ora=H&tz=…` | Ismétlődő naptáresemény riasztással (N naponta H órakor, lebegő helyi idővel). Az iPad-app ezt nyitja meg, mert a telepített appból a fájlletöltés nem megbízható. |

A sikeres POST válasza `{ "ok": true }`, a hibáké `{ "error": "…" }`. A próbaértesítéssel ellenőrizhető a teljes út a kezdőképernyőn futó alkalmazásig.

## Ütemezés és korlátok

A cron UTC-ben minden egész órakor fut. A kiválasztott helyi órában akkor küld, ha az utolsó játék óta eltelt a beállított számú 24 órás nap, 6 óra ráhagyással: aki 1 napos emlékeztetőt kért és este 7-kor játszott, másnap 18 órakor kap jelzést, nem csak két nap múlva. Ismétléshez az előző sikeres küldés óta ugyanennyi időnek kell eltelnie két óra engedménnyel. A nyári időszámításra váltáskor egy kimaradó helyi órához aznap nem tartozik futás. A szolgáltató 404-es vagy 410-es válasza törli a feliratkozást. A sikeres küldés a szolgáltató általi átvételt jelzi.

A KV módosításai késéssel válhatnak láthatóvá, és egy kulcsra másodpercenként egy írás engedélyezett. Egyidejű kéréseknél a frissítések felülírhatják egymást, így az ötperces korlát és az egyszeri kézbesítés közelítő garancia. A cron minden órában végigolvassa a feliratkozásokat, ezért a feldolgozható mennyiséget a Workers-csomag futási és műveleti kvótái korlátozzák. [Cloudflare KV – konzisztencia és írási korlátok](https://developers.cloudflare.com/kv/reference/faq/)
