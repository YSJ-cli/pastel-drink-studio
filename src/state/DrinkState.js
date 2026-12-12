import * as THREE from 'three';
import { LIQUID_MAP } from '../config/ingredients.js';

export const MAX_FILL = 0.88;
export const MIN_VISIBLE_FILL = 0.014;
export const MAX_LAYERS = 6;

function makeLayerFromLiquid(liquidId, amount) {
  const def = LIQUID_MAP[liquidId] ?? LIQUID_MAP.kiwi_jelly;
  return {
    liquidId: def.id,
    amount,
    visualAmount: amount,
    density: def.density,
    colorHex: def.color,
    absorbHex: def.absorb,
    creaminess: def.creaminess,
    causticHex: def.caustic,
    shadowHex: def.shadowTint,
    sunHex: def.sunTint
  };
}

export class DrinkState {
  constructor() {
    this.cupType = 'bulky';
    this.activeBaseId = 'kiwi_jelly';
    this.layers = [];

    this._resetPourState();

    this.pourStreamAlpha = 0;
    this.pourRipple = 0;
    this.splashCenter = new THREE.Vector2(0, 0);

    // Organic diffusion & shake-to-homogenize blending state
    this.diffusion = 0.08;
    this.mixProgress = 0.0;
    this.targetMixProgress = 0.0;
    this.swirlPhase = 0.0;
    this.swirlVelocity = 0.0;
    this.shakeGlow = 0.0;
    this._fusionCelebrated = false;

    this.onChange = null;
    this._shaderColors = Array.from({ length: MAX_LAYERS }, () => new THREE.Color('#ffffff'));
    this._shaderAbsorbs = Array.from({ length: MAX_LAYERS }, () => new THREE.Color('#ffffff'));
    this._shaderTops = new Float32Array(MAX_LAYERS);
    this._shaderCreams = new Float32Array(MAX_LAYERS);

    this._blendedColor = new THREE.Color('#78de65');
    this._blendedAbsorb = new THREE.Color('#46b04d');
    this._blendedCream = 0.4;
    this._blendedHex = '#78de65';
    this._blendedAbsorbHex = '#46b04d';
    this._blendedCausticHex = '#c8ec98';
    this._blendedShadowHex = '#4295b2';
    this._blendedSunHex = '#e0e69a';
    this._blendedDensity = 1.05;
  }

  _emitChange() {
    this.onChange?.(this);
  }

  _resetPourState() {
    this.activePourLiquidId = null;
    this.quickPourLiquidId = null;
    this.quickPourRemaining = 0;
    this._pouredInCurrentPress = 0;
  }

  _resetMixState(initialDiffusion = 0.08) {
    this.diffusion = initialDiffusion;
    this.mixProgress = 0.0;
    this.targetMixProgress = 0.0;
    this.swirlVelocity = 0.0;
    this.shakeGlow = 0.0;
    this._fusionCelebrated = false;
  }

  loadFromPreset(preset) {
    this.cupType = preset.cupType;
    this.activeBaseId = preset.primaryBaseId ?? 'kiwi_jelly';
    this.layers = (preset.initialLayers ?? []).map((entry) =>
      makeLayerFromLiquid(entry.liquidId, entry.amount)
    );
    this.layers.sort((a, b) => b.density - a.density);
    this._resetPourState();
    this.pourStreamAlpha = 0;
    this.pourRipple = 0;
    this._resetMixState(0.08);
    this._recomputeBlendedProperties();
    this._emitChange();
  }

  empty() {
    this.layers = [];
    this._resetPourState();
    this.pourStreamAlpha = 0;
    this.pourRipple = 0;
    this._resetMixState(0.06);
    this._recomputeBlendedProperties();
    this._emitChange();
  }

  setActiveBase(liquidId) {
    if (!LIQUID_MAP[liquidId] || this.activeBaseId === liquidId) return;
    this.activeBaseId = liquidId;
    this._emitChange();
  }

