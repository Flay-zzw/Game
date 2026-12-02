import { getCharacter } from './characters.js';

const rankLabel = rank => rank === 'J' ? 'Joker' : rank;
const titleOf = kind => getCharacter(kind).skill;

export function createSkillUI({ getState, send, el, toast, refreshHand }) {
  const panel = document.getElementById('skill-panel');
  const button = document.getElementById('skill');
  const notesButton = document.getElementById('skill-notes');
  const helpButton = document.getElementById('skill-help');
  const eventLabel = document.getElementById('skill-event');
  let surface = null;
  let armed = null;
  let seenWindow;
  let seenNotes;
  let lastPanelKey;

  function action(label, run, className = 'quiet') {
    const control = el('button', label, className);
    control.onclick = run;
    return control;
  }

  function setSurface(next) {
    surface = next;
    render();
  }

  function close() {
    const wasHelp = surface === 'help';
    setSurface(null);
    if (wasHelp) helpButton.focus();
  }
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && surface === 'help') { event.preventDefault(); close(); }
  });

  function select(label, options) {
    const field = el('label', label);
    const input = el('select');
    for (const [value, name] of options) {
      const item = el('option', name);
      item.value = value;
      input.append(item);
    }
    field.append(input);
    panel.append(field);
    return input;
  }

  function addHeading(title, text) {
    panel.append(el('h2', title));
    if (text) panel.append(el('p', text));
  }

  function submit(offer, data = {}) {
    if (offer.withPlay) {
      armed = { kind: offer.kind, ...data };
      close();
      refreshHand();
      toast(`已准备「${titleOf(offer.kind)}」，随出牌发动。`);
    } else if (send('skill', { kind: offer.kind, ...data })) close();
  }

  function renderOffer(match, offer) {
    const character = getCharacter(offer.kind);
    addHeading(character.skill, character.description);
    const targetOptions = (offer.targets ?? []).map(id => {
      const p = match.players.find(p => p.id === id);
      return [id, `${p.name} · 座位 ${p.seat + 1}`];
    });
    if (offer.latest) targetOptions.unshift(['latest', '查看上一手中的一张牌']);
    const target = targetOptions.length ? select('目标', targetOptions) : null;
    const hand = offer.old ? select('交出一张手牌', match.ownHand.map((card, i) => [card.id, `${rankLabel(card.rank)} · 第${i + 1}张`])) : null;
    const old = offer.old ? select('取回一张旧牌', offer.old.map((card, i) => [card.id, `${rankLabel(card.rank)} · 第${i + 1}张`])) : null;
    const apply = () => {
      const data = {};
      if (target?.value === 'latest') data.area = 'latest';
      else if (target) data.target = target.value;
      if (old) { data.old = old.value; data.card = hand.value; }
      submit(offer, data);
    };
    panel.append(action(offer.withPlay ? '准备随出牌发动' : '确认发动', apply, 'primary'), action('取消', close));
  }

  function renderChoice(match, choice, connected) {
    if (choice.kind === 'virgo') {
      addHeading('精选底牌', `仅你可见 · 旧牌是 ${rankLabel(choice.rank)}。选择一张手牌交换，或放弃。`);
    } else {
      addHeading('等价交易', '双方各选一张手牌。未选牌的一方将在倒计时结束时随机交出一张。');
    }
    const card = select('你的手牌', match.ownHand.map((item, i) => [item.id, `${rankLabel(item.rank)} · 第${i + 1}张`]));
    const exchange = action('确认选牌', () => send('skill-choice', { card: card.value }), 'primary');
    exchange.disabled = !connected;
    panel.append(exchange);
    if (choice.kind === 'virgo') {
      const skip = action('放弃交换', () => send('skill-choice', { card: null }));
      skip.disabled = !connected;
      panel.append(skip);
    }
  }

  function render() {
    const { match, id, connected, demo, view } = getState();
    const self = match?.players.find(player => player.id === id);
    const playing = view === 'table' && !demo && Boolean(match);
    const window = playing ? match.windowId : null;
    if (window !== seenWindow) { seenWindow = window; surface = null; armed = null; }
    const notes = playing ? match.skillNotes : [];
    const notesKey = `${playing ? match.id : ''}:${notes.length}`;
    if (notesKey !== seenNotes) {
      seenNotes = notesKey;
      if (notes.length && !match.skillChoice?.canChoose) surface = 'notes';
    }
    const offers = playing && connected && !match.paused ? match.skillOffers : [];
    const event = playing ? match.skillEvents.at(-1) : null;
    const eventText = event?.text ?? '';
    if (eventLabel.textContent !== eventText) eventLabel.textContent = eventText;
    eventLabel.hidden = !event;
    notesButton.hidden = !notes.length;
    notesButton.onclick = () => setSurface(surface === 'notes' ? null : 'notes');
    helpButton.hidden = !playing;
    helpButton.disabled = Boolean(playing && match.skillChoice?.canChoose && !match.paused);
    helpButton.setAttribute('aria-expanded', String(surface === 'help'));
    helpButton.onclick = () => setSurface(surface === 'help' ? null : 'help');
    const submitted = playing && match.skillSubmitted;
    button.disabled = !offers.length && !armed;
    let buttonText = '技能';
    if (submitted) buttonText = '已提交';
    else if (armed) buttonText = '取消技能';
    else if (offers.length && match.phase === 'interrupt') buttonText = '抢先质疑';
    else if (offers.length && match.phase === 'defense') buttonText = '立即防御';
    else if (self?.usedSkill && playing) buttonText = '技能已用';
    button.textContent = buttonText;
    button.title = self ? `${getCharacter(self.sign).skill} · ${match.skillHint ?? ''}` : '联机对局中可用';
    button.onclick = () => {
      if (armed) { armed = null; refreshHand(); render(); return; }
      if (offers.length === 1 && ['interrupt', 'defense'].includes(match.phase)) submit(offers[0]);
      else setSurface(surface && surface !== 'notes' ? null : 'offers');
    };

    const choice = playing && match.skillChoice?.canChoose && !match.paused ? match.skillChoice : null;
    const offer = offers.find(item => item.kind === surface);
    const visible = Boolean(choice || (playing && ['notes', 'help'].includes(surface)) || offer || (surface === 'offers' && offers.length));
    const panelKey = JSON.stringify([visible, surface, window, choice, notesKey, offers, connected, match?.skillHint, armed]);
    panel.hidden = !visible;
    panel.toggleAttribute('data-help', surface === 'help' && !choice);
    if (!visible || panelKey === lastPanelKey) { lastPanelKey = panelKey; return; }
    lastPanelKey = panelKey;
    panel.replaceChildren();
    if (choice) renderChoice(match, choice, connected);
    else if (surface === 'help') {
      const character = getCharacter(self.sign);
      addHeading(`${character.name} · ${character.skill}`);
      const status = el('p', !connected ? '连接已断开，正在重连；恢复连接后才能发动技能。'
        : armed ? `已准备「${titleOf(armed.kind)}」，选好手牌后出牌即可发动；也可以点击「取消技能」。`
        : match.skillHint, 'skill-status');
      status.setAttribute('role', 'status');
      panel.append(status, el('p', character.description), el('p', '每人每场一次；查看说明不暂停倒计时。'));
      panel.append(action('收起说明', close));
    } else if (surface === 'notes') {
      addHeading('我的情报', '只有你能看到。牌面以查看或交换当时为准。');
      for (const note of [...notes].reverse()) panel.append(el('p', `第${note.round}轮 · ${note.text}：${note.ranks.map(rankLabel).join(' → ')}`, 'skill-note'));
      panel.append(action('收起', close));
    } else if (offer) renderOffer(match, offer);
    else if (offers.length === 1) renderOffer(match, offers[0]);
    else {
      addHeading('镜花水月', '选择此时可以模仿的技能。');
      for (const item of offers) panel.append(action(titleOf(item.kind), () => setSurface(item.kind)));
      panel.append(action('取消', close));
    }
  }

  return { render, armed: () => armed };
}
