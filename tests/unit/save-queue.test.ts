import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client-api";
import { SaveQueue, type SaveState } from "@/lib/save-queue";

function setup() {
  let text = "";
  const states: SaveState["kind"][] = [];
  const send = vi.fn(async (_content: unknown, baseVersion: number) => baseVersion + 1);
  const queue = new SaveQueue({
    version: 1,
    read: () => ({ type: "doc", text }),
    send,
    onState: (state) => states.push(state.kind),
  });
  const type = (next: string) => {
    text = next;
    queue.changed();
  };
  const sent = () => send.mock.calls.map(([content, version]) => [(content as { text: string }).text, version]);
  return { queue, send, sent, states, type };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("SaveQueue", () => {
  it("saves once typing pauses", async () => {
    const { sent, states, type } = setup();
    type("a");
    await vi.advanceTimersByTimeAsync(500);
    type("ab");
    await vi.advanceTimersByTimeAsync(799);
    expect(sent()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent()).toEqual([["ab", 1]]);
    expect(states.at(-1)).toBe("saved");
  });

  it("sends edits made during a save afterwards, using the new version", async () => {
    const { queue, send, sent, type } = setup();
    let finish!: (version: number) => void;
    send.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    type("first");
    const done = queue.flush();
    type("second");
    expect(send).toHaveBeenCalledTimes(1);
    finish(2);
    await done;
    expect(sent()).toEqual([["first", 1], ["second", 2]]);
    expect(queue.hasUnsavedChanges).toBe(false);
  });

  it("retries by itself after a network failure", async () => {
    const { queue, send, sent, states, type } = setup();
    send.mockRejectedValueOnce(new ApiError(0, "offline"));
    type("a");
    await queue.flush();
    expect(states.at(-1)).toBe("retrying");
    expect(queue.hasUnsavedChanges).toBe(true);
    await vi.advanceTimersByTimeAsync(4000);
    expect(sent()).toEqual([["a", 1], ["a", 1]]);
    expect(states.at(-1)).toBe("saved");
  });

  it("waits longer after each failure, and reports typing only once", async () => {
    const { queue, send, states, type } = setup();
    type("a");
    type("ab");
    expect(states).toEqual(["unsaved"]);
    send.mockRejectedValue(new ApiError(0, "offline"));
    await queue.flush();
    await vi.advanceTimersByTimeAsync(4000);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4000);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4000);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("stops on a conflict until the user keeps their version", async () => {
    const { queue, send, sent, states, type } = setup();
    send.mockRejectedValueOnce(new ApiError(409, "newer", { version: 5 }));
    type("mine");
    await queue.flush();
    type("mine, still typing");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("conflict");
    await queue.keepMine();
    expect(sent().at(-1)).toEqual(["mine, still typing", 5]);
    expect(states.at(-1)).toBe("saved");
  });

  it("sends waiting edits when the editor closes", async () => {
    const { queue, sent, type } = setup();
    type("last words");
    queue.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent()).toEqual([["last words", 1]]);
  });

  it("stops when access is refused", async () => {
    const { queue, send, states, type } = setup();
    send.mockRejectedValueOnce(new ApiError(403, "view only"));
    type("a");
    await queue.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("blocked");
    expect(queue.hasUnsavedChanges).toBe(true);
  });
});
