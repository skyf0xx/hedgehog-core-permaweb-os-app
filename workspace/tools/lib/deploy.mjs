// Deploy: the only step that signs, spends AR, or publishes anything.
//
//   1. Preflight, free: the ship check, then the bundle run on arweave.net's
//      real lua@5.3a with the code inline (nothing uploaded).
//   2. The plan: every step, its cost, and what is permanent. --plan stops here.
//   3. Gleam rounds, each one click in the signing page:
//        process (new or changed code): module upload, then spawn
//        front end: share image (if og/og.png), files, manifest; SetFrontend
//          when an earlier front end exists for the same process
//        back end only: llms.txt, so others can find the reads and tags
//   4. Waits until the site resolves, then prints the links.
// deploy.json records what is live; commit it.
import fs from "node:fs";
import { bundle } from "./bundle.mjs";
import { build, check } from "./checks.mjs";
import { startGleamSession } from "./gleam-sign.mjs";
import { llms } from "./llms.mjs";
import { at, hasFrontend, hasProcess, loadApp, loadDeploy, saveDeploy } from "./paths.mjs";
import { client } from "./process-client.mjs";
import { plan, publishDir, publishFile, record, rounds, sandbox, arweave } from "./publish.mjs";
import { ARWEAVE, readBase, target } from "./target.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ar = (w) => arweave.ar.winstonToAr(String(w));
// The site's file rounds plus its manifest's, from whatever dist/ holds now.
const siteRounds = () => (fs.existsSync(at("dist/index.html")) ? rounds(plan(at("dist")).files) || 1 : 1) + 1;

// Runs the bundle on arweave.net without uploading it: the code is the body
// of a POST to ~lua@5.3a, on a fresh state. Proves it loads and runs on the
// node's Lua (luerl, 5.3), which local tests (Lua 5.4) can't. Free.
export async function remoteCheck(code, { log = console.log } = {}) {
  const post = async (path) => {
    let last;
    for (let i = 0; i < 6; i++) {
      try {
        const res = await fetch(`${ARWEAVE}/~lua@5.3a/${path}`, { method: "POST", headers: { "content-type": "application/lua" }, body: code, signal: AbortSignal.timeout(30_000) });
        const text = await res.text();
        if (res.ok) return JSON.parse(text);
        last = new Error(`HTTP ${res.status}: ${(text.match(/Error details:\s*([\s\S]*?)<\/pre>/)?.[1] ?? text).replace(/\s+/g, " ").slice(0, 300)}`);
        if (res.status === 400 || res.status === 422) break;
      } catch (e) {
        last = e; // arweave.net is a pool: a retry usually reaches a healthy member
      }
      await sleep(1500 * (i + 1));
    }
    throw new Error(`remote check failed: ${last.message}`);
  };
  const config = await post("read&action=Config/body");
  if (config.error) throw new Error(`remote check: Config answered ${config.error}`);
  const view = await post("json/body");
  if (view["last-error"]) throw new Error(`remote check: ${view["last-error"]}`);
  log(`  ok    remote check: the bundle runs on arweave.net's lua@5.3a (${config.name} v${config.version})`);
  return config;
}

async function price(bytes) {
  const r = await fetch(`${ARWEAVE}/price/${bytes}`);
  return BigInt((await r.text()).trim());
}

async function waitFor(url, { tries = 24, every = 7_500, log }) {
  for (let i = 0; i < tries; i++) {
    const ok = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) }).then((r) => r.status < 400).catch(() => false);
    if (ok) return true;
    if (i === 0) log(`  waiting for ${url} to resolve (usually 15 s to 2 min)…`);
    await sleep(every);
  }
  return false;
}

