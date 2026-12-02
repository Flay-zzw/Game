import { randomUUID } from 'node:crypto';
import { matchesClaim } from '../public/card-rules.js';
import { SOLO_DEFAULTS, SOLO_OPPONENTS } from '../public/solo-options.js';

export function makeSoloOpponents(roomCode, count) {
  return SOLO_OPPONENTS.slice(0, count).map((role, index) => ({
    ...role, id: randomUUID(), roomCode, seat: index + 1, bot: true,
    connected: true, ready: false, send() {},
  }));
}

const pick = (items, random) => items[Math.floor(random() * items.length)];
const tactics = {
  cautious: { challenge: .08, perCard: .10, bluff: .13, multiple: .10, peek: .48 },
  balanced: { challenge: .16, perCard: .13, bluff: .30, multiple: .25, peek: .65 },
  aggressive: { challenge: .31, perCard: .16, bluff: .50, multiple: .46, peek: .85 },
};

// Receives the same projection as a player. It cannot read other hands or unrevealed cards.
export function chooseBotAction(match, id, random, style = SOLO_DEFAULTS.style) {
  if (match.paused) return null;
  if (match.phase === 'defense') {
    return match.skillOffers.some(offer => offer.kind === 'taurus') ? { type: 'skill', kind: 'taurus' } : null;
  }
  if (match.phase === 'skill-choice' && match.skillChoice?.canChoose) {
    const offTarget = match.ownHand.filter(card => !matchesClaim([card], match.target));
    const card = pick(offTarget.length ? offTarget : match.ownHand, random);
    return card ? { type: 'skill-choice', card: card.id } : null;
  }
  if (match.phase !== 'turn' || match.turn !== id) return null;
  if (match.mustChallenge) return { type: 'challenge' };

  const truth = match.ownHand.filter(card => matchesClaim([card], match.target));
  const falsehood = match.ownHand.filter(card => !truth.includes(card));
  const strategy = tactics[style];
  if (match.last) {
    const clue = match.skillNotes.find(note => note.lastId && note.lastId === match.last.id);
    if (clue && !matchesClaim(clue.ranks.map(rank => ({ rank })), match.target)) return { type: 'challenge' };
    const insight = match.skillOffers.some(offer => offer.kind === 'scorpio' && offer.latest);
    if (insight && random() < strategy.peek) return { type: 'skill', kind: 'scorpio', area: 'latest' };
    let suspicion = strategy.challenge + (match.last.count - 1) * strategy.perCard + (truth.length >= 3 ? .1 : 0);
    if (clue) suspicion *= match.last.count === 1 ? 0 : .45;
    if (random() < suspicion) return { type: 'challenge' };
  }
  const trade = match.skillOffers.find(offer => offer.kind === 'gemini' && offer.targets?.length);
  if (trade && truth.length <= 1 && random() < .6) {
    return { type: 'skill', kind: 'gemini', target: pick(trade.targets, random) };
  }
  const bluff = falsehood.length > 0 && (!truth.length || random() < strategy.bluff);
  const hand = bluff ? falsehood : truth;
  if (!hand.length) return null;
  const count = hand.length >= 2 && random() < strategy.multiple ? 2 : 1;
  return { type: 'play', cards: hand.slice(0, count).map(card => card.id) };
}
