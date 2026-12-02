import { getCharacter } from './characters.js';
import { SOLO_STYLES } from './solo-options.js';
import { savedMatchRecap, saveMatchRecap } from './personal-records.js';
import { downloadRecap } from './recap-download.js';

const endedAtFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium', timeStyle: 'short',
});

function recapText(match, room, rounds, formatTime) {
  const winner = match.players.find(player => player.id === match.winner);
  const mode = room.solo
    ? `单人局 · ${room.soloOptions.opponents} 名电脑 · ${SOLO_STYLES[room.soloOptions.style].label}`
    : '好友局';
  const lines = [
    '十二星座诈唬游戏 · 牌局复盘',
    `${mode} · ${match.players.length} 人 · 普通回合 ${match.turnDuration / 1000} 秒`,
    `${endedAtFormat.format(match.endedAt)} 结束 · 用时 ${formatTime(match.duration)} · ${winner.name}获胜`,
    '',
    '结算',
  ];
  for (const player of match.players) {
    const character = getCharacter(player.sign);
    const skill = player.usedSkill ? getCharacter(player.usedSkill).skill : null;
    const skillStatus = skill
      ? (player.sign === 'pisces' ? `${character.skill} · ${skill}` : `已用 ${skill}`)
      : '技能未用';
    const { cardsPlayed, challenges, caught } = player.stats;
    lines.push(`${player.name} · ${character.name}${player.bot ? ' · 电脑' : ''} · ${skillStatus}`);
    lines.push(`出牌 ${cardsPlayed} 张 · 质疑 ${challenges} 次 · 抓到诈唬 ${caught} 次`);
  }
  for (const [index, round] of rounds.entries()) lines.push('', `第 ${index + 1} 小轮`, ...round);
  return lines.join('\r\n') + '\r\n';
}

export function createMatchRecap({ getState, send, toast, formatTime }) {
  const button = document.getElementById('download-recap');
  const note = document.getElementById('recap-note');
  let pending = null;
  let attemptedId = null;
  let cached = null;
  let saved = false;
  let timer;

  function cancel() {
    pending = null;
    clearTimeout(timer);
  }
  function update() {
    const { match, room, id, connected } = getState();
    if (!connected && pending) { cancel(); attemptedId = null; }
    if (match?.id !== cached?.id) { cached = null; saved = false; }
    const finished = room && match?.phase === 'finished' && match.winner;
    if (finished && !cached) {
      const text = savedMatchRecap(match, id);
      if (text) { cached = { id: match.id, text }; saved = true; }
    }
    if (connected && finished && !cached && !pending && attemptedId !== match.id) request(false);
    button.disabled = !finished || (!connected && !cached) || Boolean(pending?.download);
    button.textContent = pending?.download ? '正在读取…' : '下载复盘';
    note.textContent = saved ? '公开复盘已保存，可从首页「我的战绩」查看或下载。'
      : pending ? '正在保存本场公开复盘…'
      : cached ? '本场复盘可下载；浏览器未能保存，请在离开前下载。'
      : '复盘文本包含本场昵称和公开牌局记录，未保存时可点击下载重试。';
  }
  function fail(message) {
    if (!pending) return;
    const notify = pending.download;
    cancel();
    update();
    if (notify) toast(message);
  }
  function receive({ matchId, rounds }) {
    if (matchId !== pending?.match.id) return;
    const { match, room, id, download } = pending;
    const text = recapText(match, room, rounds, formatTime);
    saved = saveMatchRecap(match, id, text);
    cached = { id: matchId, text };
    cancel();
    if (download) downloadRecap(text);
    update();
  }

  function request(download) {
    const { match, room, id } = getState();
    if (!match || !room || !send('match-recap', { matchId: match.id })) return;
    attemptedId = match.id;
    // Keep the finished public snapshot even if the player returns home before the reply.
    pending = { match, room, id, download };
    timer = setTimeout(() => fail('读取复盘超时，请重试。'), 8_000);
  }

  button.onclick = () => {
    if (cached && cached.id === getState().match?.id) { downloadRecap(cached.text); return; }
    if (pending) pending.download = true;
    else request(true);
    update();
  };
  return { update, receive, fail };
}
