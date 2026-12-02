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
    viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
  return page;
}

const stats = (page, nickname, kind) => page.locator('.result-row').filter({ hasText: nickname }).locator(`[data-stat="${kind}"] dd`);
const records = page => page.locator('#records-feed li');
const openRecords = page => page.locator('#open-records').click();
const closeRecords = page => page.getByRole('dialog', { name: '我的战绩' }).getByRole('button', { name: '关闭' }).click();

try {
  const host = await open(true), guest = await open();
  await openRecords(host);
  assert.match(await host.locator('#records-empty').textContent(), /打完一场/);
  await closeRecords(host);
  await host.locator('#nickname').fill('这是一个十二字的测试昵称');
  await host.locator('#create').tap();
  await host.locator('#code-value').waitFor({ state: 'visible' });
  const code = await host.locator('#code-value').textContent();
  await guest.locator('#nickname').fill('质疑者');
  await guest.locator('#room-code').fill(code);
  await guest.locator('#join').click();
  await guest.locator('#ready').click();
  await host.locator('#ready').tap();
  await host.locator('#start').tap();
  await host.locator('#hand button').first().waitFor();
  const room = game.rooms.get(code), match = room.match;
  const actor = match.players.find(player => player.id === match.turn);
  actor.distance = 0;
  actor.hand[0].rank = 'Q';
  actor.hand[1].rank = 'A';
  game.broadcast(room);
  await host.waitForFunction(revision => window.__prototype.state.room.revision === revision, room.revision);
  await host.locator('#hand button').first().tap();
  await host.locator('#hand button').nth(1).tap();
  await host.locator('#play').tap();
  await guest.locator('#challenge').click();
  await host.waitForFunction(() => window.__prototype.state.match?.phase === 'defense');
  now += 8000; game.tick();
  await host.locator('#results').waitFor();
  await host.waitForFunction(() => document.querySelector('#recap-note').textContent.includes('已保存'));
  assert.equal(await stats(host, '测试昵称', 'cardsPlayed').textContent(), '2');
  assert.equal(await stats(host, '质疑者', 'challenges').textContent(), '1');
  assert.equal(await stats(host, '质疑者', 'caught').textContent(), '1');
  assert.equal(await host.locator('.result-row').evaluateAll(rows =>
    rows.every(row => row.scrollWidth <= row.clientWidth)), true);
  assert.equal(await host.locator('.result-actions').evaluate(row => row.scrollWidth <= row.clientWidth), true);
  await mkdir('artifacts', { recursive: true });
  await host.screenshot({ path: 'artifacts/records-results-mobile-2d.png' });
  await host.locator('#return-room').tap();
  await host.reload();
  await host.locator('#lobby').waitFor();
  await host.locator('#leave').tap();
  await openRecords(host);
  assert.equal(await records(host).count(), 1);
  assert.match(await host.locator('#records-summary').textContent(), /1 场 · 0 胜 · 1 负/);
  assert.match(await records(host).first().textContent(), /好友局.*出牌 2 张/);
  await records(host).first().getByRole('button', { name: '查看复盘' }).tap();
  const savedFriendRecap = await host.locator('#record-recap-text').textContent();
  assert.match(savedFriendRecap, /好友局 · 2 人[\s\S]+翻出 Q、A/);
  assert.equal(savedFriendRecap.includes(code), false);
  assert.equal(savedFriendRecap.includes(match.id), false);
  assert.equal(await host.locator('#record-recap-text').evaluate(element => element.scrollWidth <= element.clientWidth), true);
  await host.screenshot({ path: 'artifacts/saved-recap-mobile-2d.png' });
  await host.locator('#record-recap-back').tap();
  assert.equal(await records(host).first().getByRole('button', { name: '查看复盘' }).evaluate(button => button === document.activeElement), true);
  await closeRecords(host);

  await host.locator('#solo').tap();
  await host.locator('#start-solo').tap();
  await host.locator('#play').waitFor({ state: 'visible' });
  host.once('dialog', dialog => dialog.accept());
  await host.locator('#leave').tap();
  await openRecords(host);
  assert.equal(await records(host).count(), 1);
  await closeRecords(host);

  await host.locator('#solo').tap();
  await host.locator('#start-solo').tap();
  await host.locator('#play').waitFor({ state: 'visible' });
  const solo = [...game.rooms.values()].find(item => item.solo);
  now += 60000;
  game.finish(solo, solo.match.players.find(player => !player.bot));
  await host.locator('#results').waitFor();
  assert.match(await host.locator('#winner-label').textContent(), /你赢了/);
  const [recapDownload] = await Promise.all([host.waitForEvent('download'), host.locator('#download-recap').tap()]);
  const recap = await readFile(await recapDownload.path(), 'utf8');
  assert.match(recap, /单人局 · 2 名电脑 · 均衡 · 3 人/);
  assert.match(recap, /双子伙伴 · 双子座 · 电脑/);
  assert.match(recap, /第 1 小轮[\s\S]+获胜/);
  await host.waitForFunction(() => document.querySelector('#recap-note').textContent.includes('已保存'));
  await host.locator('#leave').tap();
  await openRecords(host);
  assert.equal(await records(host).count(), 2);
  assert.match(await records(host).first().textContent(), /胜利.*单人局/);
  assert.match(await host.locator('#records-summary').textContent(), /2 场 · 1 胜 · 1 负/);
  await host.screenshot({ path: 'artifacts/personal-records-mobile-2d.png' });
  await host.locator('#records-mode').selectOption('friends');
  assert.equal(await records(host).count(), 1);
  assert.match(await records(host).first().textContent(), /好友局/);
  await host.locator('#records-mode').selectOption('solo');
  assert.equal(await records(host).count(), 1);
  assert.match(await records(host).first().textContent(), /单人局/);
  await closeRecords(host);
  await host.reload();
  await host.waitForFunction(() => window.__prototype?.state.connected);
  await host.context().setOffline(true);
  await openRecords(host);
  await host.locator('#records-mode').selectOption('solo');
  await records(host).first().getByRole('button', { name: '查看复盘' }).tap();
  assert.equal(await host.locator('#record-recap-text').textContent(), recap.slice(1));
  const [offlineDownload] = await Promise.all([
    host.waitForEvent('download'), host.locator('#record-recap-download').tap(),
  ]);
  assert.equal(await readFile(await offlineDownload.path(), 'utf8'), recap);
  await host.locator('#record-recap-back').tap();
  assert.equal(await host.locator('#records-mode').inputValue(), 'solo');
  await closeRecords(host);
  await host.context().setOffline(false);
  await host.waitForFunction(() => window.__prototype.state.connected);
  await host.locator('#solo').tap();
  await host.locator('#start-solo').tap();
  await host.locator('#play').waitFor({ state: 'visible' });
  const delayedRoom = [...game.rooms.values()].find(item => item.solo);
  const member = delayedRoom.members.find(item => !item.bot);
  const originalSend = member.send;
  const heldRecap = new Promise(resolve => {
    member.send = message => {
      if (message.type === 'match-recap') resolve(() => originalSend(message));
      else originalSend(message);
    };
  });
  now += 60000;
  game.finish(delayedRoom, delayedRoom.match.players.find(player => !player.bot));
  await host.locator('#results').waitFor();
  const releaseRecap = await Promise.race([heldRecap, new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Automatic recap was not requested.')), 9000).unref();
  })]);
  await host.locator('#leave').tap();
  await host.locator('#home').waitFor();
  releaseRecap();
  member.send = originalSend;
  await host.waitForFunction(matchId => Object.keys(localStorage).some(key =>
    key.startsWith('zodiac-result:' + matchId + ':') && JSON.parse(localStorage.getItem(key)).recap), delayedRoom.match.id);
  const storedCount = await host.evaluate(async () => {
    for (let index = 0; index < 23; index++) {
      localStorage.setItem('zodiac-result:fixture-' + index, JSON.stringify({
        mode: 'solo', name: '保留上限测试', sign: 'aries', endedAt: index, won: false,
      }));
    }
    const { recordFinishedMatch } = await import('/personal-records.js');
    recordFinishedMatch({
      phase: 'finished', id: 'limit-check', winner: 'test', endedAt: Date.now() + 60000,
      players: [{ id: 'test', name: '最新一局', sign: 'aries', seat: 0 }],
    }, { solo: true }, 'test');
    return Object.keys(localStorage).filter(key => key.startsWith('zodiac-result:')).length;
  });
  assert.equal(storedCount, 20);
  await openRecords(host);
  await host.locator('#records-mode').selectOption('all');
  assert.equal(await records(host).count(), 20);
  assert.match(await records(host).filter({ hasText: '最新一局' }).textContent(), /此场未保存复盘/);
  const recapStorageCheck = await host.evaluate(async () => {
    const { savedMatchRecap, saveMatchRecap } = await import('/personal-records.js');
    const fixture = { id: 'limit-check', players: [{ id: 'test', seat: 0 }] };
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
    let saved;
    try { saved = saveMatchRecap(fixture, 'test', '公开复盘'); }
    finally { Storage.prototype.setItem = original; }
    const record = JSON.parse(localStorage.getItem('zodiac-result:limit-check:0'));
    localStorage.setItem('zodiac-result:limit-check:0', '{invalid');
    const invalid = savedMatchRecap(fixture, 'test');
    return { saved, name: record.name, invalid, recapKeys: Object.keys(localStorage).filter(key => key.startsWith('zodiac-result:') && localStorage.getItem(key).includes('牌局复盘')).length };
  });
  assert.deepEqual(recapStorageCheck, { saved: false, name: '最新一局', invalid: null, recapKeys: 3 });
  assert.deepEqual(errors, []);
  console.log('Records browser check passed: results, automatic public recap save, refreshed/offline viewing and download, focus, legacy records, storage failure, mode filters and retention.');
} finally {
  await browser.close();
  await app.close();
}
