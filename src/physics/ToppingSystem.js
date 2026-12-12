import * as THREE from 'three';
import { TOPPING_MAP } from '../config/ingredients.js';
import { createToppingMesh } from '../scene/FruitFactory.js';

export const MAX_TOPPINGS = 100;
const LINEAR_FALL_SPEED = 3.4;
const GOLDEN_ANGLE = 2.399963229728653;

function resolvePhysicsDef(type) {
  const base = TOPPING_MAP[type];
  if (base) {
    return {
      buoyancyMode: base.buoyancyMode ?? 'suspend',
      density: base.density ?? 1.0,
      buoyancy: base.buoyancy ?? 0.5,
      sinkAccel: base.sinkAccel ?? 5.4,
      suspendFrac: base.suspendFrac ?? 0.5,
      waterlineOffset: base.waterlineOffset ?? -0.03,
      squishiness: base.squishiness ?? 0.45,
      restitution: base.restitution ?? 0.25,
      radius: base.radius ?? 0.15,
      scale: base.scale ?? [1, 1, 1],
      spawnCount: base.spawnCount ?? 1,
      isPopping: Boolean(base.isPopping)
    };
  }

  // Fallback for preset-only types (e.g., pineapple)
  return {
    buoyancyMode: 'suspend',
    density: 1.01,
    buoyancy: 0.58,
    sinkAccel: 5.0,
    suspendFrac: 0.58,
    waterlineOffset: -0.03,
    squishiness: 0.45,
    restitution: 0.22,
    radius: 0.16,
    scale: [1, 1, 1],
    spawnCount: 1,
    isPopping: false
  };
}

function createItemState({
  type,
  mesh,
  geometry,
  material,
  sharedGeometry,
  pos,
  rot,
  vel,
  rotVel,
  def,
  scale,
  lagOffset,
  variant,
  falling,
  submerged,
  age,
  popEnergy,
  nextPopTimer
}) {
  if (geometry && !geometry.boundingSphere) geometry.computeBoundingSphere();
  const maxScale = Math.max(scale?.[0] ?? 1, scale?.[1] ?? 1, scale?.[2] ?? 1);
  const boundR = (geometry?.boundingSphere?.radius ?? def.radius) * maxScale;
  const wallRadius = Math.max(def.radius * maxScale, Math.min(boundR * 0.96, def.radius * maxScale * 1.28));

  return {
    type,
    mesh,
    geometry,
    material,
    sharedGeometry: Boolean(sharedGeometry),
    pos: pos.clone(),
    prevPos: pos.clone(),
    renderPos: pos.clone(),
    vel: vel ?? new THREE.Vector3(),
    rot,
    rotVel: rotVel ?? new THREE.Vector3(),
    buoyancy: def.buoyancy,
    buoyancyMode: def.buoyancyMode,
    sinkAccel: def.sinkAccel,
    suspendFrac: def.suspendFrac,
    waterlineOffset: def.waterlineOffset,
    squishiness: def.squishiness,
    restitution: def.restitution,
    radius: def.radius,
    wallRadius,
    scale: [...scale],
    squish: 0,
    squishVel: 0,
    lagOffset,
    variant,
    falling,
    fallSpeed: LINEAR_FALL_SPEED,
    submerged,
    age,
    popEnergy,
    nextPopTimer
  };
}

export class ToppingSystem {
  constructor(parentGroup) {
    this.parentGroup = parentGroup;
    this.group = new THREE.Group();
    this.group.name = 'DynamicToppings';
    this.parentGroup.add(this.group);

    this.items = [];
    this._variantCounter = 0;
    this._spawnAngle = 0;
    this._tmpSurfCol = new THREE.Color();
    this._tmpSurfAbs = new THREE.Color();
    this._tmpJellyCol = new THREE.Color();
  }

  _getFloorY(cavity, item) {
    const baseFloor = Math.max(0.04, cavity?.liquidFloorY ?? 0.04);
    const effR = item.wallRadius ?? item.radius;
    return baseFloor + effR * 0.92;
  }

  _getMaxSafeRadial(cavity, y, angle, effR) {
    const dyFracs = [-0.75, -0.45, 0.0, 0.45, 0.75];
    const sliceFracs = [0.662, 0.893, 1.0, 0.893, 0.662];
    const h = Math.max(0.1, cavity.height);
    let minLimit = Infinity;

    for (let k = 0; k < 5; k++) {
      const ys = THREE.MathUtils.clamp(y + dyFracs[k] * effR, 0.01, h);
      const yNorm = ys / h;
      const innerR = cavity.getInnerRadius(ys);
      const rSlice = effR * sliceFracs[k];
      let polyMin = 1.0;
      if (cavity.getPolygonScale) {
        const dAng = Math.min(0.26, rSlice / Math.max(0.18, innerR));
        polyMin = Math.min(
          cavity.getPolygonScale(angle, yNorm),
          cavity.getPolygonScale(angle - dAng, yNorm),
          cavity.getPolygonScale(angle + dAng, yNorm)
        );
      }
      const limit = innerR * polyMin - 0.026 - rSlice;
      if (limit < minLimit) minLimit = limit;
    }

    return Math.max(0.0, minLimit);
  }

