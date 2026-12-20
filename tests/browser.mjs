import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: [
    "--no-sandbox",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage({ hasTouch: true });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      !m.text().startsWith("INFO: Created TensorFlow Lite")
    )
      errors.push(m.text());
  });
  const click = (t) => page.getByText(t, { exact: false }).first().click();
  const wait = (n) => page.waitForTimeout(n);
  await page.goto("http://localhost:4173");
  await page.screenshot({ path: "/tmp/start.png" });
  await click("Try without camera");
  await page.locator(".display").waitFor();
  await click("Studio");
  const select = page.locator("select:visible");
  await select.nth(4).selectOption("0");
  await select.first().selectOption("9");
  await page.locator("button.gold").click();
  await page.evaluate(() => scrollTo(0, 0));
  const box = await page.locator(".display canvas").boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + 40;
  await page.mouse.move(x, y);
  console.log(
    box,
    await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.tagName,
      [x, y],
    ),
  );
  await page.mouse.down();
  await wait(900);
  await page.screenshot({ path: "/tmp/app.png" });
  await wait(450);
  await page.mouse.up();
  await page.locator("button.gold").click();
  const link = page.locator("a").first();
  await link.waitFor();
  const data = Buffer.from(
    await link.evaluate(async (a) =>
      Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())),
    ),
  );
  assert.equal(data.readInt16LE(34), 24);
  assert.equal(data.readUInt32LE(40), data.length - 44);
  const rate = data.readUInt32LE(24);
  let n = 0,
    prev = 0,
    peak = 0;
  for (let i = 44; i < data.length; i += 6) {
    const value = data.readIntLE(i, 3);
    if (value > 0 && prev <= 0) n++;
    prev = value;
    peak = Math.max(peak, Math.abs(value));
  }
  console.log("WAV", data.length, rate, n, peak);
  assert(peak > 10000 && n > 130);
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "take.wav", mimeType: "audio/wav", buffer: data });
  await page.getByRole("button", { name: "▶", exact: true }).click();
  await wait(260);
  assert(
    await page
      .locator("[aria-label=Seek]")
      .evaluate((e) => Number(e.value) > 0),
  );
  await page.locator("nav button").last().click();
  for (let i = 0; i < 12; i++) await select.first().selectOption(String(i));
  await click("⛶");
  await wait(200);
  assert(await page.evaluate(() => !!document.fullscreenElement));
  await click("⛶");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".display canvas").tap();
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1280, height: 900 });
  await select.nth(3).selectOption("sim");
  await click("Easy notes");
  assert.equal(await select.nth(1).inputValue(), "3");
  assert.equal(await select.nth(2).inputValue(), "12");
  await click("Restore settings");
  assert.equal(await select.nth(2).inputValue(), "24");
  await wait(600);
  await page.screenshot({ path: "/tmp/app.png" });
  await click("Tracking");
  await click("Calibrate");
  await page.getByRole("button", { name: "Confirm" }).click({ timeout: 32000 });
  await page.locator("nav button").nth(2).click();
  await select.nth(3).selectOption("camera");
  await page.waitForFunction(
    () =>
      document.querySelector("footer").textContent.match(/([0-9.]+) fps/)?.[1] >
      0,
    null,
    { timeout: 30000 },
  );
  const text = await page.locator("footer").innerText();
  console.log("Tracking", text, errors);
  assert(text.includes("fps") && !text.includes(" 0.0 fps"));
  await click("Tracking");
  page.once("dialog", (d) => d.accept("desk"));
  await click("Save profile");
  await page.reload();
  assert.deepEqual(
    await page.evaluate(() =>
      JSON.parse(localStorage.aether).profiles.desk.bounds.map((x) =>
        Math.round(100 * x),
      ),
    ),
    [47, 90, 22, 78],
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
