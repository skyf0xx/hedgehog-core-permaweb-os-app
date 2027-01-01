// {{TITLE}}: the session key signs real ANS-104 items, and steps go out in batches.
import { DataItem } from "@dha-team/arbundles";
import { describe, expect, it, vi } from "vitest";
import { createSession } from "./session.js";

describe("{{feature}} client", () => {
  it("signs items that verify, as the address it names", async () => {
    const session = await createSession();
    const raw = Buffer.from(await session.sign({ Action: "{{Feature}}Move", Seq: 1, Steps: "udlr", Note: "é".repeat(80) }));
    expect(await DataItem.verify(raw)).toBe(true);
    const item = new DataItem(raw);
    expect(item.tags.find((t) => t.name === "Note").value).toBe("é".repeat(80));
    const { createHash } = await import("node:crypto");
    expect(createHash("sha256").update(item.rawOwner).digest("base64url")).toBe(session.address);
  }, 20_000);

  it("takes at most one batch of steps, in order", async () => {
    vi.stubGlobal("__PW__", { live: null });
    const { takeBatch } = await import("./live.js");
    const queue = [..."rrddl"];
    expect(takeBatch(queue, 3)).toBe("rrd");
    expect(queue).toEqual(["d", "l"]);
    vi.unstubAllGlobals();
  });
});
