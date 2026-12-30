# Ajaia Docs

A collaborative document editor that knows when an agreement has changed.

It covers the basics: rich text, file import, sharing and autosave. It also handles something ordinary editors leave to memory. Mark a passage as a **decision** and teammates agree to its exact wording. If anyone edits it later, the agreement lapses, and each person is shown what changed since they agreed.

**Live app:** https://ajaia-docs-vert-five.vercel.app

![Daniel sees what changed since he agreed](docs/screenshots/3-decision-changed.png)

## Try it in three minutes

Sign-in is a choice of three demo accounts. There are no passwords.

| Account | Email | Starts with |
|---|---|---|
| Maya Chen | maya@example.com | Owns "Spring launch plan"; can view Daniel's notes |
| Daniel Okafor | daniel@example.com | Owns "Customer interview notes"; can edit Maya's plan |
| Priya Nair | priya@example.com | Owns nothing; can view Maya's plan |

1. Sign in as **Daniel**. "Spring launch plan" says a decision needs his answer. Open it: he agreed to earlier wording, and the changed words are marked. Choose **Agree to new wording**.
2. Switch to **Maya**, open the same plan and edit the decision. The agreement lapses as you type. Undo, and it returns.
3. Go back to the list and create a document, format some text, wait for "Saved", then refresh.
4. Choose **Share** and add `daniel@example.com` as "Can edit".
5. In a **private window**, sign in as **Daniel** and open the document.
6. Type something as Daniel, then return to Maya's window. His change appears.
7. To see a conflict, set Maya's window to **Offline** (browser developer tools > Network) and type. Type as Daniel too, then set Maya back online. She is asked which version to keep; nothing is overwritten silently.
8. Back on the list, choose **Import file** and use a file from [samples](samples).

## Run it locally

Requires Node.js 20.9 or later. No accounts, keys or environment variables are needed.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Data is kept in `data/app.db`; delete the `data` folder to start again with the demo documents.

## Tests

```bash
npm test                            # API, access rules, decisions, import and autosave
npm run typecheck
npm run build && npm run test:e2e   # browser tests; needs Google Chrome installed
```

The API tests call the real route handlers against a temporary database. The browser tests run two signed-in people side by side.

## Decisions

- Select one or more normal paragraphs and choose **Decision** in the toolbar. Headings and list items can't be decisions.
- Everyone with access can agree, including people who can only view.
- Only wording counts. Making a word bold does not reopen a decision; restoring the old wording restores the agreement.
- You can't agree to text you haven't seen. If it changed while you were reading, you are shown the new version first.
- The document list shows how many decisions are waiting for you.

## File import

Import creates a new document from a **.txt**, **.md** or **.docx** file of up to **2 MB**.

- Headings, bold, italic, underline, strikethrough, lists, quotes, code and web links are kept. Links to other local files become plain text.
- Headings below level 3 become level 3.
- Images are left out and tables become plain text. The app says so when this happens.

## Deploy

The app runs on Vercel with a Turso database (hosted SQLite). Both have free plans.

```bash
npx vercel login
npx vercel link          # when asked for a project name, use ajaia-docs
```

In the Vercel dashboard, open the project's **Storage** tab, add **Turso**, and connect it to the project. Check under Settings > Environment Variables that these exist for Production:

| Variable | Value |
|---|---|
| `TURSO_DATABASE_URL` | the database's `libsql://` address |
| `TURSO_AUTH_TOKEN` | its access token |

Then deploy:

```bash
npx vercel deploy --prod
```

Share the short production address shown under Domains in the dashboard. Longer addresses belong to single deployments and may ask visitors to sign in to Vercel.

Tables and demo data are created on the first request. Open the URL in a private window to confirm it is public, and follow the steps above. If the database is not configured, the app shows an error instead of storing documents somewhere temporary.

## Known limits

- Sign-in is for demonstration only: anyone with the link can use any of the three accounts.
- People do not see each other's typing live. An idle tab updates when you return to it.
- When two people edit at once, one whole version is kept; edits are not merged.
- Decisions record who agrees to the current wording, not a full history of past answers.
- Sharing works between existing accounts. There are no email invitations.

## More

- [Architecture note](ARCHITECTURE.md)
- [Performance note](PERFORMANCE.md)
- [AI workflow note](AI_WORKFLOW.md)
- [What is in this submission](SUBMISSION.md)
