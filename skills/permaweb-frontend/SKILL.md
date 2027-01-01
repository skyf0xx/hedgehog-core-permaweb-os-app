---
name: permaweb-frontend
description: Use on the permaweb-os-app core when writing or reviewing the Astro site (`src/`, `public/`, `astro.config.mjs`): pages, React islands, reads and writes against the process, the write lifecycle, hydration, size budgets, games, media and accessibility. Read before any `ui` layer, and before `shell` on a frontend or full app.
---

# Permaweb front end

The site is static files in an Arweave manifest, served by arweave.net.
There is no server: every page is prerendered HTML, and interactive
parts are React islands. The tools in `tools/lib/astro.mjs` (the
`permaweb()` integration) and `check ui` / `check ship` enforce the
hosting rules below; know them so the checks never surprise you.

## Hosting rules (enforced at build)

- **Flat pages.** `src/pages/<name>.astro` builds `<name>.html`, served at
  `/<name>`. A nested page (`about/index.astro`) serves an empty response
  on arweave.net; the build fails on one.
- **No client-side routing.** Prerender one HTML file per route. Unknown
  paths get `404.html`.
- **Relative URLs only.** The site lives under `/<manifestId>/` or a
  sandbox host. Link as `href="entries"`, never `/entries`; assets come
  from `import` or `public/` as `./file`. The build fails on an absolute
  `/_astro/` path and rewrites Vite's preload, worker and image URLs.
- **The head script stays first** in `<head>` (`Base.astro`; only `<meta
  charset>` and the CSP precede it). It moves the page to its own sandbox
  origin (`<base32(id)>.arweave.net`), so localStorage and wallet
  permissions aren't shared with every other app on `arweave.net`.
- **CSP** is added by the build with hashes for each inline script:
  `script-src 'self'` plus WebAssembly, `connect-src` limited to
  arweave.net and the page's own `data:` and `blob:` URLs. No CDN,
  analytics, font service or third-party script at runtime: bundle
  everything.
- **No HTTP caching** on arweave.net, and each request takes about a
  second. `public/sw.js` serves the site from the cache with no request
  to arweave.net, offline too. It registers on every host the
  app is served from: the version link, the stable link, the share link
  (`<offset><unit>.arweave.net`) and a linked name. Each build fills its
  own cache at install (`site-<build>`). On the links that move with each
  deploy, the browser's background `sw.js` check finds the new build, so
  one visit after a redeploy shows the previous deploy and the next shows
  the new one, never a mix of the two.
- **Few requests in a row on a first visit.** Stylesheets under Astro's
  4 KB limit are inlined, and the build adds a `rel="preload"` for each
  woff2 a page's CSS uses, so the font loads alongside the page instead
  of after its CSS. Don't add a request that only starts after another
  one finishes (a CSS `@import`, a script that loads a script).

## llms.txt

The build writes `dist/llms.txt`, published with the site, so a user can
tell an agent "read `<share link>/llms.txt` and follow it". It is the
app's name and description, then the project's own `llms.md` verbatim
when there is one, then for a process its reads and writes. Without
`llms.md`, a frontend app's lists its pages with their titles and
descriptions.

- Write `llms.md` whenever the site's content is something an agent would
  act on: instructions, prompts, docs, an API. Put the content itself in
  Markdown, not a description of the page.
- Keep it in sync: a `ui` layer that changes that content updates
  `llms.md` in the same commit.
- Keep it under 100 KB: above that `llms.txt` publishes on L1 (about
  0.003 AR), and `check ship` warns.

## The credit

`src/components/Credit.astro` renders a small pill, the five-bar mark
(inline SVG) and "Built and published with Gleam Build Factory", linking
to Gleam Build Factory (`https://393345891870k.arweave.net/`), in the
bottom-right corner of the landing page's last section (centred on
narrow screens). `app.json`'s `credit` sets it: `true` (the default), a
string that replaces the text, or `false` to remove it. `node
tools/pw.mjs credit on|off|"<text>"` writes it. When the user asks to
change or remove it, do so at once.

