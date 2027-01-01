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
