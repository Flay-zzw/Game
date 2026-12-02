import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/game.mjs';

function setup(count = 2) {
  let time = 1_700_000_000_000, seed = 93;
  const service = new GameService({ now: () => time, random: () => ((seed = seed * 16807 % 2147483647) / 2147483647) });
  const messages = new Map();
  const players = Array.from({ length: count }, () => { const log = []; const p = service.connect(null, m => log.push(m)); messages.set(p.id, log); return p; });
  service.command(players[0], { type: 'create', name: '房主' }); const room = service.rooms.get(players[0].roomCode);
  for (const p of players.slice(1)) service.command(p, { type: 'join', code: room.code, name: `朋友${players.indexOf(p)}` });
  const cmd = (p, type, extra = {}) => service.command(p, { type, matchId: room.match?.id, revision: room.revision, windowId: room.match?.windowId, ...extra });
  const start = () => { for (const p of players) cmd(p, 'ready', { value: true }); cmd(players[0], 'start'); };
  const advance = ms => { time += ms; service.tick(); };
  return { service, players, messages, room, cmd, start, advance, elapse: ms => { time += ms; }, now: () => time };
}

test('十二星座可选且可重复；非法星座、准备后和开局后换角被拒绝，重连保留角色', () => {
  const f = setup();
  const ids = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
  for (const sign of ids) { f.cmd(f.players[0], 'choose', { sign }); assert.equal(f.service.snapshot(f.room, f.players[1]).room.members[0].sign, sign); }
  f.cmd(f.players[1], 'choose', { sign: 'pisces' }); assert.ok(f.room.members.every(p => p.sign === 'pisces'));
  f.cmd(f.players[0], 'choose', { sign: 'pisces', gender: 'male' });
  f.cmd(f.players[0], 'choose', { sign: 'leo', gender: 'invalid' });
  assert.deepEqual(f.service.snapshot(f.room, f.players[1]).room.members.map(p => [p.sign, p.gender]), [
    ['pisces', 'male'], ['pisces', 'female'],
  ]);
  f.cmd(f.players[0], 'choose', { sign: '<invalid>' }); assert.equal(f.players[0].sign, 'pisces');
  f.cmd(f.players[0], 'ready', { value: true }); f.cmd(f.players[0], 'choose', { sign: 'leo' }); assert.equal(f.players[0].sign, 'pisces');
  f.cmd(f.players[0], 'choose', { sign: 'pisces', gender: 'female' });
  f.start(); assert.ok(f.room.match.players.every(p => p.sign === 'pisces'));
  assert.deepEqual(f.room.match.players.map(p => p.gender), ['male', 'female']);
  f.cmd(f.players[0], 'choose', { sign: 'leo' }); assert.equal(f.players[0].sign, 'pisces');
  f.service.disconnect(f.players[0], f.players[0].generation);
  const reconnected = f.service.connect(f.players[0].token, () => {}); assert.equal(reconnected.sign, 'pisces');
  assert.equal(reconnected.gender, 'male');
  assert.ok(f.service.snapshot(f.room, reconnected).match.players.every(p => p.sign === 'pisces'));
});

for (const count of [2, 3, 4]) test(`${count}人牌组守恒，五张手牌与未发牌正确分区`, () => {
  const f = setup(count); f.start(); const m = f.room.match;
  assert.equal(m.players.length, count); assert.ok(m.players.every(p => p.hand.length === 5));
  const all = [...m.players.flatMap(p => p.hand), ...m.unused];
  assert.equal(all.length, 20); assert.equal(new Set(all.map(c => c.id)).size, 20);
  for (const rank of ['A', 'K', 'Q']) assert.equal(all.filter(c => c.rank === rank).length, 6);
  assert.equal(all.filter(c => c.rank === 'J').length, 2);
});

test('只有房主在至少两人全员准备后能开始，等待房不必满四人', () => {
  const f = setup(); f.cmd(f.players[0], 'start'); assert.equal(f.room.match, null);
  f.players.forEach(p => f.cmd(p, 'ready', { value: true }));
  f.cmd(f.players[1], 'start'); assert.equal(f.room.match, null);
  f.cmd(f.players[0], 'start'); assert.equal(f.room.match.phase, 'turn');
});

