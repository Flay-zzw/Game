import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';

const app = createApp();
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const errors = [];

async function open(denyMic = false, mobile = false) {
  const context = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {});
  await context.addInitScript(denyMic => {
    const rtc = window.RTCPeerConnection;
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const gain = AudioContext.prototype.createGain;
    const mediaSource = AudioContext.prototype.createMediaStreamSource;
    const sample = AnalyserNode.prototype.getFloatTimeDomainData;
    const voice = window.voiceCheck = { pcs: [], tracks: [], gains: [], soundGains: [], requests: 0, peakEnergy: 0 };
    const voiceContexts = new WeakSet();
    AudioContext.prototype.createMediaStreamSource = function (stream) {
      voiceContexts.add(this);
      return mediaSource.call(this, stream);
    };
    AnalyserNode.prototype.getFloatTimeDomainData = function (buffer) {
      sample.call(this, buffer);
      const energy = buffer.reduce((sum, value) => sum + value ** 2, 0) / buffer.length;
      voice.peakEnergy = Math.max(voice.peakEnergy, energy);
    };
    window.RTCPeerConnection = class extends rtc {
      constructor(...args) { super(...args); voice.pcs.push(this); }
    };
    AudioContext.prototype.createGain = function () {
      const node = gain.call(this);
      (voiceContexts.has(this) ? voice.gains : voice.soundGains).push(node);
      return node;
    };
    navigator.mediaDevices.getUserMedia = async options => {
      voice.requests++;
      if (denyMic) throw new DOMException('denied', 'NotAllowedError');
      const stream = await capture(options);
      voice.tracks.push(...stream.getTracks());
      return stream;
    };
  }, denyMic);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
  return page;
}

async function enterVoice(page) {
  await page.locator('#room-voice summary').click();
  await page.locator('#voice-join').click();
  await page.locator('#voice-mic').waitFor({ state: 'visible' });
}

async function connected(page, count) {
  await page.waitForFunction(count => window.voiceCheck.pcs.filter(pc => pc.connectionState === 'connected').length === count, count);
}

