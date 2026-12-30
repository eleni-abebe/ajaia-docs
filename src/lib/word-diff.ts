export interface DiffPart {
  kind: "same" | "removed" | "added";
  text: string;
}

/**
 * Word-level difference between two short passages (longest common subsequence).
 * Words shared at the start and end are skipped first, so a typical edit costs O(n), and
 * only the part that changed pays O(a × b).
 */
export function diffWords(before: string, after: string): DiffPart[] {
  const wordsBefore = before.split(/(\s+)/).filter(Boolean);
  const wordsAfter = after.split(/(\s+)/).filter(Boolean);
  const shorter = Math.min(wordsBefore.length, wordsAfter.length);
  let start = 0;
  while (start < shorter && wordsBefore[start] === wordsAfter[start]) start++;
  let end = 0;
  while (end < shorter - start && wordsBefore.at(-1 - end) === wordsAfter.at(-1 - end)) end++;

  const a = wordsBefore.slice(start, wordsBefore.length - end);
  const b = wordsAfter.slice(start, wordsAfter.length - end);
  // Decisions are short; for anything huge, show both versions in full.
  if (a.length * b.length > 1_000_000) {
    return [{ kind: "removed", text: before }, { kind: "added", text: after }];
  }

  // common[i * width + j] is the longest match between a[i..] and b[j..].
  const width = b.length + 1;
  const common = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const at = i * width + j;
      common[at] =
        a[i] === b[j] ? common[at + width + 1] + 1 : Math.max(common[at + width], common[at + 1]);
    }
  }

  const parts: DiffPart[] = [];
  const add = (kind: DiffPart["kind"], text: string) => {
    const last = parts.at(-1);
    if (last?.kind === kind) last.text += text;
    else parts.push({ kind, text });
  };
  if (start > 0) add("same", wordsBefore.slice(0, start).join(""));
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add("same", a[i++]);
      j++;
    } else if (j === b.length || (i < a.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) {
      add("removed", a[i++]);
    } else {
      add("added", b[j++]);
    }
  }
  if (end > 0) add("same", wordsBefore.slice(-end).join(""));
  return groupChanges(parts);
}

/** Turns "the→every support→internal" into "the support→every internal", which is easier to read. */
function groupChanges(parts: DiffPart[]): DiffPart[] {
  const result: DiffPart[] = [];
  let removed = "";
  let added = "";
  const finish = () => {
    if (removed) result.push({ kind: "removed", text: removed });
    if (added) result.push({ kind: "added", text: added });
    removed = added = "";
  };
  parts.forEach((part, index) => {
    if (part.kind === "removed") removed += part.text;
    else if (part.kind === "added") added += part.text;
    else if (!part.text.trim() && removed && added && index < parts.length - 1) {
      removed += part.text;
      added += part.text;
    } else {
      finish();
      result.push(part);
    }
  });
  finish();
  return result;
}
