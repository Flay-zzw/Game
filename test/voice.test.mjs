import test from 'node:test';
import assert from 'node:assert/strict';
import { GameService } from '../src/game.mjs';

test('语音信令只发给同房已加入语音的指定成员，离开和重连令旧信令失效', () => {
  const game = new GameService();
  const makePeer = () => {
    const inbox = [];
    return { inbox, session: game.connect(null, message => inbox.push(message)) };
  };
  const [host, guest, outsider] = Array.from({ length: 3 }, makePeer);
  const cmd = (peer, type, extra = {}) => game.command(peer.session, { type, ...extra });
  cmd(host, 'create'); const code = host.session.roomCode;
  cmd(guest, 'join', { code });
  cmd(outsider, 'create');
  const room = game.rooms.get(code), revision = room.revision;
  cmd(host, 'voice-join', { code });
  cmd(guest, 'voice-join', { code });
  cmd(outsider, 'voice-join', { code: outsider.session.roomCode });
  const { voice: epoch } = host.session;
  const { voice: toEpoch } = guest.session;
  const description = { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' };
  const relay = (target, extra) => cmd(host, 'voice-signal', { code, epoch, to: target.id, toEpoch, description, ...extra });
  relay(outsider.session, { toEpoch: outsider.session.voice });
  relay(guest.session, { description: { type: 'offer', sdp: 'm=video 9 UDP/TLS/RTP/SAVPF 111\r\n' } });
  assert.ok([guest, outsider].every(peer => !peer.inbox.some(message => message.type === 'voice-signal')));
  relay(guest.session, { from: outsider.session.id });
  assert.deepEqual(guest.inbox.at(-1), {
    type: 'voice-signal', code, from: host.session.id, epoch, toEpoch, description,
  });
  cmd(guest, 'voice-leave', { code });
  cmd(guest, 'voice-join', { code });
  const count = guest.inbox.length;
  relay(guest.session);
  assert.equal(guest.inbox.length, count);
  assert.equal(room.revision, revision);
  game.connect(host.session.token, message => host.inbox.push(message));
  assert.equal(host.session.voice, null);
  assert.deepEqual(guest.inbox.findLast(message => message.type === 'voice-roster').peers.map(peer => peer.id), [guest.session.id]);
});
