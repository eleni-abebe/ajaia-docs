# Architecture note

## What I prioritised

The brief asks for tools that "help teams move faster on shared work". Teams rarely slow down because an editor lacks buttons. They slow down because nobody is sure what was settled, or whether it is still true. That gave me one distinctive feature, **decisions**, built on three things any document editor needs before people trust it:

1. **It doesn't lose work.** Autosave copes with edits made during a save, a dropped connection, leaving the page, and two people editing at once.
2. **Sharing is enforced on the server.** Hiding a button is not access control.
3. **Import is honest.** Files keep the formatting the editor supports, and the app says what it left out.

## Shape

```
Browser   Tiptap editor -> SaveQueue (autosave)
             |  JSON over HTTP
Next.js   Route handlers -> validation -> documents.ts (access rules + SQL)
             |
libSQL    ./data/app.db locally, Turso when hosted
```

| Where | What |
|---|---|
| `src/lib/documents.ts` | Every document query, and the one definition of access they share |
| `src/lib/save-queue.ts` | Autosave and conflict handling, independent of React |
| `src/lib/decision.ts` | The decision block and what counts as its wording |
| `src/lib/editor-schema.ts` | The one definition of valid document content |
| `src/lib/import.ts` | Reading .txt, .md and .docx files |
| `src/lib/html-import.ts` | Converting HTML to editor content in one pass |
| `src/app/api` | Thin HTTP layer |

There are five tables: `users`, `sessions`, `documents`, `shares` and `agreements`.

## Key decisions

**An agreement stores the words, not a tick.** Each agreement row holds the exact text the person agreed to. It is valid when that text equals the decision's current text, and this is worked out each time it is read. There is no "still valid" flag to maintain, so nothing can forget to clear it. Three behaviours follow without extra code: any edit reopens the decision, undoing the edit restores the agreement, and the old wording is there to compare against.

**Nobody can agree to text they haven't seen.** The browser sends the wording on screen, and the insert succeeds only if it matches the saved wording, in a single SQL statement.

**Viewers can agree.** Signing off is not editing, and the person whose approval matters is often not the one writing.

**No AI feature in the product.** A chat sidebar was the obvious addition. Whether two people agreed to the same words is a question with an exact answer, so it gets exact code: free, instant and testable.

**Content is stored as structured JSON, not HTML.** The browser editor, the importer and the API share one schema. The server rejects anything the editor could not open, and scripts in imported files have nowhere to go.

**Saves carry a version number.** The update runs only if the document is still at the version the editor started from, checked and written in one SQL statement. Otherwise the server answers 409 and the person chooses which version to keep. Real-time merging would be nicer, but needs a persistent connection service and would have used most of the timebox. Detecting the conflict removes the serious risk, silent data loss, at a small fraction of the cost.

**Renaming does not take part in versioning.** The last rename wins, so changing a title never interrupts someone who is typing.

**One definition of access.** A single SQL expression works out a person's role: viewer, editor, owner or none. Frequent operations check it inside the same statement that does the work, so there is no gap between checking and acting. Rare ones check it first. People with no access get "not found" rather than "forbidden", so document ids cannot be probed.

**libSQL for storage.** It is a plain SQLite file locally, so reviewers need no setup, and hosted SQLite in production, where serverless disks do not persist. The same SQL runs in both places.

**Demo accounts instead of passwords.** The brief allows this, and it lets reviewers reach sharing sooner. Sessions are still real: random tokens in an HTTP-only cookie, stored hashed, ended on the server at sign-out.

Speed, complexity and the measurements behind them are in the [performance note](PERFORMANCE.md).

## Left out on purpose

- Live cursors and merged editing
- Comments, version history and export
- Objections and deadlines on decisions, and a history of past answers
- Images and tables
- Email invitations, link sharing, folders and search

Two things go beyond the brief: decisions, and separate view and edit roles. Roles were cheap to add, and decisions need them, because people who only approve should not have to be editors.

## Risks to address before real use

- Real sign-in, and rate limits on sign-in and import.
- A limit on the unpacked size of .docx files. Only the uploaded size is capped today.
- Schema migrations. Tables are currently created if missing, which will not handle later changes.

## With another 2-4 hours

1. **Version history and a decision log.** Keep each replaced version and each answer, so a conflict can be undone and a team can see how a decision evolved.
2. **Presence.** Show who else has the document open, so fewer conflicts happen at all.
3. **Export to Markdown**, to complete the round trip with import.
