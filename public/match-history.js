const labels = {
  deal: '开轮', play: '出牌', challenge: '质疑', skill: '技能', result: '判罚', win: '结算',
};

export function createMatchHistory({ getState, send, el }) {
  const panel = document.getElementById('match-history');
  const selector = document.getElementById('history-round');
  const feed = document.getElementById('history-feed');
  const status = document.getElementById('history-status');
  const rounds = new Map(), requested = new Set();
  let matchId = null, availableRounds = 0, rendered;

  function setStatus(text) {
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
  }

  function render() {
    const { match, room, id, connected } = getState();
    const visible = Boolean(room && match?.players.some(player => player.id === id));
    const nextId = visible ? match.id : null;
    if (nextId !== matchId) {
      matchId = nextId;
      rounds.clear();
      requested.clear();
      selector.replaceChildren(new Option('最新小轮', 'latest'));
      availableRounds = 0;
      rendered = null;
      feed.replaceChildren();
      panel.open = false;
    }
    panel.hidden = !visible;
    if (!connected) requested.clear();
    if (!visible || !panel.open) return;

    for (let round = availableRounds + 1; round <= match.round; round++) {
      selector.options.add(new Option(`第 ${round} 小轮`, String(round)));
    }
    availableRounds = match.round;
    const round = selector.value === 'latest' ? match.round : Number(selector.value);
    const row = rounds.get(round);
    const key = `${round}:${row?.version ?? ''}`;
    if (key !== rendered) {
      rendered = key;
      const wasLatest = feed.scrollTop < 12;
      const oldScroll = feed.scrollTop;
      const oldHeight = feed.scrollHeight;
      feed.replaceChildren(...(row ? [...row.events].reverse().map(event => {
        const item = el('li', undefined, 'history-event');
        const badge = el('span', labels[event.type] ?? '记录', 'history-type');
        badge.dataset.kind = event.type;
        item.append(badge, el('span', event.text, 'history-text'));
        return item;
      }) : []));
      if (wasLatest || feed.dataset.round !== String(round)) feed.scrollTop = 0;
      else feed.scrollTop = oldScroll + feed.scrollHeight - oldHeight;
      feed.dataset.round = round;
    }
    // Earlier rounds are complete, so they only need to be retrieved once.
    const fresh = row && (row.complete || (round === match.round && row.version === match.historyVersion));
    setStatus(connected ? (row ? '' : '正在读取这轮记录…') : '连接恢复后会更新记录。');
    if (connected && !fresh && !requested.has(round) && send('match-history', { matchId, round })) requested.add(round);
  }

  function receive(data) {
    if (data.matchId !== matchId) return;
    requested.delete(data.round);
    const previous = rounds.get(data.round);
    if (!previous || data.version >= previous.version) rounds.set(data.round, data);
    render();
  }

  selector.onchange = render;
  panel.addEventListener('toggle', render);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.open) {
      panel.open = false;
      panel.querySelector('summary').focus();
    }
  });
  return { panel, render, receive };
}
