---
name: permaweb-deploy
description: Use on the permaweb-os-app core for running the app locally (the devnode), the free remote check against arweave.net, and deploying with the Gleam wallet when the user asks to deploy, publish, ship it live or put it on Arweave. Covers costs, how long each step takes, the links to give the user afterwards, and redeploying. Also use when the user asks how long something takes on the permaweb.
---

# Permaweb deploy

Everything before a deploy runs locally and costs nothing. A deploy is
the only step that signs, spends AR or publishes, and it happens only
when the user asks for it.

## How long things take

Tell the user these times before they wait, and set every wait in a
command or a poll to match them.

| Step | Typical | Worst seen |
|---|---|---|
| Remote check (`pw remote-check`) | 1–3 s | 15 s (pool retries) |
| Publish files and manifest (free, ≤100 KB each) | about 10 s | — |
| New site's routes resolve | 15 s to 2 min | — |
| Upload the process code (L1) | mined in about 2 min | 20 min in the mempool |
| Create the process | mined in about 2 min | 20 min |
| New process readable (reads answer 425 until then) | about 20 min | about 45 min |
| A message in the node's optimistic state | about 10 s | 20 s |
| A message mined | about 2 min | 20 min |
| A message confirmed (its own slot) | about 20 min | about 45 min |
| A message dropped (anchor expired, not charged) | after 50 blocks unmined, about 100 min | — |
| Confirmed read | 1–3 s | 13 s |

## Costs

| What | Cost |
|---|---|
| Front end files of 100 KB or less (stored, compressed) | free |
| A larger file | about 0.003 AR each |
| Process code upload | about 0.003 AR |
| Creating the process | about 0.000034 AR |
| Each message (any user, any write) | about 0.000034 AR, paid by the sender |
| Reads | free |

`node tools/pw.mjs deploy --plan` prints the exact plan and fees from
arweave.net's current prices.

## The devnode (local)

`pnpm dev` runs the devnode (`http://127.0.0.1:8788`) and `astro dev`
(`http://localhost:4321`); `node tools/pw.mjs dev --no-web` runs the
devnode alone. Under an agent, run it in the background; `astro dev`
detaches, so stop both (`astro dev stop`, then the `pw dev` process).

- It serves the same HTTP paths as arweave.net (reads, `/apply` previews,
  `/tx`, `/tx/<id>/status`, the schedule, `/graphql`), so the site's code
  is the same locally and live.
- **Identities**: `alice` (default), `bob`, `carol`, `owner` (the
  process's owner). The page's dev panel switches identity; the CLI
  takes `--as bob`. "My browser wallet" signs with a real extension
  against the devnode, posting nothing to Arweave.
- **Chain speed**: `instant` (every message confirms at once), `quick`
  (a block every 3 s, 2 deep), `realistic` (a block every 2 min, 10 deep:
  the live timings). Set with `--mode` or the dev panel. Use `quick` to
  see pending and confirmed states; `realistic` to feel the live app.
- State persists in `.pw/devnode.json`; the dev panel's Reset clears it.
- Editing `process/*.lua` reloads the process and replays the confirmed
  messages through the new code.
- CLI: `node tools/pw.mjs send <Action> Key=Value … [--as bob]`, `read
  <Read> [k=v …]`, `state`.

## Remote check (free)

`node tools/pw.mjs remote-check` POSTs the bundled process to
`https://arweave.net/~lua@5.3a/…` and runs `Reads.Config` on a fresh
state, on the node's own Lua (luerl, 5.3), uploading nothing. It catches
what local Lua 5.4 can't: a 5.4-only function, a sandboxed call, a
luerl difference. `deploy` runs it first; run it yourself whenever a
process layer passes and you want certainty.

## Deploying

Only when the user asks. Never as a layer, never as a guess.

1. **Nothing in flight**: `hedgehog quiesce` exits 0, and `check ship`
   passes.
2. **Plan**: `node tools/pw.mjs deploy --plan`. Show the user the steps,
   the total in AR, and that everything published is permanent and
   public. Get a go-ahead on that plan.
3. **Prerequisite**: the Gleam wallet browser extension, unlocked, with
   enough AR for the plan's total (a frontend-only app needs none). Set
   `GLEAM_ADDRESS=<address>` to make the CLI refuse any other wallet.
4. **Run** `node tools/pw.mjs deploy` in the background. It prints a
   signing page URL (`http://127.0.0.1:<port>/<token>/`) and opens it.
   Give the user that link, and tell them how many approvals the plan's
   total line names and to keep the page open until it says all are
   done: closing it between approvals stops the deploy partway. Each
   approval (the code upload, the process, the share image, the files,
   the manifest, SetFrontend) shows its decoded tags, fee and size.
   Watch the deploy's output for each `Approval <k> of <n>: waiting for
   you to sign …` line (a background watcher on its output, not a
   check after it ends) and tell the user at each one that approval k
   of n is ready in the page. Never try to sign on their behalf.
   `DRY=1` or `--dry` signs everything and posts nothing.
5. **When it finishes**, it waits for the site to resolve and prints the
   links. Give the user:
   - **Open and share**: the sandbox URL
     (`https://<base32>.arweave.net/<id>/`), the one link to give.
     `https://arweave.net/<id>` answers only with a redirect and carries
     no preview tags, so a shared post shows no card: never offer it.
   - **llms.txt**, and for a process its id, its Config and State URLs.
   - For a new process: reads answer 425 for about 20 min, so the app
     says "isn't confirmed yet" until then, and writes work once the
     process is mined (about 2 min). Tell them when to come back.
   `node tools/pw.mjs links` prints them again; `status` shows what is
   deployed.
6. **Commit** `deploy.json` as `chore: deploy` (it records the live ids
   and is what later deploys compare against).

## Redeploying

- **Front-end changes only**: `deploy` publishes a new site against the
  same process and sends `SetFrontend`, so older builds show "a newer
  version is available". Each publish is a new id; old ids live forever.
- **Process code changed**: deployed code can't change. `deploy` refuses
  and explains; `deploy --new-process` creates a new process with empty
  state, and the old one stays readable at its id. Before that, tell the
  user the state does not carry over, and plan a migration if it matters
  (`permaweb-process`, references, "Upgrades"). Pause the old process
  first (`node tools/pw.mjs send Pause Reason="moved" --arweave`).
- `deploy.json`'s `history` keeps every earlier process.

## Live messages from the CLI

`node tools/pw.mjs send <Action> Key=Value --arweave` signs one message
with Gleam and posts it (about 0.000034 AR); `read <Read> --arweave` and
`state --arweave` are free. Only on the user's request.

## Rules

- Sign with Gleam, never with a key file. Never create, read, print or
  commit a wallet file.
- Posting is permanent and costs AR: plan first, every time.
- A message uses `Assign-To`, never the native `target` field (a new
  wallet fee of about 0.21 AR); the tools do this.
- arweave.net is a load-balanced pool and reads fail now and then: the
  tools retry; retry once more before concluding something is broken.
