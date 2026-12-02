import { getCharacter, portrait } from './characters.js';
import { isOpponentCount, isSoloStyle, SOLO_DEFAULTS, SOLO_OPPONENTS, SOLO_STYLES } from './solo-options.js';

const settingsKey = 'zodiac-solo-options';

function savedOptions() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    if (isOpponentCount(saved?.opponents) && isSoloStyle(saved?.style)) return saved;
  } catch { /* Use the defaults if storage is unavailable or corrupt. */ }
  return SOLO_DEFAULTS;
}

export function createSoloSetup({ start, el }) {
  const dialog = document.getElementById('solo-setup');
  const form = document.getElementById('solo-form');
  const style = document.getElementById('solo-style');
  const description = document.getElementById('solo-style-description');
  const roster = document.getElementById('solo-opponents');
  const confirm = document.getElementById('start-solo');
  const count = form.elements.opponents;
  for (const [id, item] of Object.entries(SOLO_STYLES)) style.add(new Option(item.label, id));

  function render() {
    description.textContent = SOLO_STYLES[style.value].description;
    roster.replaceChildren(...SOLO_OPPONENTS.slice(0, Number(count.value)).map(opponent => {
      const person = el('li', undefined, 'solo-opponent');
      person.append(portrait(opponent.sign, 'solo-opponent-portrait'), el('b', getCharacter(opponent.sign).name));
      return person;
    }));
  }

  document.getElementById('solo').onclick = () => {
    const saved = savedOptions();
    count.value = String(saved.opponents);
    style.value = saved.style;
    render();
    dialog.showModal();
  };
  form.onchange = render;
  form.onsubmit = event => {
    event.preventDefault();
    if (confirm.disabled) return;
    const options = { opponents: Number(count.value), style: style.value };
    if (!start(options)) return;
    try { localStorage.setItem(settingsKey, JSON.stringify(options)); } catch { /* The game can still start. */ }
    dialog.close();
  };

  return {
    update(connected, room) {
      confirm.disabled = !connected || Boolean(room);
      if (room && dialog.open) dialog.close();
    },
  };
}
