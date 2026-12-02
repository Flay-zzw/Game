import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/game.mjs';
import { CHAT_COOLDOWN, CHAT_LIMIT } from '../public/quick-chat.js';

function setup(count = 3) {
  let now = 100000;
  const game = new GameService({ now: () => now, random: () => 0.4 }), logs = [];
  const peers = Array.from({ length: count }, () => {
    const log = []; logs.push(log); return game.connect(null, message => log.push(message));
  });
  const cmd = (peer, type, extra = {}) => {
    const room = game.rooms.get(peer.roomCode);
    game.command(peer, { type, matchId: room?.match?.id, revision: room?.revision, windowId: room?.match?.windowId, ...extra });
  };
  cmd(peers[0], 'create', { name: '房主' });
  const room = game.rooms.get(peers[0].roomCode);
  cmd(peers[1], 'join', { code: room.code, name: '朋友' });
  return { game, peers, logs, cmd, room, advance: ms => { now += ms; }, start: () => {
    for (const peer of room.members) cmd(peer, 'ready', { value: true }); cmd(peers[0], 'start');
  } };
}

test('快捷文字仅同房可见，身份和内容来自服务端，不能伪造或自由注入', () => {
  const f = setup(), [host, friend, outsider] = f.peers;
  f.cmd(outsider, 'create'); const otherRoom = f.game.rooms.get(outsider.roomCode);
  f.logs.forEach(log => { log.length = 0; });
  f.cmd(host, 'chat', { phrase: 'truth', by: outsider.id, name: '<img>', text: '<script>', at: 1 });
  const message = f.logs[1].find(m => m.type === 'chat').message;
  assert.equal(message.by, host.id); assert.equal(message.name, '房主');
  assert.equal(message.text, '这手绝对是真的！'); assert.equal(message.at, 100000);
  assert.ok(!f.logs[2].some(m => m.type === 'chat')); assert.equal(otherRoom.chat.length, 0);
  assert.deepEqual(f.logs[0][0], f.logs[1][0]);
  f.advance(CHAT_COOLDOWN); f.cmd(friend, 'chat', { phrase: '<script>' });
  assert.equal(f.room.chat.length, 1); assert.match(f.logs[1].at(-1).message, /有效/);
  f.cmd(friend, 'leave'); f.cmd(friend, 'chat', { phrase: 'hello' });
  assert.match(f.logs[1].at(-1).message, /先进房间/);
});

test('快捷文字两秒限流，重连无法绕过，失败请求不占用次数，记录只保留十二条', () => {
  const f = setup(), host = f.peers[0];
  f.cmd(host, 'chat', { phrase: 'invalid' }); f.cmd(host, 'chat', { phrase: 'hello' });
  assert.equal(f.room.chat.length, 1);
  f.advance(CHAT_COOLDOWN - 1); f.cmd(host, 'chat', { phrase: 'wait' }); assert.equal(f.room.chat.length, 1);
  f.game.connect(host.token, message => f.logs[0].push(message));
  f.cmd(host, 'chat', { phrase: 'wait' }); assert.equal(f.room.chat.length, 1);
  f.advance(1); f.cmd(host, 'chat', { phrase: 'wait' }); assert.equal(f.room.chat.length, 2);
  for (let i = 0; i < 15; i++) { f.advance(CHAT_COOLDOWN); f.cmd(host, 'chat', { phrase: 'hello' }); }
  assert.equal(f.room.chat.length, CHAT_LIMIT); assert.equal(new Set(f.room.chat.map(m => m.id)).size, CHAT_LIMIT);
  assert.deepEqual(f.game.snapshot(f.room, host).room.chat, f.room.chat);
});

test('聊天不改变牌局版本、时限、手牌或技能窗口；原版本出牌仍有效', () => {
  const f = setup(); f.start(); const m = f.room.match;
  const actor = f.peers.find(p => p.id === m.turn), before = JSON.stringify(m), revision = f.room.revision;
  f.cmd(f.peers[1], 'chat', { phrase: 'bluff' });
  assert.equal(f.room.revision, revision); assert.equal(JSON.stringify(m), before);
  f.cmd(actor, 'play', { cards: [m.players.find(p => p.id === actor.id).hand[0].id], revision });
  assert.equal(m.last.by, actor.id);
  const interrupt = JSON.stringify(m); f.advance(CHAT_COOLDOWN); f.cmd(actor, 'chat', { phrase: 'truth' });
  assert.equal(JSON.stringify(m), interrupt);
});

test('掉线暂停和淘汰后仍可交流，同房跨结算再开保留记录，离开后新房为空', () => {
  const f = setup(); f.start(); const [host, friend] = f.peers, m = f.room.match;
  f.game.disconnect(friend, friend.generation); assert.equal(m.paused, true);
  f.cmd(host, 'chat', { phrase: 'wait' }); assert.equal(f.room.chat.length, 1); assert.equal(m.paused, true);
  f.game.connect(friend.token, message => f.logs[1].push(message)); assert.equal(m.paused, false);
  m.players.find(p => p.id === friend.id).alive = false; m.players.find(p => p.id === friend.id).hand = [];
  f.cmd(friend, 'chat', { phrase: 'again' }); assert.equal(f.room.chat.length, 2);
  const ownView = f.game.snapshot(f.room, friend); assert.deepEqual(ownView.match.ownHand, []);
  assert.ok(ownView.match.players.every(p => !('hand' in p)));
  f.game.finish(f.room, m.players.find(p => p.id === host.id));
  f.start(); assert.equal(f.room.chat.length, 2);
  f.cmd(friend, 'leave'); f.cmd(friend, 'create'); assert.equal(f.game.rooms.get(friend.roomCode).chat.length, 0);
});

test('移除通知送达本人，离房后收不到旧房发言，移除准备者及非房主请求被拒绝', () => {
  const f = setup(), [host, friend, outsider] = f.peers;
  f.cmd(outsider, 'join', { code: f.room.code });
  f.cmd(friend, 'kick', { id: outsider.id }); assert.equal(f.room.members.length, 3);
  f.cmd(friend, 'ready', { value: true }); f.cmd(host, 'kick', { id: friend.id }); assert.equal(f.room.members.length, 3);
  f.cmd(host, 'kick', { id: outsider.id }); assert.equal(outsider.roomCode, null);
  assert.equal(f.logs[2].at(-2).room, null); assert.match(f.logs[2].at(-1).message, /移出/);
  const length = f.logs[2].length; f.cmd(host, 'chat', { phrase: 'hello' }); assert.equal(f.logs[2].length, length);
});
