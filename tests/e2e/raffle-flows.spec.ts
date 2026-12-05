import { expect, test } from "@playwright/test";

test.describe("Sortia public, operator & responsive workflows", () => {
  test("renders home and login pages without horizontal overflow across viewports", async ({
    page,
  }) => {
    for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);

      await page.goto("/login");
      await expect(page.getByLabel("Correo electrónico")).toBeVisible();
      await expect(page.getByLabel("Contraseña")).toBeVisible();
      await expect(page.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toBeVisible();
      const loginOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(loginOverflow).toBe(false);
    }

    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: "Recupera tu contraseña" })).toBeVisible();
    await expect(page.getByLabel("Correo electrónico")).toBeVisible();
  });

  test("redirects unauthenticated access to /admin and /dashboard toward /login", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("returns safe 404 page on nonexistent public raffle slug", async ({ page }) => {
    await page.goto("/r/rifa-que-no-existe-12345");
    await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
  });

  test("handles /set-password cleanly when visited without an invite session", async ({ page }) => {
    await page.goto("/set-password");
    await expect(page.getByRole("heading", { name: "Configura tu contraseña" })).toBeVisible();
    await expect(page.getByText(/el enlace no es válido o ya expiró/i)).toBeVisible();
  });

  test("allows public buyer to inspect published raffle and submit reservation", async ({
    page,
  }) => {
    await page.goto("/r/gran-rifa-navidad");
    await expect(page.getByRole("heading", { name: /Gran Rifa de Fin de Año/i })).toBeVisible();
    await expect(page.getByText(/Lotería de Bogotá/i)).toBeVisible();
    await expect(page.getByText("Condiciones y términos aplicables")).toHaveCount(0);
    await expect(page.getByText(/Referencia \/ autorización:/i)).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Select the first available number tile in the grid.
    const availableTile = page.locator('button[aria-label$="disponible"]').first();
    await expect(availableTile).toBeVisible();
    const chosenNumber = (await availableTile.textContent())?.trim() ?? "";
    expect(chosenNumber.length).toBeGreaterThan(0);
    await availableTile.click();

    await page.locator("#buyerName").fill("Sofía Mendoza E2E");
    await page.locator("#buyerPhone").fill("3152223344");
    await page.locator("#privacyAccepted").check();
    await page.locator('button[type="submit"]').click();

    await expect(page.getByText("¡Reserva registrada con éxito!")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/RES-/)).toBeVisible();
  });

  test("logs in seeded operator, views assigned raffle, and blocks /admin access", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.locator("#email").fill("operador.norte@sortia.local");
    await page.locator("#password").fill("SortiaDev2026!");
    await page.locator('button[type="submit"]').click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
    await expect(page.getByText("Gran Rifa de Fin de Año")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Operator must be denied access to SUPER_ADMIN routes.
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin$/);

    await page.goto("/dashboard");
    await page
      .getByRole("link", { name: /Gestionar rifa/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/dashboard\/raffles\//);
  });
});
