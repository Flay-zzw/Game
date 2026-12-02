import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/game.mjs';
import { chooseBotAction } from '../src/solo.mjs';

function setup(sign = 'scorpio', random, options = {}) {
  let now = 100_000, seed = 17;
  const game = new GameService({ now: () => now, random: random ?? (() => (seed = seed * 16807 % 2147483647) / 2147483647) });
  const messages = [];
  const human = game.connect(null, message => messages.push(message));
  game.command(human, { type: 'solo', sign, name: '练习玩家', ...options });
  const room = game.rooms.get(human.roomCode), match = room.match;
  const bot = sign => room.members.find(member => member.bot && member.sign === sign);
  const command = (action, data = {}) => game.command(human, {
    type: action, matchId: room.match.id, revision: room.revision, windowId: room.match.windowId, ...data,
  });
  return { human, room, match, game, bot, command, messages, advance(ms) { now += ms; game.tick(); } };
}

test('单人对局独立开桌，电脑手牌不发给玩家，外部玩家不能加入', () => {
  const f = setup();
  assert.equal(f.room.solo, true);
  assert.equal(f.room.inviteId, null);
  assert.equal(f.game.sessions.size, 1);
  const view = f.game.snapshot(f.room, f.human);
  assert.equal(view.match.players.filter(player => player.bot).length, 2);
  assert.equal(view.match.ownHand.length, 5);
  assert.ok(view.match.players.every(player => !('hand' in player)));
  const outsider = f.game.connect(null, () => {});
  f.game.command(outsider, { type: 'join', code: f.room.code });
  assert.equal(outsider.roomCode, null);
  f.command('leave');
  assert.equal(f.game.rooms.has(f.room.code), false);
  assert.equal(f.human.roomCode, null);
});

test('电脑使用合法的双子换牌和金牛防御，天秤等待时也会提交选牌', () => {
  const f = setup('libra', () => .2);
  const gemini = f.bot('gemini'), taurus = f.bot('taurus');
  const p = id => f.match.players.find(player => player.id === id);
  f.match.turn = gemini.id;
  f.match.target = 'A';
  for (const card of p(gemini.id).hand) card.rank = 'K';
  f.advance(0);
  f.advance(850);
  assert.equal(p(gemini.id).usedSkill, 'gemini');
  f.advance(850);
  assert.equal(f.match.last.by, gemini.id);

  f.match.turn = taurus.id;
  p(taurus.id).hand[0].rank = 'K';
  f.game.play(f.room, taurus.id, [p(taurus.id).hand[0].id]);
  assert.equal(f.match.turn, f.human.id);
  f.command('challenge');
  f.advance(0); f.advance(850);
  assert.equal(f.match.requests.get(taurus.id), 'taurus');
  f.advance(7150);
  assert.equal(f.match.result.protected, true);
  f.advance(3000);
  f.match.turn = f.human.id;
  f.command('skill', { kind: 'libra', target: gemini.id });
  assert.equal(f.match.phase, 'skill-choice');
  f.advance(0); f.advance(850);
  assert.ok(p(gemini.id).hand.includes(f.match.requests.get(gemini.id)));
  const own = p(f.human.id);
  f.command('skill-choice', { card: own.hand[0].id });
  assert.equal(f.match.phase, 'turn');
  assert.equal(own.hand.length, 5);
});

test('单人模式可打完并再开，断线会暂停电脑，超时回收整桌', () => {
  const f = setup();
  const { human, game, room, match } = f;
  for (let i = 0; i < 1600 && match.phase !== 'finished'; i++) {
    if (match.phase === 'turn' && match.turn === human.id) {
      const view = game.snapshot(room, human).match;
      if (view.last) f.command('challenge');
      else f.command('play', { cards: [view.ownHand[0].id] });
    }
    f.advance(1100);
  }
  assert.equal(match.phase, 'finished');
  assert.ok(match.winner);
  assert.ok(match.history.flat().some(event => event.type === 'play' && /伙伴/.test(event.text)));
  f.command('solo-again');
  assert.notEqual(room.match.id, match.id);
  assert.ok(room.match.players.every(player => player.alive && player.usedSkill === null));

  room.match.turn = f.bot('gemini').id;
  game.disconnect(human, human.generation);
  f.advance(1000);
  assert.equal(room.match.paused, true);
  assert.equal(room.match.last, null);
  game.connect(human.token, message => f.messages.push(message));
  assert.equal(room.match.paused, false);
  game.disconnect(human, human.generation);
  f.advance(30000);
  assert.equal(game.rooms.has(room.code), false);
  game.connect(human.token, message => f.messages.push(message));
  assert.equal(f.messages.at(-1).room, null);
  assert.match(f.messages.at(-1).notice, /超时/);
});

