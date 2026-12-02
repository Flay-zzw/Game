import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createApp } from '../server.mjs';

const app = createApp();
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const errors = [];

async function open(width, height, offline = false) {
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: width < 1000, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  if (offline) await page.routeWebSocket('**/room', route => route.close());
  await page.goto(base);
  await page.waitForFunction(() => window.__prototype?.artReady);
  return page;
}

async function layout(page) {
  const issue = await page.evaluate(() => {
    const guide = document.querySelector('#practice-guide').getBoundingClientRect();
    const intersect = (a, b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
    if (guide.left < 0 || guide.right > innerWidth || guide.bottom > innerHeight) return 'guide outside viewport';
    for (const selector of ['.match-bar', '.hand-area', '.play-actions', '.table-cards .played-card', '#exit-practice']) {
      for (const node of document.querySelectorAll(selector)) {
        if (intersect(guide, node.getBoundingClientRect())) return 'guide covers ' + selector;
      }
    }
    if (document.documentElement.scrollWidth > innerWidth) return 'horizontal overflow';
    return null;
  });
  assert.equal(issue, null, issue);
}

async function practice(page, honest, keyboard = false) {
  await page.locator('#practice').click();
  await page.locator('#exit-practice').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#phase-timer').textContent(), '不限时');
  assert.equal(await page.locator('#play').isDisabled(), true);
  assert.equal(await page.locator('#challenge').isDisabled(), true);
  await layout(page);
  if (keyboard) {
    const rules = page.locator('#table-rules summary');
    await page.keyboard.press('1');
    assert.equal(await page.locator('#hand .selected').count(), 0);
    await rules.click();
    await page.locator('#table-keys-toggle').click();
    await page.keyboard.press('1');
    assert.equal(await page.locator('#hand .selected').count(), 0);
    await rules.press('Escape');
    assert.deepEqual(await page.locator('#hand button').evaluateAll(cards =>
      cards.map(card => card.getAttribute('aria-keyshortcuts'))), ['1', '2', '3', '4', '5']);
    await page.keyboard.press('p');
    await page.keyboard.press('Control+2');
    assert.equal(await page.locator('#hand .selected').count(), 0);
    await page.keyboard.press('1');
    await page.keyboard.down('5');
    await page.keyboard.down('5');
    await page.keyboard.up('5');
    assert.equal(await page.locator('#hand .selected').count(), 2);
  } else if (honest) {
    await page.getByRole('button', { name: '选择 A', exact: true }).first().press('Space');
    await page.getByRole('button', { name: '选择 Joker' }).click();
  } else await page.getByRole('button', { name: '选择 K' }).tap();
  assert.match(await page.locator('#selection-count').textContent(), honest ? /真牌/ : /诈唬/);
  if (keyboard) await page.keyboard.press('p');
  else await page.locator('#play').click();
  assert.match(await page.locator('#practice-title').textContent(), honest ? /真牌/ : /诈唬/);
  assert.equal(await page.locator('.played-card.card-back').count(), honest ? 2 : 1);
  assert.equal(await page.locator('#hand button').count(), honest ? 3 : 4);
  await page.locator('#practice-next').click();
  assert.equal(await page.locator('.played-card.card-back').count(), 2);
  assert.equal(await page.locator('.played-card.revealed').count(), 0);
  assert.equal(await page.locator('#play').isDisabled(), true);
  await layout(page);
  if (keyboard) await page.keyboard.press('c');
  else await page.locator('#challenge').click();
  assert.deepEqual(await page.locator('.played-card.revealed').allTextContents(), ['A', 'Q']);
  await page.locator('#practice-next').click();
  assert.equal(await page.locator('.scene-hero .portrait').getAttribute('data-sign'), 'taurus');
  assert.equal(await page.locator('#skill').textContent(), '立即防御');
  await layout(page);
  await page.locator('#skill').click();
  assert.equal(await page.locator('#practice-step').textContent(), '已完成');
  assert.equal(await page.locator('#skill').isDisabled(), true);
  assert.equal(await page.locator('#exit-practice').isVisible(), false);
  await layout(page);
}

try {
  await mkdir('artifacts', { recursive: true });
  const small = await open(320, 568, true);
  await practice(small, false);
  assert.equal(await small.evaluate(() => window.__prototype.state.connected), false);
  await small.screenshot({ path: 'artifacts/practice-mobile-2d.png' });
  await small.locator('#practice-replay').tap();
  assert.equal(await small.locator('#practice-step').textContent(), '1 / 3');
  assert.equal(await small.locator('#hand button').count(), 5);
  await small.locator('#exit-practice').tap();
  await small.locator('#home').waitFor({ state: 'visible' });

  const landscape = await open(844, 390);
  await practice(landscape, true);
  await landscape.screenshot({ path: 'artifacts/practice-landscape-2d.png' });
  const desktop = await open(1440, 900);
  await desktop.locator('#inspect').click();
  await desktop.getByRole('button', { name: '选择天蝎座' }).click();
  await desktop.locator('#back-character').click();
  await practice(desktop, true, true);
  await desktop.screenshot({ path: 'artifacts/practice-desktop-2d.png' });
  assert.equal(app.game.rooms.size, 0);
  await desktop.locator('#practice-next').click();
  assert.match(await desktop.locator('#chosen-character').textContent(), /天蝎座/);
  await desktop.reload();
  await desktop.locator('#demo').click();
  await desktop.keyboard.press('5');
  assert.equal(await desktop.locator('#hand .selected').count(), 1);
  await desktop.locator('#table-rules summary').click();
  assert.equal(await desktop.locator('#table-keys-toggle').getAttribute('aria-pressed'), 'true');
  await desktop.locator('#table-keys-toggle').click();
  await desktop.locator('#table-rules summary').press('Escape');
  await desktop.keyboard.press('1');
  assert.equal(await desktop.locator('#hand .selected').count(), 1);
  assert.equal(await desktop.locator('#hand [aria-keyshortcuts]').count(), 0);
  await desktop.locator('#exit-demo').click();
  await desktop.locator('#create').click();
  await desktop.locator('#lobby').waitFor({ state: 'visible' });
  assert.equal(app.game.rooms.size, 1);
  assert.equal(await desktop.locator('#practice-guide').isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('Practice check passed: play, reveal, defense, keyboard controls and settings, offline and room handoff.');
} finally {
  await browser.close();
  await app.close();
}
