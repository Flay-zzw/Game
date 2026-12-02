import { LoungeScene } from './scene.js';
import { CHARACTERS, genderLabel, getCharacter, isCharacterGender, originalGender, portrait } from './characters.js';
import { createSkillUI } from './skill-ui.js';
import { createChatUI } from './chat-ui.js';
import { createRoomVoice } from './room-voice.js';
import { advancePractice, practiceLesson, PRACTICE_PARTNER, PRACTICE_SELF, PRACTICE_TARGET, startPractice } from './practice.js';
import { clearRoomInvite, createInviteDialog, isRoomCode, readRoomInvite } from './room-invite.js';
import { createMatchHistory } from './match-history.js';
import { createMatchRecap } from './match-recap.js';
import { createPersonalRecords, recordFinishedMatch } from './personal-records.js';
import { createSoloSetup } from './solo-setup.js';
import { SOLO_STYLES } from './solo-options.js';
import { matchesClaim } from './card-rules.js';
import { DEFAULT_TURN_SECONDS, TURN_SECONDS_OPTIONS } from './room-pace.js';
import { createRoomConnection } from './room-connection.js';
import { createTableKeys } from './table-keys.js';
import { POTION_ACTION_MS, POTION_REACTION_MS } from './character-performance.js';

const $ = id => document.getElementById(id);
const savedSign = getCharacter(localStorage.getItem('zodiac-sign')).id;
const savedGender = localStorage.getItem('zodiac-gender');
const state = { room: null, match: null, id: null, view: 'home', sign: savedSign, gender: isCharacterGender(savedGender) ? savedGender : originalGender(savedSign), connected: false, demo: false, practice: null, selected: new Set(), handKey: '', serverClock: null };
function storeSelection(sign, gender = originalGender(sign)) {
  state.sign = sign; state.gender = gender;
  localStorage.setItem('zodiac-sign', sign);
  localStorage.setItem('zodiac-gender', gender);
}
let toastTimer, lastPhase, lastMatchId, displayedView, connectionIssue;
let finalPenalty;
let returnedMatchId = sessionStorage.getItem('zodiac-returned-match');
let feedbackBaseline = true;
const incomingInvite = readRoomInvite(new URL(location.href));
let invite = incomingInvite?.code ? incomingInvite : null;
let hasInviteQuery = Boolean(incomingInvite);
let joinMessage = incomingInvite?.invalid ? '邀请链接格式不正确。请输入六位房间码。' : '';
let joining = false;
const demoCards = ['A', 'A', 'K', 'Q', 'J'].map((rank, i) => ({ rank, id: `demo-${i}` }));
const scene = new LoungeScene($('scene'));
window.__prototype = { scene, state, demo: () => enterDemo(), artReady: false };
scene.ready.then(() => { window.__prototype.artReady = true; $('loading').hidden = true; }).catch(error => { $('load-error').textContent = error.message; });
const el = (tag, text, cls) => { const o = document.createElement(tag); if (text !== undefined) o.textContent = text; if (cls) o.className = cls; return o; };
const skillUI = createSkillUI({ getState: () => state, send, el, toast, refreshHand: updateSelection });
const chatUI = createChatUI({ getState: () => state, send, scene, el });
const voice = createRoomVoice({ getState: () => state, send, onSpeakers: ids => scene.performance.speakers(ids, state.id) });
const inviteDialog = createInviteDialog();
const historyUI = createMatchHistory({ getState: () => state, send, el });
const recap = createMatchRecap({ getState: () => state, send, toast, formatTime });
createPersonalRecords({ el });
const soloSetup = createSoloSetup({ start: options => send('solo', { name: name(), sign: state.sign, gender: state.gender, ...options }), el });
const roomPanels = [$('room-chat'), voice.panel, historyUI.panel];
const rules = $('table-rules');
const soundControls = $('sound-settings');
const tableKeys = createTableKeys({
  active: () => state.view === 'table',
  blockingPanels: [rules, soundControls, ...roomPanels],
});
const paceSelect = $('room-turn-seconds');
for (const seconds of TURN_SECONDS_OPTIONS) paceSelect.add(new Option(`${seconds} 秒`, String(seconds)));
paceSelect.onchange = () => {
  const turnSeconds = Number(paceSelect.value);
  paceSelect.value = String(state.room?.turnSeconds ?? DEFAULT_TURN_SECONDS);
  send('room-pace', { turnSeconds });
};
rules.addEventListener('toggle', () => { if (rules.open) soundControls.open = false; });
soundControls.addEventListener('toggle', () => { if (soundControls.open) rules.open = false; });
rules.addEventListener('keydown', event => {
  if (event.key === 'Escape' && rules.open) {
    rules.open = false;
    rules.querySelector('summary').focus();
  }
});
document.addEventListener('click', event => { if (!rules.contains(event.target)) rules.open = false; });
for (const panel of roomPanels) {
  panel.addEventListener('toggle', () => {
    if (panel.open) for (const other of roomPanels) if (other !== panel) other.open = false;
  });
}
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500); }
const roomConnection = createRoomConnection({
  token: () => sessionStorage.getItem('zodiac-session'),
  onMessage: receiveRoomMessage,
  onDisconnect: onRoomDisconnect,
});
function send(type, data = {}) {
  if (['play', 'challenge', 'skill', 'skill-choice'].includes(type)) {
    data = { ...data, matchId: state.match?.id, revision: state.room?.revision, windowId: state.match?.windowId };
  }
  if (roomConnection.send({ type, ...data })) return true;
  toast(connectionIssue === 'replaced' ? '连接已转到另一个窗口，刷新可切回。' : '正在连接，请稍后再试。');
  return false;
}
function onRoomDisconnect(reason) {
  if (finalPenalty) finishFinalPenalty(false);
  feedbackBaseline = true;
  connectionIssue = reason;
  if (joining) {
    joining = false;
    joinMessage = '连接中断，恢复后可以重新加入。';
  }
  if (!state.demo && !state.practice) scene.sound.stop();
  state.connected = false;
  scene.effects.clear();
  $('connection').textContent = reason === 'replaced' ? '连接已转移' : reason === 'offline' ? '网络已断开' : '重连中';
  $('connection').classList.remove('online');
  render();
  if (reason === 'replaced') toast('连接已转到另一个窗口，刷新可切回。');
}

