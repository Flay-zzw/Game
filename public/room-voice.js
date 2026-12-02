class VoicePeer {
  constructor(member, initiator, relay, changed, context, localTrack) {
    this.member = member;
    this.pc = new RTCPeerConnection();
    this.pendingCandidates = [];
    this.operations = Promise.resolve();
    this.localTrack = localTrack;
    this.relay = relay;
    this.changed = changed;
    this.context = context;
    this.pc.onconnectionstatechange = changed;
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) relay({ candidate: candidate.toJSON() });
    };
    this.pc.ontrack = ({ track }) => {
      if (this.closed) return;
      this.releaseAudio();
      const stream = new MediaStream([track]);
      // Chromium needs a playing media element to feed remote tracks to Web Audio.
      this.audio = new Audio();
      this.audio.muted = true;
      this.audio.srcObject = stream;
      this.play();
      this.source = context.createMediaStreamSource(stream);
      this.level = context.createAnalyser();
      this.samples = new Float32Array(this.level.fftSize);
      this.gain = context.createGain();
      this.source.connect(this.level);
      this.level.connect(this.gain);
      this.gain.connect(context.destination);
      changed();
    };
    if (initiator) {
      this.transceiver = this.pc.addTransceiver('audio', { direction: 'sendrecv' });
      this.enqueue(async () => {
        await this.updateTrack();
        await this.describe();
      });
    }
  }

  enqueue(run) {
    this.operations = this.operations.then(async () => {
      if (!this.closed) await run();
    }).catch(() => {
      if (!this.closed) { this.failed = true; this.changed(); }
    });
  }

  async describe() {
    await this.pc.setLocalDescription();
    if (!this.closed) this.relay({ description: this.pc.localDescription.toJSON() });
  }

  receive({ description, candidate }) {
    this.enqueue(async () => {
      if (!description) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(candidate);
        else if (this.pendingCandidates.length < 64) this.pendingCandidates.push(candidate);
        return;
      }
      await this.pc.setRemoteDescription(description);
      for (const item of this.pendingCandidates.splice(0)) await this.pc.addIceCandidate(item);
      if (description.type === 'offer') {
        this.transceiver = this.pc.getTransceivers().find(item => item.receiver.track.kind === 'audio');
        this.transceiver.direction = 'sendrecv';
        await this.updateTrack();
        await this.describe();
      }
    });
  }

  async updateTrack() {
    await this.transceiver?.sender.replaceTrack(this.localTrack());
  }

  output(value) {
    if (this.gain) this.gain.gain.value = value;
  }

  play() {
    this.audio?.play().then(() => {
      this.playBlocked = false;
      this.changed();
    }).catch(error => {
      if (this.closed || error.name === 'AbortError') return;
      this.playBlocked = true;
      this.changed();
    });
  }

  releaseAudio() {
    if (this.audio) {
      this.audio.pause();
      this.audio.srcObject = null;
      this.audio = null;
    }
    this.source?.disconnect();
    this.level?.disconnect();
    this.gain?.disconnect();
  }

  close() {
    this.closed = true;
    this.releaseAudio();
    this.pc.close();
  }
}

function hasVoice(level, samples) {
  if (!level) return false;
  level.getFloatTimeDomainData(samples);
  const energy = samples.reduce((sum, sample) => sum + sample * sample, 0);
  return energy / samples.length > 0.00022;
}