  _enforceCavityBounds(item, cavity, { allowSlopeLift = false, targetPos = item.pos } = {}) {
    const floorY = this._getFloorY(cavity, item);
    if (targetPos.y < floorY) {
      targetPos.y = floorY;
      if (targetPos === item.pos && item.falling) {
        item.falling = false;
        item.vel.y = 0;
        item.prevPos.copy(item.pos);
      }
    }

    if (targetPos === item.pos && !item.falling && (item.age > 0.55 || item.submerged) && targetPos.y > cavity.height + 0.08) {
      targetPos.y = cavity.height + 0.08;
    }

    if (targetPos.y < cavity.height + 0.12) {
      const sy = THREE.MathUtils.clamp(1.0 - item.squish, 0.66, 1.24);
      const squishHoriz = Math.min(1.16, Math.max(1.0, 1.0 / Math.sqrt(sy)));
      const effR = (item.wallRadius ?? item.radius) * squishHoriz;

      const clampXZAtCurrentY = () => {
        const radial = Math.hypot(targetPos.x, targetPos.z);
        const angle = radial > 1e-4 ? Math.atan2(targetPos.z, targetPos.x) : item.lagOffset * 6.28318;
        const maxR = this._getMaxSafeRadial(cavity, targetPos.y, angle, effR);
        if (radial > maxR) {
          const overshoot = radial - maxR;
          if (maxR > 0.001 && radial > 1e-4) {
            const s = maxR / radial;
            targetPos.x *= s;
            targetPos.z *= s;
          } else {
            targetPos.x = 0;
            targetPos.z = 0;
          }
          return overshoot;
        }
        return 0;
      };

      const overshoot = clampXZAtCurrentY();
      if (allowSlopeLift && overshoot > 0.003 && targetPos.y < cavity.height - 0.02) {
        const yCur = Math.max(0.02, targetPos.y);
        const yAbove = Math.min(cavity.height, targetPos.y + 0.09);
        if (cavity.getInnerRadius(yAbove) > cavity.getInnerRadius(yCur) + 0.004) {
          targetPos.y = Math.min(cavity.height + 0.06, targetPos.y + Math.min(0.036, overshoot * 0.58));
          clampXZAtCurrentY();
        }
      }
    }
  }

  _resolvePairwiseStep(cavity, packScale, relax, hasLiquid, detectImpact = false) {
    const count = this.items.length;
    const h = Math.max(0.1, cavity.height);

    for (let i = 0; i < count; i++) {
      const a = this.items[i];
      if (a.falling) continue;
      const aFloor = this._getFloorY(cavity, a);
      const aRad = Math.hypot(a.pos.x, a.pos.z);
      const aInner = cavity.getInnerRadius(THREE.MathUtils.clamp(a.pos.y, 0.02, h));

      for (let j = i + 1; j < count; j++) {
        const b = this.items[j];
        if (b.falling) continue;

        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const dz = b.pos.z - a.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        const minDist = (a.radius + b.radius) * packScale;

        if (dist < minDist) {
          let nx, ny, nz;
          if (dist > 0.0001) {
            nx = dx / dist;
            ny = dy / dist;
            nz = dz / dist;
          } else {
            const ang = (a.lagOffset + b.lagOffset) * 6.28318;
            nx = Math.cos(ang) * 0.25;
            ny = 0.94;
            nz = Math.sin(ang) * 0.25;
          }

          if (detectImpact) {
            const relVn = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny + (b.vel.z - a.vel.z) * nz;
            if (relVn < -0.85) {
              const jiggle = Math.min(3.4, -relVn * 1.1);
              a.squishVel += jiggle * a.squishiness;
              b.squishVel += jiggle * b.squishiness;
            }
          }

          const push = (minDist - dist) * relax;
          const bFloor = this._getFloorY(cavity, b);
          const aGrounded = a.pos.y <= aFloor + 0.04;
          const bGrounded = b.pos.y <= bFloor + 0.04;

          let wa = 0.5;
          let wb = 0.5;
          if (aGrounded && !bGrounded) {
            wa = 0.12;
            wb = 0.88;
          } else if (bGrounded && !aGrounded) {
            wa = 0.88;
            wb = 0.12;
          }

          const aFloat = a.buoyancyMode === 'float' || (a.buoyancyMode === 'fizz' && a.popEnergy > 0.12);
          const bFloat = b.buoyancyMode === 'float' || (b.buoyancyMode === 'fizz' && b.popEnergy > 0.12);
          const aSink = a.buoyancyMode === 'sink';
          const bSink = b.buoyancyMode === 'sink';
          const opposingVertical = hasLiquid && ((aFloat && bSink) || (bFloat && aSink));

          const horizMul = opposingVertical ? 1.30 : 1.0;
          const vertMul = opposingVertical ? 0.26 : 1.0;

          a.pos.x -= nx * push * wa * horizMul;
          a.pos.z -= nz * push * wa * horizMul;
          b.pos.x += nx * push * wb * horizMul;
          b.pos.z += nz * push * wb * horizMul;

          // Attenuate horizontal roll-off when pressed near narrow glass walls so piles lift instead of clipping
          const bRad = Math.hypot(b.pos.x, b.pos.z);
          const bInner = cavity.getInnerRadius(THREE.MathUtils.clamp(b.pos.y, 0.02, h));
          const edgeRatio = Math.max(aRad / Math.max(0.08, aInner), bRad / Math.max(0.08, bInner));
          const minInnerHere = Math.min(aInner, bInner);

          if (Math.abs(ny) > 0.60) {
            const hLen = Math.hypot(nx, nz);
            let hx, hz;
            if (hLen > 0.05) {
              hx = nx / hLen;
              hz = nz / hLen;
            } else {
              const rollAngle = (a.lagOffset + b.lagOffset) * 6.28318;
              hx = Math.cos(rollAngle);
              hz = Math.sin(rollAngle);
            }
            const wallAtten = edgeRatio > 0.55 ? 0.35 : 1.0;
            const rollPush = push * 0.68 * wallAtten;
            a.pos.x -= hx * rollPush * wa;
            a.pos.z -= hz * rollPush * wa;
            b.pos.x += hx * rollPush * wb;
            b.pos.z += hz * rollPush * wb;
          }

          const airborne = hasLiquid && (!a.submerged || !b.submerged);
          if (!airborne) {
            const narrowLift = edgeRatio > 0.55 && minInnerHere < 0.58 && (aGrounded || bGrounded) ? 1.35 : 1.0;
            a.pos.y -= ny * push * wa * vertMul * narrowLift;
            b.pos.y += ny * push * wb * vertMul * narrowLift;
          }
        }
      }
    }
  }

