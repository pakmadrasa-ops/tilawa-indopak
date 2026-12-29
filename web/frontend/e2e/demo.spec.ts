import { expect, test } from "@playwright/test";

test.skip(!process.env.E2E_ENABLED, "set TILAWA_MODELS_DIR or TILAWA_MODELS_URL to run the end-to-end demo test");

test("free recitation of Yā-Sīn 36:1–5 is followed to its last word", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(page.locator("#quran-text .ayah")).toHaveCount(7);
  await expect(page.locator("#quran-text .ayah-number")).toHaveCount(7);
  await page.click("#toggle");
  await expect(page.locator("#status")).toHaveText("Listening", { timeout: 120_000 });
  await expect(page.locator("#ayah")).toHaveAttribute("data-ref", "36:5", { timeout: 90_000 });
  await expect(page.locator("#ayah")).toHaveAttribute("data-word", "3", { timeout: 30_000 });
  await expect(page.locator("#surah-name")).toHaveAttribute("data-surah", "36");
  await expect(page.locator("#quran-text .ayah")).toHaveCount(83);
  await expect(page.locator("#quran-text .ayah-number")).toHaveCount(83);
  await expect(page.locator('#quran-text .ayah[data-ref="36:4"]')).toBeVisible();
  await expect(page.locator('#quran-text .ayah[data-ref="36:6"]')).toBeVisible();
  await expect(page.locator("#quran-text .verse-reference")).toHaveCount(0);
  const fontSizes = await page.locator("#ayah").evaluate((current) => {
    const currentSize = Number.parseFloat(getComputedStyle(current).fontSize);
    const other = document.querySelector("#quran-text .ayah:not(.current-ayah)")!;
    return [currentSize, Number.parseFloat(getComputedStyle(other).fontSize)];
  });
  expect(fontSizes[0]).toBeGreaterThan(fontSizes[1]);
  expect(fontSizes[0] / fontSizes[1]).toBeLessThan(1.1);
  await expect(page.locator("#mistakes li")).toHaveCount(0);
  await page.click("#toggle");
  await expect(page.locator("#status")).toHaveText("Stopped");
});
