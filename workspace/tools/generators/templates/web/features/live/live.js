// The live match's client. One wallet approval (Join) names a session key
// (session.js); after that, moves are signed here and posted to the HyperBEAM
// node running the match. Steps queue while a message is in flight and go out
// as one batch, because a node orders a process's messages one at a time.
import { connect } from "../../lib/wallet.js";
import { createSession } from "./session.js";

const AO = { "Data-Protocol": "ao", Variant: "ao.N.1", Type: "Message" };
const MAX_STEPS = 16;

// { node, pid, module, dev }, or null until `pw live spawn` has run.
/* global __PW__ */
export const LIVE = __PW__.live ?? null;

export const takeBatch = (queue, max = MAX_STEPS) => queue.splice(0, max).join("");

export function createMatch(feature, { live = LIVE, onState, onError, every = 250 } = {}) {
  const queue = [];
  let session, seq = 0, sending = false, stopped = false, timer, last = "";

  async function call(path, init) {
    const res = await fetch(`${live.node}/${path}`, { ...init, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`the match's node answered HTTP ${res.status}`);
    return res;
  }
  const post = (item) => call(`${live.pid}~process@1.0/schedule`, { method: "POST", headers: { "content-type": "application/ans104", "codec-device": "ans104@1.0" }, body: item });
  const devPost = (from, action, tags) => call("~dev/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, action, tags, live: true }) });

  async function read() {
    const res = await call(`${live.pid}~process@1.0/now/~lua@5.3a&module=${live.module}/read&action=${feature}State/body`);
    return res.json();
  }
  async function poll() {
    try {
      const state = await read();
      const text = JSON.stringify(state);
      if (!stopped && text !== last) onState?.(state), (last = text);
      onError?.(null);
    } catch (e) {
      if (!stopped) onError?.(e);
    }
    if (!stopped) timer = setTimeout(poll, every);
  }

  async function flush() {
    if (sending || !session || !queue.length) return;
    sending = true;
    try {
      while (queue.length && !stopped) {
        const tags = { Seq: ++seq, Steps: takeBatch(queue) };
        if (live.dev) await devPost(session.address, `${feature}Move`, { Seq: String(tags.Seq), Steps: tags.Steps });
        else await post(await session.sign({ ...AO, target: live.pid, Action: `${feature}Move`, ...tags }));
      }
    } catch (e) {
      onError?.(e);
    } finally {
      sending = false;
    }
  }

  poll();
  return {
    // Asks the wallet once. Returns the player's address.
    async join() {
      const { wallet, address } = await connect();
      const next = await createSession();
      if (live.dev && wallet.dev) await devPost(address, `${feature}Join`, { Session: next.address });
      else {
        const tags = Object.entries({ ...AO, target: live.pid, Action: `${feature}Join`, Session: next.address }).map(([name, value]) => ({ name, value }));
        await post(await wallet.signDataItem({ data: "1", tags }));
      }
      session = next;
      seq = 0;
      queue.length = 0;
      // The node records a refused Join too, so look for this session in the match.
      const me = (await read()).players.find((p) => p.session === next.address);
      if (!me) {
        session = undefined;
        throw new Error("the match is full or did not accept you; try again");
      }
      return address;
    },
    step(direction) {
      if (!session || queue.length >= MAX_STEPS * 2) return;
      queue.push(direction);
      flush();
    },
    close() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