test('单人可开两人桌或四人桌，服务端拒绝非法人数与风格', () => {
  for (const opponents of [1, 3]) {
    const f = setup('aries', () => .2, { opponents, style: 'aggressive' });
    assert.equal(f.match.players.length, opponents + 1);
    assert.equal(f.match.unused.length, 20 - (opponents + 1) * 5);
    assert.deepEqual(f.game.snapshot(f.room, f.human).room.soloOptions, { opponents, style: 'aggressive' });
    f.game.finish(f.room, f.match.players[0]);
    f.command('solo-again');
    assert.equal(f.room.match.players.length, opponents + 1);
    assert.equal(f.room.soloOptions.style, 'aggressive');
  }
  const game = new GameService();
  const messages = [];
  const human = game.connect(null, message => messages.push(message));
  for (const options of [{ opponents: 0 }, { opponents: 4 }, { opponents: 1.5 }, { opponents: '2' }, { style: '__proto__' }]) {
    game.command(human, { type: 'solo', ...options });
    assert.equal(messages.at(-1).type, 'error');
    assert.equal(human.roomCode, null);
  }
  assert.equal(game.rooms.size, 0);
});

test('同样的公开信息和随机数下，电脑风格改变质疑和诈唬选择', () => {
  const match = {
    phase: 'turn', turn: 'bot', target: 'A',
    ownHand: [{ rank: 'A', id: 'a' }, { rank: 'K', id: 'k' }, { rank: 'Q', id: 'q' }],
    skillOffers: [], skillNotes: [], last: { id: 'hand', count: 1, cards: null },
  };
  assert.deepEqual(chooseBotAction(match, 'bot', () => .2, 'cautious'), { type: 'play', cards: ['a'] });
  assert.deepEqual(chooseBotAction(match, 'bot', () => .2, 'aggressive'), { type: 'challenge' });
  match.last = null;
  assert.deepEqual(chooseBotAction(match, 'bot', () => .35, 'balanced'), { type: 'play', cards: ['a'] });
  assert.deepEqual(chooseBotAction(match, 'bot', () => .35, 'aggressive'), { type: 'play', cards: ['k', 'q'] });
});

test('四人桌天蝎电脑先合法查牌再质疑，线索只发给使用者', () => {
  const f = setup('libra', () => .2, { opponents: 3, style: 'cautious' });
  const taurus = f.bot('taurus'), scorpio = f.bot('scorpio');
  const source = f.match.players.find(player => player.id === taurus.id);
  f.match.turn = taurus.id;
  f.match.target = 'A';
  source.hand[0].rank = 'K';
  f.game.play(f.room, taurus.id, [source.hand[0].id]);
  assert.equal(f.match.turn, scorpio.id);
  f.advance(0); f.advance(850);
  assert.equal(f.match.skillEvents.at(-1).kind, 'scorpio');
  const ownView = f.game.snapshot(f.room, f.human).match;
  const botView = f.game.snapshot(f.room, scorpio).match;
  assert.equal(ownView.last.cards, null);
  assert.deepEqual(ownView.skillNotes, []);
  assert.deepEqual(botView.skillNotes[0].ranks, ['K']);
  assert.equal(botView.skillNotes[0].lastId, botView.last.id);
  f.advance(850);
  assert.equal(f.match.penalty.challenger, scorpio.id);
  assert.equal(f.match.penalty.truthful, false);
});
