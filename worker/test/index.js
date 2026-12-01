import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { generateKeys } from "../scripts/vapid-keys.mjs";
import worker, { reminderDue, inactiveDays, calendarText, reviewData, reviewCount, reminderBody } from "../src/index.js";
import { encryptPayload, vapidAuthorization } from "../src/webpush.js";

const { subtle } = crypto;
const ecdh = { name: "ECDH", namedCurve: "P-256" };
const browser = await subtle.generateKey(ecdh, true, ["deriveBits"]);
const publicBytes = Buffer.from(await subtle.exportKey("raw", browser.publicKey));
const secret = crypto.getRandomValues(new Uint8Array(16));
const keys = { p256dh: publicBytes.toString("base64url"), auth: Buffer.from(secret).toString("base64url") };
const endpoint = "https://web.push.apple.com/token/example";
const config = await generateKeys();
config.VAPID_SUBJECT = "dev@example.org";
const day = 86400000;
const hour = 3600000;
const now = Date.parse("2026-07-14T16:00:00Z");
const fixture = { id: crypto.randomUUID(), subscription: { endpoint, keys }, reminderDays: 3, lastActive: now - 4 * day };

async function decrypt(frame) {
  const bytes = Buffer.from(frame);
  assert.equal(bytes.readUInt32BE(16), 4096);
  assert.equal(bytes[20], 65);
  const sender = bytes.subarray(21, 86);
  const peer = await subtle.importKey("raw", sender, ecdh, false, []);
  const shared = await subtle.deriveBits({ name: "ECDH", public: peer }, browser.privateKey, 256);
  const mac = (key, msg) => createHmac("sha256", key).update(msg).digest();
  const ikm = mac(mac(secret, Buffer.from(shared)), Buffer.concat([
    Buffer.from("WebPush: info\0"), publicBytes, sender, Buffer.of(1)
  ]));
  const prk = mac(bytes.subarray(0, 16), ikm);
  const cek = mac(prk, "Content-Encoding: aes128gcm\0\x01").subarray(0, 16);
  const iv = mac(prk, "Content-Encoding: nonce\0\x01").subarray(0, 12);
  const key = await subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = Buffer.from(await subtle.decrypt({ name: "AES-GCM", iv }, key, bytes.subarray(86)));
  assert.equal(plain.at(-1), 2);
  return plain.subarray(0, -1).toString();
}

test("RFC 8291 böngészőoldali visszafejtés és friss só/kulcs", async () => {
  const message = "Keresztrejtvény 🔤";
  const first = await encryptPayload(keys, message);
  const second = await encryptPayload(keys, message);
  assert.equal(await decrypt(first), message);
  assert.notDeepEqual(first.slice(0, 16), second.slice(0, 16));
  assert.notDeepEqual(first.slice(21, 86), second.slice(21, 86));
});