export async function deploy({ planOnly = false, dry = false, newProcess = false, skipCheck = false, log = console.log } = {}) {
  const app = loadApp();
  const d = loadDeploy();
  if (!skipCheck) check("ship");

  const steps = [];
  let b, processChanged = false;
  if (hasProcess(app)) {
    b = bundle({ name: app.name });
    processChanged = !d.process || d.process.sha !== b.sha;
    if (d.process && processChanged && !newProcess) {
      throw new Error(
        `process code changed since ${d.process.pid} was deployed. Deployed code can't be changed: new code means a new process with empty state, and the old one stays readable at its id forever.\n` +
          `  Deploy the front end against the current process: revert process/ changes, or\n` +
          `  start a new process: node tools/pw.mjs deploy --new-process (plan a migration first: skills/permaweb-process, "Upgrades").`,
      );
    }
    await remoteCheck(b.code, { log });
    if (processChanged) {
      steps.push({ what: `Upload the process code (${b.code.length} bytes) as an L1 transaction`, fee: await price(b.code.length), time: "mined in about 2 min", approvals: 1 });
      steps.push({ what: "Create the process (owner: the signing wallet)", fee: await price(0), time: "mined in about 2 min; reads answer 425 for about 20 min", approvals: 1 });
    }
  }
  if (hasFrontend(app)) {
    if (fs.existsSync(at("og/og.png"))) steps.push({ what: "Publish the share image og/og.png", fee: 0n, time: "about 10 s", approvals: 1 });
    steps.push({ what: "Publish the front end (built for arweave.net) and its manifest", fee: 0n, time: "files in about 10 s; routes in 15 s to 2 min", approvals: siteRounds() });
    if (hasProcess(app) && d.frontend && !processChanged) steps.push({ what: "SetFrontend: point older builds at this one", fee: await price(0), time: "optimistic in about 10 s; confirmed in about 20 min", approvals: 1 });
  } else {
    steps.push({ what: "Publish llms.txt (the process's reads and tags)", fee: 0n, time: "about 10 s", approvals: 1 });
  }
  const total = steps.reduce((n, s) => n + s.fee, 0n);
  const approvals = steps.reduce((n, s) => n + s.approvals, 0);
  log(`\nDeploy plan for ${app.name} (${app.shape}):`);
  steps.forEach((s, i) => log(`  ${i + 1}. ${s.what}: ${s.fee ? `about ${ar(s.fee)} AR` : "free"}; ${s.time}`));
  log(`  Total: about ${ar(total)} AR, ${approvals} approval${approvals === 1 ? "" : "s"} in Gleam. Everything published is permanent and public.${dry ? " DRY: signs, posts nothing." : ""}`);
  if (planOnly) return { steps, approvals };

  const gleam = await startGleamSession({
    expect: process.env.GLEAM_ADDRESS,
    open: !process.env.NO_OPEN,
    label: `Deploy ${app.name}`,
    after: "The deploy finishes on its own and prints your links in your console.",
    total: approvals,
  });
  log(`\nSigning page: ${gleam.url}\nOpen it in the browser that has Gleam. This deploy needs ${approvals} approval${approvals === 1 ? "" : "s"} there: keep the page open until it says all are done.`);
  const out = { ...d };
  try {
    if (hasProcess(app) && processChanged) {
      const t0 = { node: ARWEAVE, pid: null, module: null, dev: false };
      const c = client(t0);
      log("\n[process] Sign the code upload.");
      gleam.step = "the process code";
      const mod = await c.upload(b.code, app.name, gleam);
      log(`  module ${mod.id} (${mod.fee} AR)${mod.posted ? "" : " not posted (dry)"}`);
      log("[process] Sign the process.");
      gleam.step = "the new process";
      const proc = await c.spawn(mod.id, app.name, gleam);
      log(`  process ${proc.id} (${proc.fee} AR)`);
      if (d.process) out.history = [...(d.history ?? []), { ...d.process, replacedAt: new Date().toISOString() }];
      out.process = { pid: proc.id, module: mod.id, sha: b.sha, name: app.name, owner: gleam.address, spawnedAt: new Date().toISOString() };
      process.env.PW_PID = proc.id;
      process.env.PW_MODULE = mod.id;
      out.frontend = undefined;
    }
    if (hasFrontend(app)) {
      if (fs.existsSync(at("og/og.png"))) {
        log("\n[front end] Sign the share image.");
        gleam.step = "the share image";
        out.og = { id: await publishFile(gleam, at("og/og.png"), { dry }) };
        process.env.PW_OG_IMAGE_ID = out.og.id;
      } else if (out.og?.id) process.env.PW_OG_IMAGE_ID = out.og.id;
      log("\n[front end] Building for arweave.net…");
      const estimate = steps.find((s) => s.what.startsWith("Publish the front end")).approvals;
      build("arweave");
      gleam.total += siteRounds() - estimate;
      const site = await publishDir(gleam, at("dist"), { fallback: "404.html", dry, log: (m) => log(`[front end] ${m}`) });
      const prev = out.frontend;
      out.frontend = { id: site.id, url: `${ARWEAVE}/${site.id}`, sandbox: `${sandbox(site.id)}/`, files: site.files, stored: site.stored, pid: out.process?.pid ?? null, at: new Date().toISOString() };
      if (hasProcess(app) && prev && prev.pid === out.process.pid) {
        log("\n[process] Sign SetFrontend, so older builds link to this one.");
        gleam.step = "the SetFrontend message (older builds link to this one)";
        const t = target("arweave");
        const r = await client(t).send("SetFrontend", { Id: site.id }, { gleam });
        log(`  message ${r.id} (${r.fee} AR)`);
      }
    } else {
      const t = target("arweave");
      fs.mkdirSync(at("dist"), { recursive: true });
      fs.writeFileSync(at("dist/llms.txt"), llms(t));
      gleam.step = "llms.txt";
      out.llms = { id: await publishFile(gleam, at("dist/llms.txt"), { dry }) };
    }
  } finally {
    gleam.close();
  }
  if (dry) {
    log("\nDry run: everything was signed and nothing was posted. deploy.json is unchanged.");
    return out;
  }
  saveDeploy(out);
  record({ frontend: out.frontend?.id, process: out.process?.pid });
  return links(out, { log, wait: true });
}

export async function links(d = loadDeploy(), { log = console.log, wait = false } = {}) {
  const app = loadApp();
  if (wait && d.frontend) await waitFor(`${d.frontend.sandbox}`, { log });
  log(`\n${app.name} is live.`);
  if (d.frontend) {
    log(`  Open:        ${d.frontend.sandbox}`);
    log(`  Share:       ${d.frontend.url}  (redirects to its own sandbox origin)`);
    log(`  llms.txt:    ${d.frontend.sandbox}llms.txt`);
  }
  if (d.process) {
    const base = readBase({ node: ARWEAVE, pid: d.process.pid, module: d.process.module });
    const age = (Date.now() - Date.parse(d.process.spawnedAt)) / 60_000;
    log(`  Process:     ${d.process.pid}`);
    log(`  Config:      ${base}/read&action=Config/body`);
    log(`  State:       ${base}/json/body`);
    if (age < 25) log(`  The process is ${Math.round(age)} min old: reads answer 425 until it is 10 blocks deep (about 20 min after it was created). Until then the app shows "isn't confirmed yet", and writes wait for the process to be mined (about 2 min).`);
  }
  if (d.llms) log(`  llms.txt:    ${ARWEAVE}/${d.llms.id}`);
  log("  Messages: optimistic in about 10 s, confirmed in about 20 min (sometimes 45). Commit deploy.json.");
  return d;
}
