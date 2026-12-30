import { expect, test, type Browser, type Page } from "@playwright/test";

async function signIn(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  return page;
}
const editorOf = (page: Page) => page.getByLabel("Document content");
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

async function createDocument(page: Page, title: string) {
  await page.getByRole("button", { name: "New document" }).click();
  await page.getByLabel("Document title").fill(title);
  await page.keyboard.press("Enter");
  await editorOf(page).click();
}
async function shareWith(page: Page, email: string, role: "Can edit" | "Can view") {
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Access for new person").selectOption(role);
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByText(email)).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
}

test("formatting survives a reload, and viewers can read but not edit", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  await createDocument(maya, "Formatting check");
  await maya.getByLabel("Text style").selectOption("Heading 1");
  await maya.keyboard.type("Big title");
  await maya.keyboard.press("Enter");
  for (const mark of ["Bold", "Italic", "Underline"]) {
    await maya.getByRole("button", { name: mark }).click();
    await maya.keyboard.type(mark);
    await maya.getByRole("button", { name: mark }).click();
    await maya.keyboard.type(" ");
  }
  await maya.keyboard.press("Enter");
  await maya.getByRole("button", { name: "Bulleted list" }).click();
  await maya.keyboard.type("A point");
  await saved(maya);
  await maya.reload();

  const editor = editorOf(maya);
  await expect(maya.getByLabel("Document title")).toHaveValue("Formatting check");
  await expect(editor.locator("h1")).toHaveText("Big title");
  await expect(editor.locator("strong")).toHaveText("Bold");
  await expect(editor.locator("em")).toHaveText("Italic");
  await expect(editor.locator("u")).toHaveText("Underline");
  await expect(editor.locator("ul li")).toHaveText("A point");

  await shareWith(maya, "priya@example.com", "Can view");
  const priya = await signIn(browser, "Priya Nair");
  const shared = priya.getByRole("region", { name: "Shared with me" });
  await shared.getByRole("link", { name: "Formatting check" }).click();
  await expect(editorOf(priya).locator("h1")).toHaveText("Big title");
  await expect(editorOf(priya)).toHaveAttribute("contenteditable", "false");
  await expect(priya.getByRole("toolbar")).toHaveCount(0);
  await expect(priya.getByRole("button", { name: "Share" })).toHaveCount(0);
});

test("two people editing at once get a choice, not a silent overwrite", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  await createDocument(maya, "Conflict check");
  await maya.keyboard.type("Start.");
  await saved(maya);
  await shareWith(maya, "daniel@example.com", "Can edit");

  const daniel = await signIn(browser, "Daniel Okafor");
  await daniel.getByRole("link", { name: "Conflict check" }).click();
  await editorOf(daniel).click();
  await daniel.keyboard.press("Control+End");
  await daniel.keyboard.type(" Daniel was here.");
  await saved(daniel);

  await editorOf(maya).click();
  await maya.keyboard.press("Control+End");
  await maya.keyboard.type(" Maya too.");
  await expect(maya.getByText("Daniel Okafor saved a newer version")).toBeVisible();
  await expect(editorOf(maya)).toContainText("Maya too.");
  await maya.getByRole("button", { name: "Load the newer version" }).click();
  await expect(editorOf(maya)).toHaveText("Start. Daniel was here.");
  await saved(maya);
});

test("leaving straight after typing keeps the text", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await createDocument(page, "Quick exit");
  await page.keyboard.type("Typed just before leaving");
  await page.getByRole("button", { name: "Back to documents" }).click();
  await page.getByRole("link", { name: "Quick exit" }).click();
  await expect(editorOf(page)).toHaveText("Typed just before leaving");
});

test("the browser's Back button keeps the last edit too", async ({ browser }) => {
  const page = await signIn(browser, "Maya Chen");
  await createDocument(page, "Browser back");
  await page.keyboard.type("Typed just before going back");
  await page.goBack();
  await page.getByRole("link", { name: "Browser back" }).click();
  await expect(editorOf(page)).toHaveText("Typed just before going back");
});

test("files become editable documents, and bad files are explained", async ({ browser }) => {
  const page = await signIn(browser, "Daniel Okafor");
  const input = page.getByLabel("File to import");
  await input.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("isn't supported");

  await input.setInputFiles("samples/quarterly-summary.docx");
  await expect(editorOf(page).locator("h1")).toHaveText("Quarterly summary");
  await expect(editorOf(page).locator("u")).toHaveText("underlined");
  await page.getByRole("button", { name: "Back to documents" }).click();

  await page.getByLabel("File to import").setInputFiles("samples/project-brief.md");
  await expect(page.getByText("Tables were converted to plain text.")).toBeVisible();
  await expect(editorOf(page)).toHaveAttribute("contenteditable", "true");
});

test("editing an agreed decision reopens it, and undoing the edit restores it", async ({ browser }) => {
  const maya = await signIn(browser, "Maya Chen");
  await createDocument(maya, "Decision check");
  await maya.keyboard.type("Launch in March");
  await maya.getByRole("button", { name: "Decision" }).click();
  await saved(maya);
  await shareWith(maya, "priya@example.com", "Can view");
  const mine = maya.getByRole("group", { name: "Decision" });
  await mine.getByRole("button", { name: "Agree" }).click();
  await expect(mine).toContainText("1 of 2 agreed");

  const priya = await signIn(browser, "Priya Nair");
  await expect(priya.getByRole("listitem").filter({ hasText: "Decision check" })).toContainText("needs your answer");
  await priya.getByRole("link", { name: "Decision check" }).click();
  const hers = priya.getByRole("group", { name: "Decision" });
  await hers.getByRole("button", { name: "Agree" }).click();
  await expect(hers).toContainText("Everyone agreed");

  await maya.reload();
  await expect(mine).toContainText("Everyone agreed");
  await mine.getByText("Launch in March").click();
  await maya.keyboard.press("End");
  await maya.keyboard.type(" or April");
  await expect(mine).toContainText("Changed since it was agreed");
  await saved(maya);

  await priya.reload();
  await expect(hers.locator("ins")).toContainText("or April");
  await expect(hers.getByRole("button", { name: "Agree to new wording" })).toBeVisible();

  await maya.keyboard.press("Control+z");
  await expect(mine).toContainText("Everyone agreed");
  await saved(maya);
  await priya.reload();
  await expect(hers).toContainText("Everyone agreed");
});
