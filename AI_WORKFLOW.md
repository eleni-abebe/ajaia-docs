# AI workflow note

## Tools

**Claude Code** (Claude Opus 5.6) was used for planning, implementation, tests and first drafts of these documents. The app itself contains no AI features.

## Where it sped things up

- Researching what Ajaia does and where teams struggle with shared documents, which led to the decisions feature.
- Turning the brief into a scoped plan and a working full stack slice.
- Writing the API, editor interface and tests together, so each rule had a check as it was built.
- Driving two signed-in browsers at once to try sharing and conflicts, which is slow to do by hand.
- Recording the screen for the walkthrough video, with a script that uses the live site.

## What was changed or rejected

| First output | Problem | Change |
|---|---|---|
| Markdown tables converted row by row | A test showed all rows running together, because HTML parsers move paragraphs out of tables | Table wrappers are now removed during conversion |
| Original interface font | Screenshots showed "Ajaia" reading as "Ajala" in bold | Replaced the font |
| Word comparison in a changed decision | A screenshot showed it running together: "theevery supportinternal" | Neighbouring changes are grouped into phrases |
| Message when a decision changed while being read | It appeared before the new wording had loaded | The new wording loads first |
| Import that built a simulated browser page | Measured at 2.1 s for a 100 KB file, and quadratic on broken HTML | Replaced with a single-pass converter, checked against the old one on 71 real files with identical text |
| Query for "owned or shared" documents | Measured slowing down as other people added documents | Rewritten as two index lookups |
| A lighter HTML library | Security audit reported 3 high-severity vulnerabilities | Rejected |
| Autosave when the editor closed | An audit found that the browser's Back button, pressed within a second of typing, lost the last edit | Waiting edits are now sent on close, with a test for it |
| Avatar colours picked from five options | Two of the three demo users had the same colour | Widened the palette |

Some common defaults were also avoided on purpose:

- **An AI chat sidebar**, because it is the default addition and does not solve a problem in the brief.
- **Last write wins** for saving, because it silently deletes a colleague's work.
- **A SQLite file on the host**, because serverless disks are wiped and documents would disappear.
- **Storing HTML**, because it would need separate sanitising everywhere it is shown.
- **The Word converter's default settings**, because they drop underlines.

## How the result was checked

- **Correctness:** 53 automated tests cover what each role can and cannot do, when agreements lapse and return, simultaneous saves, invalid content, damaged and unsupported files, and autosave failures.
- **Real use:** 6 browser tests run against the production build, including two people editing the same document and a decision being agreed, changed and restored.
- **Edge cases tried in a real browser:** losing the connection while typing, having access reduced mid-edit, a malicious link sent straight to the API, and opening a document without changing it (which must not create a new version).
- **Hosted database:** a 29-step check of the whole app was run on the live site, against the official libSQL server over the network, and against the local file.
- **Speed:** measured before and after each change; see `PERFORMANCE.md`.
- **Look and feel:** screenshots reviewed at desktop and phone sizes.

## My role

Claude Code wrote most of the code. I set the direction, decided when the result was good enough, and checked the final product.

- **I rejected the first version.** It met the brief, but anyone could have got the same thing from the same prompt. I asked for something distinctive, which led to the decisions feature.
- **I asked for an efficiency review.** It found real problems, including a document list that slowed down as other people added documents.
- **I asked for a strict audit before deploying.** It found a bug that lost the last edit when someone pressed the browser's Back button.
- **I deployed the app and tested the live site** from start to finish.

**What I like most:** an agreement is tied to the exact words. It is a simple rule, and it solves a problem I think every team has: someone changes a line, and nobody notices.

**What I would change next:** a decision shows who agrees now, but not how it got there. I would add a history of each wording and who agreed to it. I would also notify people when a decision changes, because today they only find out when they open the app.
