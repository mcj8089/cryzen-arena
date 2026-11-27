/**
 * 输入：键鼠（指针锁定 + 拖拽兜底）+ 触屏（左摇杆移动 / 右侧拖动视角 / 动作按钮）。
 * 游戏逻辑只读 getMove() / consumeLook() / fireDown / aimDown 等状态。
 */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.enabled = false;
    this.isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
    this.keys = Object.create(null);
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.dragging = false;
    // 指针锁定是否失败（iframe 缺 allow="pointer-lock" / 权限不足）。
    // 失败后走「鼠标在画面内移动即转视角」的兜底，否则玩家会觉得视角转不了。
    this.lockFailed = false;
    this.lastX = 0;
    this.lastY = 0;
    this.fireDown = false;
    this.aimDown = false;
    this.joystick = { x: 0, y: 0, active: false, pointerId: null, cx: 0, cy: 0, r: 54 };
    this.sprintTouch = false;
    this.actions = {
      jump: null,
      reload: null,
      switchWeapon: null,
      cycleWeapon: null,
      ultimate: null,
      pause: null,
      lockChange: null,
      lockFail: null
    };
    this.joystickEls = null;
    this._bind();
  }

  bindActions(actions) {
    Object.assign(this.actions, actions || {});
  }

  bindJoystick(base, knob) {
    this.joystickEls = { base, knob };
    const setKnob = (x, y) => {
      if (knob) knob.style.transform = "translate(" + x + "px," + y + "px)";
    };
    this._setJoystick = setKnob;
    const start = (e) => {
      const pid = e.pointerId;
      const r = base.getBoundingClientRect();
      this.joystick.active = true;
      this.joystick.pointerId = pid;
      this.joystick.cx = r.left + r.width / 2;
      this.joystick.cy = r.top + r.height / 2;
      this.joystick.r = r.width * 0.38;
      try {
        base.setPointerCapture(pid);
      } catch (err) {
        /* ignore */
      }
      move(e);
      e.preventDefault();
      e.stopPropagation();
    };
    const move = (e) => {
      if (!this.joystick.active || e.pointerId !== this.joystick.pointerId) return;
      let dx = e.clientX - this.joystick.cx;
      let dy = e.clientY - this.joystick.cy;
      const len = Math.hypot(dx, dy);
      const max = this.joystick.r;
      if (len > max) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      this.joystick.x = dx / max;
      this.joystick.y = dy / max;
      setKnob(dx, dy);
      e.preventDefault();
    };
    const end = (e) => {
      if (e && e.pointerId !== this.joystick.pointerId) return;
      this.joystick.active = false;
      this.joystick.pointerId = null;
      this.joystick.x = 0;
      this.joystick.y = 0;
      setKnob(0, 0);
    };
    base.addEventListener("pointerdown", start);
    base.addEventListener("pointermove", move);
    base.addEventListener("pointerup", end);
    base.addEventListener("pointercancel", end);
    this._joystickEnd = end;
  }

  /** 触屏动作按钮：按下/抬起映射到开火、瞄准等持续状态或一次性动作。 */
  bindTouchButton(el, opts) {
    if (!el) return;
    const o = opts || {};
    const down = (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        el.setPointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
      if (o.hold) this[o.hold] = true;
      if (o.onPress) o.onPress();
      el.classList.add("touching");
    };
    const up = (e) => {
      if (e) e.preventDefault();
      if (o.hold) this[o.hold] = false;
      if (o.onRelease) o.onRelease();
      el.classList.remove("touching");
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("lostpointercapture", up);
  }

  setTouchSprint(v) {
    this.sprintTouch = !!v;
  }

  setPlayActive(v) {
    this.enabled = !!v;
    if (!v) {
      this.reset();
      this.releaseLock();
    }
  }

  getMove() {
    let x = 0;
    let z = 0;
    if (this.enabled) {
      if (this.keys["KeyA"] || this.keys["ArrowLeft"]) x -= 1;
      if (this.keys["KeyD"] || this.keys["ArrowRight"]) x += 1;
      if (this.keys["KeyW"] || this.keys["ArrowUp"]) z += 1;
      if (this.keys["KeyS"] || this.keys["ArrowDown"]) z -= 1;
      x += this.joystick.x;
      z -= this.joystick.y;
    }
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  isSprinting() {
    if (!this.enabled) return false;
    return !!(this.keys["ShiftLeft"] || this.keys["ShiftRight"] || this.sprintTouch);
  }

  isJumpHeld() {
    if (!this.enabled) return false;
    return !!(this.keys["Space"] || this._touchJump);
  }

  consumeLook() {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  requestLock() {
    if (!this.enabled || this.isTouch) return;
    const el = this.canvas;
    if (document.pointerLockElement === el) return;
    try {
      const p = el.requestPointerLock();
      if (p && p.catch) p.catch(() => this._onLockFail());
    } catch (e) {
      this._onLockFail();
    }
  }

  _onLockFail() {
    this.lockFailed = true;
    // 每次都通知（外层做节流），否则玩家第一次没看到提示就再也不知道怎么转视角
    if (this.actions.lockFail) this.actions.lockFail();
  }

  /** 指针是否在游戏画布范围内（无锁定兜底转视角用） */
  _overCanvas(e) {
    const c = this.canvas;
    if (!c) return false;
    const r = c.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  releaseLock() {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch (e) {
        /* ignore */
      }
    }
  }

  reset() {
    this.keys = Object.create(null);
    this.lookX = 0;
    this.lookY = 0;
    this.dragging = false;
    this.fireDown = false;
    this.aimDown = false;
    this.sprintTouch = false;
    this._touchJump = false;
    this.joystick.x = 0;
    this.joystick.y = 0;
    if (this._setJoystick) this._setJoystick(0, 0);
  }

  _bind() {
    const GAME_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"];
    window.addEventListener("keydown", (e) => {
      if (!this.enabled) return;
      if (GAME_KEYS.includes(e.code)) e.preventDefault();
      if (e.repeat) {
        this.keys[e.code] = true;
        return;
      }
      this.keys[e.code] = true;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (this.actions.pause) this.actions.pause();
      } else if (e.code === "KeyR") {
        if (this.actions.reload) this.actions.reload();
      } else if (e.code === "KeyQ") {
        if (this.actions.ultimate) this.actions.ultimate();
      } else if (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3" || e.code === "Digit4" || e.code === "Digit5") {
        if (this.actions.switchWeapon) this.actions.switchWeapon(Number(e.code.slice(5)) - 1);
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });
    window.addEventListener("blur", () => this.reset());

    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.actions.lockChange) this.actions.lockChange(this.locked);
    });

    document.addEventListener("pointerlockerror", () => this._onLockFail());

    document.addEventListener("mousemove", (e) => {
      if (!this.enabled) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (this.locked || this.dragging) {
        this.lookX += mx;
        this.lookY += my;
        return;
      }
      // 无指针锁定（iframe / 权限不足 / Esc 解锁）时：
      // 指针在画面内移动就直接转视角，保证任何环境都能旋转
      if (this._overCanvas(e)) {
        this.lookX += mx * 0.9;
        this.lookY += my * 0.9;
      }
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.enabled) return;
      if (e.pointerType === "touch") {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* ignore */
        }
        return;
      }
      if (e.button === 0) {
        this.fireDown = true;
        if (!this.locked) {
          this.requestLock();
          this.dragging = true;
          e.preventDefault();
        }
      } else if (e.button === 2) {
        this.aimDown = true;
        this.dragging = true; // 右键拖动也能转视角
        if (!this.locked) this.requestLock();
        e.preventDefault();
      }
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.enabled || !this.dragging || e.pointerType !== "touch") return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.lookX += dx * 1.3;
      this.lookY += dy * 1.3;
      e.preventDefault();
    });
    const stopDrag = () => {
      this.dragging = false;
      this.fireDown = false;
      this.aimDown = false;
    };
    this.canvas.addEventListener("pointerup", stopDrag);
    this.canvas.addEventListener("pointercancel", stopDrag);
    window.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "touch") {
        this.dragging = false;
        this.fireDown = false;
        this.aimDown = false;
      }
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    // 滚轮切换武器
    this.canvas.addEventListener(
      "wheel",
      (e) => {
        if (!this.enabled) return;
        if (this.actions.cycleWeapon) this.actions.cycleWeapon(e.deltaY > 0 ? 1 : -1);
        e.preventDefault();
      },
      { passive: false }
    );
  }
}
