import { CHAT_PHRASES, CHAT_COOLDOWN, CHAT_LIMIT } from './quick-chat.js';

export function createChatUI({ getState, send, scene, el }) {
  const root = document.getElementById('room-chat'), feed = document.getElementById('chat-feed');
  const badge = document.getElementById('chat-unread'), status = document.getElementById('chat-status');
  let roomCode = null, lastKey = '', unread = 0, coolingUntil = 0, timer;
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && root.open) { root.open = false; root.querySelector('summary').focus(); }
  });
  const buttons = CHAT_PHRASES.map(phrase => {
    const button = el('button', phrase.text, 'chat-phrase'); button.type = 'button'; button.dataset.phrase = phrase.id;
    button.onclick = () => {
      if (!send('chat', { phrase: phrase.id })) return;
      coolingUntil = performance.now() + CHAT_COOLDOWN; render();
      clearTimeout(timer); timer = setTimeout(render, CHAT_COOLDOWN + 20);
    };
    document.getElementById('chat-phrases').append(button); return button;
  });
  root.addEventListener('toggle', () => {
    if (root.open) { unread = 0; badge.hidden = true; feed.scrollTop = feed.scrollHeight; }
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { root.open = false; root.querySelector('summary').focus(); }
  });
  function render() {
    const state = getState(), code = state.room?.code ?? null;
    if (roomCode !== code) {
      roomCode = code; lastKey = ''; unread = 0; root.open = false;
      coolingUntil = 0; clearTimeout(timer); scene.clearSpeech();
    }
    root.hidden = !code || state.demo || Boolean(state.room?.solo);
    badge.hidden = !unread; badge.textContent = String(unread);
    const history = state.room?.chat ?? [], key = history.map(message => message.id).join('|');
    if (key !== lastKey || !feed.children.length) {
      lastKey = key; feed.replaceChildren();
      if (!history.length) feed.append(el('p', '和同桌朋友打个招呼吧。', 'chat-empty'));
      for (const message of history) {
        const row = el('div', undefined, 'chat-message'); row.dataset.message = message.id;
        row.append(el('b', message.name + (message.by === state.id ? '（我）' : '')), el('span', message.text));
        feed.append(row);
      }
      feed.scrollTop = feed.scrollHeight;
    }
    const cooling = performance.now() < coolingUntil;
    for (const button of buttons) button.disabled = !state.connected || cooling || !code;
    status.textContent = !state.connected ? '正在重连，稍后可发言。' : cooling ? '稍等两秒，再说一句。' : '全桌可见 · 淘汰后也能聊天';
  }
  function receive(message) {
    const state = getState(); if (!state.room || state.room.chat?.some(item => item.id === message.id)) return;
    state.room.chat = [...(state.room.chat ?? []), message].slice(-CHAT_LIMIT);
    if (!root.open && message.by !== state.id) unread = Math.min(CHAT_LIMIT, unread + 1);
    render();
    if (state.view === 'table' && !state.demo) scene.say(message.by, message.text, state.id);
  }
  return { render, receive };
}
