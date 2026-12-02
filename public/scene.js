import { originalGender, portrait } from './characters.js';
import { TableEffects } from './table-feedback.js';
import { TableSound } from './table-sound.js';
import { characterArtSources, warmCharacterArt } from './character-art.js';
import { CharacterPerformance } from './character-performance.js';

// Illustration layers stay separate from the authoritative game state and interactive UI.
export class LoungeScene {
  constructor(root) {
    this.root = root; this.mode = 'home'; this.sign = 'aries'; this.cards = [];
    root.innerHTML = '<div class="room-art"></div><div class="scene-shade"></div><div class="scene-opponents"></div><div class="table-surface"><div class="table-constellation">✦</div></div><div class="scene-hero"></div><div class="table-cards" aria-live="polite"></div>';
    this.people = root.querySelector('.scene-opponents'); this.hero = root.querySelector('.scene-hero');
    this.cardLayer = root.querySelector('.table-cards');
    this.sound = new TableSound();
    this.effects = new TableEffects(this);
    this.performance = new CharacterPerformance(this);
    this.setCharacter('aries'); this.pose('home');
    this.ready = Promise.all(['/art/zodiac-forest-glade.png', '/art/zodiac-characters-woodland.png', ...characterArtSources()].map(src => new Promise((resolve, reject) => {
      const img = new Image(); img.onload = resolve; img.onerror = () => reject(new Error('插画资源加载失败，请刷新重试。')); img.src = src;
    })));
  }
  clearSpeech() { this.root.querySelectorAll('.speech-bubble').forEach(bubble => bubble.remove()); this.performance.clearChat(); }
  say(id, text, selfId) {
    const holder = id === selfId ? this.hero : [...this.people.children].find(person => person.dataset.player === id);
    if (!holder) return;
    holder.querySelector('.speech-bubble')?.remove();
    const bubble = document.createElement('div'); bubble.className = 'speech-bubble'; bubble.textContent = text;
    holder.append(bubble); setTimeout(() => bubble.remove(), 4500);
    this.performance.say(id, selfId);
  }
  setCharacter(sign, gender = originalGender(sign)) {
    const previous = this.hero.firstChild?.dataset;
    if (previous?.sign === sign && previous.gender === gender) return;
    warmCharacterArt(sign, gender);
    this.sign = sign; this.hero.replaceChildren(portrait(sign, 'hero-portrait', gender));
    this.performance.prune();
  }
  pose(mode) {
    this.effects.clear();
    this.performance.reset();
    this.sound.stop();
    this.sound.control.open = false;
    this.mode = mode;
    document.body.dataset.view = mode;
    if (mode !== 'table') this.hero.classList.remove('eliminated', 'acting', 'under-penalty');
  }
  setGame(match, selfId, demo = false) {
    const self = match?.players.find(p => p.id === selfId);
    if (self) this.setCharacter(self.sign, self.gender);
    const others = match ? match.players.filter(p => p.id !== selfId).sort((a, b) => ((a.seat - (self?.seat ?? 0) + 4) % 4) - ((b.seat - (self?.seat ?? 0) + 4) % 4)) : demo ? [
      { id: 'preview-gemini', sign: 'gemini', alive: true }, { id: 'preview-leo', sign: 'leo', alive: true }, { id: 'preview-scorpio', sign: 'scorpio', alive: true },
    ] : [];
    const key = JSON.stringify(others.map(p => [p.id, p.sign, p.gender, p.alive]));
    if (key !== this.peopleKey) {
      this.peopleKey = key; this.people.replaceChildren(); this.people.dataset.count = others.length;
      for (const p of others) {
        warmCharacterArt(p.sign, p.gender);
        const holder = document.createElement('div'); holder.className = 'scene-person' + (p.alive ? '' : ' eliminated'); holder.dataset.player = p.id;
        holder.append(portrait(p.sign, '', p.gender)); this.people.append(holder);
      }
    }
    for (const holder of this.people.children) {
      holder.classList.toggle('acting', match?.phase === 'turn' && match.turn === holder.dataset.player && !match.paused);
      holder.classList.toggle('under-penalty', match?.phase === 'defense' && match.penalty?.id === holder.dataset.player);
    }
    this.hero.classList.toggle('acting', Boolean(self?.alive && match?.phase === 'turn' && match.turn === selfId && !match.paused));
    this.hero.classList.toggle('under-penalty', match?.phase === 'defense' && match.penalty?.id === selfId);
    this.hero.classList.toggle('eliminated', Boolean(self && !self.alive));
    this.performance.sync(match, selfId);
    const last = match?.last, cardKey = JSON.stringify(last ?? (demo ? { count: 2 } : null));
    if (cardKey !== this.cardKey) {
      this.cardKey = cardKey; this.cardLayer.replaceChildren(); this.cards = [];
      for (let i = 0; i < (last?.count ?? (demo ? 2 : 0)); i++) {
        const rank = last?.cards?.[i]?.rank, card = document.createElement('div');
        card.className = 'played-card' + (rank ? ' revealed' : ' card-back');
        card.textContent = rank === 'J' ? 'JOKER' : rank ?? '✦';
        card.setAttribute('aria-label', rank ? '已揭晓 ' + (rank === 'J' ? 'Joker' : rank) : '未揭晓的牌');
        card.style.setProperty('--card-tilt', ((i - 1) * 5) + 'deg'); this.cardLayer.append(card); this.cards.push(card);
      }
    }
  }
}
