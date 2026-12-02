import { CHARACTERS } from './characters.js';

// Render short cues on demand, then reuse the buffers for the rest of the session.
const paper = (at, length = .07, level = .29) => ({ at, length, level, texture: 'paper' });
const wind = (at, length, level) => ({ at, length, level, texture: 'wind' });
const note = (at, pitch, length = .14, level = .22, texture = 'tone', end = pitch) =>
  ({ at, pitch, length, level, texture, end });

const harmonics = {
  tone: [[1, .78], [2.97, .17], [4.04, .05]],
  wood: [[1, .72], [1.59, .20], [3.44, .08]],
  glass: [[1, .62], [2.76, .23], [5.41, .15]],
  string: [[1, .56], [2, .24], [3, .14], [4, .06]],
  brass: [[1, .45], [2, .30], [3, .15], [5, .10]],
  flute: [[1, .92], [2, .06], [3, .02]],
};

const clips = {
  deal: [paper(0, .08, .23), paper(.052, .07, .20), paper(.105, .09, .24), note(.135, 206, .063, .13, 'wood')],
  play: [paper(0, .085, .25), note(.013, 165, .105, .29, 'wood', 109)],
  reveal: [paper(0, .11, .24), note(.042, 267, .106, .15, 'wood'), note(.061, 522, .16, .17, 'string')],
  protected: [note(0, 523), note(.085, 784, .23, .17)],
  survived: [note(0, 285, .12, .22, 'flute', 420), note(.085, 440, .15, .18, 'glass', 551)],
  eliminated: [note(0, 213, .20, .28, 'brass', 107), note(.09, 157, .29, .20, 'wood', 76)],
  turn: [note(0, 587, .12, .17)],
  win: [note(0, 523), note(.09, 659), note(.18, 784), note(.27, 1047, .28, .16)],
  finish: [note(0, 392), note(.12, 523, .24, .15)],

  // Aries slaps the table. Taurus raises a heavy shield. Cancer rings a softer one.
  aries: [paper(0, .063, .32), note(0, 176, .15, .37, 'wood', 78), note(.094, 234, .12, .17, 'wood', 138)],
  taurus: [note(0, 166, .33, .26, 'brass', 116), note(.032, 286, .37, .23, 'glass'), note(.105, 572, .28, .13, 'glass')],
  cancer: [wind(0, .24, .25), note(.024, 391, .25, .23, 'flute'), note(.095, 587, .27, .20, 'glass'), note(.17, 784, .27, .13, 'glass')],
  // The trades use paired sounds. Gemini flicks cards, while Libra answers in balance.
  gemini: [paper(0, .05, .25), note(.023, 464, .105, .25, 'string', 622), paper(.105, .055, .25), note(.132, 694, .15, .26, 'string', 503)],
  libra: [note(0, 440, .26, .24, 'glass'), note(.092, 660, .26, .24, 'glass'), note(.184, 440, .25, .18, 'glass'), note(.184, 660, .25, .15, 'glass')],
  leo: [note(0, 221, .28, .27, 'brass', 247), note(.08, 330, .26, .24, 'brass'), note(.145, 523, .32, .25, 'brass')],
  virgo: [paper(0, .105, .26), note(.075, 745, .088, .24, 'wood'), note(.145, 992, .15, .19, 'wood'), note(.152, 496, .15, .15, 'string')],
  scorpio: [note(0, 302, .24, .25, 'flute', 125), wind(.02, .23, .24), note(.149, 880, .12, .19, 'glass', 598)],
  sagittarius: [wind(0, .26, .36), note(.032, 361, .21, .25, 'flute', 1280), note(.158, 995, .133, .18, 'string', 570)],
  capricorn: [note(0, 234, .108, .27, 'wood'), note(.105, 312, .12, .25, 'wood'), paper(.195, .10, .21), note(.226, 417, .14, .25, 'string')],
  aquarius: [wind(0, .36, .27), paper(.05, .10, .19), note(.027, 529, .15, .22, 'flute', 314), note(.109, 691, .18, .21, 'glass', 822), note(.205, 530, .24, .23, 'glass', 392)],
  pisces: [note(0, 668, .30, .21, 'glass', 734), note(.023, 705, .29, .19, 'glass', 639), note(.11, 996, .25, .15, 'flute', 806)],
};

function renderClip(context, layers) {
  const rate = context.sampleRate;
  const seconds = Math.max(...layers.map(layer => layer.at + layer.length));
  const buffer = context.createBuffer(1, Math.ceil(seconds * rate) + 1, rate);
  const samples = buffer.getChannelData(0);
  for (const { at, pitch, length, level, texture, end } of layers) {
    const start = Math.round(at * rate);
    const partials = harmonics[texture];
    const attackTime = texture === 'wind' ? .035 : .006;
    const sweep = partials ? (end - pitch) / length : 0;
    let previous = 0, smoothed = 0;
    for (let i = 0; i < Math.floor(length * rate); i++) {
      const time = i / rate;
      const attack = Math.min(1, time / attackTime);
      const decay = (1 - time / length) ** 2.5;
      let value = 0;
      if (partials) {
        const phase = 2 * Math.PI * time * (pitch + sweep * time / 2);
        for (const [ratio, strength] of partials) value += Math.sin(ratio * phase) * strength;
      } else {
        const white = Math.random() * 2 - 1;
        smoothed += (white - smoothed) * .18;
        value = texture === 'paper' ? (white - previous) * .5 : smoothed;
        previous = white;
      }
      samples[start + i] += value * attack * decay * level;
    }
  }
  return buffer;
}

