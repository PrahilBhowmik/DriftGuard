const { test, expect } = require("@playwright/test");
const trace = require("../public/trace.json");
const read = (page, id) => page.locator("#" + id);

async function playAt(film, seconds) {
  await film.evaluate(async video => {
    video.muted = true;
    video.textTracks[0].mode = "showing";
    await video.play();
  });
  await expect.poll(() => film.evaluate(v => v.seekable.length && v.seekable.end(0))).toBeGreaterThan(seconds);
  await film.evaluate((video, time) => { video.currentTime = time; }, seconds);
}

test("sandbox tutorial plays from the library and opens a working database", async ({page}) => {
  await page.goto("./");
  await page.getByRole("link", {name:/Repair a missed inventory update/}).click();
  const film = read(page, "sandbox-film");
  await playAt(film, 39);
  expect(await film.evaluate(v => Math.round(v.duration))).toBe(56);
  await expect.poll(() => film.evaluate(v => v.textTracks[0].activeCues?.[0]?.text)).toContain("Heal");
  await page.getByRole("link", {name:"Launch live sandbox"}).click();
  await expect(read(page, "workspace")).toBeEnabled({timeout:25000});
});

for (const route of ["sandbox-video", "video", "installation-video"]) {
  test("WebM fallback plays and seeks on " + route, async ({page}) => {
    await page.route("**/*.mp4", request => request.abort());
    await page.goto("./#" + route);
    const film = page.locator("#" + route + " video");
    await playAt(film, 28);
    await expect.poll(() => film.evaluate(v => v.currentSrc)).toMatch(/\.webm$/);
    await expect.poll(() => film.evaluate(v => v.currentTime)).toBeGreaterThan(28.3);
    await page.locator("#film-nav a:not([aria-current])").first().click();
    await expect(film).toBeHidden();
    expect(await film.evaluate(v => v.paused)).toBe(true);
  });
}

test("installation guide opens the captioned database recording and links back to the overview film", async ({page}) => {
  await page.goto("./guide.html#install");
  await page.getByRole("link",{name:"Watch the installation on a real inventory table"}).click();
  const installation = read(page,"installation-film");
  await expect(installation).toBeVisible();
  await installation.evaluate(async video => {
    video.muted = true;
    video.textTracks[0].mode = "showing";
    await video.play();
    video.currentTime = video.duration * 0.75;
  });
  await expect.poll(() => installation.evaluate(v => v.textTracks[0].activeCues?.length || 0)).toBeGreaterThan(0);
  await page.getByRole("link",{name:"Watch the product overview"}).click();
  await expect(read(page,"film")).toBeVisible();
  expect(await installation.evaluate(v => v.paused)).toBe(true);
});

