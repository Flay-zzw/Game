import test from 'node:test';
import assert from 'node:assert/strict';
import { TableFeedback } from '../public/table-feedback.js';

const state = (extra = {}) => ({ id: 'match-1', round: 1, turn: 'a', phase: 'turn', target: 'A', paused: false, last: null, result: null, skillEvents: [], ...extra });

test('新局发牌与轮到自己只触发一次；重复广播、私牌和时限更新不重播', () => {
  const tracker = new TableFeedback(), match = state();
  assert.deepEqual(tracker.observe(null, { baseline: true }), []);
  assert.deepEqual(tracker.observe(match).map(e => e.type), ['deal', 'turn']);
  assert.deepEqual(tracker.observe({ ...match, deadline: 9999, ownHand: [{ rank: 'Q' }] }), []);
  const next = { ...match, round: 2, target: 'K' };
  assert.deepEqual(tracker.observe(next).map(e => e.type), ['deal', 'turn']);
});

test('已确认出牌才落牌；同牌数的不同出牌事件仍可播放，揭牌前不提供牌面', () => {
  const tracker = new TableFeedback(), match = state();
  tracker.observe(match, { baseline: true });
  const first = { ...match, phase: 'interrupt', last: { id: 'hand-1', by: 'a', count: 2, cards: null } };
  const events = tracker.observe(first); assert.deepEqual(events, [{ type: 'play', by: 'a', count: 2 }]);
  assert.deepEqual(tracker.observe(first), []);
  const second = { ...first, last: { ...first.last, id: 'hand-2' } };
  assert.deepEqual(tracker.observe(second), events);
  const reveal = { ...second, phase: 'defense', last: { ...second.last, cards: [{ rank: 'A' }, { rank: 'K' }] }, penalty: { challenger: 'b' } };
  assert.deepEqual(tracker.observe(reveal), [{ type: 'reveal', by: 'b' }]); assert.deepEqual(tracker.observe(reveal), []);
});

test('技能只使用公开事件，双鱼沿用被模仿技能；响应请求未生效时没有技能动效', () => {
  const tracker = new TableFeedback(), match = state(); tracker.observe(match, { baseline: true });
  assert.deepEqual(tracker.observe({ ...match, skillSubmitted: true, phase: 'defense' }), []);
  const skill = { by: 'b', kind: 'taurus', copied: true, target: 'b', text: '双鱼模仿无懈可击。' };
  const events = tracker.observe({ ...match, skillEvents: [skill], skillNotes: [{ ranks: ['K'] }] });
  assert.deepEqual(events, [{ type: 'skill', ...skill }]);
  assert.ok(!JSON.stringify(events).includes('ranks')); assert.deepEqual(tracker.observe({ ...match, skillEvents: [skill] }), []);
});

test('只有处罚结果公开才触发安全饮用、免罚或淘汰，下一轮清空旧结果', () => {
  for (const result of [
    { id: 'a', survived: true, protected: false, blanks: 1 },
    { id: 'a', survived: true, protected: true, blanks: 0 },
    { id: 'a', survived: false, protected: false, blanks: 0 },
  ]) {
    const tracker = new TableFeedback(), match = state({ phase: 'defense', penalty: { id: 'a', shots: 1 } });
    tracker.observe(match, { baseline: true }); assert.deepEqual(tracker.observe(match), []);
    const next = { ...match, phase: 'round-end', result };
    assert.deepEqual(tracker.observe(next), [{ type: 'result', ...result }]); assert.deepEqual(tracker.observe(next), []);
    assert.deepEqual(tracker.observe(state({ round: 2 })).map(e => e.type), ['deal', 'turn']);
  }
});

test('重连快照、暂停和另一场历史均不补播，恢复后的新动作仍可播放', () => {
  const tracker = new TableFeedback();
  const history = state({ last: { id: 'old', by: 'a', count: 1, cards: [{ rank: 'K' }] }, skillEvents: [{ by: 'a', kind: 'scorpio' }], result: { id: 'a', survived: true, blanks: 1 } });
  assert.deepEqual(tracker.observe(history, { baseline: true }), []);
  assert.deepEqual(tracker.observe({ ...history, paused: true }), []);
  assert.deepEqual(tracker.observe(history), []);
  const reconnected = { ...history, round: 3, result: null, last: { id: 'next', by: 'b', count: 1, cards: null } };
  assert.deepEqual(tracker.observe(reconnected, { baseline: true }), []);
  assert.deepEqual(tracker.observe({ ...reconnected, last: { id: 'new', by: 'a', count: 1, cards: null } }), [{ type: 'play', by: 'a', count: 1 }]);
  assert.deepEqual(tracker.observe({ ...history, id: 'other-match' }, { baseline: true }), []);
});
