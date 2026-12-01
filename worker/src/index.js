import { decodeKey, receiverKey, sendPush } from "./webpush.js";

const DAY = 86400000;
const HOUR = 3600000;
const DEFAULT_ZONE = "Europe/Budapest";
const ICS_PATH = "/naptar.ics";
const APP_URL = "https://menyuswin.github.io/angol-keresztrejtveny/";
const routes = new Set(["/subscribe", "/ping", "/unsubscribe", "/test"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function allowedOrigin(origin) {
  if (origin === "https://menyuswin.github.io") return true;
  try {
    const url = new URL(origin);
    return url.origin === origin && url.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch { return false; }
}

function validEndpoint(endpoint) {
  if (typeof endpoint !== "string") return false;
  try {
    const url = new URL(endpoint);
    const host = url.hostname;
    return url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash
      && (host === "web.push.apple.com" || host === "fcm.googleapis.com"
        || host.endsWith(".push.services.mozilla.com") || host.endsWith(".notify.windows.com"));
  } catch { return false; }
}

function timestamp(value, now) {
  if (!Number.isSafeInteger(value) || value < 0) throw new HttpError(400, "Hibás lastActive");
  return Math.min(now, value);
}

/* Ismétlési görbe a klienstől: hány szó lesz esedékes a `base` utáni
 * 0..30. napon (halmozva). Hiányzó vagy hibás érték: nincs ismétlési adat. */
export function reviewData(counts, base) {
  if (!Array.isArray(counts) || counts.length < 1 || counts.length > 31) return null;
  if (!counts.every(n => Number.isInteger(n) && n >= 0 && n <= 100000)) return null;
  return { base, counts };
}

export function reviewCount(record, now) {
  const r = record.review;
  if (!r || !Array.isArray(r.counts) || !r.counts.length) return 0;
  const i = Math.max(0, Math.min(r.counts.length - 1, Math.floor((now - r.base) / DAY)));
  return r.counts[i];
}

export function reminderBody(record, now) {
  const days = inactiveDays(record, now);
  const review = reviewCount(record, now);
  return days + " napja nem gyakoroltál. " +
    (review > 0 ? review + " szó vár ismétlésre. 🔤" : "Egy gyors rejtvény? 🔤");
}

function hourFormat(tz) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" });
}

async function subscriptionData(data, now) {
  const { subscription, reminderDays, hour = 18 } = data;
  if (!validEndpoint(subscription?.endpoint)) throw new HttpError(400, "Hibás push endpoint");
  if (!Number.isInteger(reminderDays) || reminderDays < 1 || reminderDays > 30)
    throw new HttpError(400, "Hibás reminderDays");
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new HttpError(400, "Hibás hour");
  const { p256dh, auth } = subscription.keys ?? {};
  try {
    decodeKey(auth, 16);
    await receiverKey(p256dh);
  } catch { throw new HttpError(400, "Hibás feliratkozási kulcsok"); }
  let tz = DEFAULT_ZONE;
  if (typeof data.tz === "string" && !/^[+-]/.test(data.tz)) {
    try { tz = hourFormat(data.tz).resolvedOptions().timeZone; } catch { /* use Budapest */ }
  }
  const lastActive = timestamp(data.lastActive, now);
  return { id: data.id.toLowerCase(), subscription: { endpoint: subscription.endpoint, keys: { p256dh, auth } },
    reminderDays, hour, tz, lastActive, review: reviewData(data.reviewCounts, lastActive) };
}

// Az inaktivitási határ 6 órával rövidebb a teljes napoknál, hogy a napi egy
// küldési órához igazodjon: aki 1 napos emlékeztetőt kért és este 7-kor játszott,
// másnap 18 órakor kapjon jelzést, ne csak két nap múlva.
const SLACK = 6 * HOUR;

export function inactiveDays(record, now) {
  return Math.max(record.reminderDays, Math.round((now - record.lastActive) / DAY));
}

export function reminderDue(record, now) {
  const interval = record.reminderDays * DAY;
  return now - record.lastActive >= interval - SLACK
    && (record.lastNotified == null || now - record.lastNotified >= interval - 2 * HOUR)
    && Number(hourFormat(record.tz).format(now)) === record.hour;
}

async function readJson(request) {
  const limit = 4096;
  if (Number(request.headers.get("Content-Length")) > limit) throw new HttpError(413, "Túl nagy kérés");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Üres kérés");
  const buffer = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > limit) {
        await reader.cancel();
        throw new HttpError(413, "Túl nagy kérés");
      }
      buffer.set(value, length);
      length += value.length;
    }
  } finally { reader.releaseLock(); }
  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length)));
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch { /* report invalid JSON below */ }
  throw new HttpError(400, "JSON objektum szükséges");
}

async function deliver(record, env, key, body) {
  let status;
  try { status = await sendPush(record.subscription, env, body); }
  catch {
    console.error("A push kérés előkészítése vagy elküldése sikertelen");
    throw new HttpError(502, "Push küldési hiba");
  }
  if (status === 404 || status === 410) {
    await env.SUBS.delete(key);
    return false;
  }
  if (status < 200 || status >= 300) {
    console.error("Push szolgáltatói hiba", status);
    throw new HttpError(502, "A push szolgáltató elutasította az üzenetet");
  }
  return true;
}

