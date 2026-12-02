import { getCharacter } from './characters.js';
import { downloadRecap } from './recap-download.js';

const prefix = 'zodiac-result:';
const limit = 20;
const recordKey = (match, selfId) => {
  const self = match?.players.find(player => player.id === selfId && !player.bot);
  return self ? `${prefix}${match.id}:${self.seat}` : null;
};
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function readRecords() {
  try {
    const records = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      let record;
      try { record = JSON.parse(localStorage.getItem(key)); } catch { continue; }
      if (!record || typeof record.name !== 'string' || !['solo', 'friends'].includes(record.mode) ||
          typeof record.won !== 'boolean' || !Number.isFinite(record.endedAt) || Math.abs(record.endedAt) > 8.64e15) continue;
      records.push({ key, record });
    }
    return records.sort((a, b) => b.record.endedAt - a.record.endedAt || a.key.localeCompare(b.key));
  } catch {
    return null;
  }
}

export function recordFinishedMatch(match, room, selfId) {
  if (!room || match?.phase !== 'finished' || !match.winner || !Number.isFinite(match.endedAt)) return;
  const self = match.players.find(player => player.id === selfId && !player.bot);
  if (!self) return;
  // A shared browser may have more than one tab in the same match.
  const key = `${prefix}${match.id}:${self.seat}`;
  try {
    if (localStorage.getItem(key) !== null) return;
    localStorage.setItem(key, JSON.stringify({
      name: self.name,
      sign: self.sign,
      mode: room.solo ? 'solo' : 'friends',
      won: self.id === match.winner,
      endedAt: match.endedAt,
      stats: self.stats,
    }));
    for (const item of readRecords()?.slice(limit) ?? []) localStorage.removeItem(item.key);
  } catch { /* A blocked browser store must not interfere with the game. */ }
}

export function savedMatchRecap(match, selfId) {
  try {
    const record = JSON.parse(localStorage.getItem(recordKey(match, selfId)));
    return typeof record?.recap === 'string' && record.recap.length ? record.recap : null;
  } catch { return null; }
}

export function saveMatchRecap(match, selfId, text) {
  try {
    const key = recordKey(match, selfId);
    const record = JSON.parse(localStorage.getItem(key));
    // A delayed reply must not recreate a record removed by the retention limit.
    if (!record || !key) return false;
    localStorage.setItem(key, JSON.stringify({ ...record, recap: text }));
    return true;
  } catch { return false; }
}

export function createPersonalRecords({ el }) {
  const dialog = document.getElementById('personal-records');
  const mode = document.getElementById('records-mode');
  const summary = document.getElementById('records-summary');
  const feed = document.getElementById('records-feed');
  const empty = document.getElementById('records-empty');
  const list = document.getElementById('records-list');
  const preview = document.getElementById('record-recap');
  const text = document.getElementById('record-recap-text');
  const back = document.getElementById('record-recap-back');
  const download = document.getElementById('record-recap-download');
  let opener;

  function showList() {
    list.hidden = false;
    preview.hidden = true;
    text.textContent = '';
    download.onclick = null;
    if (dialog.open) opener?.focus();
  }

  function render() {
    const saved = readRecords();
    const records = (saved ?? []).slice(0, limit).map(item => item.record)
      .filter(record => mode.value === 'all' || mode.value === record.mode);
    const wins = records.filter(record => record.won).length;
    summary.textContent = `${records.length} 场 · ${wins} 胜 · ${records.length - wins} 负`;
    empty.hidden = records.length > 0;
    empty.textContent = !saved ? '当前无法读取浏览器战绩。' : mode.value === 'all'
      ? '打完一场单人局或好友局后，战绩会出现在这里。' : '这个模式还没有已完成的战绩。';
    feed.replaceChildren(...records.map(record => {
      const row = el('li', undefined, 'personal-record');
      const outcome = el('b', record.won ? '胜利' : '落败', record.won ? 'record-win' : 'record-loss');
      const detail = el('div', undefined, 'record-detail');
      detail.append(el('b', `${record.name} · ${getCharacter(record.sign).name}`),
        el('small', `${record.mode === 'solo' ? '单人局' : '好友局'} · ${dateFormat.format(record.endedAt)}`));
      const stats = record.stats;
      if (stats && [stats.cardsPlayed, stats.caught, stats.challenges].every(Number.isInteger)) {
        detail.append(el('small', `出牌 ${stats.cardsPlayed} 张 · 抓到诈唬 ${stats.caught} 次 / 质疑 ${stats.challenges} 次`));
      }
      if (typeof record.recap === 'string' && record.recap.length) {
        const view = el('button', '查看复盘', 'quiet record-recap-button');
        view.onclick = () => {
          opener = view;
          text.textContent = record.recap;
          text.scrollTop = 0;
          download.onclick = () => downloadRecap(record.recap);
          list.hidden = true;
          preview.hidden = false;
          back.focus();
        };
        detail.append(view);
      } else detail.append(el('small', '此场未保存复盘'));
      row.append(outcome, detail);
      return row;
    }));
  }

  document.getElementById('open-records').onclick = () => {
    opener = null;
    showList();
    render();
    dialog.showModal();
  };
  back.onclick = showList;
  dialog.addEventListener('close', showList);
  mode.onchange = render;
  window.addEventListener('storage', event => {
    if (dialog.open && (event.key === null || event.key.startsWith(prefix))) render();
  });
}