  snapToCavity(cavity) {
    if (!cavity || this.items.length === 0) return;
    const count = this.items.length;
    const densityT = THREE.MathUtils.clamp((count - 24) / 76, 0, 1);
    const packScale = THREE.MathUtils.lerp(0.82, 0.56, densityT);

    for (let iter = 0; iter < 6; iter++) {
      this._resolvePairwiseStep(cavity, packScale, 0.38, true, false);
      for (let i = 0; i < count; i++) {
        this._enforceCavityBounds(this.items[i], cavity, { allowSlopeLift: true });
      }
    }
    for (let i = 0; i < count; i++) {
      const item = this.items[i];
      item.prevPos.copy(item.pos);
      item.renderPos.copy(item.pos);
      item.mesh.position.copy(item.renderPos);
    }
  }

  detachMeshesForOutgoing() {
    const meshes = [];
    const materials = [];
    for (const item of this.items) {
      this.group.remove(item.mesh);
      meshes.push(item.mesh);
      materials.push(item.material);
    }
    this.items = [];
    return { meshes, materials };
  }

  fillSurfaceFloaters(outVec4s, waterSurfaceY, maxCount = 8) {
    let n = 0;
    const isSurfaceToucher = (item) =>
      !item.falling && Math.abs(item.renderPos.y - waterSurfaceY) < item.radius * 1.75;

    // Prioritize dedicated floaters (ice, lemon, mint) first, then suspenders/fizzers near surface
    for (let pass = 0; pass < 2 && n < maxCount; pass++) {
      for (let i = 0; i < this.items.length && n < maxCount; i++) {
        const item = this.items[i];
        const isFloatMode = item.buoyancyMode === 'float';
        if ((pass === 0 && !isFloatMode) || (pass === 1 && isFloatMode)) continue;
        if (!isSurfaceToucher(item)) continue;

        const distFrac = Math.abs(item.renderPos.y - waterSurfaceY) / Math.max(0.05, item.radius * 1.75);
        let weight = THREE.MathUtils.clamp(1.0 - distFrac, 0, 1);
        if (item.type === 'ice' || item.type === 'lemon' || item.type === 'mint') {
          weight = Math.max(weight, 0.65);
        }
        const horizScale = Math.max(item.scale[0], item.scale[2]);
        outVec4s[n].set(item.renderPos.x, item.renderPos.z, item.radius * horizScale, weight);
        n++;
      }
    }
    return n;
  }

  clear() {
    for (const item of this.items) {
      this.group.remove(item.mesh);
      if (!item.sharedGeometry) {
        item.geometry.dispose();
      }
      item.material.dispose();
    }
    this.items = [];
  }

  getCount() {
    return this.items.length;
  }

  getDisplacementFill() {
    if (this.items.length === 0) return 0;
    let volSum = 0;
    for (const item of this.items) {
      volSum += Math.pow(item.radius, 3) * 4.188;
    }
    return Math.min(0.14, volSum * 0.24);
  }

  _addSettledTopping(type, preset, meshOptions, position, rotation, state) {
    const { mesh, geometry, material, sharedGeometry } = createToppingMesh(type, preset, meshOptions);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    this.group.add(mesh);
    this.items.push(createItemState({
      type, mesh, geometry, material, sharedGeometry,
      pos: new THREE.Vector3(...position),
      rot: new THREE.Euler(...rotation),
      ...state,
      falling: false, submerged: true, age: 1.5, popEnergy: 0, nextPopTimer: 0
    }));
  }

