import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { GameService } from '../src/game.mjs';

let now = Date.now();
const game = new GameService({ now: () => now });
const app = createApp({ game, heartbeatMs: 100 });
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const errors = [];
const watch = page => page.on('pageerror', error => errors.push(error.message));
const ready = page => page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);

try {
  const host = await browser.newPage();
  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const guest = await guestContext.newPage();
  watch(host); watch(guest);
  let blocked = false, connections = 0;
  await guest.routeWebSocket('**/room', route => {
    connections++;
    const upstream = route.connectToServer();
    // Keep the transport open but stop delivering messages to the browser.
    upstream.onMessage(message => { if (!blocked) route.send(message); });
  });
  await guest.clock.install();
  await Promise.all([host.goto(base), guest.goto(base)]);
  await Promise.all([ready(host), ready(guest)]);
  await host.locator('#create').click();
  await host.locator('#code-value').waitFor();
  const code = await host.locator('#code-value').textContent();
  await guest.locator('#room-code').fill(code);
  await guest.locator('#join').tap();
  await guest.locator('#ready').tap();
  await host.locator('#ready').click();
  await host.locator('#start').click();
  await guest.waitForFunction(() => window.__prototype.state.match?.phase === 'turn');
  const original = await guest.evaluate(() => {
    const { id, match } = window.__prototype.state;
    return { id, matchId: match.id, cards: match.ownHand };
  });
  const room = game.rooms.get(code), firstDeadline = room.match.deadline;
  now += 26_000;
  game.broadcast(room);
  await guest.locator('#phase-progress[data-status="urgent"]').waitFor();
  blocked = true;
  await guest.clock.fastForward(17500);
  await guest.waitForFunction(() => !window.__prototype.state.connected);
  await host.waitForFunction(() => window.__prototype.state.match?.paused);
  assert.equal(await guest.locator('#play').isDisabled(), true);
  assert.equal(await guest.locator('#phase-timer').textContent(), '重连中');
  assert.equal(await guest.locator('#phase-progress').isVisible(), false);
  assert.equal(room.match.remaining, firstDeadline - now);
  const hostProgress = host.locator('#phase-progress[data-status="paused"]');
  await hostProgress.waitFor();
  assert.equal(await host.locator('#phase-timer').textContent(), '暂停');
  assert.equal(await host.locator('#turn-label[data-own-turn]').count(), 0);
  assert.equal(await host.locator('.opponent.active').count(), 0);
  assert.equal(await hostProgress.evaluate(node => Number(node.style.getPropertyValue('--phase-fraction'))),
    room.match.remaining / room.match.turnDuration);
  blocked = false;
  await guest.clock.runFor(1100);
  await guest.waitForFunction(() => window.__prototype.state.connected && window.__prototype.state.match?.paused === false);
  await guest.locator('#phase-progress[data-status="urgent"]').waitFor();
  assert.equal(connections, 2);
  const restored = await guest.evaluate(() => {
    const { id, match } = window.__prototype.state;
    return { id, matchId: match.id, cards: match.ownHand };
  });
  assert.deepEqual(restored, original);

  const token = await guest.evaluate(() => sessionStorage.getItem('zodiac-session'));
  const second = await guest.context().newPage();
  watch(second);
  await second.addInitScript(token => sessionStorage.setItem('zodiac-session', token), token);
  await second.goto(base);
  await ready(second);
  await guest.waitForFunction(() => document.querySelector('#connection').textContent === '连接已转移');
  await guest.clock.fastForward(10000);
  assert.equal(connections, 2);
  assert.equal(await second.evaluate(() => window.__prototype.state.id), original.id);
  assert.equal(room.match.paused, false);
  await guestContext.setOffline(true);
  await second.waitForFunction(() => document.querySelector('#connection').textContent === '网络已断开');
  await host.waitForFunction(() => window.__prototype.state.match?.paused);
  await guestContext.setOffline(false);
  await second.waitForFunction(() => window.__prototype.state.connected && window.__prototype.state.match?.paused === false);
  assert.equal(await second.evaluate(() => window.__prototype.state.id), original.id);
  assert.equal(connections, 2);
  assert.deepEqual(errors, []);
  console.log('Connection browser check passed: silent connection recovery, pause, identity and safe window transfer.');
} finally {
  await browser.close();
  await app.close();
}
