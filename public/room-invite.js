export const isRoomCode = value => typeof value === 'string' && /^\d{6}$/.test(value);
const isInviteId = value => typeof value === 'string' &&
  /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);

export function readRoomInvite(url) {
  const params = url.searchParams;
  if (!params.has('room') && !params.has('invite')) return null;
  const code = params.get('room');
  const id = params.get('invite');
  const valid = isRoomCode(code) && (id === null || isInviteId(id)) &&
    params.getAll('room').length === 1 && params.getAll('invite').length <= 1;
  return valid ? { code, id } : { invalid: true };
}

export function clearRoomInvite() {
  const url = new URL(location.href);
  if (!url.searchParams.has('room') && !url.searchParams.has('invite')) return;
  url.searchParams.delete('room');
  url.searchParams.delete('invite');
  history.replaceState(history.state, '', url);
}

export function createInviteDialog() {
  const dialog = document.getElementById('room-invite');
  const code = document.getElementById('invite-code');
  const link = document.getElementById('invite-link');
  const status = document.getElementById('invite-status');
  const note = document.getElementById('invite-note');
  let activeRoom, opening = 0;

  async function copy(field, label) {
    const attempt = opening;
    let copied = false;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(field.value);
        copied = true;
      }
    } catch { /* Offer selection when clipboard access is unavailable. */ }
    if (opening !== attempt || !dialog.open) return;
    if (!copied) {
      field.focus();
      field.select();
    }
    status.textContent = copied ? label + '已复制。' : '可以长按，或使用复制快捷键复制' + label + '。';
  }

  document.getElementById('copy-code').onclick = () => copy(code, '房间码');
  document.getElementById('copy-invite').onclick = () => copy(link, '邀请链接');
  for (const field of [code, link]) field.onclick = () => field.select();

  function open(room) {
    if (!room || room.solo || dialog.open) return;
    opening++;
    const url = new URL('/', location.origin);
    url.searchParams.set('room', room.code);
    if (room.inviteId) url.searchParams.set('invite', room.inviteId);
    code.value = room.code;
    link.value = url.href;
    const local = /^(?:localhost|.*\.localhost|127\..*|\[::1\])$/i.test(url.hostname);
    note.textContent = local ? '这个地址只能在本机打开。跨设备试玩时，从朋友也能访问的游戏地址创建邀请。'
      : '朋友需要能打开这个游戏地址。你也可以把房间码发给对方。';
    status.textContent = '';
    activeRoom = room.code;
    dialog.showModal();
  }

  function update(room, view) {
    if (!dialog.open || (room?.code === activeRoom && view === 'lobby')) return;
    dialog.close();
  }

  return { open, update };
}
