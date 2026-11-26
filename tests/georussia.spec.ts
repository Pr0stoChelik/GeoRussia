import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { regions } from '../src/regions';

const chooseMode = (page: Page, title: string) => page.locator('.mode-card').filter({ hasText: title }).click();
const start = (page: Page) => page.locator('.setup-start').click();
const atlas = (page: Page) => page.locator('.atlas .geo');
const path = (page: Page, id: string) => atlas(page).locator('path[data-region="' + id + '"]');
const dismissToHome = (page: Page) => page.getByRole('button', { name: 'К режимам' }).click();
const question = (page: Page) => page.locator('.quiz-prompt h1');

async function targetPoint(locator: Locator) {
  return locator.evaluate(node => {
    const shape = node as unknown as SVGPathElement;
    const bounds = shape.getBBox();
    const matrix = shape.getScreenCTM()!;
    for (let row = 1; row < 21; row++) {
      for (let col = 1; col < 21; col++) {
        const p = new DOMPoint(bounds.x + col * bounds.width / 21, bounds.y + row * bounds.height / 21);
        if (!shape.isPointInFill(p)) continue;
        const screen = p.matrixTransform(matrix);
        if (document.elementFromPoint(screen.x, screen.y) === shape) return { x: screen.x, y: screen.y };
      }
    }
    throw new Error('No visible point in feature ' + shape.dataset.region);
  });
}

