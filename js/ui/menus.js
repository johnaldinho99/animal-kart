// Screen switching and keyboard/gamepad navigation for the menus.

const FOCUSABLE = 'button:not([disabled]), input';

export class Screens {
  constructor(audio) {
    this.audio = audio;
    this.current = null;
    this.handler = () => {};
    this.screens = [...document.querySelectorAll('#ui .screen')];
    document.addEventListener('keydown', (e) => this._onKey(e));
    document.getElementById('ui').addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || !this.current) return;
      const screen = el.closest('.screen');
      if (!screen || screen.id !== `screen-${this.current}`) return;
      this.audio.play(el.dataset.action === 'back' ? 'menuBack' : 'menuSelect');
      this.handler(this.current, el.dataset.action, el);
    });
    document.getElementById('ui').addEventListener('focusin', (e) => {
      if (this.current && e.target.matches(FOCUSABLE)) this.audio.play('menuMove');
    });
  }

  onAction(fn) {
    this.handler = fn;
  }

  el(id) {
    return document.getElementById(`screen-${id}`);
  }

  show(id, focus = null) {
    for (const s of this.screens) s.hidden = s.id !== `screen-${id}`;
    this.current = id;
    const screen = this.el(id);
    const target = focus ?? screen.querySelector('.selected') ?? screen.querySelector('.primary') ?? screen.querySelector(FOCUSABLE);
    for (const p of screen.querySelectorAll('.panel')) p.scrollTop = 0;
    if (target) requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }

  hideAll() {
    for (const s of this.screens) s.hidden = true;
    this.current = null;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  _focusables() {
    return [...this.el(this.current).querySelectorAll(FOCUSABLE)].filter((e) => e.offsetParent !== null);
  }

  _move(dir) {
    const els = this._focusables();
    if (!els.length) return;
    const cur = document.activeElement;
    const i = els.indexOf(cur);
    if (i < 0) {
      els[0].focus();
      return;
    }
    const grid = cur.closest('[data-nav="grid"]');
    if (grid) {
      const items = [...grid.querySelectorAll('button')];
      const gi = items.indexOf(cur);
      const cols = Number(grid.dataset.cols) || 1;
      const go = (j) => items[j]?.focus();
      if (dir === 'left' && gi % cols > 0) return go(gi - 1);
      if (dir === 'right' && gi % cols < cols - 1 && gi + 1 < items.length) return go(gi + 1);
      if (dir === 'up' && gi - cols >= 0) return go(gi - cols);
      if (dir === 'down' && gi + cols < items.length) return go(gi + cols);
      if (dir === 'left' || dir === 'right') return undefined;
      const edge = dir === 'up' ? els.indexOf(items[0]) - 1 : els.indexOf(items[items.length - 1]) + 1;
      if (els[edge]) els[edge].focus();
      return undefined;
    }
    const prev = dir === 'up' || dir === 'left';
    const next = els[Math.max(0, Math.min(els.length - 1, i + (prev ? -1 : 1)))];
    next.focus();
    return undefined;
  }

  /** Steps a slider (also works for the synthetic key events sent by the gamepad). */
  _nudge(input, dir) {
    const step = Number(input.step) || 1;
    const v = Math.min(Number(input.max), Math.max(Number(input.min), Number(input.value) + dir * step));
    if (v === Number(input.value)) return;
    input.value = String(v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    this.audio.play('menuMove');
  }

  _onKey(e) {
    if (!this.current) return;
    const active = document.activeElement;
    const isRange = active?.type === 'range';
    switch (e.code) {
      case 'ArrowUp':
      case 'KeyW':
        e.preventDefault();
        this._move('up');
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        this._move('down');
        break;
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        if (isRange) this._nudge(active, -1);
        else this._move('left');
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        if (isRange) this._nudge(active, 1);
        else this._move('right');
        break;
      case 'Enter':
      case 'NumpadEnter':
        if (active && this.el(this.current).contains(active) && active.matches(FOCUSABLE)) {
          e.preventDefault();
          active.click();
        }
        break;
      case 'Escape':
      case 'Backspace': {
        const back = this.el(this.current).querySelector('[data-action="back"], [data-action="resume"]');
        if (back) {
          e.preventDefault();
          back.click();
        }
        break;
      }
      default:
        break;
    }
  }
}
