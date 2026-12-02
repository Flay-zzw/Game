export function matchesClaim(cards, target) {
  return cards.every(card => card.rank === target || card.rank === 'J');
}
