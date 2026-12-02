import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../server.mjs';

async function open(app, port, origin, { token, respondToPing } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/room`, { origin, autoPong: !respondToPing });
  if (respondToPing) ws.on('ping', data => { if (respondToPing()) ws.pong(data); });
  const messages = []; ws.on('message', raw => messages.push(JSON.parse(raw)));
  const wait = async predicate => {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) { const value = messages.findLast(predicate); if (value) return value; await new Promise(r => setTimeout(r, 10)); }
    throw new Error('Socket message timeout');
  };
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const send = message => ws.send(JSON.stringify(message));
  send({ type: 'hello', token }); const hello = await wait(m => m.type === 'hello');
  return { ws, messages, wait, send, id: hello.id, token: hello.token, latest: () => messages.findLast(m => m.type === 'state') };
}

test('持续不回应心跳的连接会暂停牌局，重连和转移窗口保留原手牌', async () => {
  const app = createApp({ heartbeatMs: 50 });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const port = app.server.address().port;
  try {
    let responsive = true;
    const host = await open(app, port);
    const guest = await open(app, port, undefined, { respondToPing: () => responsive });
    host.send({ type: 'create' });
    const { code } = (await host.wait(message => message.room?.code)).room;
    guest.send({ type: 'join', code });
    await guest.wait(message => message.room?.code === code);
    host.send({ type: 'ready', value: true });
    guest.send({ type: 'ready', value: true });
    await host.wait(message => message.room?.members.every(member => member.ready));
    host.send({ type: 'start' });
    const original = await guest.wait(message => message.match?.phase === 'turn');
    await guest.wait(message => message.type === 'heartbeat');
    responsive = false;
    const paused = await host.wait(message => message.match?.paused);
    assert.ok(paused.match.remaining > 0);
    const restored = await open(app, port, undefined, { token: guest.token });
    const restoredView = await restored.wait(message => message.match?.id === original.match.id && !message.match.paused);
    assert.equal(restored.id, guest.id);
    assert.deepEqual(restoredView.match.ownHand, original.match.ownHand);
    const replaced = new Promise(resolve => restored.ws.once('close', resolve));
    const moved = await open(app, port, undefined, { token: guest.token });
    assert.equal(await replaced, 4001);
    assert.deepEqual((await moved.wait(message => message.match?.id === original.match.id)).match.ownHand, original.match.ownHand);
    assert.equal(app.game.rooms.get(code).match.paused, false);
  } finally {
    await app.close();
  }
});

test('HTTP只提供公开资源，模块与图标类型正确，不能越界读取仓库', async () => {
  const app = createApp(); await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const port = app.server.address().port;
  try {
    const root = `http://127.0.0.1:${port}`;
    assert.equal((await fetch(root + '/health')).status, 200);
    assert.match((await fetch(root + '/characters.js')).headers.get('content-type'), /javascript/);
    assert.match((await fetch(root + '/art/zodiac-characters-2d.png')).headers.get('content-type'), /image\/png/);
    assert.equal((await fetch(root + '/vendor/build/three.module.js')).status, 404);
    assert.match((await fetch(root + '/favicon.svg')).headers.get('content-type'), /image\/svg/);
    assert.equal((await fetch(root + '/package.json')).status, 404);
    assert.equal((await fetch(root + '/..%2Fpackage.json')).status, 403);
    assert.equal((await fetch(root + '/', { method: 'POST', body: '{}' })).status, 405);
  } finally { await app.close(); }
});

test('四个真实WebSocket客户端可同房准备，私牌隔离，越权请求不生效', async () => {
  const app = createApp(); await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const port = app.server.address().port;
  const peers = [];
  try {
    for (let i = 0; i < 4; i++) peers.push(await open(app, port));
    peers[0].send({ type: 'create', name: '房主' }); const first = await peers[0].wait(m => m.room?.code); const code = first.room.code;
    for (const [i, peer] of peers.slice(1).entries()) { peer.send({ type: 'join', code, name: `朋友${i}` }); await peer.wait(m => m.room?.code === code); }
    await peers[0].wait(m => m.room?.members.length === 4);
    for (const peer of peers) peer.send({ type: 'ready', value: true });
    await peers[0].wait(m => m.room?.members.every(p => p.ready)); peers[0].send({ type: 'start' });
    for (const peer of peers) await peer.wait(m => m.match?.phase === 'turn');
    const hands = peers.map(p => p.latest().match.ownHand); assert.equal(new Set(hands.flat().map(c => c.id)).size, 20);
    const turn = peers[0].latest().match.turn, actor = peers.find(p => p.id === turn), opponent = peers.find(p => p !== actor), old = actor.latest();
    opponent.send({ type: 'play', cards: [old.match.ownHand[0].id], matchId: old.match.id, revision: old.room.revision });
    await opponent.wait(m => m.type === 'error'); assert.equal(app.game.rooms.get(code).match.last, null);
    actor.send({ type: 'play', cards: [old.match.ownHand[0].id], matchId: old.match.id, revision: old.room.revision });
    for (const peer of peers) { const v = await peer.wait(m => m.match?.last?.count === 1); assert.equal(v.match.last.cards, null); assert.ok(!JSON.stringify(v).includes('distance')); assert.ok(!JSON.stringify(v).includes('token')); }
  } finally { peers.forEach(p => p.ws.close()); await app.close(); }
});

test('拒绝来自其他网站的浏览器WebSocket', async () => {
  const app = createApp(); await new Promise(r => app.server.listen(0, '127.0.0.1', r)); const port = app.server.address().port;
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/room`, { origin: 'https://unrelated.example' });
    const code = await new Promise((resolve, reject) => { ws.once('close', resolve); ws.once('error', reject); }); assert.equal(code, 1008);
  } finally { await app.close(); }
});
