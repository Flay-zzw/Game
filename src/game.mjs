import { randomInt, randomUUID } from 'node:crypto';
import { CHAT_PHRASES, CHAT_COOLDOWN, CHAT_LIMIT } from '../public/quick-chat.js';
import { CHARACTERS, isCharacterGender, originalGender } from '../public/characters.js';
import { matchesClaim } from '../public/card-rules.js';
import { isRoomCode } from '../public/room-invite.js';
import { DEFAULT_TURN_SECONDS, TURN_SECONDS_OPTIONS } from '../public/room-pace.js';
import { isOpponentCount, isSoloStyle, SOLO_DEFAULTS } from '../public/solo-options.js';
import { RuleError, ensure } from './rule-error.mjs';
import { isVoiceCommand, removeVoice, roomVoice } from './room-voice.mjs';
import { chooseBotAction, makeSoloOpponents } from './solo.mjs';
import {
  archiveLast, chooseSkillCard, finishChoice, finishInterrupt, markSkill, openWindow, playerById,
  playSkill, resolveDefense, shuffle, skillSnapshot, startAfterPlay, useSkill,
} from './skills.mjs';

export { RuleError };
const publicName = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12) || '星友';
const validSign = sign => CHARACTERS.some(c => c.id === sign);
function selectCharacter(session, { sign = session.sign, gender } = {}) {
  ensure(validSign(sign), '请选择有效星座。');
  ensure(gender === undefined || isCharacterGender(gender), '请选择男版或女版角色。');
  session.gender = gender ?? (sign === session.sign ? session.gender : undefined) ?? originalGender(sign);
  session.sign = sign;
}
const RECONNECT_GRACE = 30_000;
const BOT_THINK_TIME = 850;

