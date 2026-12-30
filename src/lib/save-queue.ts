import type { JSONContent } from "@tiptap/core";
import { ApiError } from "./client-api";

export type SaveState =
  | { kind: "saved" | "unsaved" | "saving" }
  /** Temporary failure; it retries on its own. */
  | { kind: "retrying"; message: string }
  /** Someone else saved first. Saving stops until the user picks a version. */
  | { kind: "conflict"; message: string }
  /** The server refused, for example because access was removed. */
  | { kind: "blocked"; message: string };

interface Options {
  version: number;
  read: () => JSONContent;
  send: (content: JSONContent, baseVersion: number) => Promise<number>;
  onState: (state: SaveState) => void;
  saveDelay?: number;
  retryDelay?: number;
}

/**
 * Autosave without the usual ways of losing work: one request at a time, edits made
 * during a save are sent next, and a conflict never overwrites anything by itself.
 */
export class SaveQueue {
  private version: number;
  private dirty = false;
  private failures = 0;
  private stopped = false;
  private conflictVersion: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;

  constructor(private readonly options: Options) {
    this.version = options.version;
  }

  get currentVersion() {
    return this.version;
  }

  get hasUnsavedChanges() {
    return this.dirty || this.running !== null;
  }

  /** Call after every edit. */
  changed() {
    const wasDirty = this.dirty;
    this.dirty = true;
    if (this.stopped || this.running) return;
    if (!wasDirty) this.options.onState({ kind: "unsaved" }); // Not on every keystroke.
    this.schedule(this.options.saveDelay ?? 800);
  }

  /** Saves now. Resolves once nothing is left to send, or saving has failed. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Resolves a conflict in favour of the local text. */
  keepMine(): Promise<void> {
    if (this.conflictVersion !== null) this.version = this.conflictVersion;
    this.conflictVersion = null;
    this.stopped = false;
    this.dirty = true;
    return this.flush();
  }

  /** Call after loading the server's copy into the editor. */
  reset(version: number) {
    clearTimeout(this.timer);
    this.version = version;
    this.conflictVersion = null;
    this.dirty = false;
    this.stopped = false;
    this.options.onState({ kind: "saved" });
  }

  /** Call when the editor closes. Sends anything still waiting, for example after browser Back. */
  dispose() {
    void this.flush();
  }

  private schedule(delay: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async run() {
    while (this.dirty && !this.stopped) {
      this.dirty = false;
      this.options.onState({ kind: "saving" });
      try {
        this.version = await this.options.send(this.options.read(), this.version);
        this.failures = 0;
        if (!this.dirty) this.options.onState({ kind: "saved" });
      } catch (error) {
        this.dirty = true;
        this.fail(error);
        return;
      }
    }
  }

  private fail(error: unknown) {
    const status = error instanceof ApiError ? error.status : 0;
    const message = error instanceof Error ? error.message : "Saving failed.";
    if (status === 409) {
      this.stopped = true;
      this.conflictVersion = Number((error as ApiError).data.version);
      this.options.onState({ kind: "conflict", message });
    } else if (status >= 400 && status < 500) {
      this.stopped = true;
      this.options.onState({ kind: "blocked", message });
    } else {
      this.options.onState({ kind: "retrying", message });
      // Waits longer after each failure, up to 30 seconds.
      this.schedule(Math.min((this.options.retryDelay ?? 4000) * 2 ** this.failures++, 30_000));
    }
  }
}
