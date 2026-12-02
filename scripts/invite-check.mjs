import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createApp } from '../server.mjs';

const app = createApp();
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + app.server.address().port;
const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
});
const errors = [];

async function open(url = base, { mobile = false, clipboard = 'available' } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
  });
  // Exercise both clipboard paths without replacing the user's system clipboard.
  await context.addInitScript(clipboard => {
    Object.defineProperty(navigator, 'clipboard', { value: clipboard === 'available' ? {
      writeText: async value => { window.copiedInvite = value; },
    } : undefined });
  }, clipboard);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__prototype?.state.connected && window.__prototype.artReady);
  return page;
}

async function openInvitation(page) {
  await page.locator('#invite-friends').click();
  await page.getByRole('dialog', { name: '邀请朋友' }).waitFor();
  return page.locator('#invite-link').inputValue();
}

try {
  await mkdir('artifacts', { recursive: true });
  const host = await open();
  await host.locator('#create').click();
  await host.locator('#code-value').waitFor();
  const code = await host.locator('#code-value').textContent();
  const room = app.game.rooms.get(code);
  const originalLink = await openInvitation(host);
  assert.equal(new URL(originalLink).searchParams.get('room'), code);
  assert.equal(new URL(originalLink).searchParams.get('invite'), room.inviteId);
  assert.match(await host.locator('#invite-note').textContent(), /只能在本机打开/);
  await host.locator('#copy-invite').click();
  await host.waitForFunction(value => window.copiedInvite === value, originalLink);
  await host.locator('#copy-code').click();
  await host.waitForFunction(value => window.copiedInvite === value, code);
  await host.keyboard.press('Escape');
  assert.equal(await host.locator('#room-invite').isVisible(), false);
  assert.equal(await host.locator('#invite-friends').evaluate(node => document.activeElement === node), true);

  // Simulate a six-digit code being reused by a different room.
  room.inviteId = randomUUID();
  app.game.broadcast(room);
  await host.waitForFunction(id => window.__prototype.state.room.inviteId === id, room.inviteId);
  const oldGuest = await open(originalLink);
  await oldGuest.locator('#join').click();
  await oldGuest.locator('#join-error').filter({ hasText: '邀请已失效' }).waitFor();
  assert.equal(room.members.length, 1);
  await oldGuest.locator('#invite-cancel').click();
  assert.equal(await oldGuest.locator('#room-code').inputValue(), '');
  assert.equal(await oldGuest.locator('#create').isVisible(), true);
  assert.equal(new URL(oldGuest.url()).searchParams.has('invite'), false);

  const link = await openInvitation(host);
  await host.getByRole('button', { name: '关闭', exact: true }).click();
  const phone = await open(link, { mobile: true, clipboard: 'unavailable' });
  assert.equal(await phone.locator('#room-code').inputValue(), code);
  assert.match(await phone.locator('#join-label').textContent(), /好友邀请/);
  assert.equal(room.members.length, 1);
  await phone.screenshot({ path: 'artifacts/invite-entry-mobile-2d.png' });
  await phone.locator('#nickname').fill('应邀的朋友');
  await phone.locator('#nickname').press('Enter');
  await phone.locator('#lobby').waitFor({ state: 'visible' });
  assert.equal(new URL(phone.url()).search, '');
  assert.ok(room.members.some(member => member.name === '应邀的朋友'));
  await openInvitation(phone);
  await phone.locator('#copy-invite').tap();
  await phone.locator('#invite-status').filter({ hasText: '长按' }).waitFor();
  assert.equal(await phone.locator('#invite-link').evaluate(input =>
    input.selectionStart === 0 && input.selectionEnd === input.value.length), true);
  assert.equal(await phone.locator('#room-invite').evaluate(dialog => {
    const rect = dialog.getBoundingClientRect();
    return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
  }), true);
  await phone.screenshot({ path: 'artifacts/invite-dialog-mobile-2d.png' });
  await phone.getByRole('button', { name: '关闭', exact: true }).tap();

  await host.locator('#ready').click();
  await phone.locator('#ready').tap();
  await host.locator('#start').click();
  await host.locator('#hand button').first().waitFor({ state: 'visible' });
  const late = await open(link);
  await late.locator('#join').click();
  await late.locator('#join-error').filter({ hasText: '牌局进行中' }).waitFor();
  assert.equal(await late.locator('#room-code').inputValue(), code);
  assert.equal(await late.locator('#join').isEnabled(), true);
  const malformed = await open(base + '/?room=abc&invite=' + room.inviteId);
  assert.equal(await malformed.locator('#room-code').inputValue(), '');
  assert.match(await malformed.locator('#join-error').textContent(), /格式不正确/);
  assert.equal(await malformed.locator('#create').isVisible(), true);
  assert.deepEqual(errors, []);
  console.log('Invite check passed: copy, manual selection, explicit join, stale and invalid links, active room rejection.');
} finally {
  await browser.close();
  await app.close();
}
