# Permaweb app workspace

A permaweb app built with Hedgehog's `permaweb-os-app` core. `app.json`
names the app, its shape (`frontend`, `backend` or `full`) and its
features.

## Commands

Run from the repo root. `node tools/pw.mjs help` lists every command.

| Command | What it does |
|---|---|
| `pnpm install` | Install (Node 24 or newer) |
| `node tools/pw.mjs doctor` | Check Node, the packages and local Lua |
| `pnpm dev` | The devnode on :8788 and the site on :4321 |
| `pnpm test` | Every test (vitest) |
| `node tools/pw.mjs check ship` | Every check a deploy runs first |
| `node tools/pw.mjs send <Action> Key=Value --as bob` | A message on the devnode |
| `node tools/pw.mjs read <Read> [k=v]` | A read on the devnode |
| `node tools/pw.mjs remote-check` | Run the process on arweave.net's Lua, free |
| `node tools/pw.mjs deploy --plan` | What a deploy does and costs |
| `node tools/pw.mjs deploy` | Deploy, signed with the Gleam wallet |
| `node tools/pw.mjs links` | The live links |

## The listing

A deploy tags the front end's manifest so PermawebOS Explore lists the
app. The card shows `name`, `description`, the favicon and `og/og.png`
from the project. `description` is one short sentence, Flesch-Kincaid
grade 6 or lower, and `check ship` requires it. In `app.json`:

| Key | Effect |
|---|---|
| `"listed": false` | No `App-Type` tag, so Explore leaves the app out |
| `"tags": { "<name>": "…" }` | Extra tags on the manifest |
| `"credit": false` | No credit on the page, and no `Built-With` or `Built-With-Url` tag |

## Layout

| Path | Contents |
|---|---|
| `process/app.lua` | The process's name, limits and owner controls |
| `process/features/` | One Lua file per feature |
| `process/test/` | Simulator tests |
| `src/pages/` | One page per feature, flat |
| `src/features/` | Each feature's island |
| `src/lib/` | Reads, writes, wallet, query cache |
| `tools/` | Generators, checks, devnode, deploy (ships with the core) |
| `deploy.json` | What is live; written by deploy, committed |
