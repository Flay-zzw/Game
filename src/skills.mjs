import { randomUUID } from 'node:crypto';
import { getCharacter } from '../public/characters.js';
import { ensure } from './rule-error.mjs';

export const playerById = (match, id) => match.players.find(player => player.id === id);

export function shuffle(cards, random) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

const pick = (items, random) => items[Math.floor(random() * items.length)];
function newHandle(match, card) {
  const replacement = { id: randomUUID(), rank: card.rank };
  const history = match.cardHistory.get(card);
  if (history) match.cardHistory.set(replacement, history);
  return replacement;
}

export function archiveLast(match) {
  if (!match.last) return;
  for (const card of match.last.cards) {
    const history = match.cardHistory.get(card) ?? new Set();
    history.add(match.last.by);
    match.cardHistory.set(card, history);
    match.discard.push(card);
  }
}

function skillKinds(match, player) {
  if (!player?.alive || player.usedSkill) return [];
  if (player.sign !== 'pisces') return [player.sign];
  return [...new Set(match.skillEvents.filter(event => !event.copied).map(event => event.kind))];
}

export function defenseBlocked(match) {
  const target = playerById(match, match.penalty.id);
  return match.penalty.shots >= 6 - target.blanks;
}

function skillOffer(game, match, player, kind) {
  if (match.phase === 'interrupt') {
    if (kind === 'aries' && match.last.by !== player.id && match.turn !== player.id) return { kind };
    return null;
  }
  if (match.phase === 'defense') {
    if (defenseBlocked(match)) return null;
    const target = match.penalty.id;
    if (kind === (player.id === target ? 'taurus' : 'cancer')) return { kind, targets: [target] };
    return null;
  }
  if (match.phase !== 'turn' || match.turn !== player.id) return null;

  const targets = match.players.filter(p => p.id !== player.id && p.alive && p.hand.length).map(p => p.id);
  switch (kind) {
    case 'gemini':
    case 'libra':
      return player.hand.length && targets.length ? { kind, targets } : null;
    case 'virgo':
      return player.hand.length && match.discard.length ? { kind } : null;
    case 'scorpio': {
      const latest = Boolean(match.last && !match.last.revealed && match.last.by !== player.id);
      return latest || targets.length ? { kind, targets, latest } : null;
    }
    case 'leo':
      return player.hand.length && !game.mustChallenge(match) ? { kind, withPlay: true } : null;
    case 'sagittarius': {
      if (targets.length < 2 || !player.hand.length || game.mustChallenge(match)) return null;
      const normal = game.nextAlive(match, player.id, true).id;
      return { kind, withPlay: true, targets: targets.filter(id => id !== normal) };
    }
    case 'capricorn': {
      const old = match.discard.filter(card => match.cardHistory.get(card)?.has(player.id));
      return player.hand.length && old.length ? { kind, old } : null;
    }
    case 'aquarius':
      return { kind };
    default:
      return null;
  }
}

export function availableSkills(game, match, id) {
  if (match.paused || match.requests?.has(id)) return [];
  const player = playerById(match, id);
  return skillKinds(match, player).map(kind => skillOffer(game, match, player, kind)).filter(Boolean);
}

export function markSkill(game, match, player, kind, target) {
  const copied = player.sign === 'pisces';
  const name = getCharacter(kind).skill;
  const label = copied ? `镜花水月（${name}）` : name;
  const targetPlayer = playerById(match, target);
  const text = `${player.name}发动「${label}」${targetPlayer && target !== player.id ? `，目标是${targetPlayer.name}` : ''}。`;
  const event = { by: player.id, kind, copied, target: target ?? null, text };
  player.usedSkill = kind;
  match.skillEvents.push(event);
  game.log(match, 'skill', text);
}

export function playSkill(game, match, player, input) {
  if (input === undefined) return null;
  const offer = availableSkills(game, match, player.id).find(option => option.withPlay && option.kind === input?.kind);
  ensure(offer, '此技能不能随这手牌发动。');
  if (offer.targets) ensure(offer.targets.includes(input.target), '请选择另一名有牌的合法下家。');
  return { kind: offer.kind, target: offer.targets ? input.target : null };
}

function privateNote(match, player, text, ranks, lastId) {
  player.skillNotes.push({ round: match.round, text, ranks, ...(lastId ? { lastId } : {}) });
}

function swapHands(match, a, b, aCard, bCard) {
  a.hand[a.hand.indexOf(aCard)] = newHandle(match, bCard);
  b.hand[b.hand.indexOf(bCard)] = newHandle(match, aCard);
  privateNote(match, a, '你交出 → 你收到', [aCard.rank, bCard.rank]);
  privateNote(match, b, '你交出 → 你收到', [bCard.rank, aCard.rank]);
}

function swapOld(match, player, handCard, oldCard) {
  player.hand[player.hand.indexOf(handCard)] = newHandle(match, oldCard);
  match.discard[match.discard.indexOf(oldCard)] = newHandle(match, handCard);
  privateNote(match, player, '你交出 → 你取回', [handCard.rank, oldCard.rank]);
}

