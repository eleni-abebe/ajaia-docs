# Performance note

I measured first, fixed what was slow, then measured again. Code that was already cheap was left simple.

## Results

Measured on one laptop with a local database. Treat the ratios as more meaningful than the exact times.

| Operation | Before | After | What changed |
|---|---|---|---|
| One keystroke, in a document with 1,500 paragraphs and 60 changed decisions | 81 ms | 7 ms | Decisions re-render only when their own data changes |
| Listing your documents when others own 4,000 | 42 ms | 3 ms | Two index lookups replace a full table scan |
| Listing 1,000 documents of your own | 107 ms | 64 ms | Large content is stored in the last column |
| Importing 100 KB of Markdown | 2.1 s | 0.3 s | One pass over the file, with no simulated browser page |
| Importing 100 KB of broken table tags | 4.2 s | 0.1 s | Quadratic pattern matching removed |
| Comparing 450 words with one changed | 46 ms | 0.9 ms | Matching words at both ends are skipped first |
| Returning to a tab when nothing changed (180 KB document) | 182 KB | 0.3 KB | The browser says which version it has |
| Opening the document list | 15 prefetch requests | 0 | Documents load when they are opened |

Saving 1,500 paragraphs takes about 30 ms, as it did before. The gain there is one database round trip fewer, which matters when the database is hosted elsewhere.

## Database round trips per request

Each includes one for the session.

| Request | Before | After |
|---|---|---|
| Save | 3 | 2 |
| Open | 3 | 2 |
| Agree to a decision | 5 | 2 |
| Share | 6 | 4 |

## Complexity

| Code | Time | Where |
|---|---|---|
| List documents | O(k log n + k log k) for your k documents among n | `listDocuments` |
| Access check | O(log n) | `ROLE` in `documents.ts` |
| Save, open | O(size of the document) | `saveContent`, `getDocument` |
| Import | O(size of the file); nesting is capped at 200 levels | `html-import.ts` |
| Decision ids after an edit | O(blocks); text is never visited | `uniqueDecisionIds` |
| Show all decisions | O(decisions × people); was O(decisions² × people²) | `indexAgreements` |
| Word comparison | O(words) for a typical edit; O(a × b) for the part that changed, capped at 1 million steps | `diffWords` |

A test runs `EXPLAIN QUERY PLAN` on the main queries and fails if any of them would read a whole table.

## Network and energy

- Typing sends nothing until it pauses for 0.8 seconds, and only one save runs at a time.
- When the server can't be reached, retries wait 4, 8, 16 and then 30 seconds.
- Nothing polls. Tabs refresh when someone returns to them.
- Oversized uploads are refused from their header, before the body is read.

## Accepted costs

- **Each save sends the whole document.** Sending only the changes would be smaller, but the server would need to replay them. That is worth doing together with live co-editing, not before.
- **The document list isn't paged.** It is fast at 1,000 documents. Beyond that it should load in pages.
- **Importing a full 2 MB file takes several seconds.** It is linear and rare. A background job would be the next step.