export class GameService {
  constructor({ now = Date.now, random = Math.random } = {}) {
    this.now = now; this.random = random; this.rooms = new Map(); this.sessions = new Map();
  }
  connect(token, send) {
    let s = this.sessions.get(token);
    if (!s) {
      s = { id: randomUUID(), token: randomUUID(), name: '星友', sign: 'aries', roomCode: null, connected: true, generation: 0, ready: false, seat: null };
      this.sessions.set(s.token, s);
    }
    let room = this.rooms.get(s.roomCode);
    if (room && this.lobbySeatExpired(s)) {
      this.expireLobbySeat(room, s);
      room = null;
    }
    s.lobbyDeadline = null;
    removeVoice(room, s);
    s.send = send; s.connected = true; s.generation++;
    send({ type: 'hello', token: s.token, id: s.id });
    if (room?.match?.disconnected.has(s.id)) {
      const m = room.match;
      // Reconnecting after the grace deadline must not revive an expired match.
      if (this.now() >= m.disconnected.get(s.id)) {
        this.abort(room, '重连超时，本场中断，未判胜负。');
        if (room.solo) room = null;
      }
      else { m.disconnected.delete(s.id); if (!m.disconnected.size && m.paused) { m.deadline = this.now() + m.remaining; m.paused = false; } }
    }
    if (room) this.broadcast(room);
    else send({ type: 'state', room: null, match: null, notice: s.roomExitNotice });
    s.roomExitNotice = null;
    return s;
  }
  disconnect(s, generation) {
    if (s.generation !== generation || !s.connected) return;
    s.connected = false;
    const room = this.rooms.get(s.roomCode);
    removeVoice(room, s);
    if (!room) return;
    const m = room.match, now = this.now();
    if (!m || m.phase === 'finished') {
      // Require a fresh ready confirmation when the temporary seat is reclaimed.
      s.ready = false;
      s.lobbyDeadline = now + RECONNECT_GRACE;
      this.broadcast(room);
    } else if (room.solo || m.players.find(p => p.id === s.id)?.alive) {
      if (!m.paused) { m.remaining = Math.max(0, m.deadline - now); m.paused = true; }
      m.disconnected.set(s.id, now + RECONNECT_GRACE);
      this.log(m, 'connection', `${s.name}连接中断，等待重连。`); this.broadcast(room);
    } else this.removeMember(room, s);
  }
  command(s, message) {
    try {
      ensure(message && typeof message.type === 'string', '请求格式不正确。');
      const room = this.rooms.get(s.roomCode);
      if (isVoiceCommand(message.type)) {
        if (!room?.solo) roomVoice(room, s, message);
        return;
      }
      if (['play', 'challenge', 'skill', 'skill-choice'].includes(message.type)) {
        const match = room?.match;
        const submitsToWindow = message.type === 'skill-choice' || (message.type === 'skill' && ['interrupt', 'defense'].includes(match?.phase));
        const current = submitsToWindow ? message.windowId === match?.windowId : message.revision === room?.revision;
        ensure(match && message.matchId === match.id && current, '牌局状态已更新，请重新操作。');
        if (!match.paused && this.now() >= match.deadline) { this.tick(); throw new RuleError('行动时间已结束。'); }
      }
      switch (message.type) {
        case 'create':
        case 'solo': {
          ensure(!room, '请先离开当前房间。');
          const solo = message.type === 'solo';
          const opponents = message.opponents === undefined ? SOLO_DEFAULTS.opponents : message.opponents;
          const style = message.style === undefined ? SOLO_DEFAULTS.style : message.style;
          if (solo) {
            ensure(isOpponentCount(opponents), '请选择一至三名电脑对手。');
            ensure(isSoloStyle(style), '请选择有效的电脑风格。');
          }
          selectCharacter(s, message);
          s.name = publicName(message.name); s.seat = 0; s.ready = false;
          let code; do { code = String(randomInt(100000, 1000000)); } while (this.rooms.has(code));
          const members = solo ? [s, ...makeSoloOpponents(code, opponents)] : [s];
          const r = { code, solo, soloOptions: solo ? { opponents, style } : null, turnSeconds: DEFAULT_TURN_SECONDS, inviteId: solo ? null : randomUUID(), hostId: s.id, members, match: null, notice: '', revision: 0, chat: [] };
          s.roomCode = code;
          this.rooms.set(code, r);
          if (solo) this.start(r); else this.broadcast(r);
          break;
        }
        case 'join': {
          ensure(!room, '请先离开当前房间。');
          const code = String(message.code ?? '');
          ensure(isRoomCode(code), '请输入六位房间码。');
          const r = this.rooms.get(code);
          if (message.inviteId !== undefined) {
            ensure(r?.inviteId === message.inviteId, '邀请已失效，请向朋友索取新链接。');
          }
          ensure(r, '没有找到这个房间。');
          ensure(!r.solo, '单人对局不接受其他玩家。');
          ensure(!r.match || r.match.phase === 'finished', '牌局进行中，暂不接受新玩家。');
          ensure(r.members.length < 4, '房间已满。');
          selectCharacter(s, message);
          s.name = publicName(message.name); s.ready = false;
          s.seat = [0, 1, 2, 3].find(n => !r.members.some(x => x.seat === n));
          s.roomCode = code; r.members.push(s); this.broadcast(r); break;
        }
        case 'leave': {
          ensure(room, '当前不在房间中。');
          const p = room.match?.players.find(p => p.id === s.id);
          if (!room.solo && room.match?.phase !== 'finished' && p?.alive) this.abort(room, `${s.name}主动离开，本场中断，未判胜负。`);
          this.removeMember(room, s); s.send({ type: 'state', room: null, match: null }); break;
        }
        case 'solo-again': {
          ensure(room?.solo && room.hostId === s.id && room.match?.phase === 'finished', '当前不能开始新的单人对局。');
          this.start(room);
          break;
        }
        case 'chat': {
          ensure(room && room.members.includes(s) && s.connected, '请先进房间再发言。');
          ensure(!room.solo, '单人对局无需桌边聊天。');
          const phrase = CHAT_PHRASES.find(item => item.id === message.phrase);
          ensure(phrase, '请选择有效的快捷文字。');
          const now = this.now();
          ensure(s.chatAt === undefined || now - s.chatAt >= CHAT_COOLDOWN, '发言太快了，请稍等两秒。');
          s.chatAt = now;
          const chat = { id: randomUUID(), by: s.id, name: s.name, text: phrase.text, at: now };
          room.chat.push(chat); if (room.chat.length > CHAT_LIMIT) room.chat.shift();
          // Chat never advances gameplay revision or refreshes an action window.
          for (const member of room.members) if (member.connected) member.send({ type: 'chat', code: room.code, message: { ...chat } });
          break;
        }
        case 'choose': {
          ensure(room && (!room.match || room.match.phase === 'finished'), '对局中不能更换星座。');
          ensure(!s.ready, '请先取消准备再更换星座。');
          ensure(validSign(message.sign), '请选择有效星座。');
          selectCharacter(s, message); this.broadcast(room); break;
        }
        case 'ready': {
          ensure(room && !room.solo && (!room.match || room.match.phase === 'finished'), '当前不能修改准备状态。');
          if (message.value) ensure((message.turnSeconds ?? DEFAULT_TURN_SECONDS) === room.turnSeconds,
            '行动时限已更新，请查看后重新准备。');
          s.ready = Boolean(message.value); this.broadcast(room); break;
        }
        case 'room-pace': {
          ensure(room?.hostId === s.id && !room.solo, '只有好友房房主可以调整行动时限。');
          ensure(!room.match || room.match.phase === 'finished', '对局中不能调整行动时限。');
          ensure(TURN_SECONDS_OPTIONS.includes(message.turnSeconds), '请选择有效的行动时限。');
          if (room.turnSeconds === message.turnSeconds) break;
          room.turnSeconds = message.turnSeconds;
          for (const member of room.members) member.ready = false;
          room.notice = `行动时限已改为 ${room.turnSeconds} 秒，请重新准备。`;
          this.broadcast(room);
          break;
        }
        case 'kick': {
          ensure(room?.hostId === s.id && !room.solo, '只有房主可以移除成员。');
          ensure(!room.match || room.match.phase === 'finished', '牌局中不能移除成员。');
          const target = room.members.find(x => x.id === message.id);
          ensure(target && target !== s && !target.ready, '只能移除未准备的其他成员。');
          const notice = '房主已将你移出房间。';
          this.removeMember(room, target);
          if (target.connected) {
            target.send({ type: 'state', room: null, match: null });
            target.send({ type: 'error', message: notice });
          } else target.roomExitNotice = notice;
          break;
        }
        case 'start': {
          ensure(room?.hostId === s.id && !room.solo, '只有房主可以开始。');
          ensure(!room.match || room.match.phase === 'finished', '牌局已经开始。');
          ensure(room.members.length >= 2 && room.members.every(x => x.ready && x.connected), '至少两人并且全员准备后才能开始。');
          this.start(room); break;
        }
        case 'play': this.play(room, s.id, message.cards, message.skill); break;
        case 'challenge': this.challenge(room, s.id); break;
        case 'skill': useSkill(this, room, s.id, message); break;
        case 'skill-choice': chooseSkillCard(this, room, s.id, message.card); break;
        case 'match-history': this.sendHistory(room, s, message); break;
        case 'match-recap': this.sendRecap(room, s, message); break;
        case 'return': {
          ensure(room?.match?.phase === 'finished' && !room.solo, '当前不能返回好友房。'); s.ready = false; this.broadcast(room); break;
        }
        default: throw new RuleError('不支持的操作。');
      }
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      const action = message?.type;
      s.send({ type: 'error', message: error.message, ...(['join', 'match-recap'].includes(action) ? { action } : {}) });
    }
  }
  start(room) {
    const players = this.ordered(room).map(s => ({
      id: s.id, name: s.name, sign: s.sign, gender: s.gender ?? originalGender(s.sign), seat: s.seat, bot: Boolean(s.bot), hand: [], alive: true,
      blanks: 0, distance: Math.floor(this.random() * 6), usedSkill: null, skillNotes: [],
      stats: { cardsPlayed: 0, challenges: 0, caught: 0 },
    }));
    room.notice = '';
    room.match = { id: randomUUID(), players, round: 0, turnDuration: room.turnSeconds * 1000, skillEvents: [], choice: null, logs: [], history: [], historyVersion: 0, disconnected: new Map(), paused: false, remaining: 0, winner: null, startedAt: this.now() };
    this.newRound(room, players[Math.floor(this.random() * players.length)].id);
  }
  newRound(room, firstId) {
    const m = room.match;
    const survivors = m.players.filter(p => p.alive);
    if (survivors.length === 1) { this.finish(room, survivors[0]); return; }
    const deck = ['A', 'K', 'Q'].flatMap(rank => Array.from({ length: 6 }, () => ({ id: randomUUID(), rank })));
    deck.push({ id: randomUUID(), rank: 'J' }, { id: randomUUID(), rank: 'J' });
    shuffle(deck, this.random);
    m.round++;
    m.history.push([]);
    m.target = ['A', 'K', 'Q'][Math.floor(this.random() * 3)];
    for (const p of m.players) p.hand = p.alive ? deck.splice(0, 5) : [];
    m.unused = deck; m.last = null; m.discard = []; m.cardHistory = new WeakMap(); m.penalty = null; m.result = null;
    const first = m.players.find(p => p.id === firstId);
    m.turn = first?.alive ? first.id : this.nextAlive(m, firstId).id;
    openWindow(this, m, 'turn', m.turnDuration);
    this.log(m, 'deal', `本轮目标牌是 ${m.target}，由${playerById(m, m.turn).name}先出牌。`);
    this.broadcast(room);
  }
  active(room) {
    ensure(room?.match && room.match.phase !== 'finished', '当前没有进行中的牌局。');
    ensure(!room.match.paused, '等待玩家重连，牌局已暂停。'); return room.match;
  }
  mustChallenge(m) { return Boolean(m.last) && m.players.filter(p => p.alive && p.hand.length).length === 1; }
  play(room, id, ids, input) {
    const m = this.active(room); ensure(m.phase === 'turn' && m.turn === id, '还没轮到你。');
    ensure(!this.mustChallenge(m), '只剩你还有手牌，必须质疑上一手。');
    ensure(Array.isArray(ids) && ids.length >= 1 && ids.length <= 3 && new Set(ids).size === ids.length, '每次选择一至三张不同的手牌。');
    const p = playerById(m, id);
    const cards = ids.map(cardId => p.hand.find(c => c.id === cardId)); ensure(cards.every(Boolean), '选择的牌已经不在手中。');
    const skill = playSkill(this, m, p, input);
    archiveLast(m);
    p.hand = p.hand.filter(c => !ids.includes(c.id));
    p.stats.cardsPlayed += cards.length;
    m.last = { id: randomUUID(), by: id, cards, revealed: false, empowered: skill?.kind === 'leo' };
    this.log(m, 'play', `${p.name}扣下 ${cards.length} 张牌，声明为 ${m.target}。`);
    if (skill) markSkill(this, m, p, skill.kind, skill.target);
    m.turn = skill?.target ?? this.nextAlive(m, id, true).id;
    startAfterPlay(this, m);
    this.broadcast(room);
  }
  challenge(room, id) {
    const m = this.active(room); ensure(m.phase === 'turn' && m.turn === id, '还没轮到你。');
    ensure(m.last && m.last.by !== id, '当前没有可以质疑的上一手。');
    this.resolveChallenge(room, id);
  }
  resolveChallenge(room, id) {
    const m = room.match;
    const truthful = matchesClaim(m.last.cards, m.target);
    m.last.revealed = true;
    m.penalty = { id: truthful ? id : m.last.by, shots: truthful && m.last.empowered ? 2 : 1, truthful, challenger: id };
    const target = playerById(m, m.penalty.id);
    const challenger = playerById(m, id);
    challenger.stats.challenges++;
    if (!truthful) challenger.stats.caught++;
    const source = playerById(m, m.last.by);
    const revealed = m.last.cards.map(card => card.rank === 'J' ? 'Joker' : card.rank).join('、');
    this.log(m, 'challenge', `${challenger.name}质疑${source.name}，翻出 ${revealed}。${truthful ? '质疑失败' : '抓到假牌'}，${target.name}须喝下 ${m.penalty.shots} 瓶药剂。`);
    openWindow(this, m, 'defense', 8_000);
    this.broadcast(room);
  }
  nextAlive(m, afterId, needsHand = false) {
    const index = m.players.findIndex(p => p.id === afterId);
    for (let n = 1; n <= m.players.length; n++) {
      const p = m.players[(index + n) % m.players.length]; if (p.alive && (!needsHand || p.hand.length)) return p;
    }
    throw new Error('No legal next player');
  }
  executePenalty(room) {
    const m = room.match, p = playerById(m, m.penalty.id);
    const protectedPlayer = resolveDefense(this, m);
    let blanks = 0;
    if (!protectedPlayer) {
      for (let dose = 0; dose < m.penalty.shots && p.alive; dose++) {
        if (p.distance > 0) { p.distance--; p.blanks++; blanks++; }
        else { p.alive = false; p.hand = []; }
      }
    }
    m.result = { id: p.id, survived: p.alive, protected: protectedPlayer, blanks };
    const outcome = protectedPlayer ? '免除本次处罚' : p.alive ? `安全喝下 ${blanks} 瓶药剂，继续存活` : '喝到毒药，本场淘汰';
    this.log(m, 'result', `${p.name}${outcome}。`);
    const living = m.players.filter(x => x.alive);
    if (living.length === 1) this.finish(room, living[0]);
    else { openWindow(this, m, 'round-end', 3_000); this.broadcast(room); }
  }
  finish(room, winner) {
    const m = room.match; m.phase = 'finished'; m.winner = winner.id; m.endedAt = this.now();
    for (const s of room.members) s.ready = false;
    this.log(m, 'win', `${winner.name}获胜。`); this.broadcast(room);
  }
  abort(room, reason) {
    if (room.solo) {
      const human = room.members.find(member => member.id === room.hostId);
      human.roomExitNotice = reason;
      this.removeMember(room, human);
      return;
    }
    room.match = null; room.notice = reason;
    for (const member of [...room.members]) {
      member.ready = false;
      if (!member.connected) { room.members = room.members.filter(x => x !== member); member.roomCode = null; }
    }
    if (!room.members.some(x => x.id === room.hostId)) room.hostId = this.ordered(room)[0]?.id ?? null;
    if (!room.members.length) this.rooms.delete(room.code); else this.broadcast(room);
  }
  removeMember(room, s) {
    removeVoice(room, s);
    room.members = room.members.filter(x => x !== s);
    s.roomCode = null;
    s.ready = false;
    s.lobbyDeadline = null;
    if (room.solo) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === s.id) room.hostId = this.ordered(room).find(x => x.connected)?.id ?? this.ordered(room)[0]?.id ?? null;
    if (!room.members.length) this.rooms.delete(room.code); else this.broadcast(room);
  }
  lobbySeatExpired(member, now = this.now()) {
    return member.lobbyDeadline != null && now >= member.lobbyDeadline;
  }
  expireLobbySeat(room, member) {
    member.roomExitNotice = room.solo ? '单人对局的保留时间已结束。' : '好友房的座位保留已超时，请重新加入。';
    this.removeMember(room, member);
  }
  ordered(room) { return [...room.members].sort((a, b) => a.seat - b.seat); }
  log(match, type, message) {
    match.logs.push(message);
    if (match.logs.length > 12) match.logs.shift();
    if (type === 'connection') return;
    match.history[match.round - 1].push({ type, text: message });
    match.historyVersion++;
  }

  historyMatch(room, member, matchId) {
    const match = room?.match;
    if (!match || match.id !== matchId || !member.connected || !room.members.includes(member) ||
        !playerById(match, member.id)) return null;
    return match;
  }
  sendHistory(room, member, { matchId, round }) {
    const match = this.historyMatch(room, member, matchId);
    if (!match || !Number.isInteger(round)) return;
    const events = match.history[round - 1];
    if (!events) return;
    member.send({
      type: 'match-history', matchId, round, version: match.historyVersion,
      complete: round < match.round || match.phase === 'finished',
      events: events.map(event => ({ ...event })),
    });
  }
  sendRecap(room, member, { matchId }) {
    const match = this.historyMatch(room, member, matchId);
    ensure(match?.phase === 'finished', '当前没有可下载的已完成复盘。');
    member.send({
      type: 'match-recap', matchId,
      rounds: match.history.map(round => round.map(({ text }) => text)),
    });
  }
  tick() {
    for (const room of this.rooms.values()) {
      const m = room.match;
      if (!m || m.phase === 'finished') {
        const now = this.now();
        for (const member of room.members.filter(s => this.lobbySeatExpired(s, now))) this.expireLobbySeat(room, member);
        continue;
      }
      const now = this.now();
      if ([...m.disconnected.values()].some(deadline => now >= deadline)) { this.abort(room, '重连超时，本场中断，未判胜负。'); continue; }
      if (m.paused) continue;
      if (now < m.deadline) {
        if (room.solo) this.advanceBots(room, now);
        continue;
      }
      if (m.phase === 'turn') {
        if (this.mustChallenge(m)) this.challenge(room, m.turn);
        else { const p = m.players.find(p => p.id === m.turn); this.play(room, p.id, [p.hand[Math.floor(this.random() * p.hand.length)].id]); }
      } else if (m.phase === 'interrupt') finishInterrupt(this, room);
      else if (m.phase === 'skill-choice') finishChoice(this, room);
      else if (m.phase === 'defense') this.executePenalty(room);
      else if (m.phase === 'round-end') this.newRound(room, m.penalty.id);
    }
  }
  advanceBots(room, now) {
    const match = room.match;
    if (!['turn', 'defense', 'skill-choice'].includes(match.phase)) return;
    if (match.botWindow !== match.windowId) {
      match.botWindow = match.windowId;
      match.botDue = now + BOT_THINK_TIME;
    }
    if (now < match.botDue) return;
    match.botDue = now + BOT_THINK_TIME;
    for (const bot of room.members) {
      if (!bot.bot || (match.phase === 'turn' && match.turn !== bot.id)) continue;
      const action = chooseBotAction(this.snapshot(room, bot).match, bot.id, this.random, room.soloOptions.style);
      if (!action) continue;
      this.command(bot, { ...action, matchId: match.id, revision: room.revision, windowId: match.windowId });
      if (match.windowId !== match.botWindow) break;
    }
  }
  snapshot(room, recipient) {
    const m = room.match;
    const finished = m?.phase === 'finished';
    const members = this.ordered(room).map(s => ({
      id: s.id, name: s.name, sign: s.sign, gender: s.gender ?? originalGender(s.sign), seat: s.seat, ready: s.ready, connected: s.connected,
      reconnectDeadline: s.lobbyDeadline ?? null,
    }));
    return { type: 'state', serverTime: this.now(), room: { code: room.code, solo: room.solo, soloOptions: room.soloOptions ? { ...room.soloOptions } : null, turnSeconds: room.turnSeconds, inviteId: room.inviteId, hostId: room.hostId, revision: room.revision, notice: room.notice, chat: room.chat.map(message => ({ ...message })), members }, match: m ? {
      id: m.id, round: m.round, phase: m.phase, target: m.target, turn: m.turn,
      turnDuration: m.turnDuration,
      deadline: m.deadline, phaseDuration: m.phaseDuration, remaining: m.remaining, paused: m.paused,
      reconnectDeadline: m.disconnected.size ? Math.min(...m.disconnected.values()) : null,
      players: m.players.map(p => ({
        id: p.id, name: p.name, sign: p.sign, gender: p.gender, seat: p.seat, bot: p.bot, alive: p.alive, blanks: p.blanks,
        count: p.hand.length, usedSkill: p.usedSkill, connected: room.members.some(s => s.id === p.id && s.connected),
        ...(finished ? { stats: { ...p.stats } } : {}),
      })),
      ownHand: m.players.find(p => p.id === recipient.id)?.hand ?? [],
      last: m.last ? { id: m.last.id, by: m.last.by, count: m.last.cards.length, empowered: m.last.empowered, cards: m.last.revealed ? m.last.cards.map(({ rank }) => ({ rank })) : null } : null,
      mustChallenge: m.phase === 'turn' && this.mustChallenge(m), penalty: m.penalty, result: m.result,
      ...skillSnapshot(this, m, recipient.id),
      winner: m.winner, duration: (m.endedAt ?? this.now()) - m.startedAt, logs: [...m.logs],
      historyVersion: m.historyVersion,
      ...(finished ? { endedAt: m.endedAt } : {}),
    } : null };
  }
  broadcast(room) { room.revision++; for (const s of room.members) if (s.connected && !s.bot) s.send(this.snapshot(room, s)); }
}