test('好友房限时仅由房主在开局前调整，更改后拒绝按旧设置准备', () => {
  const f = setup();
  const [host, guest] = f.players;
  assert.equal(f.room.turnSeconds, 30);
  for (const member of f.players) f.cmd(member, 'ready', { value: true });
  f.cmd(guest, 'room-pace', { turnSeconds: 20 });
  f.cmd(host, 'room-pace', { turnSeconds: 21 });
  f.cmd(host, 'room-pace', { turnSeconds: 30 });
  assert.equal(f.room.turnSeconds, 30);
  assert.ok(f.room.members.every(member => member.ready));
  f.cmd(host, 'room-pace', { turnSeconds: 20 });
  assert.ok(f.room.members.every(member => !member.ready));
  f.cmd(guest, 'ready', { value: true, turnSeconds: 30 });
  assert.equal(guest.ready, false);
  assert.match(f.messages.get(guest.id).at(-1).message, /已更新/);
  for (const member of f.players) f.cmd(member, 'ready', { value: true, turnSeconds: 20 });
  f.cmd(host, 'start');
  const m = f.room.match;
  assert.equal(m.deadline - f.now(), 20_000);
  f.cmd(host, 'room-pace', { turnSeconds: 45 });
  assert.equal(f.room.turnSeconds, 20);
  assert.equal(m.deadline - f.now(), 20_000);
  f.advance(19_999);
  assert.equal(m.last, null);
  f.advance(1);
  assert.equal(m.last.cards.length, 1);
  assert.equal(m.deadline - f.now(), 20_000);
});

test('从容节奏用于下家的普通回合，技能窗口照常并恢复剩余时间', () => {
  const f = setup(3);
  const [host, guest] = f.players;
  f.cmd(host, 'choose', { sign: 'libra' });
  f.cmd(host, 'room-pace', { turnSeconds: 45 });
  for (const member of f.players) f.cmd(member, 'ready', { value: true, turnSeconds: 45 });
  f.cmd(host, 'start');
  const m = f.room.match;
  m.turn = host.id;
  f.advance(7000);
  const hand = player => m.players.find(item => item.id === player.id).hand;
  f.cmd(host, 'skill', { kind: 'libra', target: guest.id });
  assert.equal(m.deadline - f.now(), 5000);
  f.cmd(host, 'skill-choice', { card: hand(host)[0].id });
  f.cmd(guest, 'skill-choice', { card: hand(guest)[0].id });
  assert.equal(m.deadline - f.now(), 38_000);
  f.cmd(host, 'play', { cards: [hand(host)[0].id] });
  assert.equal(m.phase, 'interrupt');
  assert.equal(m.deadline - f.now(), 3000);
  f.advance(3000);
  assert.equal(m.deadline - f.now(), 45_000);
  f.cmd(guest, 'challenge');
  assert.equal(m.deadline - f.now(), 8000);
});

test('快照仅包含本人手牌，不泄露转轮、未发牌、旧牌堆或未揭晓的上一手', () => {
  const f = setup(4); f.start(); const m = f.room.match;
  const first = f.players.find(p => p.id === m.turn), ids = m.players.find(p => p.id === first.id).hand.slice(0, 2).map(c => c.id);
  f.cmd(first, 'play', { cards: ids });
  for (const p of f.players) {
    const view = f.service.snapshot(f.room, p), actual = m.players.find(x => x.id === p.id);
    assert.deepEqual(view.match.ownHand, actual.hand); assert.equal(view.match.last.cards, null);
    for (const other of view.match.players) assert.equal(other.hand, undefined);
    const json = JSON.stringify(view); assert.ok(!json.includes('distance')); assert.ok(!json.includes('token')); assert.equal(view.match.unused, undefined); assert.equal(view.match.discard, undefined);
  }
});

test('越权、伪造牌、重复牌、超三张与过期版本均不能改变牌局', () => {
  const f = setup(); f.start(); const m = f.room.match, actor = f.players.find(p => p.id === m.turn), other = f.players.find(p => p !== actor), hand = m.players.find(p => p.id === actor.id).hand;
  const before = JSON.stringify(m.players.map(p => p.hand));
  f.cmd(other, 'play', { cards: [hand[0].id] });
  f.cmd(actor, 'play', { cards: ['not-a-card'] });
  f.cmd(actor, 'play', { cards: [hand[0].id, hand[0].id] });
  f.cmd(actor, 'play', { cards: hand.slice(0, 4).map(c => c.id) });
  f.cmd(actor, 'play', { cards: [hand[0].id], revision: f.room.revision - 1 });
  assert.equal(JSON.stringify(m.players.map(p => p.hand)), before); assert.equal(m.last, null);
  const revision = f.room.revision, card = hand[0].id;
  f.cmd(actor, 'play', { cards: [card] }); f.cmd(actor, 'play', { cards: [card], revision });
  assert.equal(m.players.find(p => p.id === actor.id).hand.length, 4);
});

