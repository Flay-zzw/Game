import { setPortraitFrame } from './character-art.js';
import { getCharacter } from './characters.js';

export const POTION_REACTION_MS = 780;
export const POTION_ACTION_MS = 1480;

// Presentation only: accepts public actions and current audible speakers, never hidden game data.
export class CharacterPerformance {
  constructor(scene) {
    this.scene = scene; this.entries = new Map();
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
  }

  entry(holder) {
    const node = holder?.querySelector('.portrait[data-performance]');
    if (!node) return null;
    if (!this.entries.has(node)) this.entries.set(node, {
      node, holder, base: 'idle', action: null, voice: false, chat: false, mouth: false,
      actionTimers: new Set(), speechTimer: null, chatTimer: null,
    });
    return this.entries.get(node);
  }
  actor(id, selfId) {
    return this.entry(id === selfId ? this.scene.hero
      : [...this.scene.people.children].find(holder => holder.dataset.player === id));
  }
  draw(entry) {
    const moving = this.scene.effects.enabled && !document.hidden;
    const frame = moving && entry.action ? entry.action
      : moving && entry.base === 'idle' && (entry.voice || entry.chat) ? (entry.mouth ? 'talk' : 'rest') : entry.base;
    if (entry.node.dataset.performance !== frame) setPortraitFrame(entry.node, frame);
  }
  stopAction(entry) {
    for (const timer of entry.actionTimers) clearTimeout(timer);
    entry.actionTimers.clear(); entry.action = null;
  }
  stop(entry) {
    this.stopAction(entry);
    clearInterval(entry.speechTimer); clearTimeout(entry.chatTimer);
    entry.speechTimer = entry.chatTimer = null;
    entry.voice = entry.chat = entry.mouth = false;
    this.draw(entry);
  }
  clear() { for (const entry of this.entries.values()) this.stop(entry); }
  reset() { for (const entry of this.entries.values()) { entry.base = 'idle'; this.stop(entry); } }
  prune() {
    for (const [node, entry] of this.entries) if (!this.scene.root.contains(node)) {
      this.stop(entry); this.entries.delete(node);
    }
  }
  sync(match, selfId) {
    this.prune();
    for (const player of match?.players ?? []) {
      const entry = this.actor(player.id, selfId);
      if (!entry) continue;
      const base = player.alive ? 'idle' : 'defeat';
      if (entry.base !== base) { entry.base = base; this.stop(entry); }
      this.draw(entry);
    }
  }
  winner() {
    const entry = this.entry(this.scene.hero);
    if (!entry || entry.base === 'happy') return;
    entry.base = 'happy';
    this.stop(entry);
  }
  preview(kind) {
    this.reset();
    const character = getCharacter(this.scene.sign);
    if (kind === 'idle') return;
    if (kind === 'talk') this.say(null, null);
    else if (kind === 'drink') this.drink(null, null);
    else if (kind === 'skill') {
      this.act(null, null, character.id === 'aries' ? 'slap' : 'skill');
      this.scene.effects.sigil(this.scene.hero, character.symbol, character.color, character.id);
    } else this.act(null, null, kind);
  }
  drink(id, selfId, survived = false) {
    this.act(id, selfId, survived ? 'drink-safe' : 'drink');
  }
  speech(entry) {
    const speaking = this.scene.effects.enabled && !document.hidden && entry.base === 'idle' && (entry.voice || entry.chat);
    if (speaking && !entry.speechTimer) {
      entry.mouth = true;
      entry.speechTimer = setInterval(() => { entry.mouth = !entry.mouth; this.draw(entry); }, 180);
    } else if (!speaking) {
      clearInterval(entry.speechTimer); entry.speechTimer = null; entry.mouth = false;
    }
    this.draw(entry);
  }
  speakers(ids, selfId) {
    if (this.scene.mode !== 'table') return;
    this.entry(this.scene.hero);
    for (const holder of this.scene.people.children) this.entry(holder);
    for (const entry of this.entries.values()) {
      entry.voice = ids.has(entry.holder === this.scene.hero ? selfId : entry.holder.dataset.player);
      this.speech(entry);
    }
  }
  say(id, selfId, duration = 2400) {
    const entry = this.actor(id, selfId);
    if (!entry || !this.scene.effects.enabled || document.hidden) return;
    clearTimeout(entry.chatTimer); entry.chat = true; this.speech(entry);
    entry.chatTimer = setTimeout(() => { entry.chat = false; entry.chatTimer = null; this.speech(entry); }, duration);
  }
  clearChat() {
    for (const entry of this.entries.values()) {
      clearTimeout(entry.chatTimer); entry.chatTimer = null; entry.chat = false; this.speech(entry);
    }
  }
  act(id, selfId, kind) {
    const entry = this.actor(id, selfId);
    const drinking = kind === 'drink' || kind === 'drink-safe';
    if (!entry || !this.scene.effects.enabled || document.hidden || (entry.base === 'defeat' && !drinking)) return;
    this.stopAction(entry);
    const sequence = drinking
      ? [[0, 'potion-raise'], [280, 'potion-sip'], [POTION_REACTION_MS, kind === 'drink-safe' ? 'happy' : 'potion-poisoned'], [POTION_ACTION_MS, null]]
      : kind === 'slap' ? [[0, 'windup'], [150, 'slap'], [430, 'windup'], [650, null]]
      : kind === 'play' ? [[0, 'windup'], [180, 'rest'], [420, null]]
      : [[0, kind], [1300, null]];
    for (const [delay, frame] of sequence) {
      if (!delay) { entry.action = frame; this.draw(entry); continue; }
      const timer = setTimeout(() => {
        entry.actionTimers.delete(timer); entry.action = frame; this.draw(entry);
      }, delay);
      entry.actionTimers.add(timer);
    }
  }
}