  _collapseBlendedLayersIfNeeded() {
    if (this.layers.length >= 2 && this.mixProgress >= 0.90) {
      this._recomputeBlendedProperties();
      const total = this._totalTargetAmount();
      this.layers = [
        {
          liquidId: `blended_${Date.now()}`,
          amount: total,
          visualAmount: this.getFillLevel(),
          density: this._blendedDensity,
          colorHex: this._blendedHex,
          absorbHex: this._blendedAbsorbHex,
          creaminess: this._blendedCream,
          causticHex: this._blendedCausticHex,
          shadowHex: this._blendedShadowHex,
          sunHex: this._blendedSunHex
        }
      ];
      this._resetMixState(0.06);
    }
  }

  startPour(liquidId) {
    if (!LIQUID_MAP[liquidId]) return;
    this._collapseBlendedLayersIfNeeded();
    this.activeBaseId = liquidId;
    this.activePourLiquidId = liquidId;
    this.quickPourLiquidId = null;
    this.quickPourRemaining = 0;
    this._pouredInCurrentPress = 0;
    this._emitChange();
  }

  stopPour() {
    if (this.activePourLiquidId !== null) {
      this.activePourLiquidId = null;
      this._emitChange();
    }
  }

  triggerQuickSplash(liquidId, targetAmount = 0.095) {
    if (!LIQUID_MAP[liquidId]) return;
    this._collapseBlendedLayersIfNeeded();
    this.activeBaseId = liquidId;
    const remainder = Math.max(0.015, targetAmount - this._pouredInCurrentPress);
    this._pouredInCurrentPress = 0;
    this.quickPourLiquidId = liquidId;
    this.quickPourRemaining = remainder;
    this.triggerSplash(0.0, 0.0, 0.65);
    this._emitChange();
  }

  triggerSplash(x = 0, z = 0, strength = 0.85) {
    this.splashCenter.set(x, z);
    this.pourRipple = Math.min(1.3, Math.max(this.pourRipple, strength));
  }

  addShakeImpulse(amount = 0.44) {
    this.swirlVelocity = Math.min(6.5, this.swirlVelocity + 3.2);
    if (this.layers.length < 2) return;
    this.targetMixProgress = Math.min(1.0, this.targetMixProgress + amount);
    this.diffusion = Math.min(0.28, this.diffusion + 0.05);
    this._emitChange();
  }

  addMotionMixing(motionSpeed, dt) {
    const stepDt = Math.min(dt, 0.05);
    if (motionSpeed <= 0.65) return;
    this.swirlPhase += Math.min(motionSpeed, 6.0) * 0.45 * stepDt;
    if (this.layers.length < 2) return;
    const gain = (motionSpeed - 0.65) * 0.16 * stepDt;
    this.targetMixProgress = Math.min(1.0, this.targetMixProgress + gain);
    this.diffusion = Math.min(0.28, this.diffusion + gain * 0.25);
  }

  addStirImpulse(angularSpeed, dt) {
    const stepDt = Math.min(dt, 0.05);
    const mag = Math.min(Math.abs(angularSpeed), 9.0);
    if (mag <= 0.15) return;
    const sign = angularSpeed >= 0 ? 1 : -1;
    this.swirlPhase += sign * mag * 1.45 * stepDt;
    this.swirlVelocity = THREE.MathUtils.clamp(this.swirlVelocity + sign * mag * 0.6 * stepDt, -6.5, 6.5);
    if (this.layers.length >= 2) {
      const gain = mag * 0.14 * stepDt;
      this.diffusion = Math.min(0.32, this.diffusion + gain * 0.36);
      this.targetMixProgress = Math.min(1.0, this.targetMixProgress + gain * 0.85);
    }
    this.triggerSplash(Math.cos(this.swirlPhase) * 0.25, Math.sin(this.swirlPhase) * 0.25, Math.min(0.55, mag * 0.08));
  }

