import * as THREE from 'three';

export class JellyWobbleController {
  constructor({ canvas, camera, controls, cavity, cupGroup }) {
    Object.assign(this, { canvas, camera, controls, cavity, cupGroup });

    this.cupPos = new THREE.Vector2(0, 0);
    this.cupVel = new THREE.Vector2(0, 0);
    this.targetPos = new THREE.Vector2(0, 0);

    this.cupTilt = new THREE.Vector2(0, 0);
    this.tiltVel = new THREE.Vector2(0, 0);

    this.wobble = new THREE.Vector2(0, 0);
    this.wobbleVel = new THREE.Vector2(0, 0);

    this.isDraggingCup = false;
    this.isHoveringCup = false;
    this.slideLocked = false;
    this.stirMode = false;
    this.isStirring = false;
    this._onStirMove = null;
    this._onStirEnd = null;
    this.activePointerId = null;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.65);
    this.stirPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
    this.dragStartHit = new THREE.Vector3();
    this.dragStartCupPos = new THREE.Vector2();
    this.lastWorldHit = new THREE.Vector3();

    this.time = 0;
    this._onHoverChange = null;
    this._onDragChange = null;
    this._onShake = null;

    this._bindEvents();
  }

  setCavity(cavity) {
    this.cavity = cavity;
  }

  setSlideLocked(locked) {
    this.slideLocked = Boolean(locked);
    if (this.slideLocked && (this.isDraggingCup || this.isStirring)) {
      this.isDraggingCup = false;
      this.isStirring = false;
      this.activePointerId = null;
      this.controls.enabled = true;
      this.canvas.dataset.cup = '';
      this._onDragChange?.(false);
      this._onStirEnd?.();
    }
  }

  setStirMode(enabled, { onStirMove, onStirEnd } = {}) {
    this.stirMode = Boolean(enabled);
    if (onStirMove !== undefined) this._onStirMove = onStirMove;
    if (onStirEnd !== undefined) this._onStirEnd = onStirEnd;
    if (!this.stirMode && this.isStirring) {
      this.isStirring = false;
      this.activePointerId = null;
      this.controls.enabled = true;
      this.canvas.dataset.cup = this.isHoveringCup ? 'hover' : '';
      this._onStirEnd?.();
    }
  }

  onStateChange({ onHover, onDrag, onShake }) {
    if (onHover !== undefined) this._onHoverChange = onHover;
    if (onDrag !== undefined) this._onDragChange = onDrag;
    if (onShake !== undefined) this._onShake = onShake;
  }

  _updateNDC(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  _hitTestCup(clientX, clientY) {
    this._updateNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const ray = this.raycaster.ray;

    // Sample points along ray against cup tapered cylinder profile
    const maxR = (this.cavity?.outerRadiusTop ?? 1.05) * 1.02;
    const h = (this.cavity?.height ?? 1.5) + 0.16;

    // Quick bounding sphere / AABB test
    const center = new THREE.Vector3(this.cupPos.x, h * 0.5, this.cupPos.y);
    const sphere = new THREE.Sphere(center, Math.max(maxR, h * 0.65) + 0.15);
    if (!ray.intersectsSphere(sphere)) return false;

    const pt = new THREE.Vector3();
    for (let t = 0.8; t <= 14.0; t += 0.06) {
      ray.at(t, pt);
      if (pt.y >= -0.05 && pt.y <= h) {
        const dx = pt.x - this.cupPos.x;
        const dz = pt.z - this.cupPos.y;
        const rAllowed = this.cavity
          ? this.cavity.getInnerRadius(THREE.MathUtils.clamp(pt.y, 0, this.cavity.height)) + 0.16
          : maxR;
        if (Math.hypot(dx, dz) <= rAllowed) {
          return true;
        }
      }
    }
    return false;
  }

  _intersectDragPlane(clientX, clientY, outVec, plane = this.groundPlane) {
    this._updateNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.ray.intersectPlane(plane, outVec);
  }

  _bindEvents() {
    this._handlePointerDown = (e) => {
      if (this.slideLocked) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (this._hitTestCup(e.clientX, e.clientY)) {
        if (this.stirMode) {
          this.isStirring = true;
          this.activePointerId = e.pointerId;
          this.controls.enabled = false;
          this.canvas.dataset.cup = 'stir';
          const hit = new THREE.Vector3();
          if (this._intersectDragPlane(e.clientX, e.clientY, hit, this.stirPlane)) {
            this._onStirMove?.(hit.x - this.cupPos.x, hit.z - this.cupPos.y);
          }
          return;
        }

        this.isDraggingCup = true;
        this.activePointerId = e.pointerId;
        this.controls.enabled = false;
        this.canvas.dataset.cup = 'held';

        if (this._intersectDragPlane(e.clientX, e.clientY, this.dragStartHit)) {
          this.dragStartCupPos.copy(this.cupPos);
          this.lastWorldHit.copy(this.dragStartHit);
        }
        this._onDragChange?.(true);
      }
    };

    this._handlePointerMove = (e) => {
      if (this.isStirring && e.pointerId === this.activePointerId) {
        const hit = new THREE.Vector3();
        if (this._intersectDragPlane(e.clientX, e.clientY, hit, this.stirPlane)) {
          this._onStirMove?.(hit.x - this.cupPos.x, hit.z - this.cupPos.y);
        }
        return;
      }

      if (this.isDraggingCup && e.pointerId === this.activePointerId) {
        const hit = new THREE.Vector3();
        if (this._intersectDragPlane(e.clientX, e.clientY, hit)) {
          const dx = hit.x - this.dragStartHit.x;
          const dz = hit.z - this.dragStartHit.z;
          let tx = this.dragStartCupPos.x + dx;
          let tz = this.dragStartCupPos.y + dz;

          // Smooth tanh clamp so the cup glides gently and stays framed
          const dist = Math.hypot(tx, tz);
          const maxOffset = 0.68;
          if (dist > 0.0001) {
            const clamped = Math.tanh(dist / maxOffset) * maxOffset;
            tx = (tx / dist) * clamped;
            tz = (tz / dist) * clamped;
          }
          this.targetPos.set(tx, tz);
        }
        return;
      }

      const hovering = this._hitTestCup(e.clientX, e.clientY);
      if (hovering !== this.isHoveringCup) {
        this.isHoveringCup = hovering;
        this.canvas.dataset.cup = hovering ? 'hover' : '';
        this._onHoverChange?.(hovering);
      }
    };

    this._handlePointerUp = (e) => {
      if (this.isStirring) {
        if (e.pointerId !== undefined && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
          return;
        }
        this.isStirring = false;
        this.activePointerId = null;
        this.controls.enabled = true;
        this.canvas.dataset.cup = this.isHoveringCup ? 'hover' : '';
        this._onStirEnd?.();
        return;
      }

      if (!this.isDraggingCup) return;
      if (e.pointerId !== undefined && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
        return;
      }
      this.isDraggingCup = false;
      this.activePointerId = null;
      this.controls.enabled = true;
      this.targetPos.set(0, 0);
      this.canvas.dataset.cup = this.isHoveringCup ? 'hover' : '';
      this._onDragChange?.(false);
    };

    this._handleKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        this.shake(1.0);
      } else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
        e.preventDefault();
        const boost = e.shiftKey ? 1.8 : 1.0;
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        forward.y = 0;
        forward.normalize();
        const right = new THREE.Vector3(-forward.z, 0, forward.x);

        const impulse = new THREE.Vector2();
        if (key === 'arrowleft') impulse.addScaledVector(new THREE.Vector2(right.x, right.z), -2.4 * boost);
        if (key === 'arrowright') impulse.addScaledVector(new THREE.Vector2(right.x, right.z), 2.4 * boost);
        if (key === 'arrowup') impulse.addScaledVector(new THREE.Vector2(forward.x, forward.z), 2.4 * boost);
        if (key === 'arrowdown') impulse.addScaledVector(new THREE.Vector2(forward.x, forward.z), -2.4 * boost);
        this.nudge(impulse.x, impulse.y);
      }
    };

    this.canvas.addEventListener('pointerdown', this._handlePointerDown, { capture: true });
    window.addEventListener('pointermove', this._handlePointerMove);
    window.addEventListener('pointerup', this._handlePointerUp);
    window.addEventListener('pointercancel', this._handlePointerUp);
    window.addEventListener('keydown', this._handleKeyDown);
  }

  shake(strength = 1.0, notify = true) {
    const angle = Math.random() * Math.PI * 2;
    this.cupVel.x += Math.cos(angle) * 2.65 * strength;
    this.cupVel.y += Math.sin(angle) * 2.65 * strength;
    this.wobbleVel.x += Math.cos(angle + 0.5) * 6.25 * strength;
    this.wobbleVel.y += Math.sin(angle + 0.5) * 6.25 * strength;
    this.tiltVel.x += Math.cos(angle) * 1.82 * strength;
    this.tiltVel.y += Math.sin(angle) * 1.82 * strength;
    if (notify) {
      this._onShake?.(strength);
    }
  }

  nudge(ix, iz) {
    this.cupVel.x += ix;
    this.cupVel.y += iz;
    this.wobbleVel.x -= ix * 2.15;
    this.wobbleVel.y -= iz * 2.15;
  }

  update(dt, { skipSlide = false } = {}) {
    const stepDt = Math.min(dt, 0.033);
    this.time += stepDt;

    // 1. Cup sliding spring-damper across table plane
    let ax = 0;
    let az = 0;
    if (!skipSlide) {
      const cupStiffness = this.isDraggingCup ? 190.0 : 54.0;
      const cupDamping = this.isDraggingCup ? 20.0 : 9.2;
      ax = (this.targetPos.x - this.cupPos.x) * cupStiffness - this.cupVel.x * cupDamping;
      az = (this.targetPos.y - this.cupPos.y) * cupStiffness - this.cupVel.y * cupDamping;

      this.cupVel.x += ax * stepDt;
      this.cupVel.y += az * stepDt;
      this.cupPos.x += this.cupVel.x * stepDt;
      this.cupPos.y += this.cupVel.y * stepDt;

      this.cupGroup.position.set(this.cupPos.x, 0, this.cupPos.y);
    }

    // 2. Cup tilt spring driven by acceleration & velocity
    const targetTiltX = THREE.MathUtils.clamp(-this.cupVel.x * 0.068 - ax * 0.004, -0.28, 0.28);
    const targetTiltZ = THREE.MathUtils.clamp(-this.cupVel.y * 0.068 - az * 0.004, -0.28, 0.28);
    const tiltStiff = 120.0;
    const tiltDamp = 14.0;
    this.tiltVel.x += ((targetTiltX - this.cupTilt.x) * tiltStiff - this.tiltVel.x * tiltDamp) * stepDt;
    this.tiltVel.y += ((targetTiltZ - this.cupTilt.y) * tiltStiff - this.tiltVel.y * tiltDamp) * stepDt;
    this.cupTilt.x += this.tiltVel.x * stepDt;
    this.cupTilt.y += this.tiltVel.y * stepDt;

    // 3. Soft-body jelly wobble harmonic oscillator
    const jellyStiff = 165.0;
    const jellyDamp = 2.75;
    const driveX = -ax * 0.098 - this.tiltVel.x * 0.52;
    const driveZ = -az * 0.098 - this.tiltVel.y * 0.52;

    const wax = (0 - this.wobble.x) * jellyStiff - this.wobbleVel.x * jellyDamp + driveX;
    const waz = (0 - this.wobble.y) * jellyStiff - this.wobbleVel.y * jellyDamp + driveZ;
    this.wobbleVel.x += wax * stepDt;
    this.wobbleVel.y += waz * stepDt;
    this.wobble.x = THREE.MathUtils.clamp(this.wobble.x + this.wobbleVel.x * stepDt, -0.72, 0.72);
    this.wobble.y = THREE.MathUtils.clamp(this.wobble.y + this.wobbleVel.y * stepDt, -0.72, 0.72);
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this._handlePointerDown, { capture: true });
    window.removeEventListener('pointermove', this._handlePointerMove);
    window.removeEventListener('pointerup', this._handlePointerUp);
    window.removeEventListener('pointercancel', this._handlePointerUp);
    window.removeEventListener('keydown', this._handleKeyDown);
  }
}
