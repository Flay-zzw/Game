import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/game.mjs';

function setup(sign, count = 3) {
  const game = new GameService({ random: () => .2 });
  const sessions = Array.from({ length: count }, () => game.connect(null, () => {}));
  game.command(sessions[0], { type: 'create', sign, name: '测试者' });
  const room = game.rooms.get(sessions[0].roomCode);
  for (const session of sessions.slice(1)) game.command(session, { type: 'join', code: room.code });
  game.start(room);
  const match = room.match;
  const [self, other] = match.players;
  match.turn = self.id;
  const view = () => game.snapshot(room, sessions[0]).match;
  return { game, room, match, self, other, sessions, view };
}

test('技能说明区分上一手与旧牌，并随合法目标出现更新', () => {
  const f = setup('virgo');
  assert.match(f.view().skillHint, /没有可查看的旧牌/);
  f.game.play(f.room, f.self.id, [f.self.hand[0].id]);
  f.match.turn = f.self.id;
  f.match.phase = 'turn';
  assert.equal(f.match.discard.length, 0);
  assert.match(f.view().skillHint, /没有可查看的旧牌/);
  f.match.phase = 'turn';
  f.match.turn = f.other.id;
  f.game.play(f.room, f.other.id, [f.other.hand[0].id]);
  f.match.turn = f.self.id;
  f.match.phase = 'turn';
  assert.ok(f.match.discard.length);
  assert.equal(f.view().skillOffers[0].kind, 'virgo');
  assert.match(f.view().skillHint, /现在可发动/);
});

test('防御说明仅依据公开状态，不因隐藏实弹位置或牌面不同而变化', () => {
  const f = setup('taurus');
  f.match.phase = 'defense';
  f.match.penalty = { id: f.self.id, shots: 2 };
  f.self.blanks = 3;
  f.self.distance = 0;
  const before = f.view().skillHint;
  assert.match(before, /现在可提交防御/);
  f.self.distance = 2;
  f.other.hand.forEach(card => { card.rank = 'Q'; });
  assert.equal(f.view().skillHint, before);
  f.self.blanks = 4;
  assert.match(f.view().skillHint, /公开的安全饮用次数.*不能使用免罚/);
  assert.deepEqual(f.view().skillOffers, []);
  f.match.penalty.id = f.other.id;
  assert.match(f.view().skillHint, /受罚者不是你/);
  f.self.sign = 'cancer';
  f.match.penalty.id = f.self.id;
  f.self.blanks = 0;
  assert.match(f.view().skillHint, /只能保护另一名/);
});

test('选牌提示优先于已用标记，提交后等待并在结束后解释整场次数', () => {
  const f = setup('libra');
  f.game.command(f.sessions[0], { type: 'skill', kind: 'libra', target: f.other.id,
    matchId: f.match.id, revision: f.room.revision, windowId: f.match.windowId });
  assert.equal(f.self.usedSkill, 'libra');
  assert.match(f.view().skillHint, /选牌面板确认/);
  f.game.command(f.sessions[0], { type: 'skill-choice', card: f.self.hand[0].id,
    matchId: f.match.id, revision: f.room.revision, windowId: f.match.windowId });
  assert.match(f.view().skillHint, /已提交选牌/);
  f.game.command(f.sessions[1], { type: 'skill-choice', card: f.other.hand[0].id,
    matchId: f.match.id, revision: f.room.revision, windowId: f.match.windowId });
  assert.match(f.view().skillHint, /技能已使用.*小轮重新发牌不会恢复/);
  f.game.newRound(f.room, f.self.id);
  assert.match(f.view().skillHint, /技能已使用/);
});

test('双鱼说明区分无来源、尚无合法时机和已有合法模仿', () => {
  const f = setup('pisces');
  assert.match(f.view().skillHint, /没有其他星座成功使用/);
  f.match.skillEvents.push({ by: f.other.id, kind: 'taurus', copied: false });
  assert.match(f.view().skillHint, /可模仿：无懈可击.*当前没有满足/);
  f.match.phase = 'defense';
  f.match.penalty = { id: f.self.id, shots: 1 };
  assert.match(f.view().skillHint, /现在可提交防御/);
  f.match.requests.set(f.self.id, 'taurus');
  assert.match(f.view().skillHint, /仅生效者消耗技能/);
  f.match.paused = true;
  assert.match(f.view().skillHint, /暂停/);
});

test('随牌技能说明反映人数和强制质疑，淘汰后说明观战入口', () => {
  const f = setup('sagittarius', 2);
  assert.match(f.view().skillHint, /至少两名仍有手牌的对手/);
  f.self.sign = 'leo';
  assert.match(f.view().skillHint, /准备随出牌发动/);
  f.match.last = { by: f.other.id, cards: [f.other.hand.pop()], revealed: false };
  f.other.hand = [];
  assert.match(f.view().skillHint, /必须质疑/);
  f.self.alive = false;
  assert.match(f.view().skillHint, /淘汰.*观战和交流/);
});
