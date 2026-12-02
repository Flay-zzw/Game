const preference = 'zodiac-table-keys';

export function createTableKeys({ active, blockingPanels }) {
  const toggle = document.getElementById('table-keys-toggle');
  const hand = document.getElementById('hand');
  const skillPanel = document.getElementById('skill-panel');
  const actions = {
    p: document.getElementById('play'),
    c: document.getElementById('challenge'),
  };
  let enabled = localStorage.getItem(preference) === 'on';

  function labelHand() {
    for (const [index, card] of [...hand.children].entries()) {
      if (enabled) card.setAttribute('aria-keyshortcuts', String(index + 1));
      else card.removeAttribute('aria-keyshortcuts');
    }
  }

  function render() {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.textContent = enabled ? '键盘快捷键 · 已开启' : '键盘快捷键 · 已关闭';
    for (const [key, button] of Object.entries(actions)) {
      if (enabled) button.setAttribute('aria-keyshortcuts', key.toUpperCase());
      else button.removeAttribute('aria-keyshortcuts');
    }
    labelHand();
  }

  toggle.onclick = () => {
    enabled = !enabled;
    localStorage.setItem(preference, enabled ? 'on' : 'off');
    render();
  };
  document.addEventListener('keydown', event => {
    if (!enabled || !active() || event.defaultPrevented || event.isComposing || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return;
    if (!skillPanel.hidden || blockingPanels.some(panel => panel.open) || document.querySelector('dialog[open]')) return;

    const key = event.key.toLowerCase();
    const button = /^[1-5]$/.test(key) ? hand.children[Number(key) - 1] : actions[key];
    if (!(button instanceof HTMLButtonElement) || button.disabled || button.hidden) return;
    event.preventDefault();
    button.click();
  });

  render();
  return { labelHand };
}