export function openWindow(game, match, phase, time) {
  match.phase = phase;
  match.phaseDuration = phase === 'turn' ? match.turnDuration : time;
  match.deadline = game.now() + time;
  match.windowId = randomUUID();
  match.requests = new Map();
}

function beginChoice(game, match, choice) {
  match.choice = { ...choice, turnRemaining: Math.max(0, match.deadline - game.now()) };
  openWindow(game, match, 'skill-choice', 5_000);
}

export function useSkill(game, room, id, input) {
  const match = game.active(room);
  const player = playerById(match, id);
  const offer = availableSkills(game, match, id).find(option => option.kind === input.kind && !option.withPlay);
  ensure(offer, '当前不能发动这个技能。');
  const { kind } = offer;

  if (match.phase === 'interrupt' || match.phase === 'defense') {
    if (input.target !== undefined) ensure(offer.targets?.includes(input.target), '当前不能对该目标发动。');
    match.requests.set(id, kind);
    game.broadcast(room);
    return;
  }

  const latest = kind === 'scorpio' && input.area === 'latest';
  if (latest) ensure(offer.latest, '当前没有可查看的上一手。');
  else if (offer.targets) ensure(offer.targets.includes(input.target), '请选择有手牌的合法对手。');
  const target = playerById(match, latest ? match.last.by : input.target);

  switch (kind) {
    case 'gemini':
      swapHands(match, player, target, pick(player.hand, game.random), pick(target.hand, game.random));
      break;
    case 'scorpio': {
      const card = pick(latest ? match.last.cards : target.hand, game.random);
      privateNote(match, player, latest ? `从${target.name}上一手看到` : `从${target.name}手牌看到`, [card.rank],
        latest ? match.last.id : undefined);
      break;
    }
    case 'capricorn': {
      const handCard = player.hand.find(card => card.id === input.card);
      const old = offer.old.find(card => card.id === input.old);
      ensure(handCard && old, '请选择自己的一张手牌和一张可取回的旧牌。');
      swapOld(match, player, handCard, old);
      break;
    }
    case 'virgo': {
      const old = pick(match.discard, game.random);
      privateNote(match, player, '从旧牌堆看到', [old.rank]);
      beginChoice(game, match, { kind, ids: [id], old });
      break;
    }
    case 'libra':
      beginChoice(game, match, { kind, ids: [id, target.id] });
      break;
    case 'aquarius': {
      const living = match.players.filter(p => p.alive);
      const pool = shuffle(living.flatMap(p => p.hand), game.random);
      for (const p of living) p.hand = pool.splice(0, p.hand.length).map(card => newHandle(match, card));
      break;
    }
  }
  const announcedTarget = ['gemini', 'libra', 'scorpio'].includes(kind) ? target?.id : null;
  markSkill(game, match, player, kind, announcedTarget);
  game.broadcast(room);
}

export function chooseSkillCard(game, room, id, cardId) {
  const match = game.active(room);
  const choice = match.choice;
  ensure(match.phase === 'skill-choice' && choice.ids.includes(id) && !match.requests.has(id), '现在不能提交选牌。');
  const card = playerById(match, id).hand.find(item => item.id === cardId);
  ensure(card || (choice.kind === 'virgo' && cardId === null), '请选择自己的一张手牌。');
  match.requests.set(id, card);
  if (match.requests.size === choice.ids.length) finishChoice(game, room);
  else game.broadcast(room);
}

export function finishChoice(game, room) {
  const match = room.match;
  const { kind, ids, old, turnRemaining } = match.choice;
  const [actor, target] = ids.map(id => playerById(match, id));
  if (kind === 'virgo') {
    const card = match.requests.get(actor.id);
    if (card) swapOld(match, actor, card, old);
  } else {
    const a = match.requests.get(actor.id) ?? pick(actor.hand, game.random);
    const b = match.requests.get(target.id) ?? pick(target.hand, game.random);
    swapHands(match, actor, target, a, b);
  }
  match.choice = null;
  openWindow(game, match, 'turn', turnRemaining);
  game.broadcast(room);
}

export function startAfterPlay(game, match) {
  openWindow(game, match, 'interrupt', 3_000);
  if (!match.players.some(player => availableSkills(game, match, player.id).length)) {
    openWindow(game, match, 'turn', match.turnDuration);
  }
}

function findRequest(game, match, fromId, includeFirst) {
  const start = match.players.findIndex(player => player.id === fromId);
  const length = match.players.length;
  for (let step = includeFirst ? 0 : 1; step < length; step++) {
    const player = match.players[(start + step) % length];
    const kind = match.requests.get(player.id);
    if (skillKinds(match, player).includes(kind) && skillOffer(game, match, player, kind)) return { player, kind };
  }
  return null;
}