export class TableSound {
  constructor() {
    this.control = document.getElementById('sound-settings');
    this.toggle = document.getElementById('sound-toggle');
    this.slider = document.getElementById('sound-volume');
    this.preview = document.getElementById('sound-preview');
    this.previewClip = document.getElementById('sound-preview-clip');
    this.status = document.getElementById('sound-status');
    this.previewClip.append(...CHARACTERS.map(({ id, name }) => new Option(name, id)));
    this.enabled = localStorage.getItem('zodiac-sound') !== 'off';
    this.slider.value = localStorage.getItem('zodiac-sound-volume') ?? '45';
    this.buffers = new Map();
    this.sources = new Set();
    this.playbackVersion = 0;
    this.control.hidden = !window.AudioContext;
    this.render();

    this.toggle.onclick = async () => {
      this.enabled = !this.enabled;
      localStorage.setItem('zodiac-sound', this.enabled ? 'on' : 'off');
      this.status.textContent = '';
      this.render();
      if (!this.enabled) { this.stop(); return; }
      await this.unlock();
    };
    this.slider.oninput = () => {
      localStorage.setItem('zodiac-sound-volume', this.slider.value);
      this.status.textContent = '';
      this.updateVolume();
    };
    this.preview.onclick = async () => {
      if (Number(this.slider.value) === 0) {
        this.status.textContent = '音量为 0，请调高后试听。';
        return;
      }
      if (!await this.unlock()) return;
      this.stop();
      this.status.textContent = '';
      this.play(this.previewClip.value, 0, true);
    };
    this.control.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.control.open) {
        this.control.open = false;
        this.control.querySelector('summary').focus();
      }
    });
    document.addEventListener('click', event => {
      if (event.isTrusted && this.enabled && !this.control.hidden && !this.control.contains(event.target)) void this.unlock();
    }, { capture: true });
    document.addEventListener('click', event => {
      if (!this.control.contains(event.target)) this.control.open = false;
    });
    window.addEventListener('pagehide', () => this.stop());
  }

  render() {
    this.toggle.textContent = this.enabled ? '已开启' : '已关闭';
    this.toggle.setAttribute('aria-pressed', String(this.enabled));
  }

  unlock() {
    if (this.context?.state === 'running') return Promise.resolve(true);
    this.unlocking ??= this.resume().finally(() => { this.unlocking = null; });
    return this.unlocking;
  }

  async resume() {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.master = this.context.createGain();
        this.master.gain.value = Number(this.slider.value) / 100;
        this.master.connect(this.context.destination);
      }
      await this.context.resume();
      if (this.context.state === 'running') {
        this.status.textContent = '';
        return true;
      }
    } catch {
      // The browser may block sound until the player interacts with the game.
    }
    this.status.textContent = '暂时无法播放，请再点一次试听。';
    return false;
  }

  updateVolume() {
    if (!this.master) return;
    this.master.gain.setTargetAtTime(Number(this.slider.value) / 100, this.context.currentTime, .015);
  }

  stop() {
    this.playbackVersion++;
    for (const source of this.sources) source.stop();
    this.sources.clear();
  }

  play(name, delay = 0, preview = false) {
    if ((!this.enabled && !preview) || Number(this.slider.value) === 0 || !Object.hasOwn(clips, name)) return;
    if (this.context?.state !== 'running') {
      const version = this.playbackVersion, until = performance.now() + 350;
      void this.unlocking?.then(ready => {
        if (ready && version === this.playbackVersion && performance.now() < until) this.play(name, delay, preview);
      });
      return;
    }
    if (!this.buffers.has(name)) this.buffers.set(name, renderClip(this.context, clips[name]));
    const source = this.context.createBufferSource();
    source.buffer = this.buffers.get(name);
    source.connect(this.master);
    this.sources.add(source);
    source.onended = () => { source.disconnect(); this.sources.delete(source); };
    source.start(this.context.currentTime + delay);
  }

  events(events, selfId, winner) {
    if (winner) {
      if (events.some(event => event.type === 'result')) this.play(winner === selfId ? 'win' : 'finish');
      return;
    }
    const result = events.find(event => event.type === 'result');
    const sound = events.find(event => ['deal', 'play', 'reveal'].includes(event.type));
    const skills = events.filter(event => event.type === 'skill');
    if (sound) this.play(sound.type);
    let delay = sound ? .10 : 0;
    for (const { kind, copied } of skills) {
      if (copied) {
        this.play('pisces', delay);
        delay += .21;
      }
      this.play(kind, delay);
      delay += .38;
    }
    if (result) {
      if (!result.protected || !skills.length)
        this.play(result.protected ? 'protected' : result.survived ? 'survived' : 'eliminated', delay);
    } else if (!skills.length && sound?.type !== 'deal' && events.some(event => event.type === 'turn' && event.by === selfId)) {
      this.play('turn', delay);
    }
  }
}
