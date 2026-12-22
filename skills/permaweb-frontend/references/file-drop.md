# A file-drop feature

A `local` feature whose island takes files, signs each as an ANS-104 data
item with Gleam, and posts it to the free bundler. The template's `local`
kind is a text list: keep its page, store and test layout, and replace
the island with the pieces below. Signing facts and limits are in
`SKILL.md`, "Signing in the browser"; what is verified is in
`gleam-signing.md`.

## Pieces

- **`logic.js`** (pure, unit-tested): `FREE_LIMIT = 100_000` bytes,
  `isFree(file)`, a size cap per request below 2 MiB, the content type
  (`file.type`, else by extension, else `application/octet-stream`),
  `tagsFor(file)` (`Content-Type`, `File-Name`, `App-Name`, `Unix-Time`
  from the click, never from render), and `itemId(raw)`.
- **`send.js`**: sign, check, post. The island calls it and shows each
  row's state.
- **The island**: a drop zone that is also a button (`<input
  type="file" multiple>` behind a visible `<label>`), so keyboard and
  touch users can pick files. Rows list name, size, "free" or the fee,
  and a status. Render nothing from `File` objects until mounted
  (`useMounted()`).
- **The hero**: a drop zone beside the headline is the feature's
  `Hero.astro` (`SKILL.md`, "Features on the landing page"), with the
  island mounted there and the rest of the feature in `Index.astro`.

## Send

```js
import { connect } from "../../lib/wallet.js";

const BUNDLER = "https://up.arweave.net/~bundler@1.0/tx";
const b64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const toBytes = (x) => (x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : null);

// ANS-104 id: SHA-256 of the 512-byte RSA signature, after the 2-byte type.
export async function itemId(raw) {
  if ((raw[0] | (raw[1] << 8)) !== 1) throw new Error("unsupported signature type");
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", raw.slice(2, 514))));
}

const endsWith = (raw, data) => raw.length >= data.length && data.every((b, i) => raw[raw.length - data.length + i] === b);

// rows: [{ key, file, tags }]. patch(key, fields) writes a row's state.
export async function sendFiles({ rows, patch }) {
  const { wallet } = await connect();
  const datas = await Promise.all(rows.map(async (r) => new Uint8Array(await r.file.arrayBuffer())));
  const reqs = rows.map((r, i) => ({ data: datas[i], tags: r.tags }));
  rows.forEach((r) => patch(r.key, { status: "signing" }));
  const out = reqs.length === 1 ? [await wallet.signDataItem(reqs[0])] : await wallet.batchSignDataItem(reqs);
  const raws = out.map(toBytes);
  if (raws.length !== rows.length || raws.some((x) => !x)) throw new Error("Gleam returned an unexpected result");
  for (const [i, row] of rows.entries()) {
    if (!endsWith(raws[i], datas[i])) throw new Error("Gleam changed the file's data");
    const id = await itemId(raws[i]);
    patch(row.key, { status: "uploading", id });
    const res = await fetch(BUNDLER, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/ans104", "bundler-subject": "body" },
      body: raws[i],
    });
    patch(row.key, { status: res.ok || res.status === 409 ? "accepted" : "unconfirmed" });
  }
}
```

- A rejected request ("the user closed the approval") rejects the
  call: say "Nothing was charged", and return the rows to ready.
- A row that was signed and then fails to post is "unconfirmed" and is
  never signed again: show its link and let the user check it. Retry the
  POST with backoff on a network error or a 5xx; 200 and 409 are
  accepted.
- A file over `FREE_LIMIT` is not free on the bundler. Either refuse it
  with the reason, or pack the signed items into one ANS-104 bundle on
  L1 (one `gleam.sign`): that path adds arweave-js and a fee review, and
  is not covered by this example.
- Link to the file as `https://arweave.net/<id>`. A free item is served
  about 10 seconds later.

## Tests

Test the pure logic and `sendFiles` with a stub `globalThis.gleam` whose
`signDataItem` and `batchSignDataItem` return `ArrayBuffer`s, and a
stubbed `fetch`: one file, several files, a rejected signature, a
changed payload, a 409 and a 500.