try {
  const host = await open(), phone = await open(true, true), guest = await open(), outsider = await open();
  await host.locator('#nickname').fill('房主');
  await host.locator('#create').click();
  await host.locator('#code-value').waitFor({ state: 'visible' });
  const code = await host.locator('#code-value').textContent();
  const room = app.game.rooms.get(code);
  for (const [page, name] of [[phone, '手机'], [guest, '朋友']]) {
    await page.locator('#nickname').fill(name);
    await page.locator('#room-code').fill(code);
    await page.locator('#join').click();
    await page.locator('#code-value').waitFor({ state: 'visible' });
  }
  await outsider.locator('#create').click();
  await outsider.locator('#code-value').waitFor({ state: 'visible' });
  const revision = room.revision;
  await enterVoice(host);
  await enterVoice(phone);
  await enterVoice(guest);
  await enterVoice(outsider);
  for (const page of [host, phone, guest]) await connected(page, 2);
  assert.equal(await outsider.locator('#voice-roster li').count(), 0);
  assert.equal(room.revision, revision);
  assert.equal(await host.evaluate(() => voiceCheck.requests), 0);
  assert.equal(await phone.evaluate(() => voiceCheck.requests), 0);
  assert.equal(await phone.locator('#voice-volume').evaluate(node => node.getBoundingClientRect().right <= innerWidth), true);

  await phone.locator('#voice-mic').click();
  await phone.getByRole('status').filter({ hasText: '无法开启麦克风' }).waitFor();
  await host.locator('#voice-mic').click();
  await host.waitForFunction(() => voiceCheck.tracks[0]?.readyState === 'live');
  for (const page of [phone, guest]) {
    await page.waitForFunction(async () => {
      const stats = await Promise.all(voiceCheck.pcs.map(pc => pc.getStats()));
      return stats.some(group => [...group.values()].some(item => item.type === 'inbound-rtp' && item.kind === 'audio' && item.totalAudioEnergy > 0));
    });
    try {
      await page.locator('#voice-roster li').filter({ hasText: '房主' }).locator('.voice-speaker').waitFor({ state: 'visible' });
    } catch (error) {
      console.error(await page.evaluate(() => ({ peak: voiceCheck.peakEnergy, contexts: voiceCheck.gains.map(node => node.context.state) })));
      throw error;
    }
  }
  await phone.getByRole('button', { name: '静音 房主', exact: true }).click();
  assert.equal(await phone.evaluate(() => voiceCheck.gains.filter(gain => gain.gain.value === 0).length), 1);
  assert.equal(await guest.evaluate(() => voiceCheck.gains.every(gain => gain.gain.value > 0)), true);
  await phone.getByRole('button', { name: '取消静音 房主' }).click();
  await phone.locator('#voice-volume').fill('30');
  assert.ok(await phone.evaluate(() => voiceCheck.gains.every(gain => Math.abs(gain.gain.value - .3) < .001)));

  await phone.locator('#sound-settings summary').tap();
  await phone.locator('#sound-volume').fill('9');
  await phone.locator('#sound-preview').tap();
  await phone.waitForFunction(() => voiceCheck.soundGains.some(gain => Math.abs(gain.gain.value - .09) < .001));
  assert.equal(await phone.locator('#voice-volume').inputValue(), '30');
  assert.ok(await phone.evaluate(() => voiceCheck.gains.length === 2 && voiceCheck.gains.every(gain => Math.abs(gain.gain.value - .3) < .001)));
  await phone.locator('#sound-settings summary').tap();
  await connected(phone, 2);

  for (const page of [phone, guest, host]) {
    await page.locator('#room-voice summary').click();
    await page.locator('#ready').click();
  }
  await host.locator('#start').click();
  await phone.waitForFunction(() => window.__prototype.state.view === 'table');
  await phone.locator('#opponents .voice-speaker:visible').waitFor();
  await phone.waitForFunction(id => document.querySelector(`.scene-person[data-player="${id}"] .portrait`)?.dataset.performance === 'talk', room.members[0].id);
  await phone.locator('#motion-toggle').click();
  assert.equal(await phone.locator(`.scene-person[data-player="${room.members[0].id}"] .portrait`).getAttribute('data-performance'), 'idle');
  await connected(phone, 2);
  await phone.locator('#motion-toggle').click();
  await phone.waitForFunction(id => document.querySelector(`.scene-person[data-player="${id}"] .portrait`)?.dataset.performance === 'talk', room.members[0].id);
  const match = room.match, activeRevision = room.revision, deadline = match.deadline;
  await guest.locator('#room-voice summary').click();
  await guest.locator('#voice-join').click();
  await connected(host, 1);
  assert.equal(room.revision, activeRevision);
  assert.equal(match.deadline, deadline);
  assert.equal(match.paused, false);
  app.game.finish(room, match.players[0]);
  await host.locator('#return-room').click();
  assert.equal(await host.evaluate(() => voiceCheck.tracks[0].readyState), 'live');
  await connected(phone, 1);
  await host.locator('#room-voice summary').click();
  await host.locator('#voice-mic').click();
  assert.equal(await host.evaluate(() => voiceCheck.tracks[0].readyState), 'ended');
  await host.locator('#voice-mic').click();
  await host.waitForFunction(() => voiceCheck.tracks[1]?.readyState === 'live');
  await host.locator('#leave').click();
  await host.locator('#home').waitFor({ state: 'visible' });
  assert.equal(await host.evaluate(() => voiceCheck.tracks[1].readyState), 'ended');
  assert.deepEqual(errors, []);
  console.log('Voice browser check passed: received audio, permissions, local controls, table continuity and cleanup.');
} finally {
  await browser.close();
  await app.close();
}
