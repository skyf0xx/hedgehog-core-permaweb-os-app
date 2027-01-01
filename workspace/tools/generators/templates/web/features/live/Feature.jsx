// {{TITLE}}: a live match. Everyone sees the board; playing takes one wallet
// approval, then the arrow keys or the buttons.
import { useEffect, useRef, useState } from "react";
import { useMounted } from "../../lib/mounted.js";
import { Addr, StatusLine } from "../../lib/ui.jsx";
import { createMatch, LIVE } from "./live.js";

const KEYS = { ArrowUp: "u", ArrowDown: "d", ArrowLeft: "l", ArrowRight: "r" };
const BUTTONS = [["l", "Left"], ["u", "Up"], ["d", "Down"], ["r", "Right"]];

export default function {{Feature}}() {
  const mounted = useMounted();
  const match = useRef(null);
  const [state, setState] = useState(null);
  const [me, setMe] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [trouble, setTrouble] = useState("");

  useEffect(() => {
    if (!LIVE) return;
    match.current = createMatch("{{Feature}}", { onState: setState, onError: (e) => setTrouble(e ? `Reconnecting: ${e.message}.` : "") });
    return () => match.current.close();
  }, []);

  useEffect(() => {
    if (!me) return;
    const onKey = (e) => {
      if (!KEYS[e.key]) return;
      e.preventDefault();
      match.current.step(KEYS[e.key]);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [me]);

  async function join() {
    setBusy(true);
    setNote("Approve once in your wallet. Your moves after that need no approval.");
    try {
      setMe(await match.current.join());
      setNote("You are in. Move with the arrow keys or the buttons.");
    } catch (e) {
      setNote(`Not joined: ${e.message}.`);
    } finally {
      setBusy(false);
    }
  }

  if (mounted && !LIVE) return <StatusLine text="The live match is not running yet." />;
  const players = state?.players ?? [];
  return (
    <section aria-labelledby="{{feature}}-h">
      <h2 id="{{feature}}-h">{players.length === 1 ? "1 player" : `${players.length} players`}</h2>
      {state && (
        <svg viewBox={`0 0 ${state.width} ${state.height}`} role="img" aria-label="The match board" style={{ width: "100%", border: "1px solid var(--line)" }}>
          <circle cx={state.coin.x + 0.5} cy={state.coin.y + 0.5} r="0.25" fill="goldenrod" />
          {players.map((p) => (
            <rect key={p.by} x={p.x + 0.1} y={p.y + 0.1} width="0.8" height="0.8" rx="0.15" fill={p.by === me ? "var(--accent)" : "gray"} />
          ))}
        </svg>
      )}
      {me ? (
        <p className="row">
          {BUTTONS.map(([d, label]) => (
            <button key={d} type="button" onClick={() => match.current.step(d)}>{label}</button>
          ))}
        </p>
      ) : (
        <button type="button" className="primary" onClick={join} disabled={!mounted || busy}>Join the match</button>
      )}
      <StatusLine text={note} />
      <StatusLine text={trouble} tone="bad" />
      <table>
        <thead><tr><th>Player</th><th>Coins</th></tr></thead>
        <tbody>
          {[...players].sort((a, b) => b.score - a.score).map((p) => (
            <tr key={p.by}><td><Addr value={p.by} />{p.by === me && " (you)"}</td><td>{p.score}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
