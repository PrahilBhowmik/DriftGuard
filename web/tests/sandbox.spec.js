const { test, expect } = require("@playwright/test");

async function ready(page) {
  await expect(page.locator("#workspace")).toBeEnabled({timeout: 25000});
}
async function click(page, name) {
  await page.getByRole("button", {name, exact:true}).click();
  await ready(page);
}
async function counts(page, naive, drift) {
  await expect(page.locator("#naive")).toHaveText(String(naive));
  await expect(page.locator("#drift")).toHaveText(String(drift));
}

test("checkpoint repair excludes future changes and reset clears pending work", async ({page}) => {
  await page.goto("./");
  await page.getByRole("link", {name:"Launch live sandbox"}).click();
  await ready(page);
  await counts(page, 0, 0);
  await expect(page.locator("#drop")).toBeDisabled();
  await click(page, "Save row");
  await counts(page, 1, 0);
  await click(page, "Save row");
  await expect(page.locator("#head")).toHaveText("1");
  await click(page, "Drop next");
  await counts(page, 1, 1);
  await page.fill("#qty", "12");
  await click(page, "Save row");
  await counts(page, 0, 1);
  await click(page, "Heal A-17");
  await counts(page, 1, 0);
  await expect(page.locator("#mirror tr").first()).toContainText("9");
  await click(page, "Apply next");
  await counts(page, 0, 0);
  await click(page, "Delete row");
  await click(page, "Reset sandbox");
  await expect(page.locator("#head")).toHaveText("0");
  await counts(page, 0, 0);
});

test("insert, missed delete, targeted repairs, zero stock and mobile layout", async ({page}) => {
  await page.setViewportSize({width:360,height:740});
  await page.goto("./sandbox.html");
  await ready(page);
  await click(page, "Delete row");
  await click(page, "Drop next");
  await page.fill("#sku","TEST-12345678901");
  await page.fill("#qty","0");
  await click(page,"Save row");
  await click(page,"Drop next");
  await counts(page,2,2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await click(page,"Heal A-17");
  await counts(page,1,1);
  await click(page,"Heal TEST-12345678901");
  await counts(page,0,0);
  await click(page,"Delete row");
  await click(page,"Apply next");
  await counts(page,0,0);
  await click(page,"Delete row");
  await expect(page.locator("#status")).toContainText("SKU not found");
  await page.reload();
  await ready(page);
  await expect(page.locator("#source")).toContainText("A-17");
});

test("engine download failure offers a working retry", async ({page}) => {
  await page.route("**/engine/install.sql", route => route.abort(), {times:1});
  await page.goto("./sandbox.html");
  await page.getByText("Reload", {exact:true}).click();
  await ready(page);
  await counts(page,0,0);
});

test("tabs are isolated and invalid writes never advance the revision", async ({page, context}) => {
  await page.goto("./sandbox.html");
  await ready(page);
  await page.fill("#qty","-1");
  await click(page,"Save row");
  await expect(page.locator("#head")).toHaveText("0");
  await page.fill("#qty","8");
  await click(page,"Save row");
  await click(page,"Drop next");
  const other = await context.newPage();
  await other.goto("./sandbox.html");
  await ready(other);
  await counts(other,0,0);
  await counts(page,1,1);
  await page.fill("#qty","6");
  await click(page,"Save row");
  await click(page,"Apply next");
  await counts(page,0,0);
  await expect(other.locator("#head")).toHaveText("0");
});
