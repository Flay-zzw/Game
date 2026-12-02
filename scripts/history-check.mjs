import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';
import { GameService } from '../src/game.mjs';

let now = Date.now();
const game = new GameService({ now: () => now, random: () => .2 });
const app = createApp({ game });
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const errors = [];

async function open(mobile = false) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
  return page;
}

const history = page => page.locator('#history-feed');
const entries = (page, kind) => history(page).locator('.history-event').filter({
  has: page.locator(`[data-kind="${kind}"]`),
});
const advance = ms => { now += ms; game.tick(); };

try {
  const host = await open(), phone = await open(true);
  await host.locator('#nickname').fill('出牌者');
  await host.locator('#create').click();
  await host.locator('#code-value').waitFor({ state: 'visible' });
  assert.equal(await host.locator('#match-history').isVisible(), false);
  const code = await host.locator('#code-value').textContent();
  await phone.locator('#inspect').tap();
  await phone.getByRole('button', { name: '选择天蝎座' }).tap();
  await phone.locator('#back-character').tap();
  await phone.locator('#nickname').fill('质疑者');
  await phone.locator('#room-code').fill(code);
  await phone.locator('#join').tap();
  await phone.locator('#ready').tap();
  await host.locator('#ready').click();
  await host.locator('#start').click();
  await phone.locator('#match-history summary').tap();
  await entries(phone, 'deal').waitFor();
  assert.match(await entries(phone, 'deal').textContent(), /目标牌是 A/);
  assert.equal(await host.locator('#turn-label').textContent(), '轮到你 · 选牌出牌');
  assert.equal(await phone.locator('#turn-label').textContent(), '出牌者的回合');
  const room = game.rooms.get(code), match = room.match;
  const actor = match.players.find(player => player.id === match.turn);
  actor.hand[0].rank = 'Q';
  actor.distance = 1;
  game.broadcast(room);
  await host.locator('#table-rules summary').click();
  await host.locator('#table-keys-toggle').click();
  await host.locator('#table-rules summary').press('Escape');
  await host.keyboard.press('1');
  assert.match(await host.locator('#selection-count').textContent(), /诈唬/);
  assert.doesNotMatch(await phone.locator('#selection-count').textContent(), /诈唬/);
  await host.keyboard.press('p');
  await entries(phone, 'play').waitFor();
  assert.match(await entries(phone, 'play').textContent(), /声明为 A/);
  assert.doesNotMatch(await history(phone).textContent(), /Q/);
  assert.equal(await phone.locator('#last-claim').textContent(), '出牌者声明 1 张 A');
  assert.equal(await phone.locator('#turn-label').textContent(), '轮到你 · 出牌或质疑');
  assert.equal(await host.locator('#turn-label').textContent(), '质疑者的回合');
  const beforeRules = { revision: room.revision, deadline: match.deadline };
  await phone.locator('#table-rules summary').tap();
  await phone.locator('.rules-panel').waitFor({ state: 'visible' });
  assert.match(await phone.locator('.rules-panel').textContent(), /只查上一手/);
  assert.equal(await phone.locator('.rules-panel').evaluate(panel =>
    panel.getBoundingClientRect().bottom <= document.querySelector('#last-claim').getBoundingClientRect().top), true);
  assert.deepEqual({ revision: room.revision, deadline: match.deadline }, beforeRules);
  await phone.locator('#table-keys-toggle').click();
  await phone.locator('#table-rules summary').press('Escape');
  assert.equal(await phone.locator('.rules-panel').isVisible(), false);
  await phone.locator('#skill').tap();
  await phone.getByRole('button', { name: '确认发动' }).tap();
  await phone.locator('.skill-note').waitFor();
  assert.match(await phone.locator('.skill-note').textContent(), /Q/);
  await entries(phone, 'skill').waitFor();
  assert.doesNotMatch(await history(phone).textContent(), /Q/);
  await phone.keyboard.press('c');
  assert.equal(match.last.revealed, false);
  await phone.getByRole('button', { name: '收起', exact: true }).tap();
  await phone.locator('#match-history summary').tap();
  await phone.keyboard.press('c');
  await phone.locator('#match-history summary').tap();
  await entries(phone, 'challenge').waitFor();
  assert.match(await entries(phone, 'challenge').textContent(), /质疑者质疑出牌者，翻出 Q/);
  assert.equal(await phone.locator('#last-claim').textContent(), '出牌者声明 1 张 A · 翻出 Q');
  advance(8000);
  await entries(phone, 'result').waitFor();
  assert.equal(await phone.locator('.history-body').evaluate(panel => {
    const rect = panel.getBoundingClientRect();
    const timer = document.querySelector('.match-bar').getBoundingClientRect();
    return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= timer.top;
  }), true);
  await mkdir('artifacts', { recursive: true });
  await phone.screenshot({ path: 'artifacts/history-mobile-2d.png' });

  await phone.locator('#history-round').selectOption('1');
  advance(3000);
  await phone.waitForFunction(() => window.__prototype.state.match?.round === 2);
  assert.equal(await phone.locator('#last-claim').isVisible(), false);
  assert.equal(await phone.locator('#history-round').inputValue(), '1');
  assert.match(await entries(phone, 'challenge').textContent(), /翻出 Q/);
  await phone.locator('#history-round').selectOption('latest');
  await phone.waitForFunction(() => document.querySelector('#history-feed')?.dataset.round === '2' &&
    document.querySelectorAll('#history-feed li').length === 1);
  assert.equal(await entries(phone, 'challenge').count(), 0);

  actor.hand[0].rank = 'K';
  const hiddenCardId = actor.hand[1].id;
  match.unused.push(...actor.hand.splice(1));
  game.broadcast(room);
  await host.waitForFunction(revision => window.__prototype.state.room.revision === revision, room.revision);
  await host.locator('#hand button').first().click();
  await host.locator('#play').click();
  await phone.waitForFunction(() => window.__prototype.state.match.mustChallenge);
  assert.equal(await phone.locator('#turn-label').textContent(), '轮到你 · 必须质疑');
  assert.equal(await phone.locator('#play').isDisabled(), true);
  await phone.locator('#challenge').tap();
  await entries(phone, 'challenge').waitFor();
  advance(8000);
  await phone.locator('#results').waitFor({ state: 'visible' });
  await entries(phone, 'win').waitFor();
  assert.match(await entries(phone, 'win').textContent(), /质疑者获胜/);
  await phone.locator('#match-history summary').tap();
  const recapButton = phone.getByRole('button', { name: '下载复盘' });
  const [download] = await Promise.all([phone.waitForEvent('download'), recapButton.tap()]);
  assert.equal(download.suggestedFilename(), '星座牌局复盘.txt');
  const recap = await readFile(await download.path(), 'utf8');
  assert.equal(recap.charCodeAt(0), 0xfeff);
  assert.match(recap, /好友局 · 2 人 · 普通回合 30 秒/);
  assert.match(recap, /质疑者 · 天蝎座 · 已用/);
  assert.match(recap, /出牌 0 张 · 质疑 2 次 · 抓到诈唬 2 次/);
  assert.match(recap, /第 1 小轮[\s\S]+翻出 Q[\s\S]+第 2 小轮[\s\S]+翻出 K[\s\S]+质疑者获胜/);
  assert.equal(recap.includes(code), false);
  assert.equal(recap.includes(match.id), false);
  assert.equal(recap.includes(hiddenCardId), false);
  assert.match(recap, /质疑者发动「洞察」/);
  assert.equal(recap.match(/Q/g)?.length, 1);
  await phone.locator('#return-room').tap();
  await phone.locator('#lobby').waitFor({ state: 'visible' });
  await phone.locator('#match-history summary').tap();
  await phone.locator('#history-round').selectOption('1');
  assert.match(await entries(phone, 'challenge').textContent(), /翻出 Q/);
  await host.locator('#return-room').click();
  await host.locator('#ready').click();
  await phone.locator('#ready').tap();
  await host.locator('#start').click();
  await phone.waitForFunction(id => window.__prototype.state.match?.id !== id, match.id);
  assert.equal(await phone.locator('#match-history').getAttribute('open'), null);
  await phone.locator('#match-history summary').tap();
  await entries(phone, 'deal').waitFor();
  assert.equal(await history(phone).locator('li').count(), 1);
  assert.deepEqual(errors, []);
  console.log('History browser check passed: public reveals, private notes, archived rounds, recap download and new-match reset.');
} finally {
  await browser.close();
  await app.close();
}