  loadFromPreset(preset) {
    this.clear();
    for (const spec of preset.fruits ?? []) {
      const def = resolvePhysicsDef(spec.type);
      this._addSettledTopping(spec.type, preset, {
        lagOffset: spec.lagOffset ?? 0,
        scale: spec.scale
      }, spec.position, spec.rotation, {
        def, scale: spec.scale ?? def.scale, lagOffset: spec.lagOffset ?? 0, variant: 0
      });
    }
  }

  dropTopping(type, cavity, fillLevel, preset, countOverride) {
    if (!TOPPING_MAP[type]) {
      return { added: 0, full: this.items.length >= MAX_TOPPINGS, count: this.items.length, max: MAX_TOPPINGS };
    }

    const remaining = MAX_TOPPINGS - this.items.length;
    if (remaining <= 0) {
      return { added: 0, full: true, count: this.items.length, max: MAX_TOPPINGS };
    }

    const def = resolvePhysicsDef(type);
    const desired = countOverride ?? def.spawnCount ?? 1;
    const count = Math.min(desired, remaining);
    const neckInnerR = Math.min(
      cavity.getInnerRadius(cavity.height),
      cavity.getInnerRadius(cavity.height * 0.82)
    );
    const maxSpawnR = Math.max(0.06, neckInnerR * 0.66 - def.radius * 0.90);

    for (let i = 0; i < count; i++) {
      const variant = type === 'popping_candy'
        ? (this._variantCounter++) % 5
        : (this._variantCounter++) % 2;
      const lagOffset = Math.random();
      const { mesh, geometry, material, sharedGeometry } = createToppingMesh(type, preset, {
        lagOffset,
        variant,
        scale: def.scale
      });

      this._spawnAngle += GOLDEN_ANGLE + (Math.random() - 0.5) * 0.32;
      const r = (0.20 + 0.80 * Math.sqrt(Math.random())) * maxSpawnR;
      const startX = Math.cos(this._spawnAngle) * r;
      const startZ = Math.sin(this._spawnAngle) * r;
      const startY = cavity.height + 0.16 + i * 0.048;

      const rot = new THREE.Euler(
        type === 'mint' ? (Math.random() - 0.5) * 0.35 : (Math.random() - 0.5) * 1.4,
        Math.random() * Math.PI * 2,
        type === 'mint' ? (Math.random() - 0.5) * 0.35 : (Math.random() - 0.5) * 1.4
      );

      mesh.position.set(startX, startY, startZ);
      mesh.rotation.copy(rot);
      this.group.add(mesh);

      const surfaceY = fillLevel * cavity.height;
      const p = new THREE.Vector3(startX, startY, startZ);
      const alreadySubmerged = fillLevel >= 0.04 && startY - def.radius * 0.35 <= surfaceY;
      this.items.push(
        createItemState({
          type,
          mesh,
          geometry,
          material,
          sharedGeometry,
          pos: p,
          rot,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.18,
            -LINEAR_FALL_SPEED,
            (Math.random() - 0.5) * 0.18
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 2.6,
            (Math.random() - 0.5) * 2.8,
            (Math.random() - 0.5) * 2.6
          ),
          def,
          scale: def.scale,
          lagOffset,
          variant,
          falling: !alreadySubmerged,
          submerged: alreadySubmerged,
          age: 0,
          popEnergy: def.isPopping ? 1.0 : 0.0,
          nextPopTimer: def.isPopping ? 0.06 + Math.random() * 0.25 : 0.0
        })
      );
    }

