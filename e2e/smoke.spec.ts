import { expect, test } from "@playwright/test";

const HEADING_WELCOME_BACK = /welcome back/i;
const LABEL_USERNAME = /username/i;
const LABEL_PASSWORD = /^password$/i;
const BUTTON_LOG_IN = /log in/i;
const HEADING_CONTACT_US = /contact us/i;
const LOGIN_URL = /\/login(?:\?|$)/;

/**
 * Smoke tests for public marketing + auth surfaces.
 * Auth-heavy flows (login submit, org/superadmin) stay optional — skip when
 * credentials are missing so CI/local runs stay green without seeded users.
 */

test.describe("public pages", () => {
  test("home loads", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.ok()).toBeTruthy();
    await expect(page.locator("body")).toBeVisible();
    // Landing hero copy — resilient to minor wording tweaks
    await expect(page.getByRole("heading").first()).toBeVisible();
  });

  test("login page loads", async ({ page }) => {
    const response = await page.goto("/login");
    expect(response?.ok()).toBeTruthy();
    await expect(
      page.getByRole("heading", { name: HEADING_WELCOME_BACK })
    ).toBeVisible();
    await expect(page.getByLabel(LABEL_USERNAME)).toBeVisible();
    await expect(page.getByLabel(LABEL_PASSWORD)).toBeVisible();
    await expect(
      page.getByRole("button", { name: BUTTON_LOG_IN })
    ).toBeVisible();
  });

  test("contact page loads when present", async ({ page }) => {
    const response = await page.goto("/contact");
    // Contact may land via a feature PR — soft-skip when the route is absent.
    if (!response?.ok()) {
      test.skip(true, "Contact route not available in this build");
      return;
    }
    await expect(
      page.getByRole("heading", { name: HEADING_CONTACT_US })
    ).toBeVisible();
  });
});

test.describe("authenticated flows (optional)", () => {
  test("login with seeded credentials when provided", async ({ page }) => {
    const username = process.env.E2E_USERNAME;
    const password = process.env.E2E_PASSWORD;

    if (!(username && password)) {
      test.skip(
        true,
        "Set E2E_USERNAME and E2E_PASSWORD to exercise authenticated login"
      );
      return;
    }

    await page.goto("/login");
    await page.getByLabel(LABEL_USERNAME).fill(username);
    await page.getByLabel(LABEL_PASSWORD).fill(password);
    await page.getByRole("button", { name: BUTTON_LOG_IN }).click();

    // Successful login typically leaves /login (dashboard, notes, or org shell).
    await expect(page).not.toHaveURL(LOGIN_URL, { timeout: 15_000 });
  });
});
