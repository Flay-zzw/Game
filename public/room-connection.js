export const SESSION_REPLACED = 4001;
const HELLO_TIMEOUT = 8000;
const SILENCE_TIMEOUT = 16000;

export function createRoomConnection({ token, onMessage, onDisconnect }) {
  const url = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/room`;
  let active, retry, deadline, attempts = 0;
  let ready = false, replaced = false, suspended = false;

  function canConnect() {
    return !active && !replaced && !suspended && navigator.onLine;
  }

  function reconnect() {
    if (!canConnect()) return;
    const delay = Math.min(1000 * 2 ** attempts, 4000);
    attempts = Math.min(attempts + 1, 2);
    clearTimeout(retry);
    retry = setTimeout(connect, delay);
  }

  function lose(socket, reason) {
    if (socket !== active) return;
    active = null;
    ready = false;
    if (reason === 'replaced') replaced = true;
    if (socket.readyState < WebSocket.CLOSING) socket.close();
    onDisconnect(reason);
    reconnect();
  }

  function connect() {
    clearTimeout(retry);
    if (!canConnect()) return;
    const socket = new WebSocket(url);
    active = socket;
    deadline = Date.now() + HELLO_TIMEOUT;
    let greeted = false;
    socket.addEventListener('open', () => {
      if (socket === active) socket.send(JSON.stringify({ type: 'hello', token: token() }));
    });
    socket.addEventListener('message', event => {
      if (socket !== active) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message?.type === 'hello') greeted = true;
      if (greeted && message?.type === 'state' && !ready) {
        ready = true;
        attempts = 0;
      }
      if (ready) deadline = Date.now() + SILENCE_TIMEOUT;
      if (message?.type && message.type !== 'heartbeat') onMessage(message);
    });
    socket.addEventListener('close', event => lose(socket, event.code === SESSION_REPLACED ? 'replaced' : 'closed'));
  }

  function wake() {
    if (!navigator.onLine || replaced || suspended) return;
    if (active) deadline = Date.now() + (ready ? SILENCE_TIMEOUT : HELLO_TIMEOUT);
    else connect();
  }

  window.addEventListener('online', wake);
  window.addEventListener('offline', () => {
    clearTimeout(retry);
    if (active) lose(active, 'offline');
    else if (!replaced && !suspended) onDisconnect('offline');
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  window.addEventListener('pagehide', () => {
    suspended = true;
    clearTimeout(retry);
    if (active) lose(active, 'closed');
  });
  window.addEventListener('pageshow', () => {
    if (!suspended) return;
    suspended = false;
    wake();
  });
  setInterval(() => {
    if (active && Date.now() >= deadline && !document.hidden) lose(active, 'silent');
  }, 1000);

  return {
    start() {
      if (navigator.onLine) connect();
      else onDisconnect('offline');
    },
    send(message) {
      if (!ready || active?.readyState !== WebSocket.OPEN) return false;
      active.send(JSON.stringify(message));
      return true;
    },
  };
}
