import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { GameService } from '../src/game.mjs';

await mkdir('artifacts', { recursive: true });
let clockOffset = 0;
const game = new GameService({ now: () => Date.now() + clockOffset });
const app = createApp({ game }); await new Promise(r => app.server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
const errors = [], requests = [];
const checkOverflow = async page => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
async function open(viewport = { width: 1440, height: 900 }, mobile = false) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}) });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => requests.push(r.url()));
  await page.goto(base); await page.waitForFunction(() => window.__prototype?.artReady && window.__prototype.state.connected);
  return page;
}
try {
  const page = await open(); await page.screenshot({ path: 'artifacts/home-2d.png' });
  assert.equal(await page.locator('canvas').count(), 0);
  await page.getByRole('button', { name: '十二星座', exact: true }).click();
  assert.equal(await page.locator('.character-option').count(), 12);
  for (const id of ['taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces', 'aries']) {
    await page.locator('.character-option[data-sign="' + id + '"]').click();
    assert.equal(await page.locator('.scene-hero .portrait').getAttribute('data-sign'), id);
  }
  await page.screenshot({ path: 'artifacts/characters-2d.png' });
  assert.equal(await page.locator('#character-grid .portrait[data-gender="male"]').count(), 12);
  await page.locator('#character-gender [data-gender="female"]').click();
  assert.equal(await page.locator('#character-grid .portrait[data-gender="female"]').count(), 12);
  assert.equal(await page.locator('.scene-hero .portrait').getAttribute('data-gender'), 'female');
  const alpha = await page.evaluate(async () => {
    const img = new Image(); img.src = '/art/zodiac-characters-woodland.png'; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
    let empty = 0, solid = 0; for (let i = 3; i < pixels.length; i += 4) { if (!pixels[i]) empty++; if (pixels[i] >= 250) solid++; }
    return { width: img.width, height: img.height, transparentPixels: empty, solidPixels: solid };
  });
  assert.ok(alpha.transparentPixels > 10000 && alpha.solidPixels > 10000);
  await page.getByRole('button', { name: '选好了，返回', exact: true }).click();
  await page.locator('#demo').click();
  assert.equal(await page.locator('#phase-progress').isVisible(), false);
  const hand = page.locator('#hand button'); assert.equal(await hand.count(), 5);
  for (let i = 0; i < 4; i++) await hand.nth(i).click();
  assert.equal(await page.locator('#hand button.selected').count(), 3);
  await page.getByRole('button', { name: '出牌（3）', exact: true }).click();
  assert.equal(await page.locator('.table-cards .played-card').count(), 3);
  assert.equal(await page.locator('.scene-opponents .scene-person').count(), 3);
  await page.screenshot({ path: 'artifacts/table-demo-2d.png' }); await checkOverflow(page);
  await page.locator('#exit-demo').click();
  await page.locator('#nickname').fill('白羊甲'); await page.locator('#create').click();
  await page.waitForFunction(() => window.__prototype.state.room?.code); const code = await page.locator('#code-value').textContent();
  const peers = [page];
  async function join(sign, nickname) {
    const peer = await open({ width: 1200, height: 800 });
    await peer.locator('#inspect').click(); await peer.locator('.character-option[data-sign="' + sign + '"]').click(); await peer.locator('#back-character').click();
    await peer.locator('#nickname').fill(nickname); await peer.locator('#room-code').fill(code); await peer.locator('#join').click();
    await peer.waitForFunction(() => window.__prototype.state.room?.code); peers.push(peer); return peer;
  }
  const second = await join('gemini', '双子乙');
  await page.waitForFunction(() => window.__prototype.state.room?.members.length === 2);
  assert.equal(await second.locator('.member .portrait[data-sign="aries"]').getAttribute('data-gender'), 'female');
  for (const p of peers) await p.locator('#ready').click();
  await page.waitForFunction(() => !document.querySelector('#start').disabled); await page.locator('#start').click();
  await page.waitForFunction(() => window.__prototype.state.match?.phase === 'turn');
  await second.locator('.scene-person .portrait[data-sign="aries"][data-gender="female"]').waitFor();
  assert.equal(await page.locator('.scene-opponents .scene-person').count(), 1);
  assert.equal(await page.locator('#skill').isDisabled(), true);
  const helpRevision = await page.evaluate(() => window.__prototype.state.room.revision);
  await page.locator('#skill-help').click();
  assert.match(await page.locator('.skill-status').textContent(), /回合外抢先窗口/);
  assert.equal(await page.evaluate(() => window.__prototype.state.room.revision), helpRevision);
  await page.locator('#skill-panel button').press('Escape');
  assert.equal(await page.locator('#skill-panel').isVisible(), false);
  assert.equal(await page.locator('#skill-help').evaluate(button => button === document.activeElement), true);
  await page.screenshot({ path: 'artifacts/table-2players-2d.png' });
  // Voluntary leave ends a real two-player match; remaining player keeps the room.
  second.on('dialog', d => d.accept()); await second.locator('#leave').click();
  await page.waitForFunction(() => !window.__prototype.state.match);
  await second.locator('#room-code').fill(code); await second.locator('#join').click();
  await second.waitForFunction(() => window.__prototype.state.room?.code);
  await join('leo', '狮子丙');
  await page.waitForFunction(() => window.__prototype.state.room?.members.length === 3);
  for (const p of peers) await p.locator('#ready').click();
  await page.waitForFunction(() => !document.querySelector('#start').disabled); await page.locator('#start').click();
  await page.waitForFunction(() => window.__prototype.state.match?.players.length === 3);
  assert.equal(await page.locator('.scene-opponents .scene-person').count(), 2);
  await page.screenshot({ path: 'artifacts/table-3players-2d.png' });
  await second.locator('#leave').click(); await page.waitForFunction(() => !window.__prototype.state.match);
  await second.locator('#room-code').fill(code); await second.locator('#join').click(); await second.waitForFunction(() => window.__prototype.state.room?.code);
  await join('scorpio', '天蝎丁');
  await page.waitForFunction(() => window.__prototype.state.room?.members.length === 4);
  await page.locator('#lobby-character').click(); await page.locator('.character-option[data-sign="aquarius"]').click();
  await second.waitForFunction(() => window.__prototype.state.room.members.some(p => p.sign === 'aquarius'));
  await page.locator('.character-option[data-sign="aries"]').click(); await page.locator('#back-character').click();
  for (const p of peers) await p.locator('#ready').click();
  assert.equal(await page.locator('#lobby-character').isDisabled(), true);
  await page.waitForFunction(() => !document.querySelector('#start').disabled);
  await page.screenshot({ path: 'artifacts/room-2d.png' }); await page.locator('#start').click();
  await Promise.all(peers.map(p => p.waitForFunction(() => window.__prototype.state.match?.phase === 'turn')));
  assert.equal(await page.locator('.scene-opponents .scene-person').count(), 3);
  await page.screenshot({ path: 'artifacts/table-4players-2d.png' });
  const room = game.rooms.get(code);
  room.match.turn = room.match.players.find(p => p.sign === 'leo').id;
  game.broadcast(room);
  const leo = peers[2], scorpio = peers[3];
  await leo.locator('#skill').click();
  await leo.getByRole('button', { name: '准备随出牌发动' }).click();
  await leo.locator('#skill-help').click();
  assert.match(await leo.locator('.skill-status').textContent(), /已准备「王者威压」/);
  await leo.getByRole('button', { name: '收起说明' }).click();
  await leo.locator('#skill').click();
  assert.equal(await leo.locator('#play').textContent(), '出牌');
  await leo.locator('#skill').click();
  await leo.getByRole('button', { name: '准备随出牌发动' }).click();
  await leo.locator('#hand button').first().click();
  await leo.getByRole('button', { name: '技能出牌（1）' }).click();
  await page.waitForFunction(() => window.__prototype.state.match.phase === 'interrupt');
  assert.equal(await page.locator('#skill').textContent(), '抢先质疑');
  assert.equal(await scorpio.locator('#challenge').isDisabled(), true);
  clockOffset += 3100; game.tick();
  await scorpio.locator('#skill').click();
  await scorpio.getByRole('button', { name: '确认发动' }).click();
  await scorpio.locator('.skill-note').waitFor({ state: 'visible' });
  assert.match(await scorpio.locator('.skill-note').textContent(), /上一手看到/);
  assert.equal(await page.locator('#skill-notes').isVisible(), false);
  assert.equal(await page.locator('.played-card.revealed').count(), 0);
  await scorpio.screenshot({ path: 'artifacts/skill-private-2d.png' });
  await scorpio.getByRole('button', { name: '收起' }).click();
  for (const peer of [scorpio, page, second]) {
    await peer.locator('#hand button').first().click();
    await peer.getByRole('button', { name: '出牌（1）' }).click();
  }
  await page.getByRole('button', { name: '抢先质疑' }).click();
  await page.waitForFunction(() => window.__prototype.state.match.skillSubmitted);
  await page.locator('#skill-help').click();
  assert.match(await page.locator('.skill-status').textContent(), /请求已提交.*仅生效者消耗/);
  clockOffset += 3100; game.tick();
  await page.waitForFunction(() => window.__prototype.state.match.phase === 'defense');
  assert.equal(await page.locator('#skill-panel').isVisible(), false);
  assert.equal(await page.locator('.played-card.revealed').count(), 1);
  assert.equal(await page.evaluate(() => window.__prototype.state.match.penalty.challenger === window.__prototype.state.id), true);
  await page.screenshot({ path: 'artifacts/defense-2d.png' });
  // Advance only the isolated test server clock through real penalties and rounds.
  for (let n = 0; n < 32 && room.match.phase !== 'finished'; n++) {
    if (room.match.phase === 'turn') {
      const m = room.match, by = m.players.find(p => p.id === m.turn);
      game.play(room, by.id, [by.hand[0].id]);
      if (m.phase === 'interrupt') { clockOffset += 3100; game.tick(); }
      game.challenge(room, room.match.turn);
    }
    clockOffset += 9000; game.tick(); clockOffset += 4000; game.tick();
  }
  assert.equal(room.match.phase, 'finished');
  await page.waitForFunction(() => window.__prototype.state.view === 'results');
  assert.equal(await page.locator('.result-row').count(), 4);
  assert.match(await page.locator('#result-rows').textContent(), /已用拍案而起/);
  assert.equal(await page.locator('.scene-hero.eliminated').count(), 0);
  await page.screenshot({ path: 'artifacts/results-2d.png' });
  await page.locator('#return-room').click(); await page.waitForFunction(() => window.__prototype.state.view === 'lobby');
  assert.equal(await page.locator('.member:not(.empty)').count(), 4);
  const mobile = await open({ width: 390, height: 844 }, true); await mobile.locator('#demo').click();
  await mobile.locator('#hand button').first().tap(); assert.equal(await mobile.locator('#hand button.selected').count(), 1);
  await mobile.screenshot({ path: 'artifacts/mobile-2d.png' }); await checkOverflow(mobile);
  const overlap = async (p, a, b) => p.evaluate(([a,b]) => { const x=document.querySelector(a).getBoundingClientRect(), y=document.querySelector(b).getBoundingClientRect(); return x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top; }, [a,b]);
  assert.equal(await overlap(mobile, '.self-info', '.hand-caption'), false);
  assert.equal(await overlap(mobile, '#exit-demo', '.play-actions'), false);
  await mobile.locator('#exit-demo').click(); await mobile.screenshot({ path: 'artifacts/mobile-home-2d.png' });
  await mobile.locator('#inspect').click(); await mobile.locator('.character-option[data-sign="pisces"]').tap();
  assert.equal(await mobile.locator('.scene-hero .portrait').getAttribute('data-sign'), 'pisces'); await checkOverflow(mobile);
  await mobile.locator('.character-option[data-sign="libra"]').tap();
  await mobile.locator('#back-character').tap(); await mobile.locator('#create').tap();
  await mobile.locator('#code-value').waitFor({ state: 'visible' });
  const tradeCode = await mobile.locator('#code-value').textContent();
  const trader = await open();
  await trader.locator('#room-code').fill(tradeCode); await trader.locator('#join').click();
  await mobile.locator('#ready').tap(); await trader.locator('#ready').click(); await mobile.locator('#start').tap();
  const tradeRoom = game.rooms.get(tradeCode);
  tradeRoom.match.turn = tradeRoom.match.players.find(p => p.sign === 'libra').id;
  clockOffset += 12_000;
  game.broadcast(tradeRoom);
  await mobile.locator('#skill').tap(); await mobile.getByRole('button', { name: '确认发动' }).tap();
  await trader.locator('#skill-panel select').selectOption({ index: 1 });
  await mobile.locator('#skill-panel select').selectOption({ index: 1 });
  await mobile.screenshot({ path: 'artifacts/skill-trade-mobile-2d.png' });
  assert.equal(await mobile.locator('#phase-banner').isVisible(), false);
  assert.equal(await overlap(mobile, '#phase-timer', '#skill-panel'), false);
  assert.equal(tradeRoom.match.phaseDuration, 5000);
  assert.equal(await mobile.locator('#phase-progress').isVisible(), true);
  await Promise.all([mobile.getByRole('button', { name: '确认选牌' }).tap(), trader.getByRole('button', { name: '确认选牌' }).click()]);
  await mobile.locator('.skill-note').waitFor({ state: 'visible' });
  await trader.locator('.skill-note').waitFor({ state: 'visible' });
  assert.match(await mobile.locator('.skill-note').textContent(), /你交出 → 你收到/);
  assert.equal(await mobile.locator('#skill').textContent(), '技能已用');
  const resumedSeconds = Number.parseInt(await mobile.locator('#phase-timer').textContent(), 10);
  assert.ok(resumedSeconds >= 13 && resumedSeconds <= 18);
  const resumedFraction = await mobile.locator('#phase-progress').evaluate(node => Number(node.style.getPropertyValue('--phase-fraction')));
  assert.ok(resumedFraction > .4 && resumedFraction <= .6);
  await mobile.getByRole('button', { name: '收起', exact: true }).tap();
  await mobile.locator('#skill-help').tap();
  assert.match(await mobile.locator('.skill-status').textContent(), /小轮重新发牌不会恢复/);
  assert.equal(await overlap(mobile, '#phase-timer', '#skill-panel'), false);
  await mobile.screenshot({ path: 'artifacts/skill-help-mobile-2d.png' });
  for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
    await mobile.setViewportSize(viewport);
    assert.equal(await overlap(mobile, '#phase-timer', '#skill-panel'), false);
    assert.equal(await mobile.locator('#skill-panel').evaluate(panel => {
      const rect = panel.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && panel.scrollWidth <= panel.clientWidth;
    }), true);
  }
  await mobile.getByRole('button', { name: '收起说明' }).tap();
  const landscape = await open({ width: 844, height: 390 }, true); await landscape.locator('#demo').click();
  await landscape.locator('#hand button').first().tap(); await landscape.screenshot({ path: 'artifacts/mobile-landscape-2d.png' }); await checkOverflow(landscape);
  assert.equal(await overlap(landscape, '#exit-demo', '.play-actions'), false);
  assert.equal(await overlap(landscape, '.topbar', '.opponents'), false);
  const compactLandscape = await open({ width: 667, height: 320 }, true);
  await compactLandscape.locator('#inspect').tap();
  await compactLandscape.locator('.character-option[data-sign="taurus"]').tap();
  await compactLandscape.locator('#back-character').tap();
  await compactLandscape.locator('#demo').tap();
  await compactLandscape.locator('#hand button').first().tap();
  await checkOverflow(compactLandscape);
  assert.equal(await overlap(compactLandscape, '#hand', '.play-actions'), false);
  assert.equal(await overlap(compactLandscape, '.match-bar', '.hand-caption'), false);
  assert.equal(await overlap(compactLandscape, '.topbar', '.opponents'), false);
  await compactLandscape.screenshot({ path: 'artifacts/compact-landscape-2d.png' });
  assert.equal(requests.some(url => url.includes('/vendor/')), false); assert.deepEqual(errors, []);
  const checked = ['2D插画独立分层且不依赖WebGL', '透明十二角色图集与全部选角', '房间选角同步与准备锁定', '2/3/4真人房间与对应座位', '最多三张选牌与出牌', '狮子随牌发动及取消', '天蝎私密情报隔离', '白羊抢先质疑与处罚画面', '真实结算、技能记录与回原房', '天秤在手机与桌面同房交换选牌', '手机横竖屏触控和无横向溢出', '技能禁用原因、随牌准备与请求状态说明及收起焦点'];
  await writeFile('artifacts/browser-check-2d.json', JSON.stringify({ passed: true, checked, art: alpha, errors }, null, 2));
  console.log('2D browser checks passed', { checked: checked.length, art: alpha, errors });
} finally { await browser.close(); await app.close(); }