export function finishInterrupt(game, room) {
  const match = room.match;
  const request = findRequest(game, match, match.last.by, false);
  if (request) {
    markSkill(game, match, request.player, request.kind, match.last.by);
    game.resolveChallenge(room, request.player.id);
  } else {
    openWindow(game, match, 'turn', match.turnDuration);
    game.broadcast(room);
  }
}

export function resolveDefense(game, match) {
  const request = findRequest(game, match, match.penalty.id, true);
  if (!request) return false;
  markSkill(game, match, request.player, request.kind, match.penalty.id);
  return true;
}

function skillHint(game, match, player, offers) {
  if (!player?.alive) return '你已淘汰，本场不能再发动技能；仍可观战和交流。';
  if (match.phase === 'finished') return '本场已结束，新开一整场后恢复技能次数。';
  if (match.paused) return '牌局已暂停，等待玩家重连后继续。';
  if (match.phase === 'skill-choice') {
    if (!match.choice.ids.includes(player.id)) return '等待其他玩家完成技能选牌。';
    return match.requests.has(player.id) ? '已提交选牌，等待另一方完成。'
      : '请在选牌面板确认手牌；倒计时结束后按技能规则处理。';
  }
  if (match.requests?.has(player.id)) return '请求已提交，窗口结束后按优先顺序结算；仅生效者消耗技能。';
  if (player.usedSkill) return '本场技能已使用，小轮重新发牌不会恢复；新开一整场后可再用。';
  if (offers.length) {
    if (match.phase === 'interrupt') return '现在可提交抢先质疑；窗口结束后按座次选择生效者。';
    if (match.phase === 'defense') return '现在可提交防御；生效时免除整次药剂处罚。';
    if (offers.every(offer => offer.withPlay)) return '现在可准备随出牌发动；取消准备不会消耗技能。';
    return '现在可发动技能。每人每场一次，查看说明后选择目标或确认。';
  }
  if (player.sign === 'pisces') {
    const kinds = skillKinds(match, player);
    return kinds.length ? `本场可模仿：${kinds.map(kind => getCharacter(kind).skill).join('、')}。当前没有满足时机和目标条件的技能。`
      : '本场还没有其他星座成功使用技能，暂时没有可模仿的来源。';
  }
  if (['taurus', 'cancer'].includes(player.sign)) {
    if (match.phase === 'defense') {
      if (defenseBlocked(match)) return '根据公开的安全饮用次数，本次处罚已确定无法存活，不能使用免罚技能。';
      return player.sign === 'taurus' ? '本次受罚者不是你；无懈可击只能保护自己。'
        : '本次受罚者是你；有我在只能保护另一名玩家。';
    }
    return player.sign === 'taurus' ? '仅在自己受罚前的防御窗口可用；不会自动消耗技能。'
      : '仅在另一名玩家受罚前的防御窗口可用；不能保护自己。';
  }
  if (player.sign === 'aries') return '仅在其他玩家出牌后的回合外抢先窗口可用；正常下家直接质疑，不消耗技能。';
  if (match.phase !== 'turn') return '等待当前响应或处罚结束，在自己的行动回合发动。';
  if (match.turn !== player.id) return '尚未轮到你，在自己的行动回合、出牌或质疑前发动。';
  if (['leo', 'sagittarius'].includes(player.sign) && game.mustChallenge(match)) return '你必须质疑上一手，当前不能使用随出牌发动的技能。';
  if (!player.hand.length && player.sign !== 'scorpio') return '本轮手牌已出完，当前不能发动此技能。';
  switch (player.sign) {
    case 'virgo': return '当前没有可查看的旧牌；上一手要被后续出牌替换后才进入旧牌堆。';
    case 'capricorn': return '本轮没有可取回的本人旧牌；上一手和之前小轮的牌不能取回。';
    case 'sagittarius': return '需要至少两名仍有手牌的对手，才能指定正常下家以外的玩家。';
    case 'gemini':
    case 'libra': return '需要自己和另一名存活对手都有手牌才能交换。';
    case 'scorpio': return '当前没有可查看的对手手牌或未揭晓的上一手。';
    default: return '当前不满足发动条件，等待合适的行动时机。';
  }
}

export function skillSnapshot(game, match, id) {
  const player = playerById(match, id);
  const choice = match.choice;
  const participant = Boolean(choice?.ids.includes(id));
  const offers = availableSkills(game, match, id);
  return {
    windowId: match.windowId,
    skillOffers: offers,
    skillHint: skillHint(game, match, player, offers),
    skillEvents: [...match.skillEvents],
    skillNotes: [...(player?.skillNotes ?? [])],
    skillChoice: choice ? {
      kind: choice.kind,
      ids: choice.ids,
      canChoose: participant && !match.requests.has(id),
      submitted: participant && match.requests.has(id),
      rank: participant ? choice.old?.rank : undefined,
    } : null,
    skillSubmitted: ['interrupt', 'defense'].includes(match.phase) && match.requests.has(id),
    defenseBlocked: match.phase === 'defense' && defenseBlocked(match),
  };
}
