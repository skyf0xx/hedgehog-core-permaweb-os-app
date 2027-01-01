# Live play

A HyperBEAM process can be a game server. The app's permanent process is
ordered by Arweave, and a message confirms in about 20 minutes. The same Lua
on a HyperBEAM node's own scheduler (`scheduler@1.0`) answers in well under
a second. The `live` kind is that: a match on one node, beside the
permanent process.

## What it can carry

Measured with `node tools/pw.mjs live bench` on a stock node (HyperBEAM
`acb90b1`) on the same machine, with a minimal process, 2027-01:

| What | Time |
|---|---|
| A signed move, ordered by the node | about 20 ms; 110 ms with ten players sending at once |
| A read of the match | 10 to 30 ms |
| Click to seeing the move, in the generated match | about 0.3 s, mostly its 250 ms poll |
| Moves one process runs, from all players together | about 55 a second |

Add the network round trip to the node. The last row is the limit to design
for: a process takes its messages one at a time, and heavier rules take
longer each. Run `live bench` against the node the app will use. Post moves
to `schedule`, as `live.js` does: `push` waits for the result and managed
only 6 to 10 a second.

- **Fits**: card and board games, strategy, party and trivia games, co-op,
  auctions, a shared canvas, chat.
- **Fits with batching**: movement for about eight players, up to five
  messages a second each. The template does this.
- **Doesn't fit**: shooters, racing, anything that sends every frame.
- Run one process per match or room, not one for every player of the game.

## The node

The match is bound to one node's scheduler key for good, so choose a node
that will stay up:

- **Your own**: the stock HyperBEAM release in Docker on any host with an
  https address. `hyperbeam-device`'s deploy skill has the targets. Set
  `"scheduling-mode": "local_confirmation"` in its config: by default the
  node answers only after it has uploaded the message to Arweave, and
  `aggressive` never answers the sender.
- **Someone else's**, when its scheduler is open to all. Some charge for new
  processes and writes.
- **Never arweave.net**: it is a pool, and a match spawned there stops
  answering when its member rotates out. `live spawn` refuses it.

Players trust the node during a match: it orders the moves and could refuse
one. It can't forge a move, because each is signed. If the node goes away,
the match stops and the rest of the app keeps working.

## Building it

1. `node tools/pw.mjs feature add <name> --kind live` at intake. It needs a
   `full` app.
2. The generated match is a small coin race. Keep its shape and replace its
   rules:
   - **Join** is signed by the wallet, once, and names a session key made in
     the page. The key can't be exported and is gone when the page closes.
   - **Move** is signed by the session key. `Seq` must rise, because anyone
     can post a copy of a signed message again.
   - **Steps are a batch.** `live.js` keeps one message in flight and sends
     what queued up meanwhile as the next.
   - **State** is one read that holds everything a player draws.
3. Show a player's own step at once in the UI if the wait is visible, then
   correct it from the next read.
4. Run it once on a real node before release, with two browsers, and look
   at `read&action=Rejected`: the node's Lua lacks some of what the local
   simulator has.
5. Locally, `pnpm dev` plays the match at once in every chain mode.
   `read <Name>State` and `state` work as for any feature.

## Starting and deploying

1. `node tools/pw.mjs live spawn --node https://<node>`: one Gleam approval.
   It writes `live` to `deploy.json`; commit it.
2. `node tools/pw.mjs deploy`. The build allows that one node in the CSP,
   and deploy stops if the app has a live feature and no match running.
3. `node tools/pw.mjs live status` checks that the node still answers.

New process code needs a new `live spawn`, which starts with empty state,
then a front-end deploy.

## Keeping the result

The permanent process can't read the match, so a result sent to it is a
claim by whoever sends it. Label it so, or have a trusted worker post results
with its own key and let the process accept only that key
(`permaweb-process`, "Workers").
