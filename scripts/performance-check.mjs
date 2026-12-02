import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';
import { GameService } from '../src/game.mjs';

let now = Date.now();
const game = new GameService({ now: () => now, random: () => .2 });
const app = createApp({ game });
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const errors = [];
async function open(reducedMotion = 'no-preference', mobile = false) {
  const context = await browser.newContext({ reducedMotion, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__prototype?.artReady && window.__prototype.state.connected);
  await page.evaluate(() => {
    window.characterFrames = [];
    new MutationObserver(changes => {
      for (const change of changes) if (change.attributeName === 'data-performance') {
        const node = change.target;
        characterFrames.push({ frame: node.dataset.performance, by: node.closest('.scene-person')?.dataset.player ?? 'self' });
      }
    }).observe(document.querySelector('#scene'), { subtree: true, attributes: true, attributeFilter: ['data-performance'] });
  });
  return page;
}
const hero = page => page.locator('.scene-hero .portrait');
const waitFrame = (page, frame, by = 'self') => page.waitForFunction(({ frame, by }) => characterFrames.some(item => item.frame === frame && item.by === by), { frame, by });
const clearFrames = page => page.evaluate(() => { characterFrames.length = 0; });
const advance = ms => { now += ms; game.tick(); };

try {
  await mkdir('artifacts', { recursive: true });
  const host = await open(), next = await open('no-preference', true), aries = await open(), reduced = await open('reduce');
  const art = await host.evaluate(async () => {
    const { CHARACTER_ART } = await import('/character-art.js');
    const result = {};
    for (const [name, src] of Object.entries({ idle: CHARACTER_ART.aries.idle, sheet: CHARACTER_ART.aries.sheet })) {
      const img = new Image(); img.src = src; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, img.width, img.height).data;
      let transparent = 0, painted = 0;
      for (let i = 3; i < data.length; i += 4) { if (!data[i]) transparent++; if (data[i] > 240) painted++; }
      result[name] = { width: img.width, height: img.height, transparent, painted, corner: data[3] };
    }
    return result;
  });
  assert.ok(art.idle.width >= 1024 && art.idle.height >= 1024);
  assert.equal(art.sheet.width / 3, art.sheet.height / 2);
  for (const image of Object.values(art)) { assert.ok(image.transparent > 10000 && image.painted > 10000); assert.equal(image.corner, 0); }
  const sheets = await host.evaluate(async () => {
    const { CHARACTER_ART, characterArt } = await import('/character-art.js');
    const outfits = Object.keys(CHARACTER_ART).flatMap(sign => ['male', 'female'].map(gender => [sign + '-' + gender, characterArt(sign, gender).sheet]));
    return Promise.all(outfits.map(async ([sign, sheet]) => {
      const image = new Image();
      image.src = sheet;
      await image.decode();
      const size = image.width / 3;
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const cells = Array.from({ length: 6 }, (_, i) => {
        const pixels = ctx.getImageData(i % 3 * size, Math.floor(i / 3) * size, size, size).data;
        let transparent = 0, opaque = 0;
        for (let p = 3; p < pixels.length; p += 4) {
          if (pixels[p] === 0) transparent++;
          if (pixels[p] > 240) opaque++;
        }
        return { transparent, opaque };
      });
      return { sign, size, height: image.height, cells };
    }));
  });
  assert.equal(sheets.length, 24);
  for (const { sign, size, height, cells } of sheets) {
    assert.equal(size * 2, height, sign);
    assert.ok(cells.every(cell => cell.transparent > 10000 && cell.opaque > 10000), `${sign}: ${JSON.stringify(cells)}`);
  }
  const potions = await host.evaluate(async () => {
    const { CHARACTERS } = await import('/characters.js');
    const { characterArt } = await import('/character-art.js');
    return Promise.all(CHARACTERS.flatMap(({ id }) => ['male', 'female'].map(async gender => {
      const art = characterArt(id, gender);
      const image = new Image();
      image.src = art.potion;
      await image.decode();
      return image.width === 3 * image.height && image.height >= 300;
    })));
  });
  assert.equal(potions.length, 24);
  assert.ok(potions.every(Boolean));
  await host.screenshot({ path: 'artifacts/aries-home-hd-2d.png' });
  await host.locator('#inspect').click();
  await host.locator('[data-preview="talk"]').click();
  await waitFrame(host, 'talk'); await waitFrame(host, 'rest');
  await host.locator('[data-preview="slap"]').click();
  await waitFrame(host, 'slap');
  await host.screenshot({ path: 'artifacts/aries-slap-preview-2d.png' });
  await host.locator('[data-preview="happy"]').click(); await waitFrame(host, 'happy');
  await host.locator('[data-preview="defeat"]').click(); await waitFrame(host, 'defeat');
  await host.locator('[data-preview="idle"]').click();
  assert.equal(await hero(host).getAttribute('data-performance'), 'idle');
  for (const sign of ['taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces']) {
    await host.locator(`.character-option[data-sign="${sign}"]`).click();
    await clearFrames(host);
    await host.locator('[data-preview="skill"]').click();
    await waitFrame(host, 'skill');
    await host.locator(`.scene-hero .portrait[data-sign="${sign}"][data-drawn-pose]`).waitFor();
    assert.match(await hero(host).evaluate(node => node.style.backgroundImage), /woodland-(?:actions|alternate\/actions)\//);
    assert.equal(await host.locator(`.scene-hero .skill-sigil[data-kind="${sign}"]`).count(), 1);
  }
  await host.locator('[data-preview="talk"]').click();
  await waitFrame(host, 'talk'); await waitFrame(host, 'rest');
  await host.locator('[data-preview="play"]').click();
  await waitFrame(host, 'windup');
  await host.locator('[data-preview="drink"]').click();
  await waitFrame(host, 'potion-raise');
  await waitFrame(host, 'potion-sip');
  await host.locator('.scene-hero .portrait[data-performance="potion-sip"][data-drawn-pose]').waitFor();
  assert.match(await hero(host).evaluate(node => node.style.backgroundImage), /woodland-potions\/pisces-alternate\.png/);
  await waitFrame(host, 'potion-poisoned');
  await host.locator('[data-preview="idle"]').click();
  assert.equal(await hero(host).getAttribute('data-performance'), 'idle');
  await host.locator('.character-option[data-sign="aries"]').click();
  await host.locator('#character-gender [data-gender="female"]').click();
  await host.waitForFunction(() => document.querySelector('.scene-hero .portrait').style.backgroundImage.includes('woodland-women/portraits/aries.png'));
  await clearFrames(host);
  await host.locator('[data-preview="happy"]').click();
  await waitFrame(host, 'happy');
  await host.locator('.scene-hero .portrait[data-gender="female"][data-drawn-pose]').waitFor();
  assert.match(await hero(host).evaluate(node => node.style.backgroundImage), /woodland-women\/actions\/aries\.png/);
  await clearFrames(host);
  await host.locator('[data-preview="drink"]').click();
  await waitFrame(host, 'potion-sip');
  await host.locator('.scene-hero .portrait[data-performance="potion-sip"][data-drawn-pose]').waitFor();
  assert.match(await hero(host).evaluate(node => node.style.backgroundImage), /woodland-women\/potions\/aries\.png/);
  await host.locator('#character-gender [data-gender="male"]').click();
  assert.equal(await host.evaluate(() => window.__prototype.state.room), null);
  await host.locator('#back-character').click();
  await reduced.locator('#inspect').click(); await reduced.locator('[data-preview="talk"]').click();
  assert.equal(await hero(reduced).getAttribute('data-performance'), 'idle');
  assert.match(await reduced.locator('#toast').textContent(), /先开启/);

  await host.locator('#nickname').fill('白羊甲'); await host.locator('#create').click();
  await host.locator('#code-value').waitFor();
  const code = await host.locator('#code-value').textContent();
  await next.locator('#inspect').click(); await next.locator('.character-option[data-sign="gemini"]').click(); await next.locator('#back-character').click();
  for (const [page, name] of [[next, '双子乙'], [aries, '白羊丙']]) {
    await page.locator('#nickname').fill(name); await page.locator('#room-code').fill(code); await page.locator('#join').click();
    await page.locator('#ready').click();
  }
  await host.locator('#ready').click(); await host.locator('#start').click();
  await host.locator('#hand button').first().waitFor();
  const room = game.rooms.get(code), match = room.match;
  const [actor, , interrupter] = match.players;
  await clearFrames(host); await clearFrames(next);
  const deadline = match.deadline, revision = room.revision;
  await host.locator('#room-chat summary').click(); await host.locator('#chat-phrases button').first().click();
  await waitFrame(host, 'talk'); await waitFrame(next, 'talk', actor.id);
  assert.equal(match.deadline, deadline); assert.equal(room.revision, revision);
  await host.locator('#motion-toggle').click();
  assert.equal(await hero(host).getAttribute('data-performance'), 'idle');
  assert.equal(await host.evaluate(() => [...window.__prototype.scene.performance.entries.values()].some(entry => entry.speechTimer || entry.actionTimers.size)), false);
  await host.locator('#motion-toggle').click();
  await host.locator('#room-chat summary').click();
  actor.hand[0].rank = 'Q'; actor.distance = 0; game.broadcast(room);
  await host.locator('#hand button').first().click(); await host.locator('#play').click();
  await host.waitForFunction(() => window.__prototype.state.match.phase === 'interrupt');
  assert.equal(match.last.revealed, false);
  await clearFrames(host);
  await aries.locator('#skill').click();
  await aries.waitForFunction(() => window.__prototype.state.match.skillSubmitted);
  assert.equal(await host.locator(`.scene-person[data-player="${interrupter.id}"] .portrait`).getAttribute('data-performance'), 'idle');
  advance(3001);
  await waitFrame(host, 'slap', interrupter.id);
  await next.screenshot({ path: 'artifacts/aries-skill-mobile-2d.png' });
  assert.equal(interrupter.usedSkill, 'aries');
  assert.equal(match.last.revealed, true);
  advance(8001);
  await host.waitForFunction(() => window.__prototype.state.match.result?.survived === false);
  await waitFrame(host, 'potion-poisoned');
  await waitFrame(host, 'defeat');
  await aries.reload(); await aries.waitForFunction(() => window.__prototype?.artReady && window.__prototype.state.match?.phase === 'round-end');
  assert.equal(await aries.locator(`.scene-person[data-player="${actor.id}"] .portrait`).getAttribute('data-performance'), 'defeat');
  assert.equal(await aries.evaluate(() => [...window.__prototype.scene.performance.entries.values()].some(entry => entry.actionTimers.size || entry.speechTimer)), false);
  game.finish(room, interrupter);
  await host.locator('#results').waitFor();
  assert.equal(await hero(host).getAttribute('data-performance'), 'happy');
  await host.locator('#return-room').click();
  assert.equal(await hero(host).getAttribute('data-performance'), 'idle');
  assert.deepEqual(errors, []);
  await writeFile('artifacts/performance-check-2d.json', JSON.stringify({ passed: true, art, checked: ['高清和透明通道', '六状态预览及回待机', '减少动态效果', '本人和对手的实时聊天口型', '开关清理动作与口型计时器', '白羊抢先请求不提前播放', '公开生效后拍桌', '公开淘汰表情及重连不补播', '胜者庆祝和回房复位'], errors }, null, 2));
  console.log('Character performance checks passed:', { art, errors });
} finally { await browser.close(); await app.close(); }
