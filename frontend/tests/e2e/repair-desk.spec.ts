import { expect, test } from "@playwright/test";

test.describe("Repair Desk E2E", () => {
  test("draft survives refresh and two-browser conflict resolves with focus preserved", async ({ browser }) => {
    const contextA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextB = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    // Operator A: Alex Rivera
    await pageA.goto("/");
    await pageA.selectOption("#operator-select", "Alex Rivera");
    await pageA.fill("#search-q", "Projector");
    await pageA.getByRole("button", { name: /Epson EB-982W Classroom Projector/i }).click();
    await expect(pageA.locator("#detail-diagnosis")).toBeVisible();

    // Operator B: Priya Nair opens the same projector ticket
    await pageB.goto("/");
    await pageB.selectOption("#operator-select", "Priya Nair");
    await pageB.fill("#search-q", "Projector");
    await pageB.getByRole("button", { name: /Epson EB-982W Classroom Projector/i }).click();
    await expect(pageB.locator("#detail-diagnosis")).toBeVisible();

    // Operator B types an unsaved draft and refreshes to verify IndexedDB persistence
    const priyaDiagnosis = "Priya draft: replaced intake filter and tested thermal sensor.";
    await pageB.fill("#detail-diagnosis", priyaDiagnosis);
    await expect(pageB.getByText(/Unsaved draft \(Priya Nair\)/i)).toBeVisible();

    await pageB.reload();
    await expect(pageB.locator("#detail-diagnosis")).toHaveValue(priyaDiagnosis);
    await expect(pageB.getByText(/Unsaved draft \(Priya Nair\)/i)).toBeVisible();

    // Operator A saves first on the server
    await pageA.fill("#detail-diagnosis", "Alex saved: ordered 40mm 12V cooling fan.");
    await pageA.getByRole("button", { name: "Save Changes" }).click();
    await expect(pageA.getByText(/Saved RD-2026-001/i)).toBeVisible();

    // Operator B attempts to save stale draft -> HTTP 409 conflict panel appears
    await pageB.getByRole("button", { name: "Save Changes" }).click();
    const conflictHeading = pageB.locator("#conflict-heading");
    await expect(conflictHeading).toBeVisible();
    await expect(conflictHeading).toBeFocused();
    await expect(pageB.getByText(/Alex Rivera saved changes/i)).toBeVisible();

    // Capture screenshot of the side-by-side conflict resolution UI
    await pageB.screenshot({ path: "../docs/screenshots/conflict-resolution.png", fullPage: false });

    // Resolve by merging (default picks Priya's local diagnosis)
    await pageB.getByRole("button", { name: /Merge & Save/i }).click();
    await expect(conflictHeading).toBeHidden();
    await expect(pageB.getByText(/Merged and saved RD-2026-001/i)).toBeVisible();

    await contextA.close();
    await contextB.close();
  });

  test("keyboard-only ticket creation and 360px mobile viewport navigation", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Repair Desk" })).toBeVisible();

    // Check desktop has no horizontal overflow
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(desktopOverflow).toBe(false);

    await page.screenshot({ path: "../docs/screenshots/desktop-queue.png", fullPage: false });

    // Keyboard-only creation path
    await page.getByRole("button", { name: "+ Log Broken Device" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#new-device")).toBeFocused();

    await page.keyboard.type("Keyboard Test Oscilloscope");
    await page.keyboard.press("Tab");
    await page.keyboard.type("ece-bench-9");
    await page.keyboard.press("Tab");
    await page.keyboard.type("Trigger channel B unresponsive");
    await page.getByRole("button", { name: "Create Ticket" }).click();

    await expect(page.getByRole("heading", { name: "Keyboard Test Oscilloscope" })).toBeVisible();

    // Mobile 360px viewport check
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.getByRole("button", { name: "Back to Queue" })).toBeVisible();

    const mobileDetailOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(mobileDetailOverflow).toBe(false);
    await page.screenshot({ path: "../docs/screenshots/mobile-detail.png", fullPage: false });

    await page.getByRole("button", { name: "Back to Queue" }).click();
    await expect(page.getByLabel("Work Queue")).toBeVisible();
  });
});