test('含假牌质疑处罚出牌者；A与Joker全真则处罚质疑者', () => {
  for (const truthful of [true, false]) {
    const f = setup(); f.start(); const m = f.room.match;
    const by = f.players.find(p => p.id === m.turn), source = m.players.find(p => p.id === by.id); m.target = 'A';
    source.hand[0].rank = truthful ? 'A' : 'K'; source.hand[1].rank = 'J';
    f.cmd(by, 'play', { cards: source.hand.slice(0, 2).map(c => c.id) });
    const challenger = f.players.find(p => p.id === m.turn); f.cmd(challenger, 'challenge');
    assert.equal(m.phase, 'defense'); assert.equal(m.penalty.id, truthful ? challenger.id : by.id);
    assert.equal(m.penalty.truthful, truthful); assert.equal(m.deadline - f.now(), 8000);
    assert.equal(f.service.snapshot(f.room, challenger).match.last.cards.length, 2);
  }
});

test('防御窗口结束前不饮药，安全药剂只推进个人药剂序列，小轮不重置，受罚者下轮先手', () => {
  const f = setup(); f.start(); const m = f.room.match, by = f.players.find(p => p.id === m.turn), source = m.players.find(p => p.id === by.id);
  m.target = 'A'; source.hand[0].rank = 'K'; source.distance = 2;
  f.cmd(by, 'play', { cards: [source.hand[0].id] }); f.cmd(f.players.find(p => p.id === m.turn), 'challenge');
  f.advance(7999); assert.equal(source.blanks, 0); assert.equal(source.distance, 2);
  f.advance(1); assert.equal(source.blanks, 1); assert.equal(source.distance, 1); assert.equal(m.phase, 'round-end');
  f.advance(3000); assert.equal(m.round, 2); assert.equal(m.turn, source.id); assert.equal(source.distance, 1); assert.equal(source.blanks, 1); assert.equal(source.hand.length, 5);
});

test('结算统计累计公开出牌与质疑结果，重新开局归零', () => {
  const f = setup();
  f.start();
  const match = f.room.match;
  const source = match.players.find(player => player.id === match.turn);
  const by = f.players.find(player => player.id === source.id);
  const other = f.players.find(player => player !== by);
  const challenger = match.players.find(player => player.id === other.id);

  source.distance = 1;
  challenger.distance = 0;
  match.target = 'A';
  source.hand[0].rank = 'K';
  source.hand[1].rank = 'J';
  f.cmd(by, 'play', { cards: source.hand.slice(0, 2).map(card => card.id) });
  f.cmd(other, 'challenge');
  f.cmd(other, 'challenge');
  assert.ok(f.service.snapshot(f.room, by).match.players.every(player => !('stats' in player)));
  f.advance(8000);
  f.advance(3000);
  match.target = 'A';
  source.hand[0].rank = 'A';
  f.cmd(by, 'play', { cards: [source.hand[0].id] });
  f.cmd(other, 'challenge');
  f.advance(8000);

  const result = f.service.snapshot(f.room, by).match;
  assert.equal(result.phase, 'finished');
  assert.equal(result.endedAt, f.now());
  assert.deepEqual(result.players.find(player => player.id === by.id).stats, { cardsPlayed: 3, challenges: 0, caught: 0 });
  assert.deepEqual(result.players.find(player => player.id === other.id).stats, { cardsPlayed: 0, challenges: 2, caught: 1 });
  assert.ok(result.players.every(player => !('hand' in player)));
  f.start();
  assert.ok(f.room.match.players.every(player => Object.values(player.stats).every(value => value === 0)));
});

test('中弹立即淘汰，最后存活者胜出；回房准备后新整场重置', () => {
  const f = setup(); f.start(); const m = f.room.match, by = f.players.find(p => p.id === m.turn), source = m.players.find(p => p.id === by.id);
  m.target = 'A'; source.hand[0].rank = 'K'; source.distance = 0;
  f.cmd(by, 'play', { cards: [source.hand[0].id] }); f.cmd(f.players.find(p => p.id === m.turn), 'challenge'); f.advance(8000);
  assert.equal(source.alive, false); assert.equal(m.phase, 'finished'); assert.notEqual(m.winner, source.id); assert.ok(f.room.members.every(p => !p.ready));
  const oldId = m.id; f.players.forEach(p => f.cmd(p, 'ready', { value: true })); f.cmd(f.players[0], 'start');
  assert.notEqual(f.room.match.id, oldId); assert.ok(f.room.match.players.every(p => p.alive && p.blanks === 0));
});

