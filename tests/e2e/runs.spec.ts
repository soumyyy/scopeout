import { expect, test } from "@playwright/test";

const search = (page: import("@playwright/test").Page) => page.getByRole("combobox", { name: /app/i });

test("a new app is researched live, checked and saved as a guide", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("Acme Docs");
  await search(page).press("Enter");
  await expect(page).toHaveURL(/\/runs\//);
  const run = page.url();

  await expect(page.getByText("Clients must be registered first")).toBeVisible({ timeout: 25_000 });
  // One finding has an invented quote, another a number its quote does not contain.
  await page.getByText("2 thrown out").click();
  await expect(page.getByText("This line is invented")).toBeVisible();
  await expect(page.getByText(/claim says 45 but the quotes do not/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Draft so far" })).toBeVisible({ timeout: 15_000 });

  await expect(page).toHaveURL(/\/guides\/acme-docs/, { timeout: 25_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Getting your Acme Docs OAuth app approved");
  await expect(page.getByText("Codes last 10 minutes at most.").first()).toBeVisible();
  await expect(page.getByText("Codes never expire.")).toBeHidden();
  await page.getByText("1 correction made after it was written").click();
  await expect(page.getByText("Codes never expire.")).toBeVisible();

  // The lighter route skips the review and its step.
  await expect(page.getByText("Up to 2 weeks", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ask for review" })).toBeVisible();
  await page.getByRole("radio", { name: "Only read docs" }).check();
  await expect(page.getByText("of work, no waiting")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ask for review" })).toBeHidden();
  await expect(page).toHaveURL(/need=b/);

  // The old run link leads to the guide, and the same search now opens it straight away.
  await page.goto(run);
  await expect(page).toHaveURL(/\/guides\/acme-docs/);
  await page.goto("/");
  await search(page).fill("acme docs");
  await search(page).press("Enter");
  await expect(page).toHaveURL(/\/guides\/acme-docs/);
});

test("an ambiguous name offers choices", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("Mercury");
  await page.getByRole("button", { name: "Get the guide" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Which Mercury do you mean?", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Mercury Bank" })).toBeVisible();
});

test("an unknown app says so and offers another try", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("Zzyzx");
  await page.getByRole("button", { name: "Get the guide" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("could not find", { timeout: 20_000 });
  await expect(search(page)).toBeVisible();
});

test("an AI outage ends clearly and can be retried", async ({ page }) => {
  await page.goto("/");
  await search(page).fill("Outage Inc");
  await page.getByRole("button", { name: "Get the guide" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 25_000 });
});

test("the API refuses bad input, other sites and too many runs", async ({ request }) => {
  const post = (data: unknown, headers = {}) => request.post("/api/runs", { data: data as object, headers });
  expect((await post({ app: "" })).status()).toBe(400);
  expect((await post({ app: "x".repeat(200) })).status()).toBe(400);
  expect((await post({ app: "Acme" }, { origin: "https://evil.example" })).status()).toBe(403);
  expect((await request.get("/api/runs/nope")).status()).toBe(404);
  const ip = { "x-real-ip": "203.0.113.9" };
  const codes = [];
  for (let i = 0; i < 9; i++) codes.push((await post({ app: `Zzyzx ${i}` }, ip)).status());
  expect(codes.at(-1)).toBe(429);
  expect(codes[0]).toBe(202);
});