    return {
      added: count,
      full: this.items.length >= MAX_TOPPINGS,
      count: this.items.length,
      max: MAX_TOPPINGS
    };
  }

  reignitePopping(boost = 0.85) {
    for (const item of this.items) {
      if (item.type === 'popping_candy') {
        item.popEnergy = Math.max(item.popEnergy, boost);
        item.nextPopTimer = Math.min(item.nextPopTimer, 0.08 + Math.random() * 0.28);
      }
    }
  }

  _getEntryPlungeVel(item) {
    if (item.buoyancyMode === 'sink') return -2.65;
    if (item.buoyancyMode === 'suspend') return -2.20;
    if (item.buoyancyMode === 'fizz') return -1.20;
    if (item.type === 'ice') return -2.0;
    if (item.type === 'lemon') return -1.6;
    return -0.95;
  }

  update(
    dt,
    {
      cavity,
      fillLevel,
      liquidCreaminess = 0,
      wobbleController,
      jellyTint,
      waterSurfaceY = null,
      hasLiquidOverride = null,
      surfaceColor = null,
      surfaceAbsorb = null,
      surfaceCream = 0,
      cupPos = null,
      stirState = null,
      onSplash,
      onToppingImpact,
      onPopBurst,
      onFizzBubble
    }
  ) {
    const stepDt = Math.min(dt, 0.033);
    const fallDt = Math.min(dt, 0.08);
    if (stepDt <= 0.0001) return;

    const hasLiquid = fillLevel >= 0.04;
    const surfaceY = hasLiquid ? Math.max(0.05, fillLevel * cavity.height) : 0.03;
    const cream = THREE.MathUtils.clamp(liquidCreaminess, 0, 1);
    const creamDrag = THREE.MathUtils.lerp(3.1, 4.1, cream);

    const wobbleVec = wobbleController.wobble;
    const wobbleVel = wobbleController.wobbleVel;
    const tiltVec = wobbleController.cupTilt;
    const wobbleSpeed = wobbleVel.length();
    const isStirActive = Boolean(stirState?.active && Math.abs(stirState.angularVel) > 0.25);
    const isShaking = wobbleSpeed > 0.30 || wobbleVec.length() > 0.08 || isStirActive;
    const elapsed = wobbleController.time;
    const count = this.items.length;

    const densityT = THREE.MathUtils.clamp((count - 24) / 76, 0, 1);
    const packScale = THREE.MathUtils.lerp(0.85, 0.56, densityT);
    const relax = THREE.MathUtils.lerp(0.42, 0.26, densityT);

    const liveJellyColor = this._tmpJellyCol.setStyle(jellyTint, THREE.LinearSRGBColorSpace);
    const shaderHasLiquid = hasLiquidOverride !== null ? (hasLiquidOverride ? 1.0 : 0.0) : (hasLiquid ? 1.0 : 0.0);
    const shaderWaterY = waterSurfaceY !== null ? waterSurfaceY : surfaceY;
    this._tmpSurfCol.setStyle(surfaceColor ?? jellyTint, THREE.LinearSRGBColorSpace);
    this._tmpSurfAbs.setStyle(surfaceAbsorb ?? jellyTint, THREE.LinearSRGBColorSpace);

    // 1. Drop-In & Underwater Buoyancy Prediction
    for (let i = 0; i < count; i++) {
      const item = this.items[i];
      item.prevPos.copy(item.pos);
      const r = item.radius;
      const floorY = this._getFloorY(cavity, item);

      if (item.falling) {
        item.age += fallDt;
        const prevVy = item.vel.y;
        item.vel.y = Math.max(-5.2, prevVy - 4.5 * fallDt);
        item.pos.y += item.vel.y * fallDt;
        item.pos.x += item.vel.x * fallDt;
        item.pos.z += item.vel.z * fallDt;

        const airDriftDamp = Math.exp(-1.8 * fallDt);
        item.vel.x *= airDriftDamp;
        item.vel.z *= airDriftDamp;

        item.rot.x += item.rotVel.x * fallDt;
        item.rot.y += item.rotVel.y * fallDt;
        item.rot.z += item.rotVel.z * fallDt;

        // Subtle elongation while falling through air
        item.squish += (-0.08 * item.squishiness - item.squish) * Math.min(1.0, fallDt * 12.0);

        if (hasLiquid) {
          if (item.pos.y - r * 0.35 <= surfaceY) {
            item.falling = false;
            item.submerged = true;
            item.vel.y = this._getEntryPlungeVel(item);
            item.squishVel += Math.min(5.0, Math.abs(prevVy) * 1.15) * item.squishiness;
            item.prevPos.copy(item.pos).addScaledVector(item.vel, -stepDt);
            wobbleController.wobbleVel.x += (Math.random() - 0.5) * 0.85;
            wobbleController.wobbleVel.y += (Math.random() - 0.5) * 0.85;
            onSplash?.(item.pos.x, item.pos.z, Math.min(1.0, 0.45 + r * 2.2));
            onToppingImpact?.(item.type, true);
          }
        } else {
          let landed = false;
          if (item.pos.y <= floorY) {
            item.pos.y = floorY;
            const impact = Math.abs(prevVy);
            item.squishVel += Math.min(5.6, impact * 1.35) * item.squishiness;
            item.vel.set(
              (Math.random() - 0.5) * 0.42,
              Math.min(1.65, impact * item.restitution),
              (Math.random() - 0.5) * 0.42
            );
            onToppingImpact?.(item.type, false);
            landed = true;
          } else if (item.pos.y <= cavity.height + 0.20) {
            for (let j = 0; j < count; j++) {
              if (j === i) continue;
              const other = this.items[j];
              if (other.falling) continue;
              if (other.pos.y >= item.pos.y + other.radius * 0.35) continue;
              const dx = item.pos.x - other.pos.x;
              const dy = item.pos.y - other.pos.y;
              const dz = item.pos.z - other.pos.z;
              const minDist = (r + other.radius) * packScale;
              if (dx * dx + dy * dy + dz * dz < minDist * minDist) {
                const impact = Math.abs(prevVy);
                const hLen = Math.hypot(dx, dz);
                let outX, outZ;
                if (hLen > 0.01) {
                  outX = dx / hLen;
                  outZ = dz / hLen;
                } else {
                  const scatterAngle = item.lagOffset * 6.28318;
                  outX = Math.cos(scatterAngle);
                  outZ = Math.sin(scatterAngle);
                }
                item.pos.x += outX * 0.02;
                item.pos.z += outZ * 0.02;
                item.vel.set(
                  outX * 0.85 + (Math.random() - 0.5) * 0.25,
                  Math.min(1.15, impact * item.restitution * 0.72),
                  outZ * 0.85 + (Math.random() - 0.5) * 0.25
                );
                item.squishVel += Math.min(5.2, impact * 1.25) * item.squishiness;
                other.squishVel += Math.min(3.8, impact * 0.65) * other.squishiness;
                landed = true;
                break;
              }
            }
          }
          if (landed) {
            item.falling = false;
            item.prevPos.copy(item.pos).addScaledVector(item.vel, -stepDt);
          }
        }
        continue;
      }

      item.age += stepDt;

      const inWater = hasLiquid && item.pos.y - r * 0.35 <= surfaceY;
      if (inWater && !item.submerged) {
        item.submerged = true;
        item.squishVel += Math.min(4.5, Math.abs(item.vel.y) * 1.1) * item.squishiness;
        wobbleController.wobbleVel.x += (Math.random() - 0.5) * 0.85;
        wobbleController.wobbleVel.y += (Math.random() - 0.5) * 0.85;
        onSplash?.(item.pos.x, item.pos.z, Math.min(1.0, 0.45 + r * 2.2));
        onToppingImpact?.(item.type, true);
      }

      if (!hasLiquid || item.pos.y - r * 0.35 > surfaceY) {
        item.vel.y -= 9.2 * stepDt;
        item.vel.x *= Math.exp(-1.5 * stepDt);
        item.vel.z *= Math.exp(-1.5 * stepDt);
        item.rotVel.multiplyScalar(Math.exp(-2.2 * stepDt));
      } else {
        const mode = item.buoyancyMode;
        const sloshWaveY = (item.pos.x * wobbleVec.x + item.pos.z * wobbleVec.y) * 0.26;
        const maxSloshY = cavity.height + 0.04;

        if (mode === 'sink') {
          item.vel.y -= item.sinkAccel * stepDt;
          if (wobbleSpeed > 1.2) {
            item.vel.y += Math.min(1.6, wobbleSpeed * 0.35) * stepDt;
          }
          item.vel.x += (wobbleVec.x * 1.35 + wobbleVel.x * 0.32) * stepDt;
          item.vel.z += (wobbleVec.y * 1.35 + wobbleVel.y * 0.32) * stepDt;
          if (isShaking) {
            item.rotVel.x += wobbleVel.y * 0.9 * stepDt;
            item.rotVel.z -= wobbleVel.x * 0.9 * stepDt;
          }
          item.vel.multiplyScalar(Math.exp(-creamDrag * stepDt));
          item.rotVel.multiplyScalar(Math.exp(-4.6 * stepDt));
        } else if (mode === 'suspend') {
          const span = Math.max(0, surfaceY - floorY - r * 0.45);
          const frac = THREE.MathUtils.clamp(
            item.suspendFrac + cream * 0.07 + (item.lagOffset - 0.5) * 0.14,
            0.18,
            0.80
          );
          const targetY = Math.min(
            maxSloshY,
            floorY + frac * span + Math.sin(elapsed * 1.35 + item.lagOffset * 6.28) * 0.018 + sloshWaveY
          );
          const springK = targetY > item.pos.y ? 6.8 : 4.4;
          item.vel.y += (targetY - item.pos.y) * springK * stepDt;
          item.vel.x += (wobbleVec.x * 1.75 + wobbleVel.x * 0.40) * stepDt;
          item.vel.z += (wobbleVec.y * 1.75 + wobbleVel.y * 0.40) * stepDt;
          if (isShaking) {
            item.rotVel.x += wobbleVel.y * 0.9 * stepDt;
            item.rotVel.z -= wobbleVel.x * 0.9 * stepDt;
          }
          item.vel.multiplyScalar(Math.exp(-(creamDrag + 0.8) * stepDt));
          item.rotVel.multiplyScalar(Math.exp(-4.8 * stepDt));
        } else if (mode === 'float') {
          const targetY = Math.min(
            maxSloshY,
            Math.max(floorY, surfaceY + item.waterlineOffset)
              + Math.sin(elapsed * 1.85 + item.lagOffset * 6.28) * 0.010
              + sloshWaveY
          );
          const springK = targetY > item.pos.y ? 17.5 : 8.5;
          item.vel.y += (targetY - item.pos.y) * springK * stepDt;
          item.vel.x += (wobbleVec.x * 2.05 + wobbleVel.x * 0.45) * stepDt;
          item.vel.z += (wobbleVec.y * 2.05 + wobbleVel.y * 0.45) * stepDt;
          if (isShaking) {
            item.rotVel.x += wobbleVel.y * 0.9 * stepDt;
            item.rotVel.z -= wobbleVel.x * 0.9 * stepDt;
          }
          item.vel.multiplyScalar(Math.exp(-(creamDrag + 1.1) * stepDt));
          item.rotVel.multiplyScalar(Math.exp(-5.0 * stepDt));
        } else {
          // 'fizz' dynamic CO2 buoyancy (popping_candy)
          if (item.popEnergy > 0.12) {
            const span = Math.max(0, surfaceY - floorY - r * 0.35);
            const liftT = THREE.MathUtils.smoothstep(item.popEnergy, 0.12, 0.45);
            const lowY = floorY + 0.25 * span;
            const highY = Math.max(floorY, surfaceY - r * 0.12);
            const targetY = Math.min(
              maxSloshY,
              THREE.MathUtils.lerp(lowY, highY, liftT)
                + Math.sin(elapsed * 2.1 + item.lagOffset * 6.28) * 0.012
                + sloshWaveY
            );
            item.vel.y += (targetY - item.pos.y) * 14.0 * stepDt;
            item.vel.x += (wobbleVec.x * 1.85 + wobbleVel.x * 0.42) * stepDt;
            item.vel.z += (wobbleVec.y * 1.85 + wobbleVel.y * 0.42) * stepDt;
            if (isShaking) {
              item.rotVel.x += wobbleVel.y * 0.9 * stepDt;
              item.rotVel.z -= wobbleVel.x * 0.9 * stepDt;
            }
            item.vel.multiplyScalar(Math.exp(-(creamDrag + 0.9) * stepDt));
            item.rotVel.multiplyScalar(Math.exp(-4.8 * stepDt));
          } else {
            item.vel.y -= item.sinkAccel * stepDt;
            item.vel.x += (wobbleVec.x * 1.35 + wobbleVel.x * 0.32) * stepDt;
            item.vel.z += (wobbleVec.y * 1.35 + wobbleVel.y * 0.32) * stepDt;
            if (isShaking) {
              item.rotVel.x += wobbleVel.y * 0.9 * stepDt;
              item.rotVel.z -= wobbleVel.x * 0.9 * stepDt;
            }
            item.vel.multiplyScalar(Math.exp(-creamDrag * stepDt));
            item.rotVel.multiplyScalar(Math.exp(-4.8 * stepDt));
          }

          if (item.popEnergy > 0.04) {
            item.popEnergy = Math.max(0, item.popEnergy - 0.045 * stepDt);
            item.nextPopTimer -= stepDt;
            if (item.nextPopTimer <= 0) {
              item.nextPopTimer = (0.18 + Math.random() * 0.55) / Math.max(0.28, item.popEnergy);
              item.vel.y += 1.0 + Math.random() * 0.72;
              item.vel.x += (Math.random() - 0.5) * 0.45;
              item.vel.z += (Math.random() - 0.5) * 0.45;
              item.squishVel += 1.6 * item.squishiness;
              item.rotVel.set(
                (Math.random() - 0.5) * 8.0,
                (Math.random() - 0.5) * 8.0,
                (Math.random() - 0.5) * 8.0
              );
              onPopBurst?.(item.pos.x, Math.max(item.pos.y, surfaceY), item.pos.z, item.variant);
              onFizzBubble?.(item.pos.x, Math.max(0.08, item.pos.y - 0.05), item.pos.z, item.variant);
              onSplash?.(item.pos.x, item.pos.z, 0.25);
            }
          }
        }
      }

      if (stirState?.active && item.submerged) {
        const omega = stirState.angularVel;
        if (Math.abs(omega) > 0.25) {
          // Tangential swirl velocity around cup axis (-z, +x)
          item.vel.x += -item.pos.z * omega * 0.72 * stepDt;
          item.vel.z += item.pos.x * omega * 0.72 * stepDt;
          item.rotVel.y += omega * 0.45 * stepDt;
        }
        // Soft radial displacement away from the glass stir rod tip
        const rdx = item.pos.x - stirState.x;
        const rdz = item.pos.z - stirState.z;
        const rDist = Math.hypot(rdx, rdz);
        const minTipDist = r + 0.075;
        if (rDist < minTipDist && item.pos.y >= 0.14) {
          const pushStr = (minTipDist - rDist) * 14.0;
          const inv = rDist > 0.0005 ? 1.0 / rDist : 1.0;
          item.vel.x += (rDist > 0.0005 ? rdx * inv : 0.7) * pushStr * stepDt;
          item.vel.z += (rDist > 0.0005 ? rdz * inv : 0.7) * pushStr * stepDt;
        }
      }

      item.vel.x = THREE.MathUtils.clamp(item.vel.x, -2.5, 2.5);
      item.vel.y = THREE.MathUtils.clamp(item.vel.y, -5.2, 3.0);
      item.vel.z = THREE.MathUtils.clamp(item.vel.z, -2.5, 2.5);

      item.pos.addScaledVector(item.vel, stepDt);
      item.rot.x += item.rotVel.x * stepDt;
      item.rot.y += item.rotVel.y * stepDt;
      item.rot.z += item.rotVel.z * stepDt;

      // Floor Q-bounce & squish for active non-falling impacts (submerged sinkers & dry rebounds)
      if (item.pos.y <= floorY) {
        const impactVy = item.vel.y;
        item.pos.y = floorY;
        if (impactVy < -0.75) {
          item.squishVel += Math.min(4.8, Math.abs(impactVy) * 1.6) * item.squishiness;
          const bounceScale = inWater ? 0.35 : 0.72;
          const bounceVy = Math.min(1.25, Math.abs(impactVy) * item.restitution * bounceScale);
          if (bounceVy > 0.14) {
            item.vel.y = bounceVy;
            item.prevPos.y = item.pos.y - bounceVy * stepDt;
          } else {
            item.vel.y = 0;
            item.prevPos.y = item.pos.y;
          }
        } else if (impactVy < 0) {
          item.vel.y = 0;
        }
      }
    }

    // 2. Anti-Tower PBD Constraint Solver (6 iterations, slip + slope-relief containment)
    for (let iter = 0; iter < 6; iter++) {
      this._resolvePairwiseStep(cavity, packScale, relax, hasLiquid, iter === 0);
      for (let i = 0; i < count; i++) {
        const item = this.items[i];
        this._enforceCavityBounds(item, cavity, { allowSlopeLift: !item.falling });
      }
    }

    // 3. PBD Velocity Derivation, Q-Elastic Oscillator & Render Sync
    const invDt = 1.0 / Math.max(stepDt, 0.005);
    const renderFollow = 1.0 - Math.exp(-18.0 * stepDt);
    const subDt = stepDt * 0.5;

    for (let i = 0; i < count; i++) {
      const item = this.items[i];

      if (item.falling) {
        item.renderPos.copy(item.pos);
      } else {
        const vx = (item.pos.x - item.prevPos.x) * invDt;
        const vy = (item.pos.y - item.prevPos.y) * invDt;
        const vz = (item.pos.z - item.prevPos.z) * invDt;

        item.vel.set(
          THREE.MathUtils.clamp(vx, -5.2, 5.2),
          THREE.MathUtils.clamp(vy, -5.2, 5.2),
          THREE.MathUtils.clamp(vz, -5.2, 5.2)
        );

        if (wobbleSpeed > 0.35 && item.submerged) {
          item.squishVel += Math.sin(elapsed * 16.0 + item.lagOffset * 6.28)
            * Math.min(3.1, wobbleSpeed * 1.15) * item.squishiness * stepDt * 6.0;
        }

        // Sub-stepped harmonic Q-squish spring-damper
        for (let s = 0; s < 2; s++) {
          const acc = -195.0 * item.squish - 11.5 * item.squishVel;
          item.squishVel += acc * subDt;
          item.squish += item.squishVel * subDt;
        }
        item.squish = THREE.MathUtils.clamp(item.squish, -0.22, 0.34);
        if (Math.abs(item.squish) < 0.001 && Math.abs(item.squishVel) < 0.01) {
          item.squish = 0;
          item.squishVel = 0;
        }

        const isActivePopping = item.type === 'popping_candy' && item.popEnergy > 0.04;
        const inRestingZone = !hasLiquid
          ? item.pos.y <= cavity.height * 0.92
          : item.submerged;
        if (!isShaking && !isActivePopping && inRestingZone && item.age > 0.5 && item.vel.y < 0.25) {
          const speedSq = item.vel.lengthSq();
          if (speedSq < 0.000064) {
            item.vel.set(0, 0, 0);
            item.rotVel.multiplyScalar(0.5);
          } else if (speedSq < 0.035) {
            item.vel.multiplyScalar(0.68);
            item.rotVel.multiplyScalar(0.75);
          }
        }

        if (item.age <= 0.35 || !inRestingZone || isActivePopping || isShaking) {
          item.renderPos.copy(item.pos);
        } else {
          item.renderPos.lerp(item.pos, renderFollow);
          this._enforceCavityBounds(item, cavity, { allowSlopeLift: false, targetPos: item.renderPos });
        }
      }

      const sy = THREE.MathUtils.clamp(1.0 - item.squish, 0.66, 1.24);
      const sxz = 1.0 / Math.sqrt(sy);
      item.mesh.scale.set(item.scale[0] * sxz, item.scale[1] * sy, item.scale[2] * sxz);

      item.mesh.position.copy(item.renderPos);
      item.mesh.rotation.copy(item.rot);
      item.material.uniforms.uWobble.value.copy(wobbleVec);
      item.material.uniforms.uCupTilt.value.copy(tiltVec);
      item.material.uniforms.uTime.value = elapsed;
      item.material.uniforms.uJellyTint.value.copy(liveJellyColor);
      item.material.uniforms.uWaterY.value = shaderWaterY;
      item.material.uniforms.uHasLiquid.value = shaderHasLiquid;
      item.material.uniforms.uSurfaceColor.value.copy(this._tmpSurfCol);
      item.material.uniforms.uSurfaceAbsorb.value.copy(this._tmpSurfAbs);
      item.material.uniforms.uSurfaceCream.value = surfaceCream;
      if (cupPos) {
        item.material.uniforms.uCupPos.value.copy(cupPos);
      } else {
        item.material.uniforms.uCupPos.value.set(0, 0);
      }
    }
  }

  cloneSnapshot(preset) {
    return {
      preset,
      entries: this.items.map((item) => ({
        type: item.type,
        pos: item.pos.toArray(),
        rot: [item.rot.x, item.rot.y, item.rot.z],
        scale: [...item.scale],
        lagOffset: item.lagOffset,
        variant: item.variant
      }))
    };
  }

  restoreSnapshot(snapshot) {
    this.clear();
    const preset = snapshot.preset;
    for (const e of snapshot.entries) {
      const def = resolvePhysicsDef(e.type);
      this._addSettledTopping(e.type, preset, {
        lagOffset: e.lagOffset,
        variant: e.variant,
        scale: e.scale
      }, e.pos, e.rot, {
        def, scale: e.scale, lagOffset: e.lagOffset, variant: e.variant
      });
    }
  }

  dispose() {
    this.clear();
    this.parentGroup.remove(this.group);
  }
}
