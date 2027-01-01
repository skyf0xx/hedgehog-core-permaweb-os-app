// A live match's process: the app's own bundle, spawned on a HyperBEAM node
// whose scheduler (scheduler@1.0) orders messages itself. It is separate from
// the permanent process on arweave.net, and bound to that node's key for good.
import { bundle } from "./bundle.mjs";
import { startGleamSession } from "./gleam-sign.mjs";
import { hasLive, loadApp, loadDeploy, saveDeploy } from "./paths.mjs";

const ID = /^[A-Za-z0-9_-]{43}$/;
const text = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  return res.ok ? (await res.text()).trim() : null;
};

export function nodeOrigin(value) {
  let u;
  try {
    u = new URL(value);
  } catch {
    throw new Error("--node: the HyperBEAM node's address, such as https://node.example.com");
  }
  const local = ["127.0.0.1", "localhost"].includes(u.hostname);
  if (u.protocol !== "https:" && !local) throw new Error("--node must be https: a published page can't call an http address");
  if (/(^|\.)arweave\.net$/.test(u.hostname)) throw new Error("arweave.net is a pool: a match spawned there stops answering when its member rotates out. Name one node.");
  return u.origin;
}

export const spawnTags = ({ scheduler, name }) =>
  Object.entries({
    device: "process@1.0", "scheduler-device": "scheduler@1.0", "push-device": "push@1.0", "execution-device": "lua@5.3a",
    "Content-Type": "application/lua", Scheduler: scheduler, Authority: scheduler, Name: name,
    "Data-Protocol": "ao", Variant: "ao.N.1", Type: "Process",
  }).map(([k, value]) => ({ name: k, value }));

export async function spawnLive({ node, dry = false, gleam, log = console.log } = {}) {
  const app = loadApp();
  if (!hasLive(app)) throw new Error("this app has no live feature (node tools/pw.mjs feature add <name> --kind live)");
  const d = loadDeploy();
  const origin = nodeOrigin(node ?? d.live?.node);
  const b = bundle({ name: app.name });
  if (b.problems.length) throw new Error(b.problems.join("\n"));
  const scheduler = (await text(`${origin}/~meta@1.0/info/scheduler-address`)) ?? (await text(`${origin}/~meta@1.0/info/address`));
  if (!ID.test(scheduler ?? "")) throw new Error(`${origin} did not answer as a HyperBEAM node (/~meta@1.0/info/address)`);
  log(`Node ${origin} · scheduler ${scheduler}`);
  if (d.live) log(`This replaces the match ${d.live.pid} with a new one with empty state.`);
  const own = !gleam;
  gleam ??= await startGleamSession({ expect: process.env.GLEAM_ADDRESS, open: !process.env.NO_OPEN, label: `Start ${app.name}'s live match`, after: "The match starts on its own.", total: 1 });
  try {
    if (own) log(`Signing page: ${gleam.url}`);
    const [item] = await gleam.signItems([{ data: Buffer.from(b.code), tags: spawnTags({ scheduler, name: `${app.name} live` }) }]);
    if (dry) return log("Dry run: signed, not sent."), item.id;
    const res = await fetch(`${origin}/~scheduler@1.0/schedule`, { method: "POST", headers: { "content-type": "application/ans104", "codec-device": "ans104@1.0" }, body: item.getRaw(), signal: AbortSignal.timeout(60_000) });
    if (res.status === 402) throw new Error(`${origin} charges for new processes and this wallet has no balance there (HTTP 402)`);
    if (!res.ok) throw new Error(`${origin} refused the process: HTTP ${res.status} ${(await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200)}`);
    const live = { node: origin, pid: item.id, scheduler, sha: b.sha, owner: gleam.address, spawnedAt: new Date().toISOString() };
    const ms = await answers(live);
    saveDeploy({ ...loadDeploy(), live });
    log(`Live match ${item.id}: running, a read takes ${ms} ms from here. Commit deploy.json, then deploy the front end.`);
    return item.id;
  } finally {
    if (own) gleam.close();
  }
}

async function answers(live) {
  const t = performance.now();
  const res = await fetch(`${live.node}/${live.pid}~process@1.0/now/~lua@5.3a&module=${live.pid}/read&action=Config/body`, { signal: AbortSignal.timeout(30_000) });
  const body = res.ok ? await res.json().catch(() => null) : null;
  if (!body?.name) throw new Error(`${live.node} took the process ${live.pid} but does not run it (HTTP ${res.status})`);
  return Math.round(performance.now() - t);
}