test('map round handles drag, scoring, review and reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto('/');
  await expect(page.locator('.hero-map path[data-region]')).toHaveCount(89);
  await chooseMode(page, 'Найди субъект на карте');
  await page.getByRole('button', { name: 'Все 89' }).click();
  await expect(page.locator('.setup-start')).toContainText('89 / 89');
  await page.getByRole('button', { name: '10', exact: true }).click();
  await start(page);
  await expect(atlas(page).locator('path')).toHaveCount(89);
  await expect(atlas(page).locator('title')).toHaveCount(0);
  const name = await question(page).textContent();
  const target = regions.find(region => region.name === name)!;
  const wrong = regions.find(region => region.id !== target.id && region.id === 'RU-KYA')
    ?? regions.find(region => region.id === 'RU-SA')!;
  const group = atlas(page).locator('g').first();
  const position = await targetPoint(path(page, wrong.id));
  await page.mouse.move(position.x, position.y);
  await page.mouse.down();
  await page.mouse.move(position.x + 35, position.y, { steps: 5 });
  await page.mouse.up();
  await expect(group).toHaveAttribute('transform', /translate/);
  await expect(page.locator('.feedback')).toHaveCount(0);
  await page.getByRole('button', { name: 'Сбросить масштаб' }).click();
  const click = await targetPoint(path(page, wrong.id));
  await page.mouse.click(click.x, click.y);
  await expect(page.getByRole('status')).toContainText('Неверно');
  await expect(page.getByRole('status')).toContainText('Твой ответ: ' + wrong.name);
  await expect(page.getByRole('status')).toContainText('Правильный ответ: ' + target.name);
  await expect(path(page, wrong.id)).toHaveClass(/wrong/);
  await expect(path(page, target.id)).toHaveClass(/correct/);
  await expect(question(page)).toHaveText(target.name);
  await page.getByRole('button', { name: 'Следующий вопрос' }).click();
  await expect(question(page)).not.toHaveText(target.name);
  const nextName = await question(page).textContent();
  const nextRegion = regions.find(region => region.name === nextName)!;
  await path(page, nextRegion.id).press('Enter');
  await expect(page.getByRole('status')).toContainText('Верно!');
  await expect(question(page)).not.toHaveText(nextRegion.name);
  await page.reload();
  await expect(page.locator('.stat').filter({ hasText: 'Правильных ответов' })).toContainText('1');
  await chooseMode(page, 'Работа над ошибками');
  await expect(page.locator('.setup-start')).toContainText('1 / 1');
  await start(page);
  await expect(question(page)).toHaveText(target.name);
  await path(page, target.id).press('Enter');
  await expect(page.getByRole('heading', { name: 'Раунд завершён' })).toBeVisible();
  await expect(page.locator('.results-stats')).toContainText('100%');
  await expect(page.getByRole('button', { name: 'Повторить ошибки' })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('capital answers, skip and replay, region guess and capital map rounds', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 844 });
  await chooseMode(page, 'Назови столицу');
  await page.getByLabel('Тип субъекта').selectOption('obl');
  await page.getByRole('button', { name: 'Ввод текста' }).click();
  await page.getByRole('checkbox', { name: 'Таймер раунда' }).check();
  await start(page);
  await expect(question(page)).toHaveText('Еврейская автономная область');
  await expect(page.locator('.timer')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.timer').click();
  await expect(page.locator('.timer')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('textbox', { name: 'Твой ответ' }).fill('  г.  БИРО БИДЖАН   ');
  await page.getByRole('button', { name: 'Проверить' }).click();
  await expect(page.getByRole('heading', { name: 'Раунд завершён' })).toBeVisible();
  await page.getByRole('button', { name: 'Повторить тест' }).click();
  await page.getByRole('button', { name: 'Варианты' }).click();
  await expect(page.locator('.choices button')).toHaveCount(4);
  const wrong = page.locator('.choices button').filter({ hasNotText: 'Биробиджан' }).first();
  await page.clock.install();
  await wrong.click();
  await expect(page.locator('.choice-wrong')).toHaveCount(1);
  await expect(page.locator('.choice-correct')).toContainText('Биробиджан');
  await expect(page.getByRole('status')).toContainText('Правильный ответ: Биробиджан');
  await expect(page.locator('.feedback-countdown')).toBeVisible();
  await expect(page.locator('.choices button').first()).toBeDisabled();
  await page.clock.fastForward(2500);
  await expect(page.getByRole('status')).toContainText('Неверно');
  await page.clock.fastForward(500);
  await expect(page.getByRole('heading', { name: 'Раунд завершён' })).toBeVisible();
  await expect(page.locator('.results-stats')).toContainText('0%');
  await page.getByRole('button', { name: 'Повторить ошибки' }).click();
  await page.getByRole('button', { name: 'Пропустить' }).click();
  await expect(page.getByRole('status')).toContainText('Биробиджан');
  await page.getByRole('button', { name: 'К результатам' }).click();
  await expect(page.locator('.results-stats div').last()).toContainText('1');
  await dismissToHome(page);

  await chooseMode(page, 'Угадай субъект');
  await start(page);
  await expect(path(page, 'RU-YEV')).toHaveClass(/target/);
  await page.getByRole('textbox', { name: 'Твой ответ' }).fill('еао');
  await page.getByRole('button', { name: 'Проверить' }).click();
  await expect(page.getByRole('heading', { name: 'Раунд завершён' })).toBeVisible();
  await dismissToHome(page);
  await chooseMode(page, 'Найди по столице');
  await start(page);
  await expect(question(page)).toHaveText('Биробиджан');
  await path(page, 'RU-YEV').press('Enter');
  await expect(page.getByRole('heading', { name: 'Раунд завершён' })).toBeVisible();
});

test('mobile map selects all three small cities from geographic insets', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await page.goto('http://127.0.0.1:5173');
    await page.getByRole('button', { name: 'Карта', exact: true }).click();
    await expect(atlas(page).locator('path')).toHaveCount(89);
    const bounds = await atlas(page).boundingBox();
    expect(bounds!.width).toBeGreaterThan(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const center = { x: bounds!.x + bounds!.width / 2, y: bounds!.y + bounds!.height / 2 };
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
      { x: center.x - 35, y: center.y, id: 1 }, { x: center.x + 35, y: center.y, id: 2 },
    ] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
      { x: center.x - 80, y: center.y, id: 1 }, { x: center.x + 80, y: center.y, id: 2 },
    ] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(atlas(page).locator('g').first()).toHaveAttribute('transform', /scale\(2/);
    await expect(question(page)).toHaveText('Изучай карту');
    await page.getByRole('button', { name: 'Сбросить масштаб' }).tap();
    await page.getByRole('button', { name: 'Врезки' }).tap();
    for (const id of ['RU-MOW', 'RU-SPE', 'UA-40', 'RU-KGD']) {
      const region = page.locator('.inset path[data-region="' + id + '"]');
      const point = await targetPoint(region);
      await page.touchscreen.tap(point.x, point.y);
      await expect(question(page)).toHaveText(regions.find(r => r.id === id)!.name);
    }
    await page.getByRole('button', { name: 'Справочник' }).tap();
    const search = page.getByRole('textbox', { name: 'Найти субъект или город' });
    await search.fill('орел');
    await expect(page.locator('.directory-item')).toHaveCount(1);
    await expect(page.locator('.directory-item')).toContainText('Орловская область');
    await page.getByRole('button', { name: 'Светлая тема' }).tap();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  } finally {
    await context.close();
  }
});

test('production PWA reloads with the map while offline', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('.hero-map path[data-region]')).toHaveCount(89);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 20000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Изучай географию/ })).toBeVisible();
  await page.getByRole('button', { name: 'Карта', exact: true }).click();
  await expect(atlas(page).locator('path')).toHaveCount(89);
});
