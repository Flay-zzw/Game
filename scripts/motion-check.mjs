import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';
import { GameService } from '../src/game.mjs';

let now = Date.now();
const game = new GameService({ now: () => now });
const app = createApp({ game }); await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
const errors = [];
const advance = ms => { now += ms; game.tick(); };
async function open({ width = 1440, height = 900, reducedMotion = 'no-preference', mobile = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await connected(page); return page;
}
async function connected(page) {
  await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
}
async function choose(page, sign) {
  await page.locator('#inspect').click(); await page.locator('[data-sign="' + sign + '"].character-option').click(); await page.locator('#back-character').click();
}
const moving = (page, selector) => page.locator(selector).evaluateAll(nodes => nodes.some(node => node.getAnimations({ subtree: true }).some(animation => animation.playState === 'running')));
async function checkPhaseLayout(page) {
  assert.equal(await page.evaluate(() => {
    const x = document.querySelector('#phase-banner').getBoundingClientRect(), y = document.querySelector('.match-bar').getBoundingClientRect();
    return x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top;
  }), false, 'Phase announcement must not overlap target rank or timer');
}
async function capture(page, path) {
  // Capture a representative frame rather than the transparent first frame.
  await page.evaluate(() => {
    for (const node of document.querySelectorAll('.skill-sigil,#phase-banner,#winner-label'))
      for (const animation of node.getAnimations()) { animation.pause(); animation.currentTime = node.classList.contains('skill-sigil') ? 450 : 350; }
  });
  await page.screenshot({ path });
  await page.evaluate(() => {
    for (const node of document.querySelectorAll('.skill-sigil,#phase-banner,#winner-label'))
      for (const animation of node.getAnimations()) animation.play();
  });
}
async function checkNoReplay(page, room) {
  const revision = room.revision; game.broadcast(room);
  await page.waitForFunction(revision => window.__prototype.state.room.revision > revision, revision);
  assert.equal(await page.locator('.skill-sigil,.seat-flash').count(), 0);
  assert.equal(await page.locator('#table-cue').isVisible(), false);
}
try {
  await mkdir('artifacts', { recursive: true });
  const host = await open(), phone = await open({ width: 390, height: 844, mobile: true }), third = await open();
  const reduce = await open({ reducedMotion: 'reduce' });
  assert.equal(await host.locator('#motion-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await reduce.locator('#motion-toggle').getAttribute('aria-pressed'), 'false');
  await reduce.locator('#demo').click(); await reduce.locator('#hand button').first().click(); await reduce.locator('#play').click();
  assert.equal(await moving(reduce, '.played-card'), false);
  assert.match(await reduce.locator('#cue-title').textContent(), /出牌演示/);
  await host.locator('#demo').click(); await host.locator('#hand button').first().click(); await host.locator('#play').click();
  assert.equal(await moving(host, '.played-card'), true);
  await host.locator('#hand button').nth(1).click();
  assert.equal(await host.locator('#hand button.selected').count(), 1);
  await host.locator('#exit-demo').click();
  await choose(host, 'aquarius'); await choose(phone, 'taurus'); await choose(third, 'leo');
  await host.locator('#nickname').fill('水瓶甲'); await host.locator('#create').click();
  await host.waitForFunction(() => window.__prototype.state.room?.code);
  const code = await host.locator('#code-value').textContent();
  for (const [page, name] of [[phone, '金牛乙'], [third, '狮子丙']]) {
    await page.locator('#nickname').fill(name); await page.locator('#room-code').fill(code); await page.locator('#join').click();
    await page.waitForFunction(() => Boolean(window.__prototype.state.room));
  }
  for (const page of [host, phone, third]) await page.locator('#ready').click();
  await host.waitForFunction(() => !document.querySelector('#start').disabled); await host.locator('#start').click();
  await host.waitForFunction(() => window.__prototype.state.match?.phase === 'turn');
  const room = game.rooms.get(code);
  const aquarius = room.match.players.find(p => p.sign === 'aquarius'), taurus = room.match.players.find(p => p.sign === 'taurus'), leo = room.match.players.find(p => p.sign === 'leo');
  room.match.turn = aquarius.id; game.broadcast(room);
  await host.waitForFunction(() => !document.querySelector('#skill').disabled); await host.locator('#skill').click();
  await host.getByRole('button', { name: '确认发动' }).click();
  await phone.locator('.skill-sigil[data-kind="aquarius"]').waitFor({ state: 'visible' });
  assert.equal(await moving(phone, '.skill-sigil'), true);
  assert.equal(await phone.locator('.skill-sigil').count(), 1);
  assert.equal(await phone.locator('.played-card.revealed').count(), 0);
  assert.equal(await phone.locator('#skill-notes').isVisible(), false);
  await capture(phone, 'artifacts/motion-skill-mobile-2d.png');
  const deadline = room.match.deadline, revision = room.revision;
  await host.locator('#motion-toggle').click();
  assert.equal(await host.locator('.skill-sigil').count(), 0);
  assert.equal(await moving(host, '#scene'), false);
  assert.equal(room.match.deadline, deadline); assert.equal(room.revision, revision);
  await host.reload(); await connected(host); await host.waitForFunction(() => Boolean(window.__prototype.state.match));
  assert.equal(await host.locator('#motion-toggle').getAttribute('aria-pressed'), 'false');
  await checkNoReplay(host, room);
  await host.locator('#motion-toggle').click();

  async function falsePlay(by, page, challenger) {
    const m = room.match; m.turn = by.id; m.target = 'A'; by.hand[0].rank = 'K'; game.broadcast(room);
    await page.waitForFunction(() => window.__prototype.state.match.turn === window.__prototype.state.id);
    await page.locator('#hand button').first().click(); await page.locator('#play').click();
    await challenger.waitForFunction(() => !document.querySelector('#challenge').disabled);
    assert.equal(await challenger.locator('.played-card.revealed').count(), 0);
    await challenger.locator('#challenge').click();
    await challenger.waitForFunction(() => window.__prototype.state.match.phase === 'defense');
    assert.equal(await challenger.locator('.played-card.revealed').count(), 1);
    assert.equal(await challenger.locator('.seat-flash').count(), 0);
    assert.match(await challenger.locator('#phase-banner.potion-phase #phase-copy').textContent(), /喝下 1 瓶药剂/);
  }
  await falsePlay(taurus, phone, third);
  await phone.waitForFunction(() => document.querySelector('#skill').textContent === '立即防御');
  await phone.locator('#skill').click();
  await phone.waitForFunction(() => window.__prototype.state.match.skillSubmitted);
  assert.equal(await phone.locator('.skill-sigil[data-kind="taurus"]').count(), 0);
  advance(8001);
  await phone.locator('.seat-flash[data-outcome="protected"]').waitFor({ state: 'visible' });
  assert.equal(await phone.locator('.scene-hero .portrait[data-performance^="potion-"]').count(), 0);
  assert.equal(room.match.result.protected, true); assert.equal(taurus.blanks, 0);
  assert.equal(await phone.locator('.skill-sigil[data-kind="taurus"]').count(), 1);
  await capture(phone, 'artifacts/motion-defense-mobile-2d.png');
  await phone.setViewportSize({ width: 844, height: 390 });
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await checkPhaseLayout(phone);
  await capture(phone, 'artifacts/motion-defense-landscape-2d.png');
  await phone.setViewportSize({ width: 390, height: 844 });
  await host.reload(); await connected(host); await host.waitForFunction(() => window.__prototype.state.match?.phase === 'round-end');
  await checkNoReplay(host, room); await checkPhaseLayout(host);
  advance(3001);
  await phone.waitForFunction(() => window.__prototype.state.match.round === 2);
  assert.match(await phone.locator('#cue-title').textContent(), /第2小轮/);
  taurus.distance = 0;
  await falsePlay(taurus, phone, third); advance(8001);
  await host.locator('.scene-person.eliminated .seat-flash[data-outcome="eliminated"]').waitFor({ state: 'visible' });
  assert.match(await host.locator('#phase-title').textContent(), /喝到毒药/);
  const potionImage = await host.locator('#phase-title').evaluate(node => getComputedStyle(node, '::before').backgroundImage);
  assert.match(potionImage, /woodland-potion\.png/);
  await capture(host, 'artifacts/potion-penalty-2d.png');
  assert.equal(room.match.players.filter(p => p.alive).length, 2);
  advance(3001); await host.waitForFunction(() => window.__prototype.state.match.round === 3);
  leo.distance = 1;
  await falsePlay(leo, third, host); advance(8001);
  const drinking = host.locator('.scene-person .portrait[data-sign="leo"][data-performance="potion-sip"][data-drawn-pose]');
  await drinking.waitFor();
  assert.match(await drinking.evaluate(node => node.style.backgroundImage), /woodland-potions\/leo-original\.png/);
  await host.locator('.seat-flash[data-outcome="survived"]').waitFor({ state: 'visible' });
  assert.equal(leo.blanks, 1); assert.equal(leo.alive, true);
  advance(3001); await host.waitForFunction(() => window.__prototype.state.match.round === 4);
  await falsePlay(leo, third, host); advance(8001);
  await drinking.waitFor();
  assert.equal(await host.locator('#results').isVisible(), false);
  assert.equal(await host.locator('#phase-title').textContent(), '正在喝下药剂');
  await host.locator('.scene-person .portrait[data-sign="leo"][data-performance="potion-poisoned"]').waitFor();
  await host.locator('.seat-flash[data-outcome="eliminated"]').waitFor();
  assert.equal(await host.locator('#phase-title').textContent(), '喝到毒药，本场淘汰');
  await capture(host, 'artifacts/potion-final-elimination-2d.png');
  await host.waitForFunction(() => window.__prototype.state.view === 'results');
  assert.match(await host.locator('#winner-label').textContent(), /你赢了/);
  assert.equal(await moving(host, '#winner-label'), true);
  assert.equal(await host.locator('.skill-sigil,.seat-flash').count(), 0);
  await capture(host, 'artifacts/motion-results-2d.png');
  assert.deepEqual(errors, []);
  const checked = ['动效开启时演示落牌且仍能操作手牌', '跟随系统减少动态效果默认关闭', '本机动效开关持久保存且不改牌局', '水瓶技能公开表现不暴露他人手牌', '金牛提交防御后尚未生效不播放', '揭牌及免罚仅在服务端公开结果后播放', '手机横竖屏受罚反馈无横向溢出', '重复广播和重连不补播旧技能或结果', '新小轮发牌与淘汰、安全饮用反馈', '最终胜者结算入场并清理旧动效'];
  await writeFile('artifacts/motion-check-2d.json', JSON.stringify({ passed: true, checked, errors }, null, 2));
  console.log('Motion browser checks passed', { checked: checked.length, errors });
} finally { await browser.close(); await app.close(); }