test('只剩一个持牌者时禁止继续出牌，超时自动质疑', () => {
  const f = setup(); f.start(); const m = f.room.match, by = f.players.find(p => p.id === m.turn), source = m.players.find(p => p.id === by.id);
  f.cmd(by, 'play', { cards: [source.hand[0].id] }); source.hand = [];
  const last = m.players.find(p => p.id === m.turn), actor = f.players.find(p => p.id === last.id), count = last.hand.length;
  f.cmd(actor, 'play', { cards: [last.hand[0].id] }); assert.equal(last.hand.length, count);
  f.advance(30000); assert.equal(m.phase, 'defense'); assert.ok(m.last.revealed);
});

test('普通行动超时随机出一张，过期客户端操作不重复生效', () => {
  const f = setup(); f.start(); const m = f.room.match, id = m.turn, source = m.players.find(p => p.id === id), actor = f.players.find(p => p.id === id), revision = f.room.revision, card = source.hand[0].id;
  f.advance(30000); assert.equal(source.hand.length, 4); assert.equal(m.last.cards.length, 1);
  f.cmd(actor, 'play', { revision, cards: [card] }); assert.equal(source.hand.length, 4);
});

test('活跃玩家掉线暂停，重连恢复原状态与原剩余时间，旧连接关闭无影响', () => {
  const f = setup(); f.start(); const p = f.players[0]; f.advance(7000);
  const cards = JSON.stringify(f.room.match.players.map(p => p.hand)), deadline = f.room.match.deadline;
  const oldGeneration = p.generation; f.service.disconnect(p, oldGeneration); f.advance(5000);
  assert.ok(f.room.match.paused); assert.equal(f.room.match.remaining, deadline - (f.now() - 5000));
  f.service.connect(p.token, m => f.messages.get(p.id).push(m));
  assert.equal(f.room.match.paused, false); assert.equal(f.room.match.deadline - f.now(), 23000);
  assert.equal(JSON.stringify(f.room.match.players.map(p => p.hand)), cards);
  f.service.disconnect(p, oldGeneration); assert.equal(f.room.match.paused, false);
});

test('重连超时或超时后才重连均中断本场、不虚构胜者', () => {
  for (const lateConnect of [false, true]) {
    const f = setup(); f.start(); const p = f.players[0]; f.service.disconnect(p, p.generation);
    if (lateConnect) { f.elapse(30001); f.service.connect(p.token, () => {}); } else f.advance(30000);
    assert.equal(f.room.match, null); assert.match(f.room.notice, /中断/); assert.ok(f.room.members.every(p => !p.ready));
  }
});

test('等待房房主交接、踢人限制、开局后禁止加入和中途踢人', () => {
  const f = setup(3); f.cmd(f.players[1], 'ready', { value: true }); f.cmd(f.players[0], 'kick', { id: f.players[1].id }); assert.equal(f.room.members.length, 3);
  f.cmd(f.players[0], 'kick', { id: f.players[2].id }); assert.equal(f.room.members.length, 2);
  f.cmd(f.players[0], 'leave'); assert.equal(f.room.hostId, f.players[1].id);
  const g = setup(); g.start(); const outsider = g.service.connect(null, () => {}); g.service.command(outsider, { type: 'join', code: g.room.code }); assert.equal(outsider.roomCode, null);
  g.cmd(g.players[0], 'kick', { id: g.players[1].id }); assert.equal(g.room.members.length, 2);
});

test('等待房短暂断线保留座位、星座和房主，重连后需要重新准备', () => {
  const f = setup(3);
  const [host, guest] = f.players;
  f.cmd(host, 'choose', { sign: 'pisces' });
  for (const p of f.players) f.cmd(p, 'ready', { value: true });
  const previous = f.service.snapshot(f.room, guest).room.members[0];
  const generation = host.generation;
  f.service.disconnect(host, generation);
  f.advance(29_999);
  f.service.disconnect(host, generation);
  const reserved = f.service.snapshot(f.room, guest).room.members[0];
  assert.deepEqual(reserved, { ...previous, ready: false, connected: false, reconnectDeadline: f.now() + 1 });
  assert.equal(f.room.hostId, host.id);
  const restored = f.service.connect(host.token, message => f.messages.get(host.id).push(message));
  assert.equal(restored, host);
  assert.equal(f.room.hostId, host.id);
  assert.deepEqual(f.service.snapshot(f.room, guest).room.members[0], { ...previous, ready: false });
  f.service.disconnect(host, generation);
  f.advance(1);
  assert.equal(host.connected, true);
  f.cmd(host, 'start');
  assert.equal(f.room.match, null);
  f.cmd(host, 'ready', { value: true });
  f.cmd(host, 'start');
  assert.equal(f.room.match.phase, 'turn');
});

