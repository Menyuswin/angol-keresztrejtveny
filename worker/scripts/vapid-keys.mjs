import { webcrypto } from "node:crypto";

export async function generateKeys() {
  const { subtle } = webcrypto;
  const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = await subtle.exportKey("raw", pair.publicKey);
  const { d } = await subtle.exportKey("jwk", pair.privateKey);
  return { VAPID_PUBLIC_KEY: Buffer.from(raw).toString("base64url"), VAPID_PRIVATE_KEY: d };
}

if (import.meta.main) {
  for (const [name, value] of Object.entries(await generateKeys())) console.log(name + "=" + value);
}