  getFizzProfile() {
    const fill = this.getFillLevel();
    if (fill < MIN_VISIBLE_FILL || this.layers.length === 0) {
      return { rate: 0, tintHex: '#e8fbfb' };
    }
    let fizzWeighted = 0;
    let totalW = 0;
    let bestLayer = null;
    let bestScore = -1;
    for (const l of this.layers) {
      const def = LIQUID_MAP[l.liquidId];
      const f = def?.fizzRate ?? 0;
      const w = Math.max(0.01, l.visualAmount);
      fizzWeighted += f * w;
      totalW += w;
      if (f * w > bestScore) {
        bestScore = f * w;
        bestLayer = l;
      }
    }
    let rate = totalW > 0 ? fizzWeighted / totalW : 0;
    if (rate > 0.02) {
      rate = Math.min(1.35, rate * (1.0 + this.shakeGlow * 0.45 + (this.activePourLiquidId ? 0.35 : 0)));
    }
    const tintHex = bestLayer?.causticHex || bestLayer?.colorHex || '#e8fbfb';
    return { rate, tintHex };
  }

  _totalTargetAmount() {
    let sum = 0;
    for (const l of this.layers) sum += l.amount;
    return sum;
  }

  _addLiquidAmount(liquidId, delta) {
    if (delta <= 0) return 0;
    const room = MAX_FILL - this._totalTargetAmount();
    const add = Math.min(delta, Math.max(0, room));
    if (add <= 0.0001) return 0;

    let layer = this.layers.find((l) => l.liquidId === liquidId);
    if (layer) {
      layer.amount += add;
    } else {
      if (this.layers.length >= MAX_LAYERS) {
        const def = LIQUID_MAP[liquidId];
        let best = this.layers[0];
        let bestDiff = Infinity;
        for (const candidate of this.layers) {
          const diff = Math.abs(candidate.density - def.density);
          if (diff < bestDiff) {
            bestDiff = diff;
            best = candidate;
          }
        }
        best.amount += add;
      } else {
        layer = makeLayerFromLiquid(liquidId, 0);
        layer.amount = add;
        layer.visualAmount = 0.002;
        this.layers.push(layer);
        this.layers.sort((a, b) => b.density - a.density);

        // Fresh multi-layer addition eases mixProgress back slightly so newly poured layer floats softly
        if (this.layers.length >= 2) {
          this.targetMixProgress *= 0.4;
          this.mixProgress *= 0.4;
          this._fusionCelebrated = false;
        }
      }
    }
    return add;
  }