test('等待房保留期届满释放座位并交接房主，迟到重连不能抢回原座位', () => {
  for (const beforeTick of [true, false]) {
    const f = setup(3);
    const [host, offline, online] = f.players;
    f.service.disconnect(host, host.generation);
    f.advance(500);
    f.service.disconnect(offline, offline.generation);
    if (beforeTick) f.elapse(29_500); else f.advance(29_500);
    const messages = [];
    f.service.connect(host.token, message => messages.push(message));
    assert.equal(host.roomCode, null);
    assert.equal(f.room.hostId, online.id);
    assert.equal(f.room.members.length, 2);
    assert.equal(messages.at(-1).room, null);
    assert.match(messages.at(-1).notice, /超时/);
    f.cmd(host, 'join', { code: f.room.code });
    assert.equal(f.room.hostId, online.id);
    assert.equal(f.room.members.length, 3);
  }
});

test('房主可移除掉线的未准备玩家，全部座位超时回收房间', () => {
  const f = setup();
  const [host, guest] = f.players;
  f.service.disconnect(guest, guest.generation);
  f.cmd(host, 'kick', { id: guest.id });
  const messages = [];
  f.service.connect(guest.token, message => messages.push(message));
  assert.equal(messages.at(-1).room, null);
  assert.match(messages.at(-1).notice, /移出/);
  f.service.disconnect(host, host.generation);
  f.advance(29_999);
  assert.equal(f.service.rooms.has(f.room.code), true);
  f.advance(1);
  assert.equal(f.service.rooms.has(f.room.code), false);
});

test('确认离开活跃牌局中断本场，其他成员留在原房间', () => {
  const f = setup(3); f.start(); f.cmd(f.players[0], 'leave');
  assert.equal(f.room.match, null); assert.equal(f.room.members.length, 2); assert.ok(f.room.members.every(p => p.roomCode === f.room.code)); assert.match(f.room.notice, /未判胜负/);
});

test('按小轮读取牌局记录，只在质疑后公开翻出的牌，不发送技能私密情报', () => {
  const f = setup(3);
  for (const player of f.players) f.cmd(player, 'choose', { sign: 'scorpio' });
  f.start();
  const match = f.room.match;
  const by = match.players.find(p => p.id === match.turn);
  const actor = f.players.find(p => p.id === by.id);
  match.target = 'A';
  by.hand[0].rank = 'Q';
  by.distance = 2;
  f.cmd(actor, 'play', { cards: [by.hand[0].id] });
  const challenger = f.players.find(p => p.id === match.turn);
  f.cmd(challenger, 'skill', { kind: 'scorpio', area: 'latest' });
  const history = player => {
    f.cmd(player, 'match-history', { round: 1 });
    return f.messages.get(player.id).at(-1);
  };
  const before = history(challenger);
  assert.deepEqual(before.events.map(event => event.type), ['deal', 'play', 'skill']);
  assert.doesNotMatch(JSON.stringify(before), /Q|ownHand|skillNotes|distance/);
  assert.deepEqual(history(actor), before);
  const revision = f.room.revision;
  f.cmd(challenger, 'challenge');
  const revealed = history(actor);
  assert.equal(f.room.revision, revision + 1);
  assert.match(revealed.events.at(-1).text, /质疑.*翻出 Q.*抓到假牌/);
  assert.equal(revealed.complete, false);
  f.advance(8000); f.advance(3000);
  const past = history(challenger);
  assert.equal(past.complete, true);
  assert.deepEqual(past.events.map(event => event.type), ['deal', 'play', 'skill', 'challenge', 'result']);
  const messages = [];
  const outsider = f.service.connect(null, message => messages.push(message));
  f.cmd(outsider, 'match-history', { round: 1 });
  assert.ok(!messages.some(message => message.type === 'match-history'));
  f.service.finish(f.room, by);
  f.cmd(outsider, 'join', { code: f.room.code });
  f.cmd(outsider, 'match-history', { round: 1 });
  assert.ok(!messages.some(message => message.type === 'match-history'));
});

test('整场复盘只提供给仍在房内的本场玩家，并且仅包含该场公开事件', () => {
  const f = setup();
  const [host, guest] = f.players;
  f.start();
  const match = f.room.match;
  const recap = (player, matchId = match.id) => {
    f.cmd(player, 'match-recap', { matchId });
    return f.messages.get(player.id).at(-1);
  };
  assert.equal(recap(host).action, 'match-recap');
  f.service.log(match, 'connection', '未列入公开事件的连接状态');
  f.service.finish(f.room, match.players[0]);
  const report = recap(host);
  assert.deepEqual(report, {
    type: 'match-recap', matchId: match.id,
    rounds: [[match.history[0][0].text, '房主获胜。']],
  });
  assert.deepEqual(recap(guest), report);
  assert.equal(recap(host, 'old-match').type, 'error');
  f.cmd(guest, 'leave');
  assert.equal(recap(guest).type, 'error');
  const external = [];
  const newcomer = f.service.connect(null, message => external.push(message));
  f.cmd(newcomer, 'join', { code: f.room.code });
  f.cmd(newcomer, 'match-recap');
  assert.equal(external.at(-1).type, 'error');
  assert.equal(external.some(message => message.type === 'match-recap'), false);
});