test("Generált VAPID kulcsok és RFC 8292 aláírás", async () => {
  const auth = await vapidAuthorization(endpoint, config, now);
  const [, header, claims, sig, pub] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(auth);
  const parse = part => JSON.parse(Buffer.from(part, "base64url"));
  assert.deepEqual(parse(header), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(parse(claims), { aud: "https://web.push.apple.com", sub: "mailto:dev@example.org", exp: now / 1000 + 43200 });
  assert.equal(pub, config.VAPID_PUBLIC_KEY);
  assert.equal(Buffer.from(config.VAPID_PRIVATE_KEY, "base64url").length, 32);
  const verify = await subtle.importKey("raw", Buffer.from(pub, "base64url"),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.equal(Buffer.from(sig, "base64url").length, 64);
  assert.ok(await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verify,
    Buffer.from(sig, "base64url"), Buffer.from(header + "." + claims)));
});

test("Helyi óra, inaktivitás és ismétlési határ", () => {
  const record = { tz: "Europe/Budapest", hour: 18, lastActive: now - 3 * day, reminderDays: 3 };
  assert.ok(reminderDue(record, now));
  // 6 órás ráhagyás: a határ 3 nap − 6 óra.
  assert.ok(reminderDue({ ...record, lastActive: now - 3 * day + 6 * hour }, now));
  assert.ok(!reminderDue({ ...record, lastActive: now - 3 * day + 6 * hour + 1 }, now));
  assert.ok(!reminderDue({ ...record, tz: "UTC" }, now));
  const cutoff = now - 3 * day + 2 * hour;
  assert.ok(reminderDue({ ...record, lastNotified: cutoff }, now));
  assert.ok(!reminderDue({ ...record, lastNotified: cutoff + 1 }, now));
  assert.ok(reminderDue(record, Date.parse("2026-12-01T17:00:00Z")));
  assert.ok(!reminderDue(record, Date.parse("2026-12-01T16:00:00Z")));
});

test("Este 7-es játék után 1 napos emlékeztető másnap 18 órakor jön", () => {
  const played = Date.parse("2026-12-01T18:00:00Z");          // 19:00 Budapest
  const record = { tz: "Europe/Budapest", hour: 18, lastActive: played, reminderDays: 1 };
  const nextDay = Date.parse("2026-12-02T17:00:00Z");         // 18:00 Budapest
  assert.ok(reminderDue(record, nextDay));
  assert.equal(inactiveDays(record, nextDay), 1);
  assert.equal(inactiveDays({ ...record, reminderDays: 3 }, played + 5 * day), 5);
});

test("Naptárfájl: ismétlődés, időpont, hibás paraméter", () => {
  const p = q => new URLSearchParams(q);
  const at = Date.parse("2026-12-01T10:00:00Z");              // 11:00 Budapest
  const ics = calendarText(p("napok=3&ora=18&tz=Europe/Budapest"), at);
  assert.match(ics, /RRULE:FREQ=DAILY;INTERVAL=3\r\n/);
  assert.match(ics, /DTSTART:20261201T180000\r\n/);
  const later = calendarText(p("napok=3&ora=9&tz=Europe/Budapest"), at);
  assert.match(later, /DTSTART:20261202T090000\r\n/);
  assert.throws(() => calendarText(p("napok=0&ora=18"), at));
  assert.throws(() => calendarText(p("napok=3&ora=25"), at));
});

function setup() {
  const rows = new Map();
  const env = { ...config, SUBS: {
    get: async k => JSON.parse(rows.get(k) ?? "null"),
    put: async (k, v) => rows.set(k, v),
    delete: async k => rows.delete(k),
    async list({ prefix, cursor }) {
      const names = [...rows.keys()].sort().filter(k => k.startsWith(prefix) && (!cursor || k > cursor));
      return { keys: names.slice(0, 1).map(name => ({ name })), cursor: names[0], list_complete: names.length <= 1 };
    }
  } };
  const call = (path, data, options = {}) => worker.fetch(new Request("https://worker.example" + path, {
    method: data === undefined ? "GET" : "POST", body: JSON.stringify(data), ...options
  }), env);
  return { env, call, rows };
}

test("Bemeneti határok és push hostok", async () => {
  const { call } = setup();
  for (const change of [{ id: "rossz" }, { reminderDays: 0 }, { reminderDays: 31 },
    { reminderDays: 1.5 }, { hour: 24 }, { lastActive: -1 }, { subscription: { endpoint, keys: {} } }]) {
    assert.equal((await call("/subscribe", { ...fixture, ...change })).status, 400);
  }
  for (const bad of ["http://web.push.apple.com/t", "https://web.push.apple.com.evil.example/t",
    "https://evilpush.services.mozilla.com/t", "https://notify.windows.com/t"]) {
    assert.equal((await call("/subscribe", { ...fixture, subscription: { keys, endpoint: bad } })).status, 400);
  }
  for (const host of ["fcm.googleapis.com", "updates.push.services.mozilla.com", "a.push.services.mozilla.com", "a.notify.windows.com"]) {
    assert.equal((await call("/subscribe", { ...fixture, subscription: { keys, endpoint: "https://" + host + "/t" } })).status, 200);
  }
  assert.equal((await call("/ping", {}, { body: " ".repeat(4097) })).status, 413);
  assert.equal((await call("/ping", {}, { body: "{" })).status, 400);
});

test("CORS, preflight és útvonalak", async () => {
  const { call } = setup();
  for (const origin of ["https://menyuswin.github.io", "http://localhost:3000", "http://127.0.0.1:8000", "http://[::1]:8000"]) {
    const res = await call("/subscribe", undefined, { method: "OPTIONS", headers: { Origin: origin } });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), origin);
  }
  assert.equal((await call("/ping", {}, { headers: { Origin: "http://localhost.example" } })).status, 403);
  assert.deepEqual(await (await call("/vapid-public-key")).json(), { publicKey: config.VAPID_PUBLIC_KEY });
  assert.equal((await call("/unknown")).status, 404);
  assert.equal((await call("/ping")).status, 404);
});