Restyle it to suit the page (colours, border, its place within the last
section's bottom corner), keeping it:

- small and static: it never floats, sticks or animates in;
- clear of all other content at 390 px and 1280 px wide;
- at a contrast of at least 4.5:1 against its background;
- free of scripts and of requests to another origin: text and inline
  SVG only, with the link to Gleam Build Factory.

`check ship` fails when `"credit": false` and the credit still renders,
or when it holds an image, script or embed.

## Size

An app can be as large as it needs to be. Size costs upload fees and
waiting time; nothing fails a check for it.

- First-load JS per page, brotli: `check` warns above 100 KB. The
  template is about 75 KB. Aim lower for pages people read; for a game,
  show the page first and load the rest on Play.
- Each stored file of 100 KB or less (after compression) publishes free;
  larger ones cost about 0.01 AR per MB, at least 0.003 AR. `check`
  warns per file, and `deploy --plan` prints the exact fee: show the user
  that total before a large deploy.
- The service worker caches files of 1 MB or less at install and larger
  ones on first use, so a large file works offline once it has loaded.
- Load late with `import()`: arweave-js on the first write (the template
  does), a game engine on Play, Markdown and DOMPurify only where used.
- Preact (`"react": "npm:@preact/compat"`) when size matters more.

## Reading the process (full apps)

```jsx
// page.astro: the HTML carries real content as of the build
const data = await snapshot("EntriesList");
<Entries client:load snapshot={data} builtAt={builtAt} />

// the island
const r = useProcess("EntriesList", {}, { snapshot, parse: parseList });
// r.data, r.tier ("snapshot" | "confirmed" | "optimistic"), r.pending,
// r.status, r.at, r.refetch
```

- **Three tiers of truth, shown distinctly.** Confirmed rows are normal;
  rows from pending messages are labelled "pending" (italic or a word,
  never colour or opacity alone). Counts say which tier they come from.
  `freshness(r)` writes the "Confirmed · as of 04:20 UTC · 1 pending" line.
- **Validate at the edge.** Process state is user-written: parse it with
  Valibot (`src/lib/schema.js`) in `parse`, so the cache holds only valid
  data. Render it as text only: no `dangerouslySetInnerHTML`; allow only
  `https:` and `ar://` URLs, with `rel="noopener noreferrer"`.
- **One read per screen**, the one the page needs, paged. Prefetch the
  next screen's read on hover or focus.
- Polling is set in `src/lib/query.js` (`POLL`): confirmed 60 s, pending
  10 s while something is in flight. Don't poll faster: state changes at
  most once a block.

## Writing (full apps)

```jsx
const w = useWrite("EntriesAdd", { validate: (tags) => validate(tags, limits) });
w.check({ Text, Nonce });       // runs validate, the tag-size check, the fee and balance
<Review write={w} />            // every tag, the fee, the balance; Sign and send / Cancel
<StatusLine text={w.message} />
```

`useWrite` runs the whole lifecycle: checking → review → waiting for the
wallet → sent (pending) → in block (k of N confirmations) → confirmed,
plus refused, unaffordable, rejected by the process and dropped. Each
failure says whether AR was spent. Rules it relies on you keeping:

- **Validate before the user pays**, with the same rules as the Lua
  handler, from `Reads.Config` limits. The feature's UI test checks the JS
  and Lua rules agree; keep it.
- **Status goes inline** next to the action and above the data, in
  `aria-live="polite"` lines. No toasts.
- **Honest times**: "usually about 20 minutes, sometimes 45". Never "a few
  seconds".
- **One click, one message**: the button is disabled from click until the
  wallet returns. A `Nonce` makes "send again" after a drop safe.
- Browsing needs no wallet; connect only on a write. The template signs
  with Gleam (`window.gleam`) only, through `src/lib/wallet.js`; on the
  devnode, the dev panel's identity signs. With no Gleam, the status line
  links to it (`gleamwallet.app/download`, or `open.gleamwallet.app/browse`
  on a phone, which opens the page in the Gleam app). Never read
  `window.arweaveWallet`: with another wallet installed it forwards to that
  wallet, not the one the user chose. Add an install path for another
  wallet only when the user asks for it.

## Signing in the browser

Every wallet call goes through `connect()` in `src/lib/wallet.js`, which
returns `{ wallet, address }`. It is copied into every app with a front
end.

- **Frontend-only apps have no devnode and no dev identity.** `pnpm dev`
  serves the site alone, so every signing call goes to the real Gleam in
  the browser. Unit-test a signing feature with a stub `globalThis.gleam`
  that returns the shapes below; the feature's UI test owns that stub.
  Whether a Gleam extension injects into a `localhost` page is unverified:
  the first real signing run may need the deployed link.
- **Connect with** `gleam.connect(["ACCESS_ADDRESS", "SIGN_TRANSACTION"],
  { name })`, on a user click. Signing data items, `sign` and
  `batchSignDataItem` all need `SIGN_TRANSACTION`; `getActiveAddress`
  needs `ACCESS_ADDRESS`.
- **Data items** (ANS-104). `await gleam.signDataItem({ data, tags,
  target?, anchor? })` resolves to the raw signed item as an
  `ArrayBuffer`. `await gleam.batchSignDataItem([item, ...])` resolves to
  an array of `ArrayBuffer`, one per item, in order, behind one approval.
  Wrap each in `new Uint8Array(buf)` before posting. `data` is a
  `Uint8Array` or a UTF-8 string; `tags` are plain text `{ name, value }`
  (not base64url, unlike an L1 transaction's); `target` is a 43-character
  address; `anchor` is exactly 32 bytes. The array must not be empty.
- **L1 transactions** have one call, `gleam.sign(tx)`, one approval per
  transaction: there is no batch sign for them. Build the transaction
  with arweave-js, sign with `gleam.sign`, then copy the answer's `id`,
  `owner`, `reward`, `tags` and `signature` onto it with
  `tx.setSignature`. Never use `arweave.transactions.sign`: it calls
  `window.arweaveWallet`.
- **A signing request is limited to 2 MiB** of data and tags in total
  (a larger one is refused before the approval opens). Cap what a
  feature signs at once below it.
- **Free uploads**: POST the raw item to
  `https://up.arweave.net/~bundler@1.0/tx` with `content-type:
  application/ans104` and `bundler-subject: body`; 200 and 409 (already
  stored) both mean it was accepted. Items of 100 KB or less (data and
  tags) are free. The site's CSP allows the host (`https://*.arweave.net`)
  and the bundler answers the CORS preflight from an arweave.net origin.
  `references/file-drop.md` has a feature that does this.

How each claim was checked, and what has not been: `references/gleam-signing.md`.

## Hydration

An island must render exactly the prerendered HTML until it has mounted:
`useProcess` returns the snapshot until then, and `useMounted()` guards
anything else that reads the browser (persisted stores, `Date.now()`,
localStorage). Anything else throws React error #418. Timestamps are
absolute UTC (`utc()`), never relative. No suspense in islands.

## Features on the landing page

A `page` or `local` feature added with `--on-index` has no page of its
own. Its `ui` layer writes `src/features/<name>/Index.astro`, a
`<section data-feature="<name>">` that `src/pages/index.astro` renders in
`app.json` order. `check ui` reads that section of `dist/index.html` and
needs 40 characters of readable text in it. `ship` needs no link to it.
With no feature pages at all, the index shows no link list.

**The shell owns the landing hero** (`index.astro`: the headline, the
description and `.hero-slot`). A feature whose design puts its main
control beside or under the headline (a drop zone next to the title)
builds it in `src/features/<name>/Hero.astro`; `index.astro` renders it
inside `.hero-slot`, for features marked `index: true`, in `app.json`
order. `Index.astro` still holds the feature's section. The control lives
in one of the two, never both. The `shell` layer decides the hero's
layout (columns on wide screens, stacked at 390 px) from the approved
design, so the slot's place and size are right before the first feature.
A `ui` layer fills the slot, and a hero control's own styles go in its
feature folder; `index.astro` and the global styles stay with the shell
(`ui`'s scope in `core.yaml` excludes them).

## Frontend-only features

- **`page`**: an Astro page, no island unless it needs one.
- **`local`**: a Zustand store with `persist` (`store.js`), behind the
  mounted guard. `idb-keyval` for data beyond about 5 MB. Save on
  `visibilitychange`. A tool that takes files and signs them starts from
  `references/file-drop.md`, not from the template's text list.
- Content is real HTML, readable without JavaScript.

## Games

The shared `game-libraries` skill picks the engine and libraries.
`references/live-play.md` has live multiplayer on a HyperBEAM node.
`references/games-and-media.md` has the permaweb's game, image, icon, font and audio
patterns. The `game` kind's template is a seeded daily puzzle: the canvas
engine loads on Play (`engine.js`), rules are integer math in `rules.js`
so JS and Lua agree, and with a process the leaderboard replays the
submitted moves (`permaweb-process`).

## Accessibility

Semantic HTML with one `<main>`, keyboard-operable controls with visible
focus, 4.5:1 contrast including pending rows, errors linked to their field
with `aria-describedby`, and motion only inside `prefers-reduced-motion:
no-preference`.

## Seeing it

`pnpm dev` runs the devnode and `astro dev` (`http://localhost:4321`);
the dev panel switches identity and chain speed (`permaweb-deploy`, "The
devnode"). Load each page with the console open: a #418 error is a
hydration bug. `check ui <feature>` builds and checks the page; it fails
on a page with no readable text.