test('没人主动使用技能也可结束整场，非法发动被拒绝', () => {
  const f = setup(4); f.start(); f.cmd(f.players[0], 'skill', { kind: 'aries' });
  assert.match(f.messages.get(f.players[0].id).at(-1).message, /不能发动/);
  for (let n = 0; n < 180 && f.room.match.phase !== 'finished'; n++) {
    const m = f.room.match;
    if (m.phase === 'turn') {
      const actor = f.players.find(p => p.id === m.turn), p = m.players.find(p => p.id === m.turn);
      if (m.last) f.cmd(actor, 'challenge'); else f.cmd(actor, 'play', { cards: [p.hand[0].id] });
    } else f.advance(8000);
  }
  assert.equal(f.room.match.phase, 'finished'); assert.equal(f.room.match.players.filter(p => p.alive).length, 1);
});

function skillGame(...signs) {
  const fixture = setup(signs.length);
  const { service, players, room, cmd } = fixture;
  signs.forEach((sign, index) => cmd(players[index], 'choose', { sign }));
  fixture.start();
  const match = room.match;
  match.turn = players[0].id;
  const view = (seat) => service.snapshot(room, players[seat]).match;
  const send = (seat, type, data) => cmd(players[seat], type, data);
  const play = (seat, data) => send(seat, 'play', { cards: [match.players[seat].hand[0].id], ...data });
  const use = (seat, kind, data) => send(seat, 'skill', { kind, ...data });
  const allRanks = () => [...match.players.flatMap(p => p.hand), ...match.discard, ...(match.last?.cards ?? []), ...match.unused].map(c => c.rank).sort();
  return { ...fixture, match, seats: match.players, view, send, play, use, allRanks };
}

test('白羊抢先按座次而非到达顺序，仅生效者消耗，零手牌仍可提交', () => {
  const f = skillGame('leo', 'aries', 'aries', 'aries');
  f.match.target = 'A'; f.seats[0].hand[0].rank = 'A';
  f.seats[2].hand = [];
  f.play(0, { skill: { kind: 'leo' } });
  assert.equal(f.match.phase, 'interrupt');
  assert.deepEqual(f.view(1).skillOffers, []);
  f.send(1, 'challenge'); assert.equal(f.match.last.revealed, false);
  const revision = f.room.revision, windowId = f.match.windowId;
  f.use(3, 'aries');
  assert.equal(f.view(2).skillSubmitted, false);
  f.use(2, 'aries', { revision, windowId });
  assert.equal(f.view(2).skillSubmitted, true);
  f.advance(2999); assert.equal(f.match.phase, 'interrupt');
  f.advance(1); assert.equal(f.match.phase, 'defense');
  assert.equal(f.match.penalty.challenger, f.seats[2].id);
  assert.equal(f.match.penalty.shots, 2);
  assert.equal(f.seats[2].usedSkill, 'aries'); assert.equal(f.seats[3].usedSkill, null);
  f.use(3, 'aries', { windowId }); assert.equal(f.seats[3].usedSkill, null);
});

test('金牛自保优先于巨蟹，能挡掉狮子的两瓶药剂的整次处罚，下一轮保留剩余次数', () => {
  const f = skillGame('leo', 'taurus', 'cancer', 'cancer');
  f.match.target = 'A'; f.seats[0].hand[0].rank = 'J'; f.seats[1].distance = 0;
  f.play(0, { skill: { kind: 'leo' } }); f.send(1, 'challenge');
  assert.equal(f.match.penalty.shots, 2);
  const revision = f.room.revision;
  f.use(3, 'cancer'); f.use(2, 'cancer', { revision }); f.use(1, 'taurus', { revision });
  assert.equal(f.match.skillEvents.length, 1);
  f.advance(8000);
  assert.equal(f.match.result.protected, true);
  assert.equal(f.seats[1].alive, true); assert.equal(f.seats[1].distance, 0); assert.equal(f.seats[1].blanks, 0);
  assert.deepEqual(f.seats.map(p => p.usedSkill), ['leo', 'taurus', null, null]);
  f.advance(3000); assert.equal(f.match.turn, f.seats[1].id); assert.equal(f.seats[1].usedSkill, 'taurus');
});