test("Feliratkozás, ping, próbajelzés, időkorlát és leiratkozás", async t => {
  const { call, env } = setup();
  const { id } = fixture;
  const get = () => env.SUBS.get("sub:" + id);
  const sent = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, endpoint);
    assert.equal(opts.redirect, "manual");
    assert.equal(opts.headers.TTL, "86400");
    assert.equal(opts.headers.Urgency, "normal");
    assert.equal(opts.headers["Content-Encoding"], "aes128gcm");
    assert.deepEqual(JSON.parse(await decrypt(opts.body)), {
      title: "Angol keresztrejtvény", body: "Az értesítések működnek ✓", url: "./", tag: "emlekezteto"
    });
    return new Response(null, { status: 201 });
  });
  assert.equal((await call("/ping", { id, lastActive: now })).status, 404);
  assert.equal((await call("/subscribe", { ...fixture, tz: "unknown/zone" })).status, 200);
  assert.equal((await get()).tz, "Europe/Budapest");
  assert.equal((await get()).hour, 18);
  const before = Date.now();
  assert.equal((await call("/ping", { id, lastActive: Number.MAX_SAFE_INTEGER })).status, 200);
  const active = (await get()).lastActive;
  assert.ok(active >= before && active <= Date.now());
  assert.equal((await call("/test", { id })).status, 200);
  assert.equal((await call("/subscribe", fixture)).status, 200);
  assert.equal((await get()).lastActive, active);
  assert.equal((await call("/test", { id })).status, 429);
  assert.equal(sent.mock.callCount(), 1);
  assert.equal((await call("/unsubscribe", { id })).status, 200);
  assert.equal(await get(), null);
});

test("Cron lapozás, kézbesítés és 404/410 takarítás", async t => {
  const { env } = setup();
  const statuses = [404, 410, 201];
  t.mock.method(globalThis, "fetch", async (_url, opts) => {
    assert.equal(JSON.parse(await decrypt(opts.body)).body, "4 napja nem gyakoroltál. Egy gyors rejtvény? 🔤");
    return new Response(null, { status: statuses.shift() });
  });
  for (const index of [1, 2, 3]) {
    await env.SUBS.put("sub:" + index, JSON.stringify({ ...fixture, tz: "Europe/Budapest", hour: 18 }));
  }
  await worker.scheduled({ scheduledTime: now }, env);
  assert.equal(await env.SUBS.get("sub:1"), null);
  assert.equal(await env.SUBS.get("sub:2"), null);
  assert.equal((await env.SUBS.get("sub:3")).lastNotified, now);
  assert.equal(statuses.length, 0);
});

test("Ismétlési görbe: érvényesítés és üzenet", () => {
  const base = Date.parse("2026-12-01T18:00:00Z");
  assert.equal(reviewData([1, 2, "x"], base), null);
  assert.equal(reviewData(new Array(32).fill(0), base), null);
  assert.equal(reviewData([-1], base), null);
  const record = { tz: "Europe/Budapest", hour: 18, lastActive: base, reminderDays: 3,
    review: reviewData([2, 4, 4, 9, 12], base) };
  assert.equal(reviewCount(record, base + 3 * day + hour), 9);
  assert.equal(reviewCount(record, base + 40 * day), 12);          // a görbe vége után az utolsó érték
  assert.equal(reminderBody(record, base + 3 * day), "3 napja nem gyakoroltál. 9 szó vár ismétlésre. 🔤");
  assert.equal(reminderBody({ ...record, review: null }, base + 3 * day), "3 napja nem gyakoroltál. Egy gyors rejtvény? 🔤");
});
