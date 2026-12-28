import { expect, test } from "@playwright/test";

const guides = ["linear", "slack", "quickbooks", "xero", "gmail", "linkedin"];

test("the home page compares apps and follows who needs to connect", async ({ page }) => {
  await page.goto("/");
  const slack = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Slack", exact: true }) });
  await expect(slack).toContainText(/weeks waiting/);
  await page.getByRole("radio", { name: "My own account" }).check();
  await expect(slack).toContainText("No waiting");
  await slack.getByRole("link").click();
  await expect(page).toHaveURL(/\/guides\/slack\?for=build/);
  await expect(page.getByRole("radio", { name: "My own account" })).toBeChecked();
});

test("search works with the keyboard alone", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox");
  await box.fill("gma");
  await expect(page.getByRole("option", { name: /^Gmail/ })).toBeVisible();
  await box.press("ArrowDown");
  await expect(page.getByRole("option", { name: /^Gmail/ })).toHaveAttribute("aria-selected", "true");
  await box.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await box.press("ArrowDown");
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/guides\/gmail/);
});

test("a guide keeps ticks, shows quotes and changes with the target", async ({ page }) => {
  await page.goto("/guides/slack");
  const steps = page.locator(".step");
  const all = await steps.count();
  await page.getByRole("radio", { name: "My own account" }).check();
  expect(await steps.count()).toBeLessThan(all);
  await page.reload();
  await expect(page.getByRole("radio", { name: "My own account" })).toBeChecked();

  await page.getByRole("checkbox").first().check();
  await expect(page.getByText(/^1 of/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox").first()).toBeChecked();

  await steps.first().locator("summary").click();
  await expect(steps.first().locator("blockquote").first()).toBeVisible();
});

test("a guide is readable as Markdown and JSON", async ({ request }) => {
  const md = await request.get("/guides/gmail.md");
  expect(md.headers()["content-type"]).toContain("text/markdown");
  expect(await md.text()).toContain("## Steps");
  expect((await (await request.get("/api/guides/gmail")).json()).app.slug).toBe("gmail");
  expect((await request.get("/api/guides/nope")).status()).toBe(404);
});

for (const path of ["/", "/how-we-check", "/guides/not-a-real-app", ...guides.map((g) => `/guides/${g}`)]) {
  test(`${path} fits the screen and has no errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
