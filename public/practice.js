import { matchesClaim } from './card-rules.js';

export const PRACTICE_SELF = 'practice-self';
export const PRACTICE_PARTNER = 'practice-partner';
export const PRACTICE_TARGET = 'A';

const hand = (round, ranks) => ranks.map((rank, index) => ({ rank, id: `practice-${round}-${index}` }));
const partnerCards = [{ rank: 'A' }, { rank: 'Q' }];
const defenseCard = [{ rank: 'K' }];

export function startPractice() {
  return { step: 'play', hand: hand(1, ['A', 'A', 'K', 'Q', 'J']), last: null };
}

function tablePlay(id, by, cards, reveal = false) {
  return {
    id, by, count: cards.length,
    cards: reveal ? cards.map(({ rank }) => ({ rank })) : null,
  };
}

export function advancePractice(practice, action, selected = []) {
  const { step } = practice;
  if (step === 'play' && action === 'play') {
    const ids = new Set(selected);
    const cards = practice.hand.filter(card => ids.has(card.id));
    if (!cards.length || cards.length > 3 || cards.length !== selected.length) return practice;
    return {
      step: 'played',
      hand: practice.hand.filter(card => !ids.has(card.id)),
      last: tablePlay('first-play', PRACTICE_SELF, cards),
      truthful: matchesClaim(cards, PRACTICE_TARGET),
    };
  }
  if (step === 'played' && action === 'next') return {
    step: 'challenge',
    hand: hand(2, ['K', 'A', 'J', 'Q', 'Q']),
    last: tablePlay('partner-play', PRACTICE_PARTNER, partnerCards),
  };
  if (step === 'challenge' && action === 'challenge') return {
    ...practice,
    step: 'caught',
    last: tablePlay('partner-play', PRACTICE_PARTNER, partnerCards, true),
  };
  if (step === 'caught' && action === 'next') return {
    step: 'defense',
    hand: hand(3, ['A', 'K', 'A', 'Q']),
    last: tablePlay('defense-play', PRACTICE_SELF, defenseCard, true),
  };
  if (step === 'defense' && action === 'defend') return { ...practice, step: 'complete' };
  return practice;
}

export function practiceLesson(practice) {
  switch (practice.step) {
    case 'play': return {
      round: 1, title: '选牌并出牌',
      copy: '目标是 A。选 1～3 张扣下，都会声明成 A。A 和 Joker 算真牌，混入其他牌就是诈唬。',
    };
    case 'played': return {
      round: 1, title: practice.truthful ? '你出了真牌' : '你完成了一次诈唬',
      copy: `你声明了 ${practice.last.count} 张 A。其他玩家只看到牌背和张数，可以选择接牌或质疑。`,
      next: '继续学质疑',
    };
    case 'challenge': return {
      round: 2, title: '质疑上一手',
      copy: '练习对手声称出了两张 A。点「质疑」，翻开这两张牌。',
    };
    case 'caught': return {
      round: 2, title: '你识破了诈唬',
      copy: '翻开的是 A 和 Q。只要有一张不符，出牌的人就得喝药剂。如果全是真牌，质疑的人喝药剂。',
      next: '继续学防御',
    };
    case 'defense': return {
      round: 3, title: '在喝药前防御',
      copy: '这次你扮演金牛座。对手翻出了你扣下的 K。点「立即防御」，使用金牛的「无懈可击」。',
    };
    case 'complete': return {
      round: 3, title: '你免除了这次饮药',
      copy: '星座技能每场限用一次，重新发牌也不会恢复。回首页即可创建或加入好友房。',
      next: '返回首页',
    };
  }
}
