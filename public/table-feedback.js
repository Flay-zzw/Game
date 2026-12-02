import { getCharacter } from './characters.js';
import { POTION_REACTION_MS } from './character-performance.js';

// Keep only public event identity. Hidden cards, notes and the potion order never enter feedback.
export class TableFeedback {
  constructor() { this.previous = null; }
  observe(match, { baseline = false } = {}) {
    const next = match ? {
      id: match.id, round: match.round, turn: match.turn, phase: match.phase,
      last: match.last ? { id: match.last.id, by: match.last.by, count: match.last.count, revealed: Array.isArray(match.last.cards) } : null,
      result: match.result ? { id: match.result.id, survived: match.result.survived, protected: Boolean(match.result.protected), blanks: match.result.blanks } : null,
      skills: (match.skillEvents ?? []).map(({ by, kind, copied, target, text }) => ({ by, kind, copied, target, text })),
    } : null;
    const previous = this.previous; this.previous = next;
    if (!next || baseline || match.paused) return [];
    const fresh = !previous || previous.id !== next.id, newRound = fresh || previous.round !== next.round;
    const events = [];
    if (newRound) events.push({ type: 'deal', round: next.round, target: match.target });
    else {
      const last = next.last, old = previous.last;
      if (last && (!old || (last.id ? last.id !== old.id : last.by !== old.by)))
        events.push({ type: 'play', by: last.by, count: last.count });
      else if (last?.revealed && !old?.revealed)
        events.push({ type: 'reveal', by: match.penalty?.challenger });
      if (next.result && !previous.result) events.push({ type: 'result', ...next.result });
    }
    // An initial/reconnected snapshot is explicitly baselined by the connection owner.
    for (const skill of next.skills.slice(fresh ? next.skills.length : previous.skills.length))
      events.push({ type: 'skill', ...skill });
    if (next.phase === 'turn' && (newRound || previous.turn !== next.turn))
      events.push({ type: 'turn', by: next.turn });
    return events;
  }
}

