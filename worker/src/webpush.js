const encoder = new TextEncoder();
const curve = { name: "ECDH", namedCurve: "P-256" };
const es256 = { name: "ECDSA", hash: "SHA-256" };

export function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeKey(value, length) {
  if (typeof value !== "string" || value.length !== Math.ceil(length * 4 / 3)
      || !/^[\w-]+$/.test(value)) throw new Error("Hibás kulcsformátum");
  const bytes = Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
  if (base64url(bytes) !== value) throw new Error("Hibás kulcskódolás");
  return bytes;
}

function join(...parts) {
  const result = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

async function hkdf(input, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", input, "HKDF", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
}

export async function receiverKey(value) {
  const bytes = decodeKey(value, 65);
  if (bytes[0] !== 4) throw new Error("Hibás P-256 pont");
  return crypto.subtle.importKey("raw", bytes, curve, false, []);
}

export async function encryptPayload(keys, payload) {
  const plaintext = encoder.encode(payload);
  if (plaintext.length > 3993) throw new Error("Túl hosszú push üzenet");
  const receiver = await receiverKey(keys.p256dh);
  const sender = await crypto.subtle.generateKey(curve, false, ["deriveBits"]);
  const senderBytes = new Uint8Array(await crypto.subtle.exportKey("raw", sender.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: receiver }, sender.privateKey, 256);
  const info = join(encoder.encode("WebPush: info\0"), decodeKey(keys.p256dh, 65), senderBytes);
  const ikm = await hkdf(shared, decodeKey(keys.auth, 16), info, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(ikm, salt, encoder.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(plaintext, Uint8Array.of(2)));
  // RFC 8188: 16-byte salt, big-endian rs=4096, idlen=65, uncompressed key.
  return join(salt, Uint8Array.of(0, 0, 16, 0, 65), senderBytes, new Uint8Array(ciphertext));
}

// RFC 8292: a sub lehet mailto: vagy https: URL. E-mail-cím helyett az app
// webcímét használjuk, így nem kerül személyes adat a push-szolgáltatókhoz.
export function vapidSubject(value) {
  const v = String(value || "");
  return /^(mailto|https):/.test(v) ? v : "mailto:" + v;
}

export async function vapidAuthorization(endpoint, env, now = Date.now()) {
  const point = decodeKey(env.VAPID_PUBLIC_KEY, 65);
  const jwk = { kty: "EC", crv: "P-256", x: base64url(point.slice(1, 33)),
    y: base64url(point.slice(33)), d: env.VAPID_PRIVATE_KEY };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const encode = obj => base64url(encoder.encode(JSON.stringify(obj)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 43200, sub: vapidSubject(env.VAPID_SUBJECT) };
  const input = encode({ typ: "JWT", alg: "ES256" }) + "." + encode(claims);
  const signature = await crypto.subtle.sign(es256, key, encoder.encode(input));
  return "vapid t=" + input + "." + base64url(signature) + ", k=" + env.VAPID_PUBLIC_KEY;
}

export async function sendPush(subscription, env, body) {
  const payload = JSON.stringify({ title: "Angol keresztrejtvény", body, url: "./", tag: "emlekezteto" });
  const response = await fetch(subscription.endpoint, {
    method: "POST", redirect: "manual",
    headers: {
      Authorization: await vapidAuthorization(subscription.endpoint, env),
      "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
      TTL: "86400", Urgency: "normal"
    },
    body: await encryptPayload(subscription.keys, payload)
  });
  await response.body?.cancel();
  return response.status;
}
