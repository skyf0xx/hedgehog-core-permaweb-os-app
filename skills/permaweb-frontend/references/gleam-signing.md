# Gleam signing: what is checked

The claims in `SKILL.md`, "Signing in the browser", and how each one was
checked. "Source" is the Gleam wallet's own repository
(`gleam-arweave-ao-hyperbeam-wallet`, extension 2.5.1 plus two commits).
"Caller" is `tools/lib/gleam-sign.html`, the page every deploy signs in:
it calls `connect`, `getActiveAddress`, `signDataItem`, `batchSignDataItem`
and `sign` on a real wallet.

| Claim | Checked against |
|---|---|
| `signDataItem` resolves to the raw signed item as an `ArrayBuffer` | Source: `finishDappPayloads` returns `toArrayBuffer(...)`. Caller: wraps each result in `new Uint8Array(buf)` |
| `batchSignDataItem` resolves to an array of `ArrayBuffer`, in order, one approval | Source: `finishDappPayloads` maps `toArrayBuffer` over the payloads. Caller: one call for several items |
| Both need `SIGN_TRANSACTION`; `getActiveAddress` needs `ACCESS_ADDRESS` | Source: `METHOD_PERMISSIONS` |
| `data` is bytes or a UTF-8 string; tags are plain `{ name, value }` text; `target` is an address; `anchor` is 32 bytes; the batch is non-empty | Source: `readDataItem`, `readDataItems` |
| L1 transactions have no batch sign | Source: `PROVIDER_METHODS` lists `sign` and `dispatch` and no batch form for them. Caller: one `sign` per transaction, in a loop |
| `sign` answers with `id`, `owner`, `reward`, `tags`, `signature` | Caller: copies those fields with `setSignature`, and the CLI verifies the signature |
| A request over 2 MiB of data and tags is refused | Source: `REQUEST_BYTES_LIMIT` in `provider-params.ts`, enforced by `readBytes` and `requestBudget` |
| `window.arweaveWallet` can reach another wallet; `window.gleam` never does | Source: `installProvider` documents the router and that `window.gleam` never forwards |
| The bundler accepts a browser POST from an arweave.net origin | Observed: an `OPTIONS` preflight from a sandbox origin returned 204 with `access-control-allow-origin: *` and `access-control-allow-headers: *`. The CSP allows `https://*.arweave.net` (`tools/lib/astro.mjs`) |
| The bundler's request shape and its 200 or 409 answer | `tools/lib/publish.mjs`, which uploads every deploy's files the same way |

## Not verified

- No call above was run in a browser by the author of this file: a
  browser wallet cannot be driven without a person approving each
  request. The table rests on the wallet's source and on the deploy
  page, which has signed real requests.
- A signed item posted from a page (not from the CLI) to the bundler.
  Only the preflight is observed.
- The 2 MiB limit against a file-drop feature that accepts larger files.
  `gleam-uploader` accepts files up to 256 MB and sends their bundle
  through one `sign` call, which the source's limit would refuse. Which
  wallet release enforces the limit is unknown: test a file over 2 MiB
  in the wallet before promising it.
- Whether a Gleam extension injects its provider into a page served from
  `localhost` (`pnpm dev`).
- Data items signed by a hardware wallet: the source takes a separate
  path (`prepareDevicePayloads`) that was not read for this table.
- `window.gleam` arrives after page load in some browsers. The caller
  waits for the `gleamWalletLoaded` event; `connect()` in `wallet.js`
  does not, so a click made before the provider is injected reports "No
  wallet found".

Record a result that settles any of these in the same table.
