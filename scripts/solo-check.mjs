import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createApp } from '../server.mjs';
import { GameService } from '../src/game.mjs';

let now = Date.now();
const game = new GameService({ now: () => now, random: () => .2 });
const app = createApp({ game });
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const errors = [];
const next = ms => { now += ms; game.tick(); };

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
  await page.locator('#inspect').tap();
  await page.getByRole('button', { name: '选择天蝎座' }).tap();
  await page.locator('#back-character').tap();
  await page.locator('#solo').tap();
  await page.locator('#start-solo').tap();
  await page.locator('#play').waitFor({ state: 'visible' });
  assert.equal(await page.locator('.opponent .bot-label').count(), 2);
  assert.equal(await page.locator('#room-voice').isVisible(), false);
  assert.equal(await page.locator('#room-chat').isVisible(), false);
  assert.equal(await page.locator('#match-history').isVisible(), true);
  assert.equal(await page.locator('.scene-hero .portrait').getAttribute('data-sign'), 'scorpio');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const [room] = game.rooms.values();
  const match = room.match, human = room.members.find(member => !member.bot);
  const gemini = match.players.find(player => player.sign === 'gemini'), firstCard = page.locator('#hand button').first();
  for (const card of gemini.hand) card.rank = 'K';
  await firstCard.tap();
  await page.locator('#play').tap();
  await page.waitForFunction(() => window.__prototype.state.match?.last);
  assert.match(await page.locator('#turn-label').textContent(), /电脑正在思考/);
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/solo-table-mobile-2d.png' });
  next(0); next(850);
  await page.waitForFunction(() => window.__prototype.state.match.skillEvents.some(event => event.kind === 'gemini'));
  next(850);
  await page.waitForFunction(id => window.__prototype.state.match?.last?.by === id, gemini.id);
  await page.reload();
  await page.waitForFunction(id => window.__prototype?.state.match?.id === id, match.id);
  assert.equal(await page.locator('.bot-label').count(), 2);

  for (let i = 0; i < 1600 && match.phase !== 'finished'; i++) {
    if (match.phase === 'turn' && match.turn === human.id) {
      const view = game.snapshot(room, human);
      const action = view.match.last ? { type: 'challenge' } : { type: 'play', cards: [view.match.ownHand[0].id] };
      game.command(human, { ...action, matchId: match.id, revision: view.room.revision, windowId: view.match.windowId });
    }
    next(1100);
  }
  assert.equal(match.phase, 'finished');
  await page.locator('#results').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#return-room').textContent(), '再来一局');
  assert.equal(await page.locator('#result-rows').getByText('电脑', { exact: false }).count(), 2);
  await page.locator('#match-history summary').tap();
  await page.locator('#history-feed [data-kind="win"]').waitFor({ state: 'visible' });
  await page.locator('#return-room').tap();
  await page.waitForFunction(id => window.__prototype.state.match?.id !== id && window.__prototype.state.view === 'table', match.id);
  assert.equal(await page.locator('.bot-label').count(), 2);
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#leave').tap();
  assert.equal(game.rooms.size, 1);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#leave').tap();
  await page.locator('#home').waitFor({ state: 'visible' });
  assert.equal(game.rooms.size, 0);

  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#solo').tap();
  await page.getByRole('radio', { name: '3 名' }).check();
  await page.locator('#solo-style').selectOption('aggressive');
  assert.equal(await page.locator('#solo-opponents li').count(), 3);
  assert.match(await page.locator('#solo-style-description').textContent(), /更常诈唬/);
  assert.equal(await page.locator('#solo-setup').evaluate(dialog => {
    const box = dialog.getBoundingClientRect();
    return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
  }), true);
  await page.screenshot({ path: 'artifacts/solo-setup-mobile-2d.png' });
  await page.locator('#start-solo').tap();
  await page.waitForFunction(() => window.__prototype.state.match?.players.length === 4);
  assert.equal(await page.locator('.bot-label').count(), 3);
  const [fourPlayers] = game.rooms.values();
  assert.equal(fourPlayers.soloOptions.style, 'aggressive');
  const firstMatch = fourPlayers.match.id;
  game.finish(fourPlayers, fourPlayers.match.players[0]);
  await page.locator('#results').waitFor({ state: 'visible' });
  assert.match(await page.locator('#result-note').textContent(), /3 名电脑对手和激进风格/);
  await page.locator('#return-room').tap();
  await page.waitForFunction(id => window.__prototype.state.match?.id !== id && window.__prototype.state.view === 'table', firstMatch);
  assert.equal(await page.locator('.bot-label').count(), 3);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#leave').tap();
  await page.locator('#home').waitFor({ state: 'visible' });
  await page.reload();
  await page.locator('#solo').tap();
  assert.equal(await page.getByRole('radio', { name: '3 名' }).isChecked(), true);
  assert.equal(await page.locator('#solo-style').inputValue(), 'aggressive');
  await page.getByRole('radio', { name: '1 名' }).check();
  await page.locator('#solo-style').selectOption('cautious');
  await page.locator('#start-solo').tap();
  await page.waitForFunction(() => window.__prototype.state.match?.players.length === 2);
  assert.equal(await page.locator('.bot-label').count(), 1);
  assert.deepEqual(errors, []);
  console.log('Solo browser check passed: 2–4 seats, styles, settings, bot actions, reconnect, rematch and exit.');
} finally {
  await browser.close();
  await app.close();
}