test('巨蟹按顺时针生效且无法自保，公开必死时任何护盾均不可用', () => {
  for (const guaranteed of [false, true]) {
    const f = skillGame('leo', 'cancer', 'cancer', 'cancer');
    f.match.target = 'A'; f.seats[0].hand[0].rank = 'A';
    f.seats[1].blanks = guaranteed ? 4 : 3;
    f.seats[1].distance = 1;
    f.play(0, { skill: { kind: 'leo' } }); f.send(1, 'challenge');
    assert.deepEqual(f.view(1).skillOffers, []);
    assert.equal(f.view(2).defenseBlocked, guaranteed);
    f.use(3, 'cancer'); f.use(2, 'cancer'); f.use(1, 'cancer'); f.advance(8000);
    assert.equal(f.match.result.protected, !guaranteed);
    assert.equal(f.seats[2].usedSkill, guaranteed ? null : 'cancer');
    assert.equal(f.seats[1].alive, !guaranteed);
    assert.equal(f.seats[1].blanks, guaranteed ? 5 : 3);
    assert.equal(f.seats[3].usedSkill, null);
  }
});

test('狮子假牌只罚一瓶药剂，威压不转移到下一手，非法附带出牌不扣次数', () => {
  const f = skillGame('leo', 'taurus', 'cancer');
  f.match.target = 'A'; f.seats[0].hand[0].rank = 'K';
  f.play(0, { cards: ['unknown'], skill: { kind: 'leo' } }); assert.equal(f.seats[0].usedSkill, null);
  f.play(0, { skill: { kind: 'leo' } }); f.send(1, 'challenge');
  assert.equal(f.match.penalty.id, f.seats[0].id); assert.equal(f.match.penalty.shots, 1);
  const g = skillGame('leo', 'taurus', 'cancer');
  g.play(0, { skill: { kind: 'leo' } }); g.play(1);
  g.match.target = g.match.last.cards[0].rank;
  g.send(2, 'challenge'); assert.equal(g.match.penalty.shots, 1);
});

test('双子原子换牌，双方看到去向，其他人看不到；换牌后牌柄重新签发', () => {
  const f = skillGame('gemini', 'taurus', 'virgo');
  const before = f.allRanks(); const hands = f.seats.map(p => [...p.hand]);
  f.use(0, 'gemini', { target: f.seats[0].id }); assert.equal(f.seats[0].usedSkill, null);
  f.use(0, 'gemini', { target: f.seats[1].id });
  assert.deepEqual(f.allRanks(), before); assert.equal(f.match.turn, f.seats[0].id);
  for (const i of [0, 1]) {
    assert.equal(f.seats[i].hand.length, 5);
    const removed = hands[i].find(card => !f.seats[i].hand.includes(card));
    const received = f.seats[i].hand.find(card => !hands[i].includes(card));
    assert.deepEqual(f.view(i).skillNotes[0].ranks, [removed.rank, received.rank]);
    assert.ok(hands.flat().every(card => card.id !== received.id));
  }
  assert.deepEqual(f.view(2).skillNotes, []);
  const revision = f.room.revision;
  f.use(0, 'gemini', { target: f.seats[1].id }); assert.equal(f.room.revision, revision);
});

test('处女查看即扣次数，旧牌只给本人；超时放弃并恢复此前剩余时间', () => {
  const f = skillGame('virgo', 'taurus');
  f.use(0, 'virgo'); assert.equal(f.seats[0].usedSkill, null);
  f.play(0);
  assert.equal(f.view(1).last.cards, null);
  f.play(1); f.advance(12_000);
  const ranks = f.allRanks(), hand = [...f.seats[0].hand];
  f.use(0, 'virgo');
  assert.equal(f.match.phase, 'skill-choice'); assert.equal(f.seats[0].usedSkill, 'virgo');
  assert.equal(f.view(0).skillChoice.rank, f.match.discard[0].rank);
  assert.equal(f.view(1).skillChoice.rank, undefined);
  f.advance(5000);
  assert.equal(f.match.phase, 'turn'); assert.equal(f.match.deadline - f.now(), 18_000);
  assert.deepEqual(f.seats[0].hand, hand); assert.deepEqual(f.allRanks(), ranks);
  const g = skillGame('virgo', 'taurus');
  g.play(0); g.play(1); g.use(0, 'virgo');
  const expected = g.view(0).skillChoice.rank;
  const offered = g.seats[0].hand[0]; g.send(0, 'skill-choice', { card: offered.id });
  assert.equal(g.seats[0].hand[0].rank, expected); assert.equal(g.match.discard[0].rank, offered.rank);
});