  _recomputeBlendedProperties() {
    if (this.layers.length === 0) {
      this._blendedHex = '#78de65';
      this._blendedAbsorbHex = '#46b04d';
      this._blendedColor.setStyle(this._blendedHex, THREE.LinearSRGBColorSpace);
      this._blendedAbsorb.setStyle(this._blendedAbsorbHex, THREE.LinearSRGBColorSpace);
      this._blendedCream = 0.34;
      this._blendedCausticHex = '#eef6f3';
      this._blendedShadowHex = '#659fb5';
      this._blendedSunHex = '#e0e69a';
      this._blendedDensity = 1.04;
      return;
    }

    let rCol = 0, gCol = 0, bCol = 0;
    let rAbs = 0, gAbs = 0, bAbs = 0;
    let rCau = 0, gCau = 0, bCau = 0;
    let rShd = 0, gShd = 0, bShd = 0;
    let rSun = 0, gSun = 0, bSun = 0;
    let avgL = 0, avgS = 0;
    let creamSum = 0, densitySum = 0, wTotal = 0;

    const cTmp = new THREE.Color();
    const hslTmp = { h: 0, s: 0, l: 0 };

    for (const l of this.layers) {
      const w = Math.max(0.01, l.visualAmount);
      wTotal += w;
      creamSum += l.creaminess * w;
      densitySum += l.density * w;

      cTmp.setStyle(l.colorHex, THREE.LinearSRGBColorSpace);
      rCol += cTmp.r * w; gCol += cTmp.g * w; bCol += cTmp.b * w;
      cTmp.getHSL(hslTmp, THREE.LinearSRGBColorSpace);
      avgL += hslTmp.l * w;
      avgS += hslTmp.s * w;

      cTmp.setStyle(l.absorbHex, THREE.LinearSRGBColorSpace);
      rAbs += cTmp.r * w; gAbs += cTmp.g * w; bAbs += cTmp.b * w;
      cTmp.setStyle(l.causticHex, THREE.LinearSRGBColorSpace);
      rCau += cTmp.r * w; gCau += cTmp.g * w; bCau += cTmp.b * w;
      cTmp.setStyle(l.shadowHex, THREE.LinearSRGBColorSpace);
      rShd += cTmp.r * w; gShd += cTmp.g * w; bShd += cTmp.b * w;
      cTmp.setStyle(l.sunHex, THREE.LinearSRGBColorSpace);
      rSun += cTmp.r * w; gSun += cTmp.g * w; bSun += cTmp.b * w;
    }

    const toHex = (r, g, b) =>
      `#${new THREE.Color(r / wTotal, g / wTotal, b / wTotal).getHexString(THREE.LinearSRGBColorSpace)}`;
    this._blendedColor.setRGB(rCol / wTotal, gCol / wTotal, bCol / wTotal, THREE.LinearSRGBColorSpace);
    this._blendedAbsorb.setRGB(rAbs / wTotal, gAbs / wTotal, bAbs / wTotal, THREE.LinearSRGBColorSpace);

    // Guard pastel luminosity & saturation when blending complementary layers (no muddy gray!)
    if (this.layers.length >= 2) {
      const meanL = avgL / wTotal;
      const meanS = avgS / wTotal;
      this._blendedColor.getHSL(hslTmp, THREE.LinearSRGBColorSpace);
      hslTmp.l = Math.max(hslTmp.l, Math.min(0.76, meanL + 0.03));
      hslTmp.s = Math.min(0.86, Math.max(hslTmp.s, meanS * 0.88));
      this._blendedColor.setHSL(hslTmp.h, hslTmp.s, hslTmp.l, THREE.LinearSRGBColorSpace);

      this._blendedAbsorb.getHSL(hslTmp, THREE.LinearSRGBColorSpace);
      hslTmp.l = Math.max(hslTmp.l, 0.38);
      hslTmp.s = Math.max(hslTmp.s, meanS * 0.65);
      this._blendedAbsorb.setHSL(hslTmp.h, hslTmp.s, hslTmp.l, THREE.LinearSRGBColorSpace);
    }

    this._blendedHex = `#${this._blendedColor.getHexString(THREE.LinearSRGBColorSpace)}`;
    this._blendedAbsorbHex = `#${this._blendedAbsorb.getHexString(THREE.LinearSRGBColorSpace)}`;
    this._blendedCream = creamSum / wTotal;
    this._blendedDensity = densitySum / wTotal;
    this._blendedCausticHex = toHex(rCau, gCau, bCau);
    this._blendedShadowHex = toHex(rShd, gShd, bShd);
    this._blendedSunHex = toHex(rSun, gSun, bSun);
  }