function receiveRoomMessage(msg) {
  if (msg.type === 'hello') {
    sessionStorage.setItem('zodiac-session', msg.token);
    state.id = msg.id;
  } else if (msg.type === 'error') {
    if (msg.action === 'join') {
      joining = false;
      joinMessage = msg.message;
      renderJoin();
    } else if (msg.action === 'match-recap') recap.fail(msg.message);
    else toast(msg.message);
  } else if (msg.type === 'chat' && msg.code === state.room?.code) chatUI.receive(msg.message);
  else if (msg.type === 'voice-roster' || msg.type === 'voice-signal') voice.receive(msg);
  else if (msg.type === 'match-history') historyUI.receive(msg);
  else if (msg.type === 'match-recap') recap.receive(msg);
  else if (msg.type === 'state') {
    if (!state.connected) {
      state.connected = true;
      connectionIssue = null;
      $('connection').textContent = '已连接';
      $('connection').classList.add('online');
    }
    if (Number.isFinite(msg.serverTime)) state.serverClock = { at: msg.serverTime, received: performance.now() };
    state.room = msg.room; state.match = msg.match;
    if (state.room) {
      state.practice = null;
      discardInvite();
      joining = false;
      joinMessage = '';
    }
    const m = state.match;
    if (m?.phase === 'finished') recordFinishedMatch(m, state.room, state.id);
    if (finalPenalty && m?.id !== finalPenalty.id) {
      clearTimeout(finalPenalty.timer);
      clearTimeout(finalPenalty.revealTimer);
      finalPenalty = undefined;
    }
    if (m && m.phase !== 'finished') { state.demo = false; state.view = 'table'; }
    else if (finalPenalty) state.view = 'table';
    else if (m?.phase === 'finished' && returnedMatchId !== m.id && m.players.some(p => p.id === state.id) && (lastPhase !== 'finished' || lastMatchId !== m.id)) {
      const livePenalty = state.view === 'table' && lastPhase === 'defense' && lastMatchId === m.id &&
        m.result?.survived === false && !feedbackBaseline && scene.effects.enabled && !document.hidden;
      if (livePenalty) {
        finalPenalty = {
          id: m.id, revealed: false, timer: setTimeout(finishFinalPenalty, POTION_ACTION_MS + 470),
          revealTimer: setTimeout(() => {
            finalPenalty.revealed = true;
            render();
          }, POTION_REACTION_MS),
        };
      } else state.view = 'results';
    }
    else if (!state.demo && !state.practice && state.view !== 'characters' && state.view !== 'results') state.view = state.room ? 'lobby' : 'home';
    if (!state.room && !state.demo && !state.practice && state.view !== 'characters') state.view = 'home';
    const member = state.room?.members.find(p => p.id === state.id);
    if (member) storeSelection(member.sign, member.gender);
    lastPhase = m?.phase; lastMatchId = m?.id; render();
    if (msg.notice) toast(msg.notice);
    if (!state.practice) scene.effects.present(m, state.id, { baseline: feedbackBaseline });
    feedbackBaseline = false;
  }
}
function finishFinalPenalty(playEffects = true) {
  if (!finalPenalty) return;
  const { id, timer, revealTimer } = finalPenalty;
  clearTimeout(timer);
  clearTimeout(revealTimer);
  finalPenalty = undefined;
  if (state.match?.id !== id || state.match.phase !== 'finished' || state.view !== 'table') return;
  state.view = 'results';
  render();
  if (playEffects) scene.effects.celebrate(state.match, state.id);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) finishFinalPenalty(false);
});
$('motion-toggle').addEventListener('click', () => {
  if (!scene.effects.enabled) finishFinalPenalty(false);
});
function show(view) {
  if (displayedView !== view) { clearTimeout(toastTimer); $('toast').hidden = true; displayedView = view; }
  state.view = view;
  document.body.toggleAttribute('data-practice', Boolean(state.practice));
  document.body.toggleAttribute('data-final-potion', Boolean(finalPenalty));
  for (const [id, name] of [['home', 'home'], ['lobby', 'lobby'], ['table-ui', 'table'], ['results', 'results'], ['character-ui', 'characters']]) $(id).hidden = view !== name;
  const mode = view;
  if (scene.mode !== mode) scene.pose(mode);
  $('leave').hidden = !state.room || view === 'characters'; $('inspect').hidden = view === 'table' || view === 'characters';
  $('leave').textContent = state.room?.solo ? (view === 'results' ? '返回首页' : '退出对局') : '离开房间';
  $('exit-practice').hidden = !state.practice || state.practice.step === 'complete';
  $('hero-name').hidden = view === 'table';
  rules.hidden = view !== 'table';
  if (rules.hidden) rules.open = false;
}
function render() {
  show(state.view);
  const character = getCharacter(state.sign);
  if (!state.practice && state.view !== 'results') scene.setCharacter(character.id, state.gender);
  $('chosen-character').textContent = `${character.symbol} ${character.name} · ${genderLabel(state.gender)}`;
  $('hero-symbol').textContent = character.symbol; $('hero-sign').textContent = character.name;
  $('hero-trait').textContent = character.description.split('。')[0] + '。';
  renderJoin();
  inviteDialog.update(state.room, state.view);
  soloSetup.update(state.connected, state.room);
  if (state.view === 'lobby' && state.room) renderLobby();
  if (state.view === 'table') {
    if (state.practice) renderPractice();
    else renderTable();
  }
  if (state.view === 'results') renderResults();
  if (state.view === 'characters') renderCharacters();
  skillUI.render(); chatUI.render(); voice.update(); historyUI.render(); recap.update();
  if (state.view === 'table') updateSelection();
}
function renderJoin() {
  const code = $('room-code');
  $('create').hidden = Boolean(invite);
  $('create').disabled = !state.connected || joining;
  $('solo').hidden = Boolean(invite);
  $('solo').disabled = !state.connected || joining;
  $('invite-cancel').hidden = !invite;
  $('invite-cancel').disabled = joining;
  $('join-label').textContent = invite ? '你收到了一份好友邀请' : '已有朋友开好房间？';
  code.readOnly = joining;
  $('join').disabled = !state.connected || joining || !isRoomCode(code.value);
  $('join').textContent = joining ? '加入中…' : invite ? '加入好友房' : '加入';
  $('join').classList.toggle('primary', Boolean(invite));
  $('join').classList.toggle('secondary', !invite);
  $('join-error').textContent = joinMessage;
  $('join-error').hidden = !joinMessage;
}
function discardInvite() {
  invite = null;
  if (!hasInviteQuery) return;
  clearRoomInvite();
  hasInviteQuery = false;
}
function renderLobby() {
  const r = state.room; $('code-value').textContent = r.code; $('members').replaceChildren();
  for (let seat = 0; seat < 4; seat++) {
    const member = r.members.find(m => m.seat === seat), item = el('div', undefined, `member${member ? '' : ' empty'}`);
    if (member) {
      item.dataset.member = member.id;
      const character = getCharacter(member.sign); item.append(portrait(member.sign, 'member-portrait', member.gender));
      const detail = el('div', undefined, 'member-detail');
      detail.append(el('div', `座位 ${seat + 1} · ${character.name}`, 'seat'));
      const name = el('b', `${member.name}${member.id === state.id ? '（我）' : ''}`);
      if (member.id === r.hostId) name.append(el('span', '房主', 'host')); detail.append(name);
      const availability = el('div', member.ready ? '✓ 已准备' : '未准备', member.ready && member.connected ? 'ready' : 'unready');
      if (!member.connected) {
        availability.textContent = '重连中';
        availability.classList.add('member-reconnecting');
        if (Number.isFinite(member.reconnectDeadline)) availability.dataset.reconnectUntil = member.reconnectDeadline;
      }
      detail.append(availability);
      item.append(detail);
      if (r.hostId === state.id && member.id !== state.id && !member.ready && (!state.match || state.match.phase === 'finished')) {
        const kick = el('button', '移除', 'kick-member'); kick.type = 'button'; kick.disabled = !state.connected;
        kick.setAttribute('aria-label', '移除玩家' + member.name);
        kick.onclick = () => {
          if (confirm('将“' + member.name + '”移出房间？对方可用房间码重新加入。')) send('kick', { id: member.id });
        };
        detail.append(kick);
      }
    } else item.textContent = '+ 等待朋友加入';
    $('members').append(item);
  }
  const self = r.members.find(p => p.id === state.id);
  const turnSeconds = r.turnSeconds ?? DEFAULT_TURN_SECONDS;
  const isHost = r.hostId === state.id;
  $('room-turn-edit').hidden = !isHost;
  $('room-turn-view').hidden = isHost;
  $('room-turn-value').textContent = `${turnSeconds} 秒`;
  paceSelect.value = String(turnSeconds);
  paceSelect.disabled = !state.connected;
  $('lobby-character').disabled = self?.ready || !state.connected;
  $('ready').textContent = self?.ready ? '取消准备' : '准备'; $('ready').disabled = !state.connected;
  $('start').hidden = r.hostId !== state.id; $('start').disabled = !state.connected || r.members.length < 2 || !r.members.every(p => p.ready && p.connected);
  $('room-notice').textContent = r.notice ?? '';
  const reconnectNotice = $('lobby-connection');
  let message = '';
  if (connectionIssue === 'replaced') message = '连接已转到另一个窗口，刷新可切回。';
  else if (!state.connected) message = '正在重连，连接恢复后会尝试返回此房间。';
  else if (r.members.some(member => !member.connected)) {
    message = r.members.some(member => member.id === r.hostId && !member.connected)
      ? '房主正在重连。超时后会把房主交给在线玩家。'
      : '等朋友回来并重新准备后再开局。';
  }
  if (reconnectNotice.textContent !== message) reconnectNotice.textContent = message;
  reconnectNotice.hidden = !message;
  updateClock();
}
function renderCharacters() {
  const character = getCharacter(state.sign), self = state.room?.members.find(p => p.id === state.id);
  const locked = Boolean(self?.ready || (state.match && state.match.phase !== 'finished'));
  $('character-title').textContent = `${character.symbol} ${character.name}`;
  $('character-skill').textContent = character.skill;
  $('character-description').textContent = character.description;
  const grid = $('character-grid');
  if (grid.dataset.gender !== state.gender) {
    grid.dataset.gender = state.gender;
    grid.replaceChildren(...CHARACTERS.map(c => {
      const button = el('button', undefined, 'character-option');
      button.dataset.sign = c.id;
      button.setAttribute('aria-label', `选择${c.name}`);
      button.append(portrait(c.id, 'option-portrait', state.gender), el('span', c.name));
      button.onclick = () => chooseCharacter(c.id, state.gender);
      return button;
    }));
  }
  const disabled = locked || Boolean(state.room && !state.connected);
  for (const b of grid.children) { b.classList.toggle('chosen', b.dataset.sign === character.id); b.setAttribute('aria-pressed', String(b.dataset.sign === character.id)); b.disabled = disabled; }
  for (const b of $('character-gender').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.gender === state.gender));
    b.disabled = disabled;
  }
  $('character-notice').textContent = locked ? '已准备或正在对局，星座已锁定。' : '同星座可重复选择，每人每场可用一次技能。';
}
function chooseCharacter(sign, gender) {
  if (sign === state.sign && gender === state.gender) return;
  if (state.room) send('choose', { sign, gender });
  else { storeSelection(sign, gender); render(); }
}
function getHand() { return state.practice?.hand ?? (state.demo ? demoCards : state.match?.ownHand ?? []); }
function renderHand() {
  const hand = getHand(), key = hand.map(c => `${c.id}:${c.rank}`).join('|');
  state.selected = new Set([...state.selected].filter(id => hand.some(c => c.id === id)));
  if (key !== state.handKey) {
    state.handKey = key; $('hand').replaceChildren();
    hand.forEach((card, i) => {
      const button = el('button', undefined, `hand-card${['A', 'Q'].includes(card.rank) ? ' red' : ''}${card.rank === 'J' ? ' joker' : ''}`);
      button.dataset.card = card.id; button.style.setProperty('--angle', `${(i - (hand.length - 1) / 2) * 5}deg`);
      button.setAttribute('aria-label', card.rank === 'J' ? '选择 Joker' : `选择 ${card.rank}`);
      button.append(el('span', card.rank === 'J' ? 'JOKER' : card.rank, 'rank'), el('span', card.rank === 'J' ? '✦' : ['A', 'Q'].includes(card.rank) ? '♥' : '♠', 'symbol'), el('span', card.rank === 'J' ? '✦' : card.rank, 'corner'));
      button.addEventListener('click', () => {
        if (state.selected.has(card.id)) state.selected.delete(card.id);
        else if (state.selected.size >= 3) { toast('一次最多出三张牌。'); return; }
        else state.selected.add(card.id);
        updateSelection();
      }); $('hand').append(button);
    });
    tableKeys.labelHand();
  }
  const blocked = state.practice ? state.practice.step !== 'play' : !state.demo && (!state.match || state.match.phase !== 'turn' || state.match.paused || !state.connected);
  for (const b of $('hand').children) b.disabled = blocked;
  updateSelection();
}
function updateSelection() {
  for (const button of $('hand').children) { const selected = state.selected.has(button.dataset.card); button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected)); }
  const selected = getHand().filter(card => state.selected.has(card.id));
  const target = state.demo || state.practice ? PRACTICE_TARGET : state.match?.target;
  const showVerdict = Boolean(selected.length && target && !state.match?.mustChallenge);
  const verdict = showVerdict ? (matchesClaim(selected, target) ? 'truth' : 'bluff') : '';
  const selection = $('selection-count');
  const suffix = verdict === 'truth' ? ' · 真牌' : verdict === 'bluff' ? ' · 诈唬' : '';
  const label = selected.length ? `已选 ${selected.length} 张${suffix}` : '选择 1～3 张';
  selection.dataset.verdict = verdict;
  if (selection.textContent !== label) selection.textContent = label;
  const playLabel = skillUI.armed() ? '技能出牌' : '出牌';
  $('play').textContent = state.selected.size ? `${playLabel}（${state.selected.size}）` : playLabel;
  if (state.practice) {
    const { step } = state.practice;
    $('play').disabled = step !== 'play' || !state.selected.size;
    $('challenge').disabled = step !== 'challenge';
    $('skill').disabled = step !== 'defense';
    $('skill').textContent = step === 'defense' ? '立即防御' : step === 'complete' ? '技能已用' : '技能';
    $('skill').title = step === 'defense' ? '无懈可击' : '';
    $('skill').onclick = () => continuePractice('defend');
    return;
  }
  const m = state.match, canAct = state.demo || (state.connected && m?.phase === 'turn' && !m.paused && m.turn === state.id);
  $('play').disabled = !canAct || !state.selected.size || (!state.demo && m.mustChallenge);
  $('challenge').disabled = !canAct || state.demo || !m?.last;
}
function renderClaim(match, selfId, practice = false) {
  const claim = $('last-claim');
  const last = match?.last;
  claim.hidden = !last;
  if (!last) return;
  const player = last.by === selfId ? '你' : practice ? '练习对手' : match.players.find(p => p.id === last.by)?.name ?? '玩家';
  const revealed = last.cards?.map(card => card.rank === 'J' ? 'Joker' : card.rank).join('、');
  const text = `${player}声明 ${last.count} 张 ${match.target}${revealed ? ` · 翻出 ${revealed}` : ''}`;
  if (claim.textContent !== text) claim.textContent = text;
}
function renderTurnLabel(text, ownTurn = false) {
  const label = $('turn-label');
  if (label.textContent !== text) {
    label.textContent = text;
    label.title = text;
  }
  label.toggleAttribute('data-own-turn', ownTurn);
}
function renderTable() {
  const m = state.demo ? null : state.match;
  const drinker = finalPenalty && !finalPenalty.revealed ? m.result.id : null;
  const turn = state.connected && m?.phase === 'turn' && !m.paused ? m.players.find(p => p.id === m.turn) : null;
  scene.setGame(m && !state.connected ? { ...m, paused: true } : m, state.id, state.demo);
  $('practice-guide').hidden = true;
  $('exit-demo').hidden = !state.demo;
  $('round-label').textContent = state.demo ? '选牌交互演示' : `${state.room?.solo ? '单人 · ' : ''}第${m?.round ?? 1}小轮`;
  $('target-rank').textContent = m?.target ?? 'A';
  $('rules-turn-duration').textContent = m ? `普通回合限时 ${(m.turnDuration ?? DEFAULT_TURN_SECONDS * 1000) / 1000} 秒。` : '';
  renderClaim(m, state.id);
  $('opponents').replaceChildren();
  if (state.demo) {
    for (const id of ['gemini', 'leo', 'scorpio']) { const c = getCharacter(id), p = el('div', undefined, 'opponent'); p.append(el('b', `${c.symbol} ${c.name}`), el('p', '画面预览 · 非真人对手')); $('opponents').append(p); }
  } else if (m) {
    const selfSeat = m.players.find(p => p.id === state.id)?.seat ?? -1;
    const others = m.players.filter(p => p.id !== state.id).sort((a, b) => ((a.seat - selfSeat + 4) % 4) - ((b.seat - selfSeat + 4) % 4));
    for (const p of others) {
      const item = el('div', undefined, `opponent${turn?.id === p.id ? ' active' : ''}${!p.alive && p.id !== drinker ? ' dead' : ''}`);
      const character = getCharacter(p.sign);
      const sign = el('span', character.name, 'opponent-sign');
      if (p.bot) sign.append(el('small', '电脑', 'bot-label'));
      const speaking = el('small', '正在说话', 'voice-speaker'); speaking.hidden = true;
      item.dataset.voicePlayer = p.id;
      const status = p.id === drinker ? '正在喝药' : p.alive ? `手牌 ${p.count} · 安全药剂 ${p.blanks} 瓶 · ${p.usedSkill ? '技能已用' : '技能未用'}${!p.connected ? ' · 掉线' : ''}` : '已淘汰';
      item.append(el('b', `${character.symbol} ${p.name}`), sign, el('p', status), speaking);
      $('opponents').append(item);
    }
  }
  const self = m?.players.find(p => p.id === state.id);
  $('self-info').dataset.voicePlayer = self?.id ?? '';
  const character = getCharacter(self?.sign ?? state.sign);
  $('self-name').textContent = `${character.symbol} ${state.demo ? character.name + ' · 我' : (self?.name ?? '我') + ' · ' + character.name}`;
  $('self-status').textContent = state.demo ? '选择下方手牌，体验抬牌和出牌'
    : self?.id === drinker ? '正在喝药' : self?.alive ? `安全药剂 ${self.blanks} 瓶 · ${self.usedSkill ? '已用技能' : '技能剩余 1 次'}` : '已淘汰 · 观战中';
  $('last-log').textContent = finalPenalty ? '' : (m?.logs.at(-1) ?? '本机演示不创建房间、不产生对局胜负。');
  if (state.demo) renderTurnLabel('选好牌，就试着打出去');
  else if (turn?.id === state.id) {
    const action = m.mustChallenge ? '必须质疑' : m.last ? '出牌或质疑' : '选牌出牌';
    renderTurnLabel(`轮到你 · ${action}`, true);
  } else if (turn) renderTurnLabel(turn.bot ? `电脑正在思考 · ${turn.name}` : `${turn.name}的回合`);
  else renderTurnLabel(self?.alive ? '你的手牌' : '观战中');
  renderHand(); renderPhase();
}
function renderPractice() {
  const practice = state.practice;
  const lesson = practiceLesson(practice);
  const defenseLesson = lesson.round === 3;
  const self = { id: PRACTICE_SELF, sign: defenseLesson ? 'taurus' : state.sign, gender: state.gender, alive: true, seat: 0 };
  const partner = { id: PRACTICE_PARTNER, sign: 'gemini', alive: true, seat: 1 };
  const phase = practice.step === 'defense' ? 'defense' : practice.step === 'complete' ? 'round-end' : 'turn';
  const penalty = defenseLesson ? { id: PRACTICE_SELF, challenger: PRACTICE_PARTNER } : { challenger: PRACTICE_SELF };
  const result = practice.step === 'complete' ? { id: PRACTICE_SELF, protected: true, survived: true, blanks: 0 } : null;
  const table = {
    id: 'practice', round: lesson.round, phase, penalty, result, last: practice.last,
    players: [self, partner], target: PRACTICE_TARGET,
    turn: practice.step === 'play' || practice.step === 'challenge' ? PRACTICE_SELF : null,
    skillEvents: result ? [{ kind: 'taurus', by: PRACTICE_SELF, text: '你发动了「无懈可击」。' }] : [],
  };
  scene.setGame(table, PRACTICE_SELF);
  $('exit-demo').hidden = true;
  $('phase-banner').hidden = true;
  $('round-label').textContent = '新手练习';
  $('target-rank').textContent = PRACTICE_TARGET;
  $('rules-turn-duration').textContent = '';
  renderClaim(table, PRACTICE_SELF, true);
  renderTurnLabel('练习手牌');
  $('self-info').dataset.voicePlayer = '';
  $('opponents').replaceChildren();
  const opponent = el('div', undefined, 'opponent');
  opponent.append(el('b', '双子座 · 练习对手'));
  $('opponents').append(opponent);
  $('practice-guide').hidden = false;
  $('practice-step').textContent = result ? '已完成' : `${lesson.round} / 3`;
  if ($('practice-title').textContent !== lesson.title) $('practice-title').textContent = lesson.title;
  if ($('practice-copy').textContent !== lesson.copy) $('practice-copy').textContent = lesson.copy;
  $('practice-next').hidden = !lesson.next;
  $('practice-next').textContent = lesson.next ?? '';
  $('practice-replay').hidden = !result;
  renderHand();
  updateClock();
  scene.effects.present(table, PRACTICE_SELF);
}
function renderPhase() {
  const m = state.match;
  const banner = $('phase-banner');
  banner.hidden = true;
  banner.classList.remove('potion-phase');
  banner.classList.toggle('final-potion', Boolean(finalPenalty));
  if (state.demo || !m) { updateClock(); return; }
  let eyebrow, title, copy;
  if (connectionIssue === 'replaced') { eyebrow = '连接已转移'; title = '已在另一个窗口连接'; copy = '刷新此页可切回这个窗口。'; }
  else if (!state.connected) { eyebrow = '连接恢复中'; title = connectionIssue === 'offline' ? '网络已断开' : '正在重新连接'; copy = '服务端保留牌局状态，稍候恢复。'; }
  else if (m.paused) { eyebrow = '牌局暂停'; title = '等待朋友回来'; copy = '30秒内重连将恢复手牌和剩余时间。'; }
  else if (m.phase === 'interrupt') {
    eyebrow = '抢先质疑'; title = m.skillSubmitted ? '已提交抢先质疑' : '等待抢先质疑';
    copy = m.skillOffers.length ? '点击「抢先质疑」提交，倒计时结束后按座次结算。' : '等待响应窗口结束。';
  } else if (m.phase === 'skill-choice') {
    if (!m.skillChoice.canChoose) {
      eyebrow = '技能选牌'; title = getCharacter(m.skillChoice.kind).skill;
      copy = '等待选牌完成，随后恢复普通回合。';
    }
  } else if (m.phase === 'defense') {
    const target = m.players.find(p => p.id === m.penalty.id);
    banner.classList.add('potion-phase');
    eyebrow = '饮药前防御'; title = m.penalty.truthful ? '质疑失败' : '抓到假牌';
    const status = m.defenseBlocked ? '公开信息已确定无法存活，本次不能免罚。' : m.skillSubmitted ? '已提交防御，等待结算。' : '防御生效时免除整个处罚。';
    copy = `${target?.name}须喝下 ${m.penalty.shots} 瓶药剂，喝到毒药即淘汰。${status}`;
  } else if (m.phase === 'round-end' || finalPenalty) {
    const p = m.players.find(p => p.id === m.result.id);
    banner.classList.toggle('potion-phase', !m.result.protected);
    eyebrow = finalPenalty ? '最后一瓶药剂' : '小轮结束';
    title = m.result.protected ? '免除本次处罚' : m.result.survived ? `安全喝下 ${m.result.blanks} 瓶药剂` : '喝到毒药，本场淘汰';
    copy = `${p?.name} · ${finalPenalty ? '即将显示胜者' : '即将重新发牌'}`;
    if (finalPenalty && !finalPenalty.revealed) {
      title = '正在喝下药剂';
      copy = p?.name ?? '';
    }
  }
  if (title) { $('phase-banner').hidden = false; $('phase-eyebrow').textContent = eyebrow; $('phase-title').textContent = title; $('phase-copy').textContent = copy; }
  updateClock();
}
function renderResults() {
  const m = state.match; if (!m) { state.view = state.room ? 'lobby' : 'home'; render(); return; }
  const winner = m.players.find(p => p.id === m.winner);
  if (winner) { const c = getCharacter(winner.sign); scene.setCharacter(c.id, winner.gender); scene.performance.winner(); $('hero-symbol').textContent = c.symbol; $('hero-sign').textContent = c.name; $('hero-trait').textContent = '今晚，最后闪耀的星。'; }
  $('winner-label').textContent = winner?.id === state.id ? '你赢了！' : `${winner?.name ?? '星友'}获胜`;
  $('return-room').textContent = state.room?.solo ? '再来一局' : '返回房间';
  $('return-room').disabled = Boolean(state.room?.solo && !state.connected);
  const options = state.room?.soloOptions;
  $('result-note').textContent = options
    ? `下一局沿用 ${options.opponents} 名电脑对手和${SOLO_STYLES[options.style].label}风格。`
    : '朋友还在，准备好就再来一局。';
  $('duration-label').textContent = `整场用时 ${formatTime(m.duration)}`; $('result-rows').replaceChildren();
  for (const p of m.players) {
    const row = el('div', undefined, `result-row${p.id === m.winner ? ' won' : ''}`);
    const skill = p.usedSkill ? getCharacter(p.usedSkill).skill : null;
    const result = skill ? (p.sign === 'pisces' ? `镜花水月 · ${skill}` : `已用${skill}`) : '技能未用';
    const identity = el('div', undefined, 'result-identity');
    const name = el('b', `${p.name}${p.bot ? ' · 电脑' : ''}${p.id === m.winner ? ' · 胜者' : ''}`);
    identity.append(name, el('small', `${getCharacter(p.sign).name} · ${result}`));
    row.append(portrait(p.sign, 'result-portrait', p.gender), identity);
    if (p.stats) {
      const metrics = el('dl', undefined, 'result-metrics');
      for (const [key, label] of [['cardsPlayed', '出牌张数'], ['challenges', '质疑次数'], ['caught', '抓到诈唬']]) {
        const metric = el('div');
        metric.dataset.stat = key;
        metric.append(el('dt', label), el('dd', p.stats[key]));
        metrics.append(metric);
      }
      row.append(metrics);
    }
    $('result-rows').append(row);
  }
}
function formatTime(ms) { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function serverTime() {
  const clock = state.serverClock;
  return clock ? clock.at + performance.now() - clock.received : Date.now();
}
function renderPhaseClock(text, fraction = null, status = '') {
  const timer = $('phase-timer'), progress = $('phase-progress');
  if (timer.textContent !== text) timer.textContent = text;
  progress.hidden = fraction === null;
  if (progress.hidden) return;
  progress.style.setProperty('--phase-fraction', fraction);
  progress.dataset.status = status;
}
function updateClock() {
  if (state.view === 'lobby') {
    const now = serverTime();
    for (const badge of $('members').querySelectorAll('[data-reconnect-until]')) {
      const remaining = Math.max(0, Math.ceil((Number(badge.dataset.reconnectUntil) - now) / 1000));
      const label = remaining ? `重连中 · ${remaining} 秒` : '重连中';
      if (badge.textContent !== label) badge.textContent = label;
    }
    return;
  }
  if (state.view !== 'table') return;
  const m = state.match;
  if (state.practice) { renderPhaseClock('不限时'); return; }
  if (state.demo) { renderPhaseClock('演示'); return; }
  if (finalPenalty) { renderPhaseClock('结算'); return; }
  if (!m) return;
  if (!state.connected) { renderPhaseClock(connectionIssue === 'replaced' ? '已转移' : '重连中'); return; }
  const now = serverTime();
  const remaining = m.paused ? m.remaining : Math.max(0, m.deadline - now);
  const fraction = m.phaseDuration > 0 ? Math.min(1, remaining / m.phaseDuration) : null;
  const urgent = remaining <= (m.phase === 'turn' ? 5_000 : 2_000);
  renderPhaseClock(m.paused ? '暂停' : `${Math.ceil(remaining / 1000)}s`, fraction, m.paused ? 'paused' : urgent ? 'urgent' : 'running');
  if (m.paused) {
    const seconds = Math.max(0, Math.ceil((m.reconnectDeadline - now) / 1000));
    const copy = `等待 ${seconds} 秒，朋友回来后恢复原手牌与剩余时间。`;
    if ($('phase-copy').textContent !== copy) $('phase-copy').textContent = copy;
  }
}
function enterDemo() { if (state.room) { toast('请先离开房间再体验本机演示。'); return; } state.demo = true; state.selected.clear(); state.view = 'table'; render(); }
function enterPractice() {
  if (state.room) return;
  scene.effects.present(null, PRACTICE_SELF);
  state.practice = startPractice();
  state.demo = false;
  state.selected.clear();
  state.view = 'table';
  render();
  $('practice-title').focus();
}
function continuePractice(action) {
  if (!state.practice) return;
  const next = advancePractice(state.practice, action, [...state.selected]);
  if (next === state.practice) return;
  state.practice = next;
  state.selected.clear();
  render();
  $('practice-title').focus();
}
function leavePreview() {
  const wasPractice = Boolean(state.practice);
  state.practice = null;
  state.demo = false;
  state.selected.clear();
  state.view = 'home';
  scene.effects.present(null, PRACTICE_SELF);
  render();
  $(wasPractice ? 'practice' : 'demo').focus();
}
$('nickname').value = localStorage.getItem('zodiac-name') || '星友';
$('room-code').value = invite?.code ?? '';
function name() { const value = $('nickname').value.trim().slice(0, 12) || '星友'; localStorage.setItem('zodiac-name', value); return value; }
$('create').onclick = () => { state.demo = false; send('create', { name: name(), sign: state.sign, gender: state.gender }); };
$('join').onclick = () => {
  if ($('join').disabled) return;
  state.demo = false;
  joinMessage = '';
  const code = $('room-code').value;
  joining = send('join', { name: name(), code, sign: state.sign, gender: state.gender, inviteId: invite?.id ?? undefined });
  renderJoin();
};
$('room-code').addEventListener('input', () => {
  const code = $('room-code');
  code.value = code.value.replace(/\D/g, '').slice(0, 6);
  if (code.value !== invite?.code) discardInvite();
  joinMessage = '';
  renderJoin();
});
$('invite-cancel').onclick = () => {
  discardInvite();
  joinMessage = '';
  $('room-code').value = '';
  renderJoin();
  $('room-code').focus();
};
$('room-code').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('join').disabled) $('join').click(); });
$('nickname').addEventListener('keydown', e => { if (e.key === 'Enter' && invite && !$('join').disabled) $('join').click(); });
$('demo').onclick = enterDemo;
$('practice').onclick = enterPractice;
$('practice-replay').onclick = enterPractice;
$('practice-next').onclick = () => state.practice?.step === 'complete' ? leavePreview() : continuePractice('next');
$('exit-practice').onclick = leavePreview;
$('exit-demo').onclick = leavePreview;
function inspectCharacters() { state.previousView = state.view; state.view = 'characters'; render(); }
$('inspect').onclick = inspectCharacters;
$('home-character').onclick = inspectCharacters;
$('lobby-character').onclick = inspectCharacters;
for (const button of $('character-gender').querySelectorAll('button')) {
  button.onclick = () => chooseCharacter(state.sign, button.dataset.gender);
}
for (const button of $('character-performance').querySelectorAll('button')) button.onclick = () => {
  if (button.dataset.preview !== 'idle' && !scene.effects.enabled) { toast('先开启右上角的动效，再预览动作。'); return; }
  scene.effects.clear();
  scene.performance.preview(button.dataset.preview);
};
$('back-character').onclick = () => { state.view = state.previousView ?? 'home'; if (!state.room && state.view === 'lobby') state.view = 'home'; render(); };
$('invite-friends').onclick = () => inviteDialog.open(state.room);
$('ready').onclick = () => send('ready', {
  value: !state.room.members.find(p => p.id === state.id)?.ready,
  turnSeconds: state.room.turnSeconds ?? DEFAULT_TURN_SECONDS,
});
$('start').onclick = () => send('start');
$('leave').onclick = () => {
  const m = state.match, self = m?.players.find(p => p.id === state.id);
  if (m && m.phase !== 'finished') {
    const prompt = state.room?.solo ? '退出这场单人对局？'
      : '离开将中断本场，其余朋友返回房间，不判胜负。确定离开吗？';
    if ((state.room?.solo || self?.alive) && !confirm(prompt)) return;
  }
  send('leave');
};
$('play').onclick = () => {
  if (!state.selected.size) return;
  if (state.practice) { continuePractice('play'); return; }
  if (state.demo) {
    const cards = [...state.selected].map(id => demoCards.find(c => c.id === id));
    scene.setGame(null, state.id, true);
    // Keep preview characters after a demo play; the table cards are still independent DOM elements.
    const preview = [{ id: 'preview-gemini', sign: 'gemini', alive: true, seat: 1 }, { id: 'preview-leo', sign: 'leo', alive: true, seat: 2 }, { id: 'preview-scorpio', sign: 'scorpio', alive: true, seat: 3 }];
    scene.setGame({ players: preview, last: { by: 'demo', count: cards.length, cards: null } }, state.id);
    scene.effects.play(null, cards.length, state.id, true);
    toast(`出牌演示：${cards.length}张已扣下。可继续选牌体验。`); state.selected.clear(); updateSelection();
  } else if (send('play', { cards: [...state.selected], skill: skillUI.armed() ?? undefined })) state.selected.clear();
};
$('challenge').onclick = () => state.practice ? continuePractice('challenge') : send('challenge');
$('return-room').onclick = () => {
  if (state.room?.solo) { send('solo-again'); return; }
  returnedMatchId = state.match.id;
  sessionStorage.setItem('zodiac-returned-match', returnedMatchId);
  state.view = 'lobby';
  send('return');
  render();
};
setInterval(updateClock, 200);
roomConnection.start(); render();
