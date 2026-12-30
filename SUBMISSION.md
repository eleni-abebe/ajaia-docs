# Submission

**Live app:** https://ajaia-docs-vert-five.vercel.app
**Walkthrough video:** https://youtu.be/DlbcxDuu_Cc

## Test accounts

Choose any of these on the sign-in page. No password is needed.

- Maya Chen (maya@example.com)
- Daniel Okafor (daniel@example.com)
- Priya Nair (priya@example.com)

To see sharing from both sides, use a private window for the second account. The README has a three-minute route through the app.

## Included

| Item | Location |
|---|---|
| Source code | `src/` |
| Automated tests | `tests/` |
| Setup, run and deploy instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| Performance note | `PERFORMANCE.md` |
| AI workflow note | `AI_WORKFLOW.md` |
| Walkthrough video link | `VIDEO_URL.txt` |
| Screenshots | `docs/screenshots/` |
| Files to try importing | `samples/` |

## Working

- **Decisions:** people agree to exact wording, and the agreement lapses if the wording changes. Each person sees what changed since they agreed
- Create, rename, edit, delete and reopen documents, with autosave
- Bold, italic, underline, strikethrough, three heading levels, bulleted and numbered lists, quotes, undo and redo
- Import of .txt, .md and .docx files up to 2 MB
- Sharing as viewer or editor, changing a role, and removing access, all enforced on the server
- A clear choice when two people edit the same document at once

## Incomplete or simplified

- Sign-in uses demo accounts without passwords
- No live co-editing: conflicts are detected, not merged
- Decisions keep current answers only, not a history
- Images are not imported, and tables become plain text

## Next, with another 2-4 hours

1. Version history and a decision log
2. Showing who else has the document open
3. Export to Markdown