test("own-table onboarding exposes the installer and checkpoint guide", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("link", { name: "Use your own tables" }).click();
  await expect(page.getByRole("heading", { name: "Use your own tables" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download SQL installer" })).toHaveAttribute(
    "href", "https://github.com/PrahilBhowmik/DriftGuard/releases/download/v0.3.0/driftguard.sql");
  await page.getByRole("link", { name: "Verify", exact: true }).click();
  await expect(page).toHaveURL(/guide\.html#verify$/);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("narrated product film plays, seeks, loads captions and pauses on exit", async ({page}) => {
  await page.goto("./");
  await page.getByRole("link", {name:"Watch the video"}).click();
  const film = read(page,"film");
  await expect(film).toBeVisible();
  await film.evaluate(async video => {
    video.muted = true;
    video.textTracks[0].mode = "showing";
    await video.play();
  });
  await expect.poll(() => film.evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await expect.poll(() => film.evaluate(video => video.textTracks[0].cues?.length || 0)).toBeGreaterThan(10);
  expect(await film.evaluate(video => video.duration)).toBeGreaterThan(70);
  await film.evaluate(video => { video.currentTime = video.duration / 2; });
  await page.getByRole("link",{name:"Try the interactive walkthrough"}).click();
  await expect(film).toBeHidden();
  expect(await film.evaluate(video => video.paused)).toBe(true);
});

test("product overview links to the existing demo and setup routes", async ({page}) => {
  await page.goto("./");
  await expect(page.getByRole("heading", {name: "Catch drift. Verify the fix."})).toBeVisible();
  await page.getByRole("link", {name: "Explore the demo"}).click();
  await expect(page).toHaveURL(/#demo$/);
  await expect(read(page,"overview")).toBeHidden();
  await expect(read(page,"viewer")).toBeVisible();
  await page.getByRole("link", {name:"Overview",exact:true}).click();
  await page.setViewportSize({width:360,height:740});
  await expect(read(page,"overview")).toBeVisible();
  await page.screenshot({path:test.info().outputPath("overview-mobile.png")});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("link", {name:"Set up locally"}).click();
  await expect(page.getByRole("link",{name:"Download ZIP"})).toBeVisible();
  await page.goto("./#demo");
  await expect(read(page,"overview")).toBeHidden();
  await expect(read(page,"viewer")).toBeVisible();
});

test("payment, lag, loss, gated repair, verification and delete match the recorded tables", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("./");
  await expect(read(page, "viewer")).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("desktop.png"),
    fullPage: true,
  });
  for (const [i, frame] of trace.frames.entries()) {
    await expect(read(page, "head")).toHaveText(String(frame.head));
    await expect(read(page, "checkpoint")).toHaveText(String(frame.checkpoint));
    for (const side of ["source", "sink"]) {
      await expect(read(page, side).locator("tr")).toHaveCount(
        frame[side].length,
      );
      for (const [j, row] of frame[side].entries())
        await expect(
          read(page, side).locator("tr").nth(j).locator("td"),
        ).toHaveText(["#" + row.id, row.status]);
    }
    await expect(read(page, "aligned")).toHaveText(String(frame.aligned));
    await expect(read(page, "naive")).toHaveText(String(frame.naive));
    if (frame.phase === "drift") {
      await expect(read(page, "step")).toBeDisabled();
      await read(page, "heal").click();
    } else if (i < trace.frames.length - 1) await read(page, "step").click();
  }
  await expect(read(page, "step")).toBeDisabled();
  await expect(read(page, "play")).toBeDisabled();
  await read(page, "replay").click();
  await expect(read(page, "verdict")).toHaveText("In sync");
  expect(errors).toEqual([]);
});

test("playback speed, pause, navigation and autoplay stop at drift", async ({
  page,
}) => {
  await page.goto("./");
  await read(page, "speed").selectOption("900");
  await read(page, "play").click();
  await expect(read(page, "play")).toHaveText("Pause");
  await read(page, "play").click();
  await expect(read(page, "verdict")).toHaveText("In sync");
  await read(page, "play").click();
  await expect(read(page, "verdict")).toHaveText("Drift detected");
  await expect(read(page, "play")).toBeDisabled();
  await read(page, "replay").click();
  await read(page, "play").click();
  await page.getByRole("link", { name: "About", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "How reconciliation works" }),
  ).toBeVisible();
  await page.goBack();
  await expect(read(page, "play")).toHaveText("Play");
});

test("mobile navigation, download target, narrow layout and reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await read(page, "step").click();
  expect(
    await read(page, "packet").evaluate(
      (e) => getComputedStyle(e).animationName,
    ),
  ).toBe("none");
  await page.screenshot({
    path: test.info().outputPath("mobile.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByRole("link", { name: "Run locally", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Download ZIP" }),
  ).toHaveAttribute("href", /v0\.2\.0\.zip$/);
  await expect(
    page.getByText("python setup_demo.py", { exact: false }).first(),
  ).toBeVisible();
});

test("failed or malformed trace displays a recoverable load error", async ({
  page,
}) => {
  for (const body of ["{", JSON.stringify({ frames: [{}] })]) {
    await page.route("**/trace.json", (route) => route.fulfill({ body }));
    await page.goto("./");
    await expect(read(page, "error")).toBeVisible();
    await expect(read(page, "viewer")).toBeHidden();
    await page.unroute("**/trace.json");
  }
  await page.reload();
  await expect(read(page, "viewer")).toBeVisible();
});

test("live viewer waits, follows growing recording and resets on a new run", async ({
  page,
}) => {
  let count = 0,
    started = "first";
  await page.route("**/live.json", (route) =>
    count
      ? route.fulfill({
          json: { started, frames: trace.frames.slice(0, count) },
        })
      : route.fulfill({ status: 404, body: "" }),
  );
  await page.goto("./?live=1");
  await expect(read(page, "error")).toBeVisible();
  count = 2;
  await expect(read(page, "verdict")).toHaveText("Healthy lag");
  await expect(read(page, "play")).toBeHidden();
  count = 3;
  await expect(read(page, "verdict")).toHaveText("Drift detected");
  await expect(read(page, "heal")).toBeHidden();
  count = 1;
  started = "second";
  await expect(read(page, "verdict")).toHaveText("In sync");
});