export class TableEffects {
  constructor(scene) {
    this.scene = scene; this.tracker = new TableFeedback(); this.animations = new Set(); this.timers = new Set();
    this.media = matchMedia('(prefers-reduced-motion: reduce)');
    this.preference = localStorage.getItem('zodiac-motion');
    this.enabled = this.preference === null ? !this.media.matches : this.preference === 'on';
    this.button = document.getElementById('motion-toggle');
    this.button.onclick = () => {
      this.preference = this.enabled ? 'off' : 'on'; localStorage.setItem('zodiac-motion', this.preference);
      this.enabled = !this.enabled; this.clear(); this.renderToggle();
    };
    this.media.addEventListener('change', () => {
      if (this.preference !== null) return;
      this.enabled = !this.media.matches; this.clear(); this.renderToggle();
    });
    this.renderToggle();
  }
  renderToggle() {
    this.button.textContent = this.enabled ? '动效：开' : '动效：关';
    this.button.setAttribute('aria-pressed', String(this.enabled));
    this.button.title = '开启或关闭牌桌动作，设置保存在本机';
  }
  later(run, ms) {
    const timer = setTimeout(() => { this.timers.delete(timer); run(); }, ms);
    this.timers.add(timer); return timer;
  }
  clear() {
    this.scene.performance?.clear();
    for (const animation of this.animations) animation.cancel(); this.animations.clear();
    for (const timer of this.timers) clearTimeout(timer); this.timers.clear();
    this.scene.root.querySelectorAll('.skill-sigil,.seat-flash').forEach(node => node.remove());
    document.getElementById('table-cue').hidden = true;
  }
  animate(node, frames, options = {}) {
    if (!node || !this.enabled) return;
    const animation = node.animate(frames, { duration: 400, easing: 'ease-out', ...options });
    this.animations.add(animation);
    animation.finished.then(() => this.animations.delete(animation), () => this.animations.delete(animation));
  }
  holder(id, selfId) {
    return id === selfId ? this.scene.hero : [...this.scene.people.children].find(node => node.dataset.player === id);
  }
  pulse(holder, strong = false) {
    this.animate(holder?.querySelector('.portrait'), [
      { translate: '0 0', scale: '1' }, { translate: strong ? '0 9px' : '0 -5px', scale: strong ? '1.035' : '1.015', offset: 0.35 },
      { translate: '0 0', scale: '1' },
    ], { duration: strong ? 420 : 500 });
  }
  sigil(holder, glyph, color, kind, target = false) {
    if (!holder) return;
    holder.querySelector(target ? '.skill-sigil.target-sigil' : '.skill-sigil:not(.target-sigil)')?.remove();
    const node = document.createElement('div');
    node.className = 'skill-sigil' + (target ? ' target-sigil' : ''); node.dataset.kind = kind;
    node.classList.toggle('copied', glyph.includes('›'));
    node.style.setProperty('--effect-color', color); node.textContent = glyph;
    holder.append(node);
    this.animate(node, [{ opacity: 0, scale: '.65', rotate: '-12deg' }, { opacity: 1, scale: '1', rotate: '0deg', offset: 0.25 }, { opacity: 0, scale: '1.25', rotate: '8deg' }], { duration: 1600 });
    this.later(() => node.remove(), this.enabled ? 1650 : 1100);
  }
  cue(title, detail) {
    const node = document.getElementById('table-cue');
    if (!document.getElementById('phase-banner').hidden) return;
    document.getElementById('cue-title').textContent = title;
    document.getElementById('cue-detail').textContent = detail;
    node.hidden = false;
    if (this.cueTimer) { clearTimeout(this.cueTimer); this.timers.delete(this.cueTimer); }
    this.cueTimer = this.later(() => { node.hidden = true; }, 2300);
  }
  play(by, count, selfId, preview = false) {
    if (preview) this.scene.sound.play('play');
    const holder = preview ? this.scene.hero : this.holder(by, selfId);
    this.pulse(holder, true);
    this.scene.performance?.act(preview ? selfId : by, selfId, 'play');
    const source = holder?.getBoundingClientRect();
    for (const [i, card] of this.scene.cards.entries()) {
      const box = card.getBoundingClientRect();
      const x = source ? Math.max(-190, Math.min(190, (source.x + source.width / 2 - box.x) * .35)) : 0;
      this.animate(card, [
        { translate: x + 'px -45px', rotate: '-8deg', opacity: .15 },
        { translate: '0 0', rotate: '0deg', opacity: 1 },
      ], { duration: 360, delay: i * 55 });
      // The CSS rotation stays on transform while motion uses individual properties.
    }
    this.cue(preview ? '出牌演示' : '落牌', count + ' 张牌已扣下');
  }
  present(match, selfId, options = {}) {
    const events = this.tracker.observe(match, options);
    if (options.baseline || !match || match.paused) {
      this.clear();
      this.scene.sound.stop();
      return;
    }
    if (this.scene.mode !== 'table') {
      this.clear();
      if (this.scene.mode === 'results' && events.some(event => event.type === 'result')) {
        this.celebrate(match, selfId);
      }
      return;
    }
    if (events.some(event => event.type === 'deal')) this.clear();
    const drinking = events.some(event => event.type === 'result' && !event.protected);
    if (drinking && this.enabled && !document.hidden) this.later(() => this.scene.sound.events(events, selfId), POTION_REACTION_MS);
    else this.scene.sound.events(events, selfId);
    if (!document.getElementById('phase-banner').hidden) document.getElementById('table-cue').hidden = true;
    for (const event of events) {
      if (event.type === 'deal') {
        for (const [i, card] of [...document.querySelectorAll('#hand button')].entries())
          this.animate(card, [{ translate: '0 38px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { delay: i * 55 });
        this.cue('第' + event.round + '小轮 · 发牌', '目标牌 ' + event.target + ' · Joker 可作目标牌');
      } else if (event.type === 'play') this.play(event.by, event.count, selfId);
      else if (event.type === 'turn') {
        this.pulse(this.holder(event.by, selfId));
        if (events.length === 1 && event.by === selfId) this.cue('轮到你了', match.mustChallenge ? '只剩你持牌，必须质疑上一手' : '出牌，或质疑上一手');
      } else if (event.type === 'reveal') {
        this.scene.performance?.act(event.by, selfId, 'slap');
        this.pulse(this.holder(event.by, selfId), true);
        for (const card of this.scene.cards) this.animate(card, [{ scale: '.04 1', opacity: .4 }, { scale: '1 1', opacity: 1 }], { duration: 350 });
        this.animate(document.getElementById('phase-banner'), [{ opacity: .4, scale: '.96' }, { opacity: 1, scale: '1' }]);
      } else if (event.type === 'skill') {
        const character = getCharacter(event.kind), actor = this.holder(event.by, selfId);
        this.pulse(actor, event.kind === 'aries');
        this.scene.performance?.act(event.by, selfId, event.kind === 'aries' ? 'slap' : 'skill');
        this.sigil(actor, (event.copied ? getCharacter('pisces').symbol + ' › ' : '') + character.symbol, character.color, event.kind);
        if (event.target && event.target !== event.by)
          this.sigil(this.holder(event.target, selfId), ['taurus', 'cancer'].includes(event.kind) ? '◇' : '✦', character.color, event.kind, true);
        if (event.kind === 'aquarius') for (const card of document.querySelectorAll('#hand button'))
          this.animate(card, [{ translate: '-7px 0' }, { translate: '7px 0' }, { translate: '0 0' }], { duration: 380 });
        this.cue(event.copied ? '镜花水月 · ' + character.skill : character.skill, event.text);
      } else if (event.type === 'result') {
        if (!event.protected) this.scene.performance?.drink(event.id, selfId, event.survived);
        if (!event.protected && this.enabled && !document.hidden) this.later(() => this.penaltyOutcome(event, selfId), POTION_REACTION_MS);
        else this.penaltyOutcome(event, selfId);
        this.animate(document.getElementById('phase-banner'), [{ opacity: .3, translate: '0 6px' }, { opacity: 1, translate: '0 0' }]);
      }
    }
  }
  penaltyOutcome(event, selfId) {
    const holder = this.holder(event.id, selfId);
    if (!holder) return;
    const token = document.createElement('div');
    token.className = 'seat-flash';
    token.textContent = event.protected ? '免罚' : event.survived ? '药剂安全' : '淘汰';
    token.dataset.outcome = event.protected ? 'protected' : event.survived ? 'survived' : 'eliminated';
    holder.append(token);
    this.animate(token, [
      { opacity: 0, translate: '-50% 8px', scale: '.92' },
      { opacity: 1, translate: '-50% 0', scale: '1' },
    ], { duration: 260 });
    this.later(() => token.remove(), 1800);
  }
  celebrate(match, selfId) {
    this.scene.sound.events([{ type: 'result' }], selfId, match.winner);
    this.pulse(this.scene.hero);
    this.animate(document.getElementById('winner-label'), [{ opacity: .3, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 550 });
  }
}