test('天秤双方选择不泄露，旧版本并发提交有效；超时仅替未选者选牌', () => {
  for (const timeout of [false, true]) {
    const f = skillGame('libra', 'cancer', 'virgo');
    const ranks = f.allRanks(); f.advance(7_000);
    f.use(0, 'libra', { target: f.seats[1].id });
    const a = f.seats[0].hand[1], b = f.seats[1].hand[3], version = f.room.revision;
    f.send(0, 'skill-choice', { card: a.id });
    assert.equal(f.view(1).skillChoice.submitted, false); assert.deepEqual(f.view(1).skillNotes, []);
    assert.equal(f.view(2).skillChoice.canChoose, false);
    assert.ok(!JSON.stringify(f.view(2)).includes(a.id));
    if (timeout) f.advance(5000);
    else f.send(1, 'skill-choice', { card: b.id, revision: version });
    assert.equal(f.match.phase, 'turn'); assert.equal(f.match.deadline - f.now(), 23_000);
    assert.deepEqual(f.allRanks(), ranks);
    assert.equal(f.view(1).skillNotes[0].ranks[1], a.rank);
    if (!timeout) assert.equal(f.view(0).skillNotes[0].ranks[1], b.rank);
    assert.equal(f.seats[1].usedSkill, null);
  }
});

test('天蝎可看已出完牌的上一手，双鱼只能模仿已成功发动的技能并重新取样', () => {
  const f = skillGame('taurus', 'scorpio', 'pisces');
  f.seats[0].hand = [f.seats[0].hand[0]];
  f.seats[0].hand[0].rank = 'K'; f.play(0);
  f.use(2, 'scorpio', { area: 'latest' }); assert.equal(f.seats[2].usedSkill, null);
  f.use(1, 'scorpio', { area: 'latest' });
  assert.deepEqual(f.view(1).skillNotes[0].ranks, ['K']); assert.deepEqual(f.view(2).skillNotes, []);
  f.seats[1].hand[0].rank = 'Q'; f.play(1);
  f.use(2, 'scorpio', { area: 'latest' });
  assert.deepEqual(f.view(2).skillNotes[0].ranks, ['Q']); assert.equal(f.view(2).last.cards, null);
  assert.equal(f.match.skillEvents[1].copied, true); assert.match(f.match.skillEvents[1].text, /镜花水月/);
});

test('射手不能指定正常下家，且指定下家后仍为回合外白羊开窗', () => {
  const f = skillGame('sagittarius', 'aries', 'taurus');
  f.play(0, { skill: { kind: 'sagittarius', target: f.seats[1].id } });
  assert.equal(f.seats[0].usedSkill, null); assert.equal(f.match.last, null);
  f.play(0, { skill: { kind: 'sagittarius', target: f.seats[2].id } });
  assert.equal(f.match.turn, f.seats[2].id); assert.equal(f.match.phase, 'interrupt');
  assert.equal(f.view(1).skillOffers[0].kind, 'aries');
  f.advance(3000); assert.equal(f.match.deadline - f.now(), 30_000);
  f.play(2); assert.equal(f.match.turn, f.seats[0].id);
  const g = skillGame('sagittarius', 'taurus'); assert.deepEqual(g.view(0).skillOffers, []);
});

test('摩羯只取自己打进旧牌堆的牌；水瓶重洗包含自己且保持张数和区域', () => {
  const f = skillGame('capricorn', 'aquarius', 'leo');
  f.play(0); const owned = f.match.last.cards[0]; f.play(1); const other = f.match.last.cards[0]; f.play(2);
  const ranks = f.allRanks(), current = f.match.last;
  assert.deepEqual(f.view(0).skillOffers[0].old, [owned]);
  const give = f.seats[0].hand[0];
  f.use(0, 'capricorn', { card: give.id, old: other.id }); assert.equal(f.seats[0].usedSkill, null);
  f.use(0, 'capricorn', { card: give.id, old: owned.id });
  assert.equal(f.seats[0].hand[0].rank, owned.rank); assert.equal(f.match.last, current);
  assert.deepEqual(f.allRanks(), ranks);
  f.play(0);
  const counts = f.seats.map(p => p.hand.length), ids = new Set(f.seats.flatMap(p => p.hand.map(c => c.id)));
  const untouched = [f.match.last, ...f.match.discard, ...f.match.unused];
  f.use(1, 'aquarius');
  assert.deepEqual(f.seats.map(p => p.hand.length), counts);
  assert.ok(f.seats.every(p => p.hand.every(c => !ids.has(c.id))));
  assert.deepEqual([f.match.last, ...f.match.discard, ...f.match.unused], untouched);
  assert.deepEqual(f.allRanks(), ranks);
});
