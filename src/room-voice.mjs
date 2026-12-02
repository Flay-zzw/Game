import { randomUUID } from 'node:crypto';

const voiceTypes = new Set(['voice-join', 'voice-leave', 'voice-signal']);
export const isVoiceCommand = type => voiceTypes.has(type);

function broadcast(room) {
  const members = room.members.filter(member => member.connected && member.voice);
  const peers = members.map(({ id, voice }) => ({ id, epoch: voice }));
  for (const member of members) member.send({ type: 'voice-roster', code: room.code, peers });
}

export function removeVoice(room, member) {
  if (!member.voice) return;
  member.voice = null;
  if (room) broadcast(room);
}

export function roomVoice(room, member, message) {
  if (!room || room.code !== message.code || !member.connected || !room.members.includes(member)) return;
  if (message.type === 'voice-join') {
    member.voice ??= randomUUID();
    broadcast(room);
    return;
  }
  if (message.type === 'voice-leave') {
    removeVoice(room, member);
    return;
  }
  if (!member.voice || member.voice !== message.epoch) return;
  const peer = room.members.find(item => item.id === message.to && item !== member);
  if (!peer?.connected || !peer.voice || peer.voice !== message.toEpoch) return;
  const { description, candidate } = message;
  let signal;
  if (description && ['offer', 'answer'].includes(description.type) &&
      typeof description.sdp === 'string' && description.sdp.length <= 12000) {
    const media = description.sdp.match(/^m=.*$/gm);
    if (media?.length !== 1 || !media[0].startsWith('m=audio ')) return;
    signal = { description: { type: description.type, sdp: description.sdp } };
  } else if (candidate && typeof candidate.candidate === 'string' && candidate.candidate.length <= 2048 &&
      (candidate.sdpMid == null || (typeof candidate.sdpMid === 'string' && candidate.sdpMid.length <= 32)) &&
      (candidate.sdpMLineIndex == null || candidate.sdpMLineIndex === 0)) {
    signal = { candidate: {
      candidate: candidate.candidate,
      sdpMid: candidate.sdpMid ?? null,
      sdpMLineIndex: candidate.sdpMLineIndex ?? null,
    } };
  }
  if (signal) peer.send({
    type: 'voice-signal', code: room.code, from: member.id, epoch: member.voice, toEpoch: peer.voice, ...signal,
  });
}