  update(dt) {
    const stepDt = Math.min(dt, 0.05);
    const pourDt = Math.min(dt, 0.25);
    let pouringId = this.activePourLiquidId;
    let poured = 0;

    if (pouringId) {
      poured = this._addLiquidAmount(pouringId, 0.36 * pourDt);
      this._pouredInCurrentPress += poured;
      if (poured > 0) {
        this.triggerSplash(0.04, 0.0, 0.42);
      }
    } else if (this.quickPourLiquidId && this.quickPourRemaining > 0) {
      pouringId = this.quickPourLiquidId;
      const chunk = Math.min(this.quickPourRemaining, 0.52 * pourDt);
      poured = this._addLiquidAmount(pouringId, chunk);
      this.quickPourRemaining -= chunk;
      if (this.quickPourRemaining <= 0.001 || poured <= 0) {
        this.quickPourLiquidId = null;
        this.quickPourRemaining = 0;
      }
    }

    const isPouring = Boolean(pouringId && (this._totalTargetAmount() < MAX_FILL - 0.002 || poured > 0));
    const targetStream = isPouring ? 1.0 : 0.0;
    this.pourStreamAlpha += (targetStream - this.pourStreamAlpha) * (1 - Math.exp(-14.0 * stepDt));
    if (this.pourStreamAlpha < 0.005 && !isPouring) this.pourStreamAlpha = 0;

    this.pourRipple *= Math.exp(-3.4 * stepDt);
    if (this.pourRipple < 0.005) this.pourRipple = 0;

    // Gentle passive wet-on-wet watercolor diffusion when multi-layered
    if (this.layers.length >= 2) {
      this.diffusion = Math.min(0.24, this.diffusion + 0.022 * stepDt);
    }

    // Swirl angular spin & smooth mixProgress convergence
    this.swirlPhase += (0.14 + this.swirlVelocity) * stepDt;
    this.swirlVelocity *= Math.exp(-2.6 * stepDt);

    const prevMix = this.mixProgress;
    this.mixProgress += (this.targetMixProgress - this.mixProgress) * (1 - Math.exp(-3.2 * stepDt));
    if (Math.abs(this.targetMixProgress - this.mixProgress) < 0.002) {
      this.mixProgress = this.targetMixProgress;
    }

    let fusionTriggered = false;
    if (this.layers.length >= 2 && !this._fusionCelebrated && this.mixProgress >= 0.94) {
      this._fusionCelebrated = true;
      this.shakeGlow = 1.0;
      fusionTriggered = true;
    }
    this.shakeGlow *= Math.exp(-2.8 * stepDt);

    const smoothRate = 1 - Math.exp(-9.5 * stepDt);
    let changed = poured > 0 || Math.abs(this.mixProgress - prevMix) > 0.004;
    for (const l of this.layers) {
      const diff = l.amount - l.visualAmount;
      if (Math.abs(diff) > 0.0005) {
        l.visualAmount += diff * smoothRate;
        changed = true;
      } else {
        l.visualAmount = l.amount;
      }
    }

    this._recomputeBlendedProperties();

    if (changed) {
      this._emitChange();
    }

    return {
      isPouring,
      pouredAmountDelta: poured,
      fillLevel: this.getFillLevel(),
      fusionTriggered,
      activeLiquid: pouringId ? LIQUID_MAP[pouringId] : null
    };
  }

  getFillLevel() {
    let sum = 0;
    for (const l of this.layers) sum += l.visualAmount;
    return THREE.MathUtils.clamp(sum, 0, MAX_FILL);
  }

  getDisplayMeterColor() {
    if (this.layers.length === 0) {
      return LIQUID_MAP[this.activeBaseId]?.swatch ?? '#6fd3bd';
    }
    if (this.layers.length === 1 || this.mixProgress > 0.45) {
      return this._blendedHex;
    }
    return LIQUID_MAP[this.activeBaseId]?.swatch ?? this._blendedHex;
  }

  getShaderLayers(displacementBonus = 0) {
    const fill = this.getFillLevel();
    const count = Math.min(this.layers.length, MAX_LAYERS);
    const total = Math.max(fill, 0.0001);

    let accum = 0;
    for (let i = 0; i < MAX_LAYERS; i++) {
      if (i < count) {
        const l = this.layers[i];
        accum += l.visualAmount / total;
        this._shaderColors[i].setStyle(l.colorHex, THREE.LinearSRGBColorSpace);
        this._shaderAbsorbs[i].setStyle(l.absorbHex, THREE.LinearSRGBColorSpace);
        this._shaderTops[i] = i === count - 1 ? 1.0 : Math.min(1.0, accum);
        this._shaderCreams[i] = l.creaminess;
      } else {
        this._shaderTops[i] = 1.0;
        this._shaderCreams[i] = 0.0;
      }
    }

    const effectiveFill = fill >= MIN_VISIBLE_FILL
      ? Math.min(0.89, 0.02 + fill + displacementBonus)
      : 0.0;

    return {
      count,
      fillLevel: effectiveFill,
      colors: this._shaderColors,
      absorbs: this._shaderAbsorbs,
      tops: this._shaderTops,
      creams: this._shaderCreams,
      diffusion: this.diffusion,
      mixProgress: this.mixProgress,
      swirlPhase: this.swirlPhase,
      blendedColor: this._blendedColor,
      blendedAbsorb: this._blendedAbsorb,
      blendedCream: this._blendedCream
    };
  }

