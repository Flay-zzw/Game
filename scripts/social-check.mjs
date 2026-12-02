import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';

const app = createApp(); await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
const errors = [];
async function open(width = 1440, height = 900, mobile = false) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
  return page;
}
const waitRoom = page => page.waitForFunction(() => window.__prototype.state.room?.code);
async function join(page, code, name) {
  await page.locator('#nickname').fill(name); await page.locator('#room-code').fill(code); await page.locator('#join').click(); await waitRoom(page);
}
async function sendPhrase(page, phrase) {
  if (!await page.locator('#room-chat').getAttribute('open').then(value => value !== null)) await page.locator('#room-chat summary').click();
  await page.locator('[data-phrase="' + phrase + '"]').click();
}
async function inViewport(page, selector) {
  assert.equal(await page.locator(selector).evaluate(element => {
    const r = element.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }), true, selector + ' must fit viewport');
}
try {
  await mkdir('artifacts', { recursive: true });
  const host = await open(), phone = await open(390, 844, true), outsider = await open();
  assert.equal(await host.locator('#room-chat').isVisible(), false);
  await host.locator('#nickname').fill('房主甲'); await host.locator('#create').click(); await waitRoom(host);
  const code = await host.locator('#code-value').textContent();
  await join(phone, code, '朋友乙'); await host.waitForFunction(() => window.__prototype.state.room.members.length === 2);
  await outsider.locator('#create').click(); await waitRoom(outsider);
  assert.equal(await host.locator('.kick-member').count(), 1); assert.equal(await phone.locator('.kick-member').count(), 0);
  await sendPhrase(host, 'hello');
  await phone.waitForFunction(() => window.__prototype.state.room.chat.length === 1);
  assert.equal(await phone.locator('#chat-unread').textContent(), '1');
  assert.equal(await outsider.evaluate(() => window.__prototype.state.room.chat.length), 0);
  assert.equal(await host.locator('[data-phrase="hello"]').isDisabled(), true);
  await phone.locator('#room-chat summary').tap(); await phone.waitForFunction(() => document.querySelector('#chat-unread').hidden);
  assert.match(await phone.locator('#chat-feed').textContent(), /房主甲.*晚上好/);
  await inViewport(phone, '#room-chat'); await inViewport(phone, '#chat-phrases');
  await phone.screenshot({ path: 'artifacts/chat-mobile-2d.png' });
  await phone.locator('#room-chat summary').tap();
  const memberBefore = await phone.evaluate(() => window.__prototype.state.room.members.find(p => p.id === window.__prototype.state.id));
  await phone.reload(); await waitRoom(phone);
  const memberAfter = await phone.evaluate(() => window.__prototype.state.room.members.find(p => p.id === window.__prototype.state.id));
  assert.deepEqual(memberAfter, memberBefore);
  assert.equal(await phone.locator('.chat-message').count(), 1); assert.equal(await phone.locator('#chat-unread').isVisible(), false);
  await host.locator('#ready').click();
  await phone.locator('#ready').tap();
  await host.waitForFunction(() => !document.querySelector('#start').disabled);
  await phone.goto('about:blank');
  await host.locator('.member-reconnecting').waitFor({ state: 'visible' });
  assert.match(await host.locator('.member-reconnecting').textContent(), /重连中 · \d+ 秒/);
  assert.equal(await host.locator('#start').isDisabled(), true);
  await phone.goto(base);
  await waitRoom(phone);
  assert.equal(await phone.locator('#ready').textContent(), '准备');
  assert.equal(await phone.evaluate(() => window.__prototype.state.id), memberBefore.id);
  await host.locator('#ready').click();
  await phone.locator('#ready').tap(); await host.waitForFunction(() => document.querySelectorAll('.kick-member').length === 0);
  await phone.locator('#ready').tap(); await host.waitForFunction(() => document.querySelectorAll('.kick-member').length === 1);
  await host.locator('#room-chat summary').click();
  host.once('dialog', dialog => dialog.accept()); await host.locator('.kick-member').click();
  await phone.waitForFunction(() => window.__prototype.state.room === null);
  assert.match(await phone.locator('#toast').textContent(), /移出/); assert.equal(await phone.locator('#room-chat').isVisible(), false);
  await join(phone, code, '朋友乙');
  await host.locator('#ready').click(); await phone.locator('#ready').tap();
  await host.waitForFunction(() => !document.querySelector('#start').disabled);
  assert.equal(await phone.locator('#room-turn-seconds').isVisible(), false);
  assert.equal(await phone.locator('#room-turn-value').textContent(), '30 秒');
  await host.locator('#room-turn-seconds').selectOption('20');
  await phone.waitForFunction(() => document.querySelector('#room-turn-value').textContent === '20 秒');
  assert.equal(await host.locator('#start').isDisabled(), true);
  assert.equal(await phone.locator('#ready').textContent(), '准备');
  await host.locator('#ready').click(); await phone.locator('#ready').tap();
  await host.waitForFunction(() => !document.querySelector('#start').disabled);
  await host.locator('#start').click();
  await host.waitForFunction(() => window.__prototype.state.view === 'table');
  assert.equal(await host.locator('#rules-turn-duration').textContent(), '普通回合限时 20 秒。');
  assert.ok(Number.parseInt(await host.locator('#phase-timer').textContent(), 10) <= 20);
  const room = app.game.rooms.get(code), revision = room.revision, deadline = room.match.deadline;
  await sendPhrase(phone, 'bluff');
  await host.locator('.scene-person .speech-bubble').waitFor({ state: 'visible' });
  assert.equal(room.revision, revision); assert.equal(room.match.deadline, deadline);
  assert.equal(await host.locator('.scene-person .speech-bubble').textContent(), '我觉得你在诈唬。');
  await host.screenshot({ path: 'artifacts/chat-table-2d.png' });
  await phone.locator('#room-chat summary').tap();
  await phone.setViewportSize({ width: 844, height: 390 }); await phone.locator('#room-chat summary').tap();
  await inViewport(phone, '#room-chat'); await inViewport(phone, '#chat-phrases');
  await phone.screenshot({ path: 'artifacts/chat-landscape-2d.png' });
  await phone.locator('#room-chat summary').tap();
  const actor = room.match.turn === await host.evaluate(() => window.__prototype.state.id) ? host : phone;
  await actor.locator('#hand button').first().click(); await actor.locator('#play').click();
  await host.waitForFunction(() => Boolean(window.__prototype.state.match.last));
  await host.waitForFunction(() => !document.querySelector('.speech-bubble'), null, { timeout: 7000 });
  await phone.reload(); await waitRoom(phone);
  assert.equal(await phone.locator('.chat-message').count(), 2);
  assert.equal(await phone.locator('.speech-bubble').count(), 0);
  app.game.finish(room, room.match.players[0]);
  await host.waitForFunction(() => window.__prototype.state.view === 'results');
  assert.equal(await host.locator('.chat-message').count(), 2);
  await host.locator('#return-room').click(); await host.waitForFunction(() => window.__prototype.state.view === 'lobby');
  assert.equal(await host.locator('.chat-message').count(), 2);
  await phone.waitForFunction(() => window.__prototype.state.view === 'results');
  await phone.locator('#return-room').click(); await phone.waitForFunction(() => window.__prototype.state.view === 'lobby');
  await phone.reload();
  await waitRoom(phone);
  assert.equal(await phone.locator('#lobby').isVisible(), true);
  assert.equal(await phone.locator('#results').isVisible(), false);
  assert.equal(await phone.locator('#room-turn-value').textContent(), '20 秒');
  assert.equal(await phone.locator('.chat-message').count(), 2);
  await host.locator('#ready').click(); await phone.locator('#ready').click();
  await host.waitForFunction(() => !document.querySelector('#start').disabled); await host.locator('#start').click();
  await host.waitForFunction(() => window.__prototype.state.view === 'table');
  assert.equal(await host.locator('.chat-message').count(), 2);
  assert.deepEqual(errors, []);
  const checked = ['同房消息隔离', '两秒发言冷却', '未读与打开清零', '刷新恢复聊天历史且不重播气泡', '等待房刷新保留身份、掉线倒计时和重新准备', '房主移除入口及准备锁定', '被移除提示与聊天清理', '房主调整限时同步到访客并要求重新准备', '牌桌角色气泡与自动消失', '聊天不刷新牌局版本和倒计时', '手机横竖屏聊天触控和完整显示', '结算回房及再开保留同房聊天'];
  await writeFile('artifacts/social-check-2d.json', JSON.stringify({ passed: true, checked, errors }, null, 2));
  console.log('Social browser checks passed', { checked: checked.length, errors });
} finally { await browser.close(); await app.close(); }