export function createRoomVoice({ getState, send, onSpeakers }) {
  const panel = document.getElementById('room-voice');
  const join = document.getElementById('voice-join');
  const mic = document.getElementById('voice-mic');
  const retry = document.getElementById('voice-retry');
  const volume = document.getElementById('voice-volume');
  const status = document.getElementById('voice-status');
  const indicator = document.getElementById('voice-indicator');
  const roster = document.getElementById('voice-roster');
  const peers = new Map(), muted = new Set(), memberRows = new Map();
  const supported = Boolean(window.AudioContext && window.RTCPeerConnection && window.isSecureContext);
  let code, epoch, context, localTrack, localSource, localLevel, localSamples;
  let micRequest = 0, requesting = false, requested = false, problem = '', meterTimer, joinTimer;
  const lastHeard = new Map();
  let audible = new Set();
  volume.value = localStorage.getItem('zodiac-voice-volume') ?? '80';
  volume.oninput = () => {
    localStorage.setItem('zodiac-voice-volume', volume.value);
    updateOutputs();
  };

  function updateOutputs() {
    for (const [id, peer] of peers) peer.output(muted.has(id) ? 0 : Number(volume.value) / 100);
  }

  function paintSpeakers() {
    onSpeakers?.(audible);
    for (const seat of document.querySelectorAll('[data-voice-player]')) {
      const label = seat.querySelector('.voice-speaker');
      if (label) label.hidden = !audible.has(seat.dataset.voicePlayer);
    }
    for (const [id, row] of memberRows) row.speaking.hidden = !audible.has(id);
  }

  function meter() {
    const now = performance.now();
    const next = new Set();
    const self = getState().id;
    const mark = (id, level, samples) => {
      if (hasVoice(level, samples)) lastHeard.set(id, now);
      if (now - (lastHeard.get(id) ?? -Infinity) < 450) next.add(id);
    };
    if (localTrack) mark(self, localLevel, localSamples);
    for (const [id, peer] of peers) {
      if (!muted.has(id) && peer.pc.connectionState === 'connected') mark(id, peer.level, peer.samples);
    }
    audible = next;
    paintSpeakers();
  }

  function render() {
    const state = getState();
    panel.hidden = !state.room || state.room.solo;
    join.disabled = !supported || !state.connected;
    join.textContent = requested ? '退出语音' : '加入语音';
    mic.hidden = !epoch;
    mic.disabled = requesting || !navigator.mediaDevices?.getUserMedia;
    mic.textContent = requesting ? '请求麦克风权限…' : localTrack ? '关闭麦克风' : '开启麦克风';
    mic.setAttribute('aria-pressed', String(Boolean(localTrack)));
    indicator.textContent = localTrack ? ' · 麦克风开' : epoch ? ' · 已加入' : '';
    const connections = [...peers.values()];
    const failed = connections.some(peer => peer.failed || ['failed', 'disconnected'].includes(peer.pc.connectionState));
    const blocked = connections.some(peer => peer.playBlocked);
    retry.hidden = !epoch || (!failed && !blocked);
    retry.textContent = failed ? '重新连接' : '恢复收听';
    let copy = '加入后可以听朋友说话。麦克风默认关闭。';
    if (!supported) copy = '此页面无法使用语音。请通过 HTTPS 或本机地址打开，也可用快捷文字。';
    else if (requested && !epoch) copy = '正在加入语音…';
    else if (failed) copy = '部分语音连接中断，可以重新连接。';
    else if (blocked) copy = '浏览器暂停了声音播放，点击恢复收听。';
    else if (epoch && !connections.length) copy = '已加入语音，等待朋友加入。';
    else if (connections.some(peer => peer.pc.connectionState !== 'connected')) copy = '正在连接朋友的语音…';
    else if (epoch) copy = localTrack ? '麦克风已开启。' : '正在收听，麦克风已关闭。';
    const message = problem || copy;
    if (status.textContent !== message) status.textContent = message;
    paintSpeakers();
  }

  function updateRoster() {
    for (const [id, row] of memberRows) {
      if (peers.has(id)) continue;
      row.element.remove();
      memberRows.delete(id);
    }
    for (const [id, peer] of peers) {
      if (memberRows.has(id)) continue;
      const element = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'voice-member-name';
      name.textContent = getState().room?.members.find(item => item.id === id)?.name ?? '朋友';
      const speaking = document.createElement('small');
      speaking.className = 'voice-speaker';
      speaking.textContent = '正在说话';
      const button = document.createElement('button');
      button.className = 'quiet';
      const label = () => {
        button.textContent = muted.has(id) ? '取消静音' : '静音';
        button.setAttribute('aria-pressed', String(muted.has(id)));
        button.setAttribute('aria-label', button.textContent + ' ' + name.textContent);
      };
      button.onclick = () => {
        if (muted.has(id)) muted.delete(id); else muted.add(id);
        lastHeard.delete(id);
        updateOutputs();
        label();
        meter();
      };
      label();
      element.append(name, speaking, button);
      memberRows.set(id, { element, speaking });
      roster.append(element);
    }
    render();
  }

  function stopMic() {
    micRequest++;
    requesting = false;
    localTrack?.stop();
    localTrack = null;
    lastHeard.delete(getState().id);
    localSource?.disconnect();
    localSource = localLevel = localSamples = null;
    for (const peer of peers.values()) peer.enqueue(() => peer.updateTrack());
  }

  function disconnect(notify = false) {
    if (notify && requested) send('voice-leave', { code });
    requested = false;
    epoch = null;
    clearInterval(meterTimer);
    clearTimeout(joinTimer);
    for (const peer of peers.values()) peer.close();
    peers.clear();
    stopMic();
    context?.close().catch(() => {});
    context = null;
    audible.clear();
    lastHeard.clear();
    updateRoster();
  }

  function enter() {
    if (!supported || !getState().connected || !code) return;
    problem = '';
    try {
      context = new AudioContext();
      const audio = context;
      audio.resume().catch(() => {
        if (context !== audio) return;
        disconnect(true);
        problem = '无法播放语音，请重新加入。';
        render();
      });
    } catch {
      problem = '无法启动浏览器语音。';
      render();
      return;
    }
    requested = send('voice-join', { code });
    if (requested) {
      meterTimer = setInterval(meter, 120);
      joinTimer = setTimeout(() => {
        disconnect(true);
        problem = '加入语音超时，可以重新加入。';
        render();
      }, 5000);
    } else disconnect();
    render();
  }

  join.onclick = () => {
    problem = '';
    if (requested) disconnect(true); else enter();
  };
  retry.onclick = () => {
    if ([...peers.values()].some(peer => peer.failed || ['failed', 'disconnected'].includes(peer.pc.connectionState))) {
      disconnect(true);
      enter();
      return;
    }
    for (const peer of peers.values()) peer.play();
  };
  mic.onclick = async () => {
    problem = '';
    if (localTrack) { stopMic(); render(); return; }
    const request = ++micRequest;
    requesting = true;
    render();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (request !== micRequest || !epoch) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      [localTrack] = stream.getAudioTracks();
      localTrack.addEventListener('ended', () => {
        if (request !== micRequest) return;
        stopMic();
        problem = '麦克风已断开，可以重新开启。';
        render();
      });
      localSource = context.createMediaStreamSource(stream);
      localLevel = context.createAnalyser();
      localSamples = new Float32Array(localLevel.fftSize);
      localSource.connect(localLevel);
      for (const peer of peers.values()) peer.enqueue(() => peer.updateTrack());
    } catch {
      if (request === micRequest) {
        stopMic();
        problem = '无法开启麦克风。请检查浏览器权限和设备，也可继续收听。';
      }
    } finally {
      if (request === micRequest) requesting = false;
      render();
    }
  };

  function update() {
    const state = getState(), nextCode = state.room?.solo ? undefined : state.room?.code;
    if (nextCode !== code) {
      code = nextCode;
      problem = '';
      muted.clear();
      disconnect();
      panel.open = false;
    } else if (!state.connected && requested) {
      disconnect();
      problem = '连接已断开，恢复后可重新加入语音。';
    }
    render();
  }

  function receive(message) {
    if (!requested || message.code !== code) return;
    const { id } = getState();
    if (message.type === 'voice-signal') {
      const peer = peers.get(message.from);
      if (epoch === message.toEpoch && peer?.member.epoch === message.epoch) peer.receive(message);
      return;
    }
    const self = message.peers.find(member => member.id === id);
    if (!self) return;
    clearTimeout(joinTimer);
    epoch = self.epoch;
    const next = new Map(message.peers.filter(member => member.id !== id).map(member => [member.id, member]));
    for (const [peerId, peer] of peers) {
      if (next.get(peerId)?.epoch === peer.member.epoch) continue;
      peer.close();
      peers.delete(peerId);
      lastHeard.delete(peerId);
    }
    for (const member of next.values()) {
      if (peers.has(member.id)) continue;
      const relay = data => send('voice-signal', { code, epoch, to: member.id, toEpoch: member.epoch, ...data });
      const changed = () => { updateOutputs(); render(); };
      peers.set(member.id, new VoicePeer(member, id < member.id, relay, changed, context, () => localTrack));
    }
    updateRoster();
  }

  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.open) { panel.open = false; panel.querySelector('summary').focus(); }
  });
  window.addEventListener('pagehide', () => disconnect(true));
  return { update, receive, panel };
}
