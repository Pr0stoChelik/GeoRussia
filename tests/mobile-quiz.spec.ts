import { expect, test } from '@playwright/test';
import { regions } from '../src/regions';

for (const [width, height] of [[375, 667], [390, 844], [430, 932]]) {
  test('quiz fits ' + width + ' × ' + height + ' before and after a long wrong answer', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => { Math.random = () => 0.5; });
      await page.goto(baseURL!);
      await page.locator('.mode-card').filter({ hasText: 'Найди субъект на карте' }).click();
      await page.getByLabel('Тип субъекта').selectOption('ao');
      await page.locator('.setup-start').click();
      const map = page.locator('.quiz-map');
      const layer = map.locator('.geo > g');
      const selected = regions.find(r => r.name === 'Ханты-Мансийский автономный округ — Югра')!;
      let target = await page.locator('.quiz-prompt h1').innerText();
      for (let i = 0; i < 3 && target !== selected.name; i++) {
        await page.getByRole('button', { name: 'Пропустить' }).click();
        await page.getByRole('button', { name: 'Следующий вопрос' }).click();
        target = await page.locator('.quiz-prompt h1').innerText();
      }
      expect(target).toBe(selected.name);
      const wrong = regions.find(r => r.id === 'RU-YAN')!;
      const before = await map.boundingBox();
      expect(before!.height).toBeGreaterThan(180);
      const visibleWithoutScroll = async (selector: string) => {
        const bounds = await page.locator(selector).boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.y).toBeGreaterThanOrEqual(0);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height + 1);
        expect(await page.evaluate(() => ({
          scroll: window.scrollY,
          fits: document.documentElement.scrollHeight <= window.innerHeight + 1,
        }))).toEqual({ scroll: 0, fits: true });
      };
      await visibleWithoutScroll('.quiz-response .skip');
      await page.getByRole('button', { name: 'Увеличить', exact: true }).tap();
      await expect(layer).toHaveAttribute('transform', /scale\(1.5\)/);
      await map.locator('.geo path[data-region="' + wrong.id + '"]').press('Enter');
      await expect(page.getByRole('status')).toContainText(selected.name);
      await expect(page.getByRole('status')).toContainText(wrong.name);
      await visibleWithoutScroll('.feedback');
      await visibleWithoutScroll('.feedback-countdown');
      await visibleWithoutScroll('.quiz-response .next');
      expect(await map.boundingBox()).toEqual(before);
      await expect(layer).toHaveAttribute('transform', /scale\(1\)/);
      await expect(map.locator('.geo path.correct')).toHaveAttribute('data-region', selected.id);
      await expect(map.locator('.geo path.wrong')).toHaveAttribute('data-region', wrong.id);
      await expect.poll(() => map.locator('.geo').evaluate(svg => {
        const frame = svg.getBoundingClientRect();
        return [...svg.querySelectorAll('.correct, .wrong')].every(shape => {
          const bounds = shape.getBoundingClientRect();
          return bounds.left >= frame.left && bounds.right <= frame.right &&
            bounds.top >= frame.top && bounds.bottom <= frame.bottom;
        });
      })).toBe(true);
      await page.locator('.quiz-response .next').tap();
      await expect(layer).toHaveAttribute('transform', /scale\(1\)/);
      await visibleWithoutScroll('.quiz-response .skip');
    } finally {
      await context.close();
    }
  });
}
