import { test, expect } from './helpers.mjs';

test.describe('Founders App custom 3-colour RGB Look selector', () => {
  test('applies starter, edits hex & RGB channel, persists across reload, switches to PT, and resets', async ({ page }) => {
    await page.goto('/founders/?screen=you&lang=en');
    const panel = page.locator('[data-testid="custom-rgb-panel"]');
    await expect(panel).toBeVisible();
    await expect(page.locator('[data-testid="theme-label"]')).toHaveText('Dark');

    // Apply Sunset starter
    await panel.locator('[data-rgb-starter="sunset"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-custom-look', '1');
    await expect(page.locator('[data-testid="theme-label"]')).toContainText('Custom RGB');
    const sunsetBg = await page.evaluate(() => document.documentElement.style.getPropertyValue('--bg').trim());
    expect(sunsetBg).toBe('#160d10');

    // Edit Contour & highlight hex directly
    await panel.locator('[data-rgb-hex="brand"]').fill('#3ec98c');
    await expect.poll(async () => page.evaluate(() => document.documentElement.style.getPropertyValue('--signal-glyph').trim())).toBe('#3ec98c');

    // Edit an R channel directly and verify live update
    await panel.locator('[data-rgb-ch="brand-r"]').fill('255');
    await expect.poll(async () => page.evaluate(() => document.documentElement.style.getPropertyValue('--signal-glyph').trim())).toBe('#ffc98c');

    // Switch to Kohu Light starter and verify light polarity flips data-theme="light"
    await panel.locator('[data-rgb-starter="kohu-light"]').click();
    await expect(page.locator('.kf-screen')).toHaveAttribute('data-theme', 'light');

    // Reload and verify custom RGB palette persists from localStorage
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-custom-look', '1');
    await expect(page.locator('.kf-screen')).toHaveAttribute('data-theme', 'light');
    const persistedBg = await page.evaluate(() => document.documentElement.style.getPropertyValue('--bg').trim());
    expect(persistedBg).toBe('#dfe3ec');

    // Switch language to PT and verify Portuguese copy
    await page.locator('button.k-chip', { hasText: 'PT' }).click();
    await expect(panel).toContainText('Cores RGB personalizadas');

    // Reset back to default dark theme
    await page.locator('[data-rgb-reset="1"]').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-custom-look', '1');
    await expect(page.locator('.kf-screen')).toHaveAttribute('data-theme', 'dark');
  });
});
