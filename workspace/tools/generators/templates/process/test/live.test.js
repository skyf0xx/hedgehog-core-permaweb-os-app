// {{TITLE}}: the live match (process/features/{{feature}}.lua), run in the local simulator.
import { describe, expect, it } from "vitest";
import { ADDR, createSim } from "../../tools/lib/lua-sim.mjs";

const KEY = { a: "A".repeat(43), b: "B".repeat(43), c: "C".repeat(43) };
const state = (sim) => sim.read("{{Feature}}State", {});

describe("{{feature}} match", () => {
  it("plays a session key's moves as the wallet that approved it", async () => {
    const sim = await createSim();
    expect((await sim.send(KEY.a, "{{Feature}}Move", { Seq: "1", Steps: "r" })).error).toMatch(/join first/);
    await sim.send(ADDR.alice, "{{Feature}}Join", { Session: KEY.a });
    await sim.send(KEY.a, "{{Feature}}Move", { Seq: "1", Steps: "rrd" });
    expect((await state(sim)).players).toMatchObject([{ by: ADDR.alice, x: 2, y: 1, seq: 1 }]);
  });

  it("refuses a replayed move, a bad step and a taken session key", async () => {
    const sim = await createSim();
    await sim.send(ADDR.alice, "{{Feature}}Join", { Session: KEY.a });
    await sim.send(KEY.a, "{{Feature}}Move", { Seq: "2", Steps: "r" });
    expect((await sim.send(KEY.a, "{{Feature}}Move", { Seq: "2", Steps: "r" })).error).toMatch(/at least 3/);
    expect((await sim.send(KEY.a, "{{Feature}}Move", { Seq: "3", Steps: "rx" })).error).toMatch(/only/);
    expect((await sim.send(KEY.a, "{{Feature}}Move", { Seq: "3", Steps: "r".repeat(17) })).error).toMatch(/at most/);
    expect((await sim.send(ADDR.bob, "{{Feature}}Join", { Session: KEY.a })).error).toMatch(/already in use/);
    expect((await state(sim)).players).toMatchObject([{ x: 1 }]);
  });

  it("ends the old session on a new Join, and keeps the score", async () => {
    const sim = await createSim();
    await sim.send(ADDR.alice, "{{Feature}}Join", { Session: KEY.a });
    await sim.send(KEY.a, "{{Feature}}Move", { Seq: "1", Steps: "rr" });
    await sim.send(ADDR.alice, "{{Feature}}Join", { Session: KEY.b });
    expect((await sim.send(KEY.a, "{{Feature}}Move", { Seq: "2", Steps: "r" })).error).toMatch(/join first/);
    await sim.send(KEY.b, "{{Feature}}Move", { Seq: "1", Steps: "r" });
    expect((await state(sim)).players).toMatchObject([{ by: ADDR.alice, x: 3 }]);
  });

  it("holds 8 players, and frees a place on Leave", async () => {
    const sim = await createSim();
    const who = (i) => String(i).repeat(43), session = (i) => `s${i}`.padEnd(43, "x");
    for (let i = 1; i <= 8; i++) expect((await sim.send(who(i), "{{Feature}}Join", { Session: session(i) })).error).toBeUndefined();
    expect((await sim.send(who(9), "{{Feature}}Join", { Session: session(9) })).error).toMatch(/full/);
    await sim.send(session(1), "{{Feature}}Leave", {});
    expect((await sim.send(who(9), "{{Feature}}Join", { Session: session(9) })).error).toBeUndefined();
    expect((await state(sim)).players).toHaveLength(8);
  });
});