export async function liveStatus({ log = console.log } = {}) {
  const { live } = loadDeploy();
  if (!live) return log("No live match: node tools/pw.mjs live spawn --node <https url>");
  const ms = await answers(live);
  log(`Live match ${live.pid} on ${live.node}: answers in ${ms} ms.`);
}

const BENCH = `
function compute(base, assignment)
  local msg = assignment.body or {}
  if msg.action == "Move" then base.n = (base.n or 0) + 1 end
  if msg.action == "Gmatch" then
    base.gmatch = pcall(function() for _ in ("ab"):gmatch(".") do end end) and "yes" or "no"
  end
  return base
end
function info(base) return { body = tostring(base.n or 0) .. " " .. tostring(base.gmatch) } end
`;

// Times a node's scheduler with a throwaway process and keys held in memory.
// It is the probe behind references/live-play.md's table. A node may publish
// what it schedules, so run it only on a node the user chose.
export async function benchLive({ node, seconds = 4, log = console.log } = {}) {
  const { generateKeyPairSync } = await import("node:crypto");
  const { ArweaveSigner, createData } = await import("@dha-team/arbundles");
  const origin = nodeOrigin(node);
  const scheduler = (await text(`${origin}/~meta@1.0/info/scheduler-address`)) ?? (await text(`${origin}/~meta@1.0/info/address`));
  if (!ID.test(scheduler ?? "")) throw new Error(`${origin} did not answer as a HyperBEAM node (/~meta@1.0/info/address)`);
  const signers = Array.from({ length: 10 }, () => new ArweaveSigner(generateKeyPairSync("rsa", { modulusLength: 4096, publicExponent: 65537 }).privateKey.export({ format: "jwk" })));
  const make = async (signer, data, tags) => {
    const item = createData(data, signer, { tags });
    await item.sign(signer);
    return item;
  };
  const post = async (path, item) => {
    const t = performance.now();
    const res = await fetch(`${origin}/${path}`, { method: "POST", headers: { "content-type": "application/ans104", "codec-device": "ans104@1.0" }, body: item.getRaw(), signal: AbortSignal.timeout(30_000) });
    await res.arrayBuffer();
    if (!res.ok) throw new Error(`${origin} answered HTTP ${res.status}`);
    return performance.now() - t;
  };
  const proc = await make(signers[0], BENCH, spawnTags({ scheduler, name: "live bench" }));
  await post("~scheduler@1.0/schedule", proc);
  const at = `${proc.id}~process@1.0`;
  const send = async (signer, Action, n) => post(`${at}/schedule`, await make(signer, "1", Object.entries({ "Data-Protocol": "ao", Variant: "ao.N.1", Type: "Message", target: proc.id, Action, n: String(n) }).map(([name, value]) => ({ name, value }))));
  const read = async () => {
    const t = performance.now();
    const body = await text(`${origin}/${at}/now/~lua@5.3a&module=${proc.id}/info/body`);
    return { ms: performance.now() - t, body };
  };
  const mid = (list) => Math.round(list.sort((a, b) => a - b)[Math.floor(list.length / 2)]);
  let n = 0;
  for (const players of [1, 10]) {
    const times = [], start = performance.now(), before = n;
    await Promise.all(signers.slice(0, players).map(async (s) => {
      while (performance.now() - start < seconds * 1000) times.push(await send(s, "Move", ++n));
    }));
    const { body } = await read(); // waits until every move has run
    log(`  ${players} sender${players > 1 ? "s" : ""}: a move takes ${mid(times)} ms; ${((n - before) / ((performance.now() - start) / 1000)).toFixed(1)} moves/s in all, run and readable (${body?.split(" ")[0]} so far)`);
  }
  await send(signers[0], "Gmatch", 0);
  await read();
  const reads = [];
  for (let i = 0; i < 10; i++) reads.push((await read()).ms);
  log(`  read: ${mid(reads)} ms`);
  log(`  string.gmatch: ${(await read()).body?.endsWith("yes") ? "works (the bundle check still refuses it)" : "fails"}`);
}