  getOpticalSummary() {
    const fill = this.getFillLevel();
    if (fill < MIN_VISIBLE_FILL || this.layers.length === 0) {
      return {
        hasLiquid: false,
        fillFrac: 0,
        creaminess: 0,
        causticColor: '#eef6f3',
        shadowTint: '#659fb5',
        sunTint: '#e0e69a',
        jellyTint: '#e8f5ef',
        surfaceColor: '#e8f5ef',
        surfaceAbsorb: '#c8ddd6',
        surfaceCream: 0
      };
    }

    let rJ = 0, gJ = 0, bJ = 0;
    let wTranslucent = 0;
    const cTmp = new THREE.Color();

    for (const l of this.layers) {
      const w = Math.max(0.01, l.visualAmount);
      const tw = w * (1.2 - l.creaminess * 0.7);
      wTranslucent += tw;
      cTmp.setStyle(l.colorHex, THREE.LinearSRGBColorSpace);
      rJ += cTmp.r * tw; gJ += cTmp.g * tw; bJ += cTmp.b * tw;
    }

    const translucentHex = `#${new THREE.Color(
      rJ / Math.max(0.01, wTranslucent),
      gJ / Math.max(0.01, wTranslucent),
      bJ / Math.max(0.01, wTranslucent)
    ).getHexString(THREE.LinearSRGBColorSpace)}`;

    const cTrans = new THREE.Color().setStyle(translucentHex, THREE.LinearSRGBColorSpace);
    cTrans.lerp(this._blendedColor, this.mixProgress);
    const liveJellyTint = `#${cTrans.getHexString(THREE.LinearSRGBColorSpace)}`;

    const cCau = new THREE.Color().setStyle(this._blendedCausticHex, THREE.LinearSRGBColorSpace);
    cCau.lerp(this._blendedColor, this.mixProgress * 0.45);
    const liveCaustic = `#${cCau.getHexString(THREE.LinearSRGBColorSpace)}`;

    const top = this.layers[this.layers.length - 1];
    const cSurfCol = new THREE.Color()
      .setStyle(top.colorHex, THREE.LinearSRGBColorSpace)
      .lerp(this._blendedColor, this.mixProgress);
    const cSurfAbs = new THREE.Color()
      .setStyle(top.absorbHex, THREE.LinearSRGBColorSpace)
      .lerp(this._blendedAbsorb, this.mixProgress);
    const surfaceCream = THREE.MathUtils.lerp(top.creaminess, this._blendedCream, this.mixProgress);

    return {
      hasLiquid: true,
      fillFrac: THREE.MathUtils.clamp(fill / MAX_FILL, 0, 1),
      creaminess: this._blendedCream,
      causticColor: liveCaustic,
      shadowTint: this._blendedShadowHex,
      sunTint: this._blendedSunHex,
      jellyTint: liveJellyTint,
      surfaceColor: `#${cSurfCol.getHexString(THREE.LinearSRGBColorSpace)}`,
      surfaceAbsorb: `#${cSurfAbs.getHexString(THREE.LinearSRGBColorSpace)}`,
      surfaceCream
    };
  }

  cloneSnapshot() {
    return {
      cupType: this.cupType,
      activeBaseId: this.activeBaseId,
      layers: this.layers.map((l) => ({ ...l })),
      pourRipple: this.pourRipple,
      pourStreamAlpha: this.pourStreamAlpha,
      diffusion: this.diffusion,
      mixProgress: this.mixProgress,
      targetMixProgress: this.targetMixProgress,
      swirlPhase: this.swirlPhase
    };
  }

  restoreSnapshot(snap) {
    this.cupType = snap.cupType;
    this.activeBaseId = snap.activeBaseId;
    this.layers = snap.layers.map((l) => ({ ...l }));
    this.pourRipple = snap.pourRipple;
    this.pourStreamAlpha = snap.pourStreamAlpha;
    this.diffusion = snap.diffusion ?? 0.08;
    this.mixProgress = snap.mixProgress ?? 0.0;
    this.targetMixProgress = snap.targetMixProgress ?? 0.0;
    this.swirlPhase = snap.swirlPhase ?? 0.0;
    this._resetPourState();
    this._recomputeBlendedProperties();
    this._emitChange();
  }
}