function pad(n) { return String(n).padStart(2, "0"); }

/* Ismétlődő naptáresemény riasztással (a kliens iOS-en ezt nyitja meg). */
export function calendarText(params, now = Date.now()) {
  const days = Number(params.get("napok"));
  const hour = Number(params.get("ora"));
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new HttpError(400, "Hibás napok");
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new HttpError(400, "Hibás ora");
  let tz = DEFAULT_ZONE;
  try { tz = hourFormat(params.get("tz") || DEFAULT_ZONE).resolvedOptions().timeZone; } catch { /* Budapest */ }
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric",
    month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map(p => [p.type, p.value]));
  // Lebegő (időzóna nélküli) helyi idő: a készülék saját órája szerint szól.
  const start = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + (+parts.hour >= hour ? 1 : 0), hour));
  const local = d => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + "00";
  const stamp = new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//angol-keresztrejtveny//HU", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:keresztrejtveny-" + days + "-" + hour + "@angol-keresztrejtveny",
    "DTSTAMP:" + stamp,
    "DTSTART:" + local(start),
    "DTEND:" + local(new Date(start.getTime() + 15 * 60000)),
    "RRULE:FREQ=DAILY;INTERVAL=" + days,
    "SUMMARY:Angol keresztrejtvény 🔤",
    "DESCRIPTION:Egy gyors rejtvény az angol szókincshez: " + APP_URL,
    "URL:" + APP_URL,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Angol keresztrejtvény", "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", ""
  ].join("\r\n");
}

function calendar(url, headers) {
  return new Response(calendarText(url.searchParams), { headers: { ...headers,
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'inline; filename="keresztrejtveny-emlekezteto.ics"' } });
}

async function handle(request, env) {
  const headers = { Vary: "Origin", "Cache-Control": "no-store" };
  const json = (body, status = 200) => Response.json(body, { status, headers });
  try {
    const origin = request.headers.get("Origin");
    if (origin !== null) {
      if (!allowedOrigin(origin)) throw new HttpError(403, "Tiltott origin");
      headers["Access-Control-Allow-Origin"] = origin;
    }
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === ICS_PATH && request.method === "GET") return calendar(url, headers);
    const method = path === "/vapid-public-key" ? "GET" : routes.has(path) ? "POST" : null;
    if (method && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...headers,
        "Access-Control-Allow-Methods": method + ", OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
    }
    if (method !== request.method) throw new HttpError(404, "Ismeretlen végpont");
    if (method === "GET") return json({ publicKey: env.VAPID_PUBLIC_KEY });
    const data = await readJson(request);
    if (typeof data.id !== "string" || data.id.length !== 36 || !uuid.test(data.id))
      throw new HttpError(400, "Hibás UUID");
    const key = "sub:" + data.id.toLowerCase();
    const kv = env.SUBS;
    const now = Date.now();
    if (path === "/unsubscribe") {
      await kv.delete(key);
    } else if (path === "/subscribe") {
      const next = await subscriptionData(data, now);
      const old = await kv.get(key, "json");
      if ((old?.lastActive ?? 0) > next.lastActive) {
        next.lastActive = old.lastActive;
        next.review = old.review ?? next.review;
      }
      next.lastNotified = old?.lastNotified ?? null;
      next.lastTest = old?.lastTest ?? null;
      await kv.put(key, JSON.stringify(next));
    } else {
      const record = await kv.get(key, "json");
      if (!record) throw new HttpError(404, "Ismeretlen feliratkozás");
      if (path === "/ping") {
        const active = timestamp(data.lastActive, now);
        if (active >= record.lastActive) {
          const review = reviewData(data.reviewCounts, active);
          const changed = active > record.lastActive ||
            JSON.stringify(review?.counts) !== JSON.stringify(record.review?.counts);
          record.lastActive = active;
          if (review) record.review = review;
          if (changed) await kv.put(key, JSON.stringify(record));
        }
      } else {
        if (record.lastTest != null && now - record.lastTest < 300000)
          throw new HttpError(429, "Próba ötpercenként egyszer küldhető");
        record.lastTest = now;
        await kv.put(key, JSON.stringify(record));
        if (!await deliver(record, env, key, "Az értesítések működnek ✓"))
          throw new HttpError(410, "Megszűnt feliratkozás");
      }
    }
    return json({ ok: true });
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error("Worker API hiba", error.name);
    return json({ error: "Belső kiszolgálóhiba" }, 500);
  }
}

export async function runScheduled(env, now) {
  let cursor;
  do {
    const page = await env.SUBS.list({ prefix: "sub:", cursor });
    for (const { name } of page.keys) {
      try {
        const record = await env.SUBS.get(name, "json");
        if (!record || !reminderDue(record, now)) continue;
        if (await deliver(record, env, name, reminderBody(record, now))) {
          record.lastNotified = now;
          await env.SUBS.put(name, JSON.stringify(record));
        }
      } catch (error) { console.error("Ütemezett értesítő hibája", error.message); }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

export default {
  fetch: handle,
  async scheduled(controller, env) {
    await runScheduled(env, controller.scheduledTime);
  }
};
