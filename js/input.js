// Keyboard and gamepad input. Turns raw keys into the race input the game logic uses.

const BINDINGS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  drift: ['ShiftLeft', 'ShiftRight', 'KeyK'],
  item: ['Space'],        // use / throw forward
  itemBack: ['KeyZ'],     // throw / fire / drop behind you
  pause: ['Escape', 'KeyP'],
  music: ['KeyM'],
};
const GAME_KEYS = new Set(Object.values(BINDINGS).flat());

export class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set();
    this.autoGas = false;
    this.raceActive = false;
    this.pad = { buttons: [], prev: [], axisX: 0, prevNav: { x: 0, y: 0 } };
    window.addEventListener('keydown', (e) => {
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      if (this.raceActive && GAME_KEYS.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
  }

  _key(action) {
    return BINDINGS[action].some((c) => this.held.has(c));
  }

  _keyPressed(action) {
    return BINDINGS[action].some((c) => this.pressed.has(c));
  }

  _btn(i) {
    const b = this.pad.buttons[i];
    return !!b && (b.pressed || b.value > 0.5);
  }

  _btnPressed(i) {
    return this._btn(i) && !this.pad.prev[i];
  }

  /** Reads the first connected gamepad. In menus the stick and buttons act as arrow keys / Enter / Esc. */
  pollGamepad(inMenu) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = [...pads].find((p) => p && p.connected);
    this.pad.prev = this.pad.buttons.map((b) => !!b && (b.pressed || b.value > 0.5));
    if (!gp) {
      this.pad.buttons = [];
      this.pad.axisX = 0;
      return;
    }
    this.pad.buttons = [...gp.buttons];
    const ax = gp.axes[0] ?? 0;
    const ay = gp.axes[1] ?? 0;
    this.pad.axisX = Math.abs(ax) > 0.15 ? ax : 0;
    if (inMenu) {
      const nav = (code) => document.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }));
      const nx = this._btn(15) || ax > 0.6 ? 1 : this._btn(14) || ax < -0.6 ? -1 : 0;
      const ny = this._btn(13) || ay > 0.6 ? 1 : this._btn(12) || ay < -0.6 ? -1 : 0;
      if (nx !== this.pad.prevNav.x && nx) nav(nx > 0 ? 'ArrowRight' : 'ArrowLeft');
      if (ny !== this.pad.prevNav.y && ny) nav(ny > 0 ? 'ArrowDown' : 'ArrowUp');
      this.pad.prevNav = { x: nx, y: ny };
      if (this._btnPressed(0)) nav('Enter');
      if (this._btnPressed(1)) nav('Escape');
    }
  }

  pausePressed() {
    return this._keyPressed('pause') || this._btnPressed(9);
  }

  musicPressed() {
    return this._keyPressed('music');
  }

  /**
   * Input for the current frame. `item` is true only on the frame it was pressed.
   * Digital steering (keys, d-pad) is eased in over ~0.15 s so small taps make small corrections.
   */
  raceInput(dt = 1 / 60) {
    const gas = this._key('up') || this._btn(0) || this._btn(7);
    const brake = this._key('down') || this._btn(2) || this._btn(6);
    let target = (this._key('right') ? 1 : 0) - (this._key('left') ? 1 : 0);
    if (this._btn(15)) target = 1;
    if (this._btn(14)) target = -1;
    let steer;
    if (this.pad.axisX) {
      steer = this.pad.axisX;
      this.smoothSteer = steer;
    } else {
      const s = this.smoothSteer ?? 0;
      const rate = target === 0 || Math.sign(target) !== Math.sign(s) ? 10 : 7;
      const step = rate * dt;
      this.smoothSteer = Math.abs(target - s) <= step ? target : s + Math.sign(target - s) * step;
      steer = this.smoothSteer;
    }
    let throttle = gas ? 1 : 0;
    if (this.autoGas && !brake) throttle = 1;
    if (brake) throttle = gas && !this.autoGas ? 0 : -1;
    // Gamepad: B or LB = forward, Y = backwards.
    const back = this._keyPressed('itemBack') || this._btnPressed(3);
    const item = this._keyPressed('item') || this._btnPressed(1) || this._btnPressed(4) || back;
    return {
      throttle,
      steer,
      drift: this._key('drift') || this._btn(5),
      item,
      itemBack: back,
    };
  }

  endFrame() {
    this.pressed.clear();
  }
}
