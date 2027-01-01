// A session key: an RSA key made in this browser, which signs a live match's
// moves without a wallet click each. The private key can't be exported, is
// never stored, and is gone when the page closes. The wallet approves it once
// with a Join message that names its address (live.js); the process then reads
// the session's moves as that player's.
const enc = new TextEncoder();
const subtle = globalThis.crypto.subtle;
const RSA = { name: "RSA-PSS", modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };

export const b64url = (u8) => btoa(Array.from(u8, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, at), (at += p.length);
  return out;
};
const sha = async (name, u8) => new Uint8Array(await subtle.digest(name, u8));

// Arweave's deep hash (SHA-384) of bytes or nested lists of bytes.
async function deepHash(x) {
  if (x instanceof Uint8Array) return sha("SHA-384", concat(await sha("SHA-384", enc.encode(`blob${x.length}`)), await sha("SHA-384", x)));
  let acc = await sha("SHA-384", enc.encode(`list${x.length}`));
  for (const item of x) acc = await sha("SHA-384", concat(acc, await deepHash(item)));
  return acc;
}

// ANS-104 tags: an Avro array of { name, value } byte strings.
function avro(tags) {
  const long = (n) => {
    const out = [];
    for (let z = n * 2; ; z = Math.floor(z / 128)) {
      if (z < 128) return out.push(z), new Uint8Array(out);
      out.push((z % 128) + 128);
    }
  };
  const str = (s) => {
    const b = enc.encode(s);
    return concat(long(b.length), b);
  };
  return concat(long(tags.length), ...tags.flatMap(([k, v]) => [str(k), str(v)]), long(0));
}
const le = (n, size) => Uint8Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) % 256);

export async function createSession() {
  const pair = await subtle.generateKey(RSA, false, ["sign", "verify"]);
  const owner = unb64((await subtle.exportKey("jwk", pair.publicKey)).n);
  const address = b64url(await sha("SHA-256", owner));
  return {
    address,
    // A signed ANS-104 data item, as bytes ready to post to a node.
    async sign(tags) {
      const list = Object.entries(tags).map(([k, v]) => [k, String(v)]);
      const raw = avro(list);
      const data = enc.encode("1");
      const none = new Uint8Array(0);
      const digest = await deepHash([enc.encode("dataitem"), enc.encode("1"), enc.encode("1"), owner, none, none, raw, data]);
      const signature = new Uint8Array(await subtle.sign({ name: "RSA-PSS", saltLength: 32 }, pair.privateKey, digest));
      return concat(le(1, 2), signature, owner, le(0, 1), le(0, 1), le(list.length, 8), le(raw.length, 8), raw, data);
    },
  };
}
