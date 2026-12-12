## This project's core: permaweb-os-app

Builds permaweb apps in one of three shapes, chosen at intake and
recorded in `app.json`:

- **frontend**: a static site on Arweave, no process. Content, docs,
  single-player games, tools that keep data in the browser.
- **backend**: one `lua@5.3a` process on arweave.net, no UI, used from
  the CLI, by agents or by other front ends through its `llms.txt`.
- **full**: both. Shared state that several people write, where the
  sender must be verified, or where order and durability matter.

The app is a set of features. Each feature is one intent with its own
`process` and `ui` layers; a layer whose half the shape or kind doesn't
have passes as a no-op. Everything is built and tested locally against
a devnode. Nothing goes on Arweave until the user asks to deploy.

### The skills: invoke these, don't improvise

- **`hedgehog-permaweb-loop`**: every unit of work once bootstrapped,
  including planning intake (the shape, the features and their kinds),
  the generator step, the review checklist, the Correction Protocol, the
  Stop Condition and filing issues as you build.
<!-- hedgehog:bootstrap-only start -->
- **`hedgehog-bootstrap-permaweb-os-app-core`**: run **once**, at
  project start, to land the workspace and prove the toolchain. Skip if
  `core.yaml` already exists at the repo root.
<!-- hedgehog:bootstrap-only end -->
- **`permaweb-process`**: the Lua process: the runtime, handlers and
  reads, the node's rules, the back-end patterns, and the simulator tests.
- **`permaweb-frontend`**: the Astro site: the hosting rules, the write
  lifecycle, the three tiers of state, hydration, size budgets, games and
  media.
- **`permaweb-deploy`**: the devnode, the remote check, deploying with
  the Gleam wallet, costs, how long each step takes, the stable link and
  its short form (the link to give the user), Permaweb Names, and
  redeploys.
- **`permaweb-update`**: checks whether arweave.net has lifted a limit
  this core designs around.
- **`conventional-commits`**: splitting a multi-layer working-tree pass
  back into per-layer commits.

### The agents

- **`permaweb-eng`**: builds every layer for every feature, plus the
  once-per-project `shell` and `ship` layers. See
  `hedgehog-permaweb-loop` for what each layer is.

## The constants (do not deviate)

- **Stack:** Node 24 and pnpm. Astro 7 with React 19 islands, TanStack
  Query, Valibot and Zustand for the front end; Lua 5.3 on `lua@5.3a`
  with `arweave-scheduler@1.0` for the process. Local Lua runs in wasmoon.
  `tools/` ships with the core and is never edited in a layer;
  `npx @skyf0xx/hedgehog update` replaces it and `core.yaml` with the
  newest core release's copy.
- **The target node is arweave.net.** Other operators' nodes are not
  evidence of what it does.
- **Local first.** `pnpm dev` runs the devnode and the site. Deploy only
  when the user asks, with `pnpm pw deploy`.
- **Signing is the user's, through the Gleam wallet.** No key file signs
  anything, and no wallet, key or secret is ever committed or printed.
- **Posting to Arweave is permanent and costs AR.** Run `pnpm pw deploy
  --plan` first and show the user what it will cost.
- **Gaps in this core become Hedgehog issues during the build.** See
  `hedgehog-permaweb-loop`, "Filing issues as you build".

### v0.1 limits

Not possible on arweave.net today: process-to-process messages (so no
tokens, markets or cross-process logic), timestamps (block height is the
clock, about 2 min a block), confirmation faster than about 20 minutes,
real-time multiplayer, and creating a new Permaweb Name
(`<name>.arweave.net`; a name the user already holds can be linked).
`permaweb-update` checks whether any of these has changed.
