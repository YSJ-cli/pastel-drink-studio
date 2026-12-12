import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DEFAULT_POSTFX, PRESETS, pastelColor } from '../config/presets.js';
import { createCupRig } from './CupGeometry.js';
import { createCupBackMaterial, createCupFrontMaterial, syncGlassMaterialFromPreset, copyGlassUniforms } from './GlassMaterial.js';
import { createMultiLayerLiquidVolume, MAX_FLOATERS } from './LiquidGeometry.js';
import { createPourStream } from './PourStream.js';
import { createTableBackdrop } from './TableBackdrop.js';
import { createSparkleField } from './SparkleField.js';
import { createPoppingFX } from './PoppingFX.js';
import { createStirRod } from './StirRod.js';
import { SoundEngine } from '../audio/SoundEngine.js';
import { JellyWobbleController } from '../physics/JellyWobble.js';
import { ToppingSystem } from '../physics/ToppingSystem.js';
import { DrinkState } from '../state/DrinkState.js';
import { PainterlyPostFX } from '../postfx/PainterlyPostFX.js';

function createFullscreenTriangle() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  return geo;
}

export class DrinkStage {
  constructor(canvas, initialPreset = 'kiwi') {
    this.canvas = canvas;
    this.activePresetKey = initialPreset;
    this.preset = PRESETS[initialPreset] ?? PRESETS.kiwi;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.width = Math.max(1, Math.floor(canvas.clientWidth * this.dpr));
    this.height = Math.max(1, Math.floor(canvas.clientHeight * this.dpr));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);

    this.scene = new THREE.Scene();
    this.renderer.setClearColor(pastelColor(this.preset.table.topMistColor), 1);

    this.camera = new THREE.PerspectiveCamera(35, this.width / this.height, 0.1, 220);
    this.camera.position.set(0.32, 3.92, 5.75);
    this.camera.lookAt(0.0, 0.68, 0.0);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0.0, 0.68, 0.0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minPolarAngle = 0.42;
    this.controls.maxPolarAngle = 1.24;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 9.2;
    this.controls.update();

    this._createRenderTargets();
    this._createBlitHelper();

    this.postFX = new PainterlyPostFX(this.renderer, this.width, this.height, {
      ...DEFAULT_POSTFX,
      logicalWidth: canvas.clientWidth,
      logicalHeight: canvas.clientHeight,
      paperColor: this.preset.paperColor
    });
    this._syncCameraFovToFrame();

    this.cupRoot = new THREE.Group();
    this.scene.add(this.cupRoot);

    this.sound = new SoundEngine();
    this.drinkState = new DrinkState();
    this.toppingSystem = new ToppingSystem(this.cupRoot);
    this.liquidVolume = createMultiLayerLiquidVolume(this.preset);
    this.pourStream = createPourStream(this.preset);
    this.poppingFX = createPoppingFX();
    this.stirRod = createStirRod(this.preset);
    this.cupRoot.add(this.liquidVolume.mesh, this.stirRod.group, this.poppingFX.mesh);
    this.scene.add(this.pourStream.mesh);

    this.wobble = new JellyWobbleController({
      canvas,
      camera: this.camera,
      controls: this.controls,
      cavity: null,
      cupGroup: this.cupRoot
    });
    this.wobble.onStateChange({
      onShake: (strength) => {
        this.drinkState.addShakeImpulse(0.45 * strength);
        this.toppingSystem.reignitePopping(0.9);
        this.sound.playShake();
      }
    });

    this._fizzAccum = 0;
    this._onStirModeChange = null;

    this.table = null;
    this.sparkles = null;
    this.cupRig = null;
    this.cupBackMat = createCupBackMaterial(this.preset);
    this.cupFrontMat = createCupFrontMaterial(this.preset, false);
    this.lidRimMat = createCupFrontMaterial(this.preset, true);

    this._outBackMat = createCupBackMaterial(this.preset);
    this._outFrontMat = createCupFrontMaterial(this.preset, false);
    this._outLidMat = createCupFrontMaterial(this.preset, true);
    this._outLiquidMat = this.liquidVolume.material.clone();
    this._outLiquidMat.customProgramCacheKey = this.liquidVolume.material.customProgramCacheKey;
    this._outLiquidMat.uniforms.uLayerTops.value = new Float32Array(this.liquidVolume.material.uniforms.uLayerTops.value);
    this._outLiquidMat.uniforms.uLayerCreams.value = new Float32Array(this.liquidVolume.material.uniforms.uLayerCreams.value);
    this._outLiquidMat.uniforms.uLayerColors.value = this.liquidVolume.material.uniforms.uLayerColors.value.map((c) => c.clone());
    this._outLiquidMat.uniforms.uLayerAbsorbs.value = this.liquidVolume.material.uniforms.uLayerAbsorbs.value.map((c) => c.clone());
    this._outLiquidMat.uniforms.uFloaters.value = Array.from({ length: MAX_FLOATERS }, () => new THREE.Vector4(99, 99, 0.001, 0));

    this._floaterBuf = Array.from({ length: MAX_FLOATERS }, () => new THREE.Vector4(99, 99, 0.001, 0));

    this._cupSquish = 0;
    this._cupSquishVel = 0;
    this._cupSwap = null;

    this._camVelInit = false;
    this._prevCamDir = new THREE.Vector3();
    this._prevCamDist = 0;
    this._camRel = new THREE.Vector3();
    this._camDelta = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._motionVel = new THREE.Vector2();
    this._motionZoomVel = 0;
    this._motionSpeed = 0;

    this.loadPreset(initialPreset);

    this._clock = new THREE.Clock();
    this._rafId = 0;
    this._onFrame = null;
  }

  _makeSceneTarget(w, h) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false
    });
  }

  _makeRefractTarget(w, h) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: true
    });
  }

  _createRenderTargets() {
    this.sceneTarget = this._makeSceneTarget(this.width, this.height);
    this.refractTargetA = this._makeRefractTarget(this.width, this.height);
    this.refractTargetB = this._makeRefractTarget(this.width, this.height);
  }

  _createBlitHelper() {
    this.blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.blitScene = new THREE.Scene();
    this.blitGeo = createFullscreenTriangle();
    this.blitMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSrc: { value: null }
      },
      vertexShader: /* glsl */ `
        out vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSrc;
        in vec2 vUv;
        out vec4 fragColor;
        void main() {
          fragColor = texture(uSrc, vUv);
        }
      `
    });
    const mesh = new THREE.Mesh(this.blitGeo, this.blitMat);
    mesh.frustumCulled = false;
    this.blitMesh = mesh;
    this.blitScene.add(mesh);
  }

  _blit(srcTexture, dstTarget) {
    this.blitMesh.material = this.blitMat;
    this.blitMat.uniforms.uSrc.value = srcTexture;
    this.renderer.setRenderTarget(dstTarget);
    this.renderer.render(this.blitScene, this.blitCamera);
  }

  _rebuildCupGeometry(cupType) {
    if (this.cupRig) {
      this.cupRoot.remove(this.cupRig.group);
      this.cupRig.dispose();
    }

    this.cupRig = createCupRig(cupType);
    syncGlassMaterialFromPreset(this.cupBackMat, this.preset, false, this.cupRig.cavity);
    syncGlassMaterialFromPreset(this.cupFrontMat, this.preset, true, this.cupRig.cavity);
    syncGlassMaterialFromPreset(this.lidRimMat, this.preset, true, this.cupRig.cavity);

    this.cupRig.cupBackMesh.material = this.cupBackMat;
    this.cupRig.cupFrontMesh.material = this.cupFrontMat;
    this.cupRig.lidRimMesh.material = this.lidRimMat;

    this.cupRoot.add(this.cupRig.group);
    this.wobble.setCavity(this.cupRig.cavity);
    this.table?.updateCupCavity(this.cupRig.cavity);
    this.sparkles?.updateCupCavity(this.cupRig.cavity);
    this._syncResolutionUniforms(this.width, this.height);
  }

  _applyPresetNow(presetKey, { instantTable = true, withPop = false } = {}) {
    const next = PRESETS[presetKey] ?? PRESETS.kiwi;
    this.activePresetKey = next.id;
    this.preset = next;
    this.renderer.setClearColor(pastelColor(next.table.topMistColor), 1);

    this._rebuildCupGeometry(next.cupType);
    this.drinkState.loadFromPreset(next);
    this.toppingSystem.loadFromPreset(next);
    this.poppingFX?.clear();

    if (!this.table) {
      this.table = createTableBackdrop(next, this.cupRig.cavity);
      this.scene.add(this.table.mesh);
    } else {
      this.table.updatePreset(next, this.cupRig.cavity, instantTable);
    }

    if (!this.sparkles) {
      this.sparkles = createSparkleField(next);
      this.sparkles.updateCupCavity(this.cupRig.cavity);
      this.scene.add(this.sparkles.mesh);
    } else {
      this.sparkles.updatePreset(next);
      this.sparkles.updateCupCavity(this.cupRig.cavity);
    }

    this.postFX.setParam('paperColor', next.paperColor);
    const initDisp = this.drinkState.getFillLevel() > 0.005 ? this.toppingSystem.getDisplacementFill() : 0;
    this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity, initDisp);
    this.table.updateLiveDrinkMood(this.drinkState.getOpticalSummary(), 0, instantTable);

    if (withPop) {
      this.wobble.shake(0.65);
    }
  }

  loadPreset(presetKey, { animate = false, withPop = false } = {}) {
    if (animate && this.cupRig) {
      this._startCupSwap(() => this._applyPresetNow(presetKey, { instantTable: false, withPop: false }), {
        detachToppings: true
      });
      return;
    }
    this._finishCupSwapImmediately();
    this.setStirMode(false);
    this._applyPresetNow(presetKey, { instantTable: true, withPop });
    this._resetCameraMotionBlur();
  }

  // Round 2 interactive drink-mixing APIs
  selectBase(liquidId) {
    this.drinkState.setActiveBase(liquidId);
  }

  startPour(liquidId) {
    this._finishCupSwapImmediately();
    this.drinkState.startPour(liquidId);
    this.toppingSystem.reignitePopping(0.8);
  }

  stopPour() {
    this.drinkState.stopPour();
  }

  quickSplash(liquidId) {
    this._finishCupSwapImmediately();
    this.drinkState.triggerQuickSplash(liquidId);
    this.toppingSystem.reignitePopping(0.8);
    this.wobble.wobbleVel.x += (Math.random() - 0.5) * 0.7;
    this.wobble.wobbleVel.y += (Math.random() - 0.5) * 0.7;
  }

  getToppingCount() {
    return this.toppingSystem.getCount();
  }

  dropTopping(toppingId, countOverride) {
    this._finishCupSwapImmediately();
    const baseFill = this.drinkState.getFillLevel();
    const dispBonus = baseFill > 0.005 ? this.toppingSystem.getDisplacementFill() : 0;
    const res = this.toppingSystem.dropTopping(
      toppingId,
      this.cupRig.cavity,
      baseFill + dispBonus,
      this.preset,
      countOverride
    );
    if (res.added > 0) {
      this.drinkState._emitChange();
    }
    return res;
  }

  toggleCupType({ animate = true } = {}) {
    const order = ['bulky', 'deli', 'tulip', 'jar', 'square', 'coupe', 'ribbed', 'goblet', 'bubble', 'chalice'];
    const nextCupType = order[(order.indexOf(this.drinkState.cupType) + 1) % order.length];

    const applyCupChange = () => {
      this.drinkState.cupType = nextCupType;
      this.drinkState._emitChange();
      this._rebuildCupGeometry(nextCupType);
      this.toppingSystem.snapToCavity(this.cupRig.cavity);
      const baseFill = this.drinkState.getFillLevel();
      const dispBonus = baseFill > 0.005 ? this.toppingSystem.getDisplacementFill() : 0;
      const effectiveFill = baseFill > 0.005 ? Math.min(0.89, baseFill + dispBonus) : 0;
      this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity, dispBonus);
      this.toppingSystem.update(0.016, {
        cavity: this.cupRig.cavity,
        fillLevel: effectiveFill,
        liquidCreaminess: this.drinkState.getOpticalSummary().creaminess ?? 0,
        wobbleController: this.wobble,
        jellyTint: this.drinkState.getOpticalSummary().jellyTint
      });
    };

    if (animate && this.cupRig) {
      this._startCupSwap(applyCupChange, { detachToppings: false });
      return nextCupType;
    }

    this._finishCupSwapImmediately();
    applyCupChange();
    this.wobble.shake(0.45);
    return nextCupType;
  }

  _applySquishScale(group, squish) {
    const clamped = THREE.MathUtils.clamp(squish, -0.26, 0.32);
    const sy = THREE.MathUtils.clamp(1.0 + clamped, 0.72, 1.28);
    const sxz = 1.0 / Math.sqrt(sy);
    group.scale.set(sxz, sy, sxz);
  }

  _stepSquishSpring(obj, squishKey, velKey, dt, k = 230.0, d = 8.4) {
    const stepDt = Math.min(dt, 0.033);
    if (stepDt <= 0) return;
    const subDt = stepDt * 0.5;
    for (let s = 0; s < 2; s++) {
      const acc = -k * obj[squishKey] - d * obj[velKey];
      obj[velKey] += acc * subDt;
      obj[squishKey] += obj[velKey] * subDt;
    }
    obj[squishKey] = THREE.MathUtils.clamp(obj[squishKey], -0.26, 0.32);
    if (Math.abs(obj[squishKey]) < 0.0008 && Math.abs(obj[velKey]) < 0.008) {
      obj[squishKey] = 0;
      obj[velKey] = 0;
    }
  }

  _clearContentsNow() {
    this.drinkState.empty();
    this.toppingSystem.clear();
    this.poppingFX.clear();
    this.drinkState._emitChange();
    this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity);
  }

  _createOutgoingSnapshot({ detachToppings = false } = {}) {
    const group = new THREE.Group();
    group.name = 'OutgoingCupSnapshot';
    group.position.set(this.wobble.cupPos.x, 0, this.wobble.cupPos.y);
    this._applySquishScale(group, this._cupSquish);

    // Move old cup rig cleanly out of cupRoot and assign preallocated outgoing materials
    const oldRig = this.cupRig;
    this.cupRoot.remove(oldRig.group);
    group.add(oldRig.group);
    this.cupRig = null;

    copyGlassUniforms(this.cupBackMat, this._outBackMat, false);
    copyGlassUniforms(this.cupFrontMat, this._outFrontMat, true);
    copyGlassUniforms(this.lidRimMat, this._outLidMat, true);

    oldRig.cupBackMesh.material = this._outBackMat;
    oldRig.cupFrontMesh.material = this._outFrontMat;
    oldRig.lidRimMesh.material = this._outLidMat;

    let liquidMat = null;
    if (this.liquidVolume.mesh.visible) {
      this.liquidVolume.copyUniformsTo(this._outLiquidMat);
      liquidMat = this._outLiquidMat;
      const oldLiquidMesh = new THREE.Mesh(this.liquidVolume.mesh.geometry, liquidMat);
      oldLiquidMesh.layers.set(2);
      group.add(oldLiquidMesh);
    }

    let toppingMats = [];
    if (detachToppings) {
      const detached = this.toppingSystem.detachMeshesForOutgoing();
      for (const mesh of detached.meshes) {
        group.add(mesh);
      }
      toppingMats = detached.materials;
    } else {
      for (const item of this.toppingSystem.items) {
        const m = item.material.clone();
        m.customProgramCacheKey = item.material.customProgramCacheKey;
        const cloneMesh = new THREE.Mesh(item.geometry, m);
        cloneMesh.layers.set(0);
        cloneMesh.position.copy(item.mesh.position);
        cloneMesh.rotation.copy(item.mesh.rotation);
        cloneMesh.scale.copy(item.mesh.scale);
        group.add(cloneMesh);
        toppingMats.push(m);
      }
    }

    return {
      group,
      rig: oldRig,
      backMat: this._outBackMat,
      frontMat: this._outFrontMat,
      lidMat: this._outLidMat,
      liquidMat,
      toppingMats,
      outerR: oldRig.cavity.outerRadiusTop,
      wobble: this.wobble.wobble.clone(),
      wobbleVel: this.wobble.wobbleVel.clone(),
      tilt: this.wobble.cupTilt.clone(),
      tiltVel: this.wobble.tiltVel.clone(),
      squish: this._cupSquish,
      squishVel: this._cupSquishVel
    };
  }

  _disposeOutgoingSnapshot(outgoing) {
    if (!outgoing) return;
    this.scene.remove(outgoing.group);
    outgoing.rig?.dispose();
    for (const m of outgoing.toppingMats) {
      m.dispose();
    }
  }

  _finishCupSwapImmediately() {
    const swap = this._cupSwap;
    if (!swap) return;
    this._cupSwap = null;

    this._disposeOutgoingSnapshot(swap.outgoing);

    this.wobble.cupPos.set(0, 0);
    this.wobble.cupVel.set(0, 0);
    this.wobble.targetPos.set(0, 0);
    this.wobble.setSlideLocked(false);

    this.cupRoot.position.set(0, 0, 0);
    this.cupRoot.scale.set(1, 1, 1);
    this._cupSquish = 0;
    this._cupSquishVel = 0;

    this.table?.clearOutgoingShadow();
  }

  _startCupSwap(applyNewStateFn, { detachToppings = true } = {}) {
    if (this._cupSwap?.active) {
      this._finishCupSwapImmediately();
    }

    this.drinkState.stopPour();
    this.setStirMode(false);
    this.wobble.setSlideLocked(true);

    const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    rightDir.y = 0;
    if (rightDir.lengthSq() < 1e-4) {
      rightDir.set(1, 0, 0);
    } else {
      rightDir.normalize();
    }

    const oldStartX = this.wobble.cupPos.x;
    const oldStartZ = this.wobble.cupPos.y;
    const outgoing = this._createOutgoingSnapshot({ detachToppings });
    const tableU = this.table?.material?.uniforms;
    const outgoingShadowSnap = tableU
      ? {
          radiusBottom: tableU.uCupRadiusBottom.value,
          radiusTop: tableU.uCupRadiusTop.value,
          height: tableU.uCupHeight.value,
          shadowStrength: tableU.uShadowStrength.value,
          causticStrength: tableU.uCausticStrength.value,
          shadowColor: tableU.uShadowColor.value.clone(),
          causticColor: tableU.uCausticColor.value.clone()
        }
      : null;
    if (outgoingShadowSnap) {
      outgoing.shadowStrength = outgoingShadowSnap.shadowStrength;
      outgoing.causticStrength = outgoingShadowSnap.causticStrength;
    }

    // Immediate frame-1 kinetic anticipation so old cup never appears frozen
    outgoing.wobbleVel.x -= rightDir.x * 1.8;
    outgoing.wobbleVel.y -= rightDir.z * 1.8;
    outgoing.squishVel -= 1.2;
    this.scene.add(outgoing.group);

    this._cupSquish = -0.06;
    this._cupSquishVel = 0;
    this.wobble.wobble.set(0, 0);
    this.wobble.wobbleVel.set(0, 0);
    this.wobble.cupTilt.set(0, 0);
    this.wobble.tiltVel.set(0, 0);

    applyNewStateFn();

    const contactDist = Math.max(1.42, (outgoing.outerR + this.cupRig.cavity.outerRadiusTop) * 0.90);
    const startOffset = 2.48;
    const newStartX = rightDir.x * startOffset;
    const newStartZ = rightDir.z * startOffset;
    this.wobble.cupPos.set(newStartX, newStartZ);
    this.wobble.cupVel.set(0, 0);
    this.wobble.targetPos.set(0, 0);
    this.cupRoot.position.set(newStartX, 0, newStartZ);
    this._applySquishScale(this.cupRoot, this._cupSquish);

    if (this.table && outgoingShadowSnap) {
      this.table.material.uniforms.uCupPos.value.set(newStartX, newStartZ);
      this.table.setOutgoingShadow({
        x: oldStartX,
        z: oldStartZ,
        ...outgoingShadowSnap
      });
    }

    this._cupSwap = {
      active: true,
      t: 0,
      bumped: false,
      rightDir,
      contactDist,
      oldStartX,
      oldStartZ,
      oldOffset: 0,
      oldVel: -1.65,
      newOffset: startOffset,
      newVel: 0,
      outgoing
    };
  }

  _updateCupSwap(dt, elapsed) {
    const swap = this._cupSwap;
    if (!swap || !swap.active) return;

    const stepDt = Math.min(dt, 0.028);
    swap.t += stepDt;

    const out = swap.outgoing;
    const rdx = swap.rightDir.x;
    const rdz = swap.rightDir.z;

    if (!swap.bumped) {
      const u = THREE.MathUtils.clamp(swap.t / 0.11, 0, 1);
      swap.newOffset = THREE.MathUtils.lerp(2.48, swap.contactDist, Math.pow(u, 1.15));
      this.wobble.cupTilt.set(rdx * 0.20 * u, rdz * 0.20 * u);
      this._cupSquish = -0.10 * Math.sin(u * Math.PI * 0.75);
    }

    if (swap.t >= 0.11 && !swap.bumped) {
      swap.bumped = true;
      swap.oldVel = -12.6;
      swap.newVel = -5.8;
      this.sound.playCupBonk();

      // Old cup receives energetic shove leftward + tall impact squish + wild jelly slosh
      out.wobbleVel.x -= rdx * 9.5;
      out.wobbleVel.y -= rdz * 9.5;
      out.tiltVel.x -= rdx * 3.8;
      out.tiltVel.y -= rdz * 3.8;
      out.squishVel += 9.5;

      // New cup bounces into center with tall Q-elastic bonk stretch & crisp liquid ring
      this._cupSquishVel += 10.2;
      this.wobble.wobbleVel.x += rdx * 6.2;
      this.wobble.wobbleVel.y += rdz * 6.2;
      this.wobble.tiltVel.x += rdx * 2.5;
      this.wobble.tiltVel.y += rdz * 2.5;
      this.toppingSystem.reignitePopping(0.95);
    }

    if (swap.bumped) {
      swap.oldVel *= Math.exp(-0.75 * stepDt);
      // Underdamped spring glides new cup into center with joyful overshoot
      const acc = (0 - swap.newOffset) * 108.0 - swap.newVel * 8.4;
      swap.newVel += acc * stepDt;
      swap.newOffset += swap.newVel * stepDt;
    }

    // Immediate continuous drift + wobble/tilt/squish integration on outgoing cup from frame 1
    swap.oldOffset += swap.oldVel * stepDt;

    const oxa = -out.wobble.x * 165.0 - out.wobbleVel.x * 2.5;
    const oza = -out.wobble.y * 165.0 - out.wobbleVel.y * 2.5;
    out.wobbleVel.x += oxa * stepDt;
    out.wobbleVel.y += oza * stepDt;
    out.wobble.x = THREE.MathUtils.clamp(out.wobble.x + out.wobbleVel.x * stepDt, -0.78, 0.78);
    out.wobble.y = THREE.MathUtils.clamp(out.wobble.y + out.wobbleVel.y * stepDt, -0.78, 0.78);

    const ttx = THREE.MathUtils.clamp(-rdx * swap.oldVel * 0.032, -0.30, 0.30);
    const ttz = THREE.MathUtils.clamp(-rdz * swap.oldVel * 0.032, -0.30, 0.30);
    out.tiltVel.x += ((ttx - out.tilt.x) * 120.0 - out.tiltVel.x * 11.0) * stepDt;
    out.tiltVel.y += ((ttz - out.tilt.y) * 120.0 - out.tiltVel.y * 11.0) * stepDt;
    out.tilt.x += out.tiltVel.x * stepDt;
    out.tilt.y += out.tiltVel.y * stepDt;

    this._stepSquishSpring(out, 'squish', 'squishVel', stepDt, 230.0, 8.4);
    if (swap.bumped) {
      this._stepSquishSpring(this, '_cupSquish', '_cupSquishVel', stepDt, 230.0, 8.4);
    }

    // Apply transform & shader uniforms to outgoing snapshot group
    const oldX = swap.oldStartX + rdx * swap.oldOffset;
    const oldZ = swap.oldStartZ + rdz * swap.oldOffset;
    out.group.position.set(oldX, 0, oldZ);
    this._applySquishScale(out.group, out.squish);

    for (const mat of [out.backMat, out.frontMat, out.lidMat, out.liquidMat, ...out.toppingMats]) {
      if (!mat) continue;
      mat.uniforms.uWobble.value.copy(out.wobble);
      mat.uniforms.uCupTilt.value.copy(out.tilt);
      mat.uniforms.uTime.value = elapsed;
      if (mat.uniforms.uCupPos) {
        mat.uniforms.uCupPos.value.set(oldX, oldZ);
      }
    }

    // Position new live cup (this.cupRoot) & sync wobble targetPos for tilt acceleration cues
    const newX = rdx * swap.newOffset;
    const newZ = rdz * swap.newOffset;
    this.wobble.cupPos.set(newX, newZ);
    this.wobble.cupVel.set(rdx * swap.newVel, rdz * swap.newVel);
    this.cupRoot.position.set(newX, 0, newZ);
    this._applySquishScale(this.cupRoot, this._cupSquish);

    if (this.table) {
      const distFade = 1.0 - THREE.MathUtils.smoothstep(Math.abs(swap.oldOffset), 4.4, 5.8);
      const timeFade = 1.0 - THREE.MathUtils.smoothstep(swap.t, 0.66, 0.78);
      const fade = Math.min(distFade, timeFade);
      this.table.updateOutgoingShadow(
        oldX,
        oldZ,
        (out.shadowStrength ?? 0.68) * fade,
        (out.causticStrength ?? 0.44) * fade
      );
    }

    if (swap.oldOffset <= -5.8 || swap.t >= 0.78) {
      this._disposeOutgoingSnapshot(out);
      this.table?.clearOutgoingShadow();
      this.wobble.setSlideLocked(false);
      this._cupSwap = null;
    }
  }

  emptyCup({ animate = true } = {}) {
    if (!animate || !this.cupRig) {
      this._finishCupSwapImmediately();
      this._clearContentsNow();
      this.wobble.shake(0.32);
      return;
    }
    this._startCupSwap(() => {
      this._rebuildCupGeometry(this.drinkState.cupType);
      this._clearContentsNow();
    }, { detachToppings: true });
  }

  shakeCup() {
    this.wobble.shake(1.0, false);
    this.drinkState.addShakeImpulse(0.45);
    this.toppingSystem.reignitePopping(0.9);
    this.sound.playShake();
  }

  isStackedLayout() {
    return Boolean(this.postFX?.isStacked);
  }

  isStirMode() {
    return Boolean(this.stirRod?.active);
  }

  setStirMode(enabled) {
    const next = Boolean(enabled);
    if (!this.stirRod || !this.wobble) return;
    if (this.stirRod.active === next && this.wobble.stirMode === next) return;

    this.stirRod.setActive(next);
    this.wobble.setStirMode(next, {
      onStirMove: (localX, localZ) => {
        this.stirRod.setTargetFromLocalXZ(localX, localZ, this.cupRig?.cavity);
      },
      onStirEnd: () => {
        this.stirRod.clearManualTarget();
      }
    });
    this._onStirModeChange?.(next);
  }

  toggleStirMode() {
    this.setStirMode(!this.isStirMode());
    return this.isStirMode();
  }

  onStirModeChange(cb) {
    this._onStirModeChange = cb;
  }

  _syncResolutionUniforms(w, h) {
    for (const material of [
      this.liquidVolume?.material, this.cupFrontMat, this.lidRimMat,
      this._outFrontMat, this._outLidMat, this._outLiquidMat
    ]) {
      if (material) material.uniforms.uResolution.value.set(w, h);
    }
  }

  _syncMotionUniforms(elapsed) {
    const wobbleVec = this.wobble.wobble;
    const tiltVec = this.wobble.cupTilt;
    const cupPos = this.wobble.cupPos;

    if (this.table) {
      this.table.material.uniforms.uCupPos.value.copy(cupPos);
      this.table.material.uniforms.uTime.value = elapsed;
    }
    if (this.sparkles) {
      this.sparkles.material.uniforms.uTime.value = elapsed;
      this.sparkles.material.uniforms.uBurst.value = this.drinkState.shakeGlow;
      this.sparkles.material.uniforms.uCupPos.value.copy(cupPos);
    }
    if (this.cupBackMat) {
      this.cupBackMat.uniforms.uWobble.value.copy(wobbleVec);
      this.cupBackMat.uniforms.uCupTilt.value.copy(tiltVec);
      this.cupBackMat.uniforms.uTime.value = elapsed;
    }
    if (this.cupFrontMat) {
      this.cupFrontMat.uniforms.uWobble.value.copy(wobbleVec);
      this.cupFrontMat.uniforms.uCupTilt.value.copy(tiltVec);
      this.cupFrontMat.uniforms.uTime.value = elapsed;
    }
    if (this.lidRimMat) {
      this.lidRimMat.uniforms.uWobble.value.copy(wobbleVec);
      this.lidRimMat.uniforms.uCupTilt.value.copy(tiltVec);
      this.lidRimMat.uniforms.uTime.value = elapsed;
    }
    if (this.liquidVolume?.material) {
      this.liquidVolume.material.uniforms.uWobble.value.copy(wobbleVec);
      this.liquidVolume.material.uniforms.uCupTilt.value.copy(tiltVec);
      this.liquidVolume.material.uniforms.uTime.value = elapsed;
    }
  }

  _renderMultiPass(sceneTarget, refractA, refractB, postFX, finalTarget, cam, w, h) {
    this._syncResolutionUniforms(w, h);

    this.renderer.setRenderTarget(sceneTarget);
    this.renderer.clear(true, true, false);

    cam.layers.set(0);
    this.renderer.render(this.scene, cam);

    cam.layers.set(1);
    this.renderer.render(this.scene, cam);

    this._blit(sceneTarget.texture, refractA);

    this.renderer.setRenderTarget(sceneTarget);
    this.liquidVolume.material.uniforms.uRefractTex.value = refractA.texture;
    if (this._cupSwap?.outgoing?.liquidMat) {
      this._cupSwap.outgoing.liquidMat.uniforms.uRefractTex.value = refractA.texture;
    }
    cam.layers.set(2);
    this.renderer.render(this.scene, cam);

    this._blit(sceneTarget.texture, refractB);

    this.renderer.setRenderTarget(sceneTarget);
    this.cupFrontMat.uniforms.uRefractTex.value = refractB.texture;
    this.lidRimMat.uniforms.uRefractTex.value = refractB.texture;
    if (this._cupSwap?.outgoing) {
      const out = this._cupSwap.outgoing;
      if (out.frontMat) out.frontMat.uniforms.uRefractTex.value = refractB.texture;
      if (out.lidMat) out.lidMat.uniforms.uRefractTex.value = refractB.texture;
    }
    cam.layers.set(3);
    this.renderer.render(this.scene, cam);

    cam.layers.set(4);
    this.renderer.render(this.scene, cam);

    cam.layers.enableAll();

    postFX.render(sceneTarget.texture, finalTarget);
  }

  _captureOffscreenSquareCanvas(size, { useCurrentCameraAngle = false, hideParticles = false, postFxOverrides = {} } = {}) {
    const capSceneRT = this._makeSceneTarget(size, size);
    const capRefractA = this._makeRefractTarget(size, size);
    const capRefractB = this._makeRefractTarget(size, size);
    const capOutRT = this._makeSceneTarget(size, size);
    const capPostFX = new PainterlyPostFX(this.renderer, size, size, {
      ...DEFAULT_POSTFX,
      logicalWidth: size,
      logicalHeight: size,
      isThumbnail: true,
      paperColor: this.preset.paperColor,
      ...postFxOverrides
    });

    const capCam = new THREE.PerspectiveCamera(33, 1.0, 0.1, 120);
    if (useCurrentCameraAngle) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const dist = THREE.MathUtils.clamp(offset.length(), 4.6, 6.2);
      offset.normalize().multiplyScalar(dist);
      capCam.position.copy(this.controls.target).add(offset);
      capCam.lookAt(this.controls.target);
    } else {
      capCam.position.set(0.26, 3.2, 4.7);
      capCam.lookAt(0, 0.68, 0);
    }

    const prevStreamVisible = this.pourStream.mesh.visible;
    const prevPopVisible = this.poppingFX.mesh.visible;
    const prevStirVisible = this.stirRod.group.visible;

    this.pourStream.mesh.visible = false;
    this.stirRod.group.visible = false;
    if (hideParticles) {
      this.poppingFX.mesh.visible = false;
    }

    this._renderMultiPass(
      capSceneRT,
      capRefractA,
      capRefractB,
      capPostFX,
      capOutRT,
      capCam,
      size,
      size
    );

    const pixels = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(capOutRT, 0, 0, size, size, pixels);

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      const dstRow = y * size * 4;
      imgData.data.set(pixels.subarray(srcRow, srcRow + size * 4), dstRow);
    }
    ctx.putImageData(imgData, 0, 0);

    this.pourStream.mesh.visible = prevStreamVisible;
    this.poppingFX.mesh.visible = prevPopVisible;
    this.stirRod.group.visible = prevStirVisible;

    capSceneRT.dispose();
    capRefractA.dispose();
    capRefractB.dispose();
    capOutRT.dispose();
    capPostFX.dispose();

    return canvas;
  }

  _computeSurfaceState() {
    const optical = this.drinkState.getOpticalSummary();
    const baseFill = this.drinkState.getFillLevel();
    const dispBonus = baseFill > 0.005 ? this.toppingSystem.getDisplacementFill() : 0;
    const effectiveFill = baseFill > 0.005 ? Math.min(0.89, baseFill + dispBonus) : 0;
    const shaderFill = baseFill >= 0.014 ? Math.min(0.89, 0.02 + baseFill + dispBonus) : 0;
    const waterSurfaceY = shaderFill * this.cupRig.cavity.height;
    return { optical, baseFill, dispBonus, effectiveFill, shaderFill, waterSurfaceY };
  }

  _syncFloatersToLiquid(shaderFill, waterSurfaceY) {
    const flCount = shaderFill > 0
      ? this.toppingSystem.fillSurfaceFloaters(this._floaterBuf, waterSurfaceY, MAX_FLOATERS)
      : 0;
    this.liquidVolume.setFloaters(flCount, this._floaterBuf);
  }

  renderThumbnail(presetKey, targetCanvas) {
    this._finishCupSwapImmediately();
    const prevKey = this.activePresetKey;
    const prevPreset = this.preset;
    const prevDrinkSnap = this.drinkState.cloneSnapshot();
    const prevToppingSnap = this.toppingSystem.cloneSnapshot(prevPreset);
    const prevPos = this.cupRoot.position.clone();
    const prevScale = this.cupRoot.scale.clone();
    const prevWobble = this.wobble.wobble.clone();
    const prevTilt = this.wobble.cupTilt.clone();
    const prevStirActive = this.isStirMode();

    this.loadPreset(presetKey);
    this.cupRoot.position.set(0, 0, 0);
    this.cupRoot.scale.set(1, 1, 1);
    this.wobble.wobble.set(0, 0);
    this.wobble.cupTilt.set(0, 0);
    this._syncMotionUniforms(0.4);
    const thumbSurface = this._computeSurfaceState();
    this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity, thumbSurface.dispBonus);
    this.toppingSystem.update(0.016, {
      cavity: this.cupRig.cavity,
      fillLevel: thumbSurface.effectiveFill,
      liquidCreaminess: thumbSurface.optical.creaminess ?? 0,
      wobbleController: this.wobble,
      jellyTint: thumbSurface.optical.jellyTint,
      waterSurfaceY: thumbSurface.waterSurfaceY,
      hasLiquidOverride: thumbSurface.shaderFill > 0,
      surfaceColor: thumbSurface.optical.surfaceColor,
      surfaceAbsorb: thumbSurface.optical.surfaceAbsorb,
      surfaceCream: thumbSurface.optical.surfaceCream,
      cupPos: this.wobble.cupPos
    });
    this._syncFloatersToLiquid(thumbSurface.shaderFill, thumbSurface.waterSurfaceY);

    const rendered = this._captureOffscreenSquareCanvas(180, {
      useCurrentCameraAngle: false,
      hideParticles: true,
      postFxOverrides: {
        styleStrength: 0.72,
        strokeLength: 4.8,
        paperStrength: 0.08,
        speckleStrength: 0.045,
        deckleRoughness: 0.78,
        paperColor: PRESETS[presetKey]?.paperColor ?? '#f8f6f0'
      }
    });

    targetCanvas.width = 180;
    targetCanvas.height = 180;
    targetCanvas.getContext('2d').drawImage(rendered, 0, 0);

    // Restore user's live custom drink state & toppings losslessly
    this.activePresetKey = prevKey;
    this.preset = prevPreset;
    this.renderer.setClearColor(pastelColor(prevPreset.table.topMistColor), 1);
    this._rebuildCupGeometry(prevDrinkSnap.cupType);
    this.drinkState.restoreSnapshot(prevDrinkSnap);
    this.toppingSystem.restoreSnapshot(prevToppingSnap);
    this.table.updatePreset(prevPreset, this.cupRig.cavity);
    this.sparkles.updatePreset(prevPreset);
    this.postFX.setParam('paperColor', prevPreset.paperColor);
    const restoredDisp = this.drinkState.getFillLevel() > 0.005 ? this.toppingSystem.getDisplacementFill() : 0;
    this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity, restoredDisp);
    this.table.updateLiveDrinkMood(this.drinkState.getOpticalSummary(), 0, true);
    this.cupRoot.position.copy(prevPos);
    this.cupRoot.scale.copy(prevScale);
    this.wobble.wobble.copy(prevWobble);
    this.wobble.cupTilt.copy(prevTilt);
    const restoredSurface = this._computeSurfaceState();
    this._syncFloatersToLiquid(restoredSurface.shaderFill, restoredSurface.waterSurfaceY);
    if (prevStirActive) this.setStirMode(true);
  }

  renderCurrentDrinkThumbnail(targetCanvas) {
    this._finishCupSwapImmediately();
    const prevPos = this.cupRoot.position.clone();
    const prevScale = this.cupRoot.scale.clone();
    const prevWobble = this.wobble.wobble.clone();
    const prevTilt = this.wobble.cupTilt.clone();

    this.cupRoot.position.set(0, 0, 0);
    this.cupRoot.scale.set(1, 1, 1);
    this.wobble.wobble.set(0, 0);
    this.wobble.cupTilt.set(0, 0);
    this._syncMotionUniforms(this._clock?.elapsedTime ?? 0.5);

    const rendered = this._captureOffscreenSquareCanvas(180, {
      useCurrentCameraAngle: false,
      hideParticles: false,
      postFxOverrides: {
        styleStrength: 0.72,
        strokeLength: 4.8,
        paperStrength: 0.08,
        speckleStrength: 0.045,
        deckleRoughness: 0.78
      }
    });

    targetCanvas.width = 180;
    targetCanvas.height = 180;
    targetCanvas.getContext('2d').drawImage(rendered, 0, 0);

    this.cupRoot.position.copy(prevPos);
    this.cupRoot.scale.copy(prevScale);
    this.wobble.wobble.copy(prevWobble);
    this.wobble.cupTilt.copy(prevTilt);
    return rendered.toDataURL('image/png');
  }

  capturePaintingCanvas(size = 920) {
    this._finishCupSwapImmediately();
    return this._captureOffscreenSquareCanvas(size, {
      useCurrentCameraAngle: true,
      hideParticles: false,
      postFxOverrides: {
        styleStrength: this.postFX.params.styleStrength,
        strokeLength: this.postFX.params.strokeLength,
        colorSigma: this.postFX.params.colorSigma,
        impastoStrength: this.postFX.params.impastoStrength,
        paperStrength: this.postFX.params.paperStrength,
        speckleStrength: this.postFX.params.speckleStrength,
        deckleRoughness: this.postFX.params.deckleRoughness
      }
    });
  }

  getCustomStudySnapshot(thumbCanvas) {
    const canvas = thumbCanvas ?? document.createElement('canvas');
    const thumbDataUrl = this.renderCurrentDrinkThumbnail(canvas);
    return {
      cupType: this.drinkState.cupType,
      presetKey: this.activePresetKey,
      drinkSnap: this.drinkState.cloneSnapshot(),
      toppingSnap: this.toppingSystem.cloneSnapshot(this.preset),
      thumbDataUrl
    };
  }

  _applyCustomStudyNow(study, { instantTable = true, withPop = false } = {}) {
    const nextPreset = PRESETS[study.presetKey] ?? PRESETS.kiwi;
    this.activePresetKey = nextPreset.id;
    this.preset = nextPreset;
    this.renderer.setClearColor(pastelColor(nextPreset.table.topMistColor), 1);

    this._rebuildCupGeometry(study.drinkSnap.cupType);
    this.drinkState.restoreSnapshot(study.drinkSnap);
    this.toppingSystem.restoreSnapshot({
      preset: nextPreset,
      entries: study.toppingSnap?.entries ?? []
    });
    this.poppingFX.clear();
    this.table.updatePreset(nextPreset, this.cupRig.cavity, instantTable);
    this.sparkles.updatePreset(nextPreset);
    this.postFX.setParam('paperColor', nextPreset.paperColor);
    this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity);
    this.table.updateLiveDrinkMood(this.drinkState.getOpticalSummary(), 0, instantTable);
    if (withPop) {
      this.wobble.shake(0.55);
    }
  }

  restoreCustomStudy(study, { animate = true } = {}) {
    if (!study?.drinkSnap) return;
    if (animate && this.cupRig) {
      this._startCupSwap(() => this._applyCustomStudyNow(study, { instantTable: false, withPop: false }), {
        detachToppings: true
      });
      return;
    }
    this._finishCupSwapImmediately();
    this.setStirMode(false);
    this._applyCustomStudyNow(study, { instantTable: true, withPop: true });
  }

  _resetCameraMotionBlur() {
    this._camVelInit = false;
    this._motionVel.set(0, 0);
    this._motionZoomVel = 0;
    this._motionSpeed = 0;
    this.postFX?.resetMotionHistory();
  }

  _updateCameraMotionBlur(dt, elapsed) {
    this._camRel.copy(this.camera.position).sub(this.controls.target);
    const dist = Math.max(this._camRel.length(), 0.001);
    this._camRel.divideScalar(dist);

    if (this._camVelInit) {
      const safeDt = THREE.MathUtils.clamp(dt, 1 / 144, 1 / 20);
      const dtNorm = 0.016 / safeDt;
      this.camera.updateMatrixWorld();
      const te = this.camera.matrixWorld.elements;
      this._camRight.set(te[0], te[1], te[2]).normalize();
      this._camUp.set(te[4], te[5], te[6]).normalize();
      this._camDelta.copy(this._camRel).sub(this._prevCamDir);

      const targetVx = -this._camDelta.dot(this._camRight) * 0.24 * dtNorm;
      const targetVy = -this._camDelta.dot(this._camUp) * 0.24 * dtNorm;
      const targetZoom = ((dist - this._prevCamDist) / Math.max(dist, 0.5)) * 0.16 * dtNorm;

      const targetMag = Math.hypot(targetVx, targetVy);
      const curMag = this._motionVel.length();
      const velRate = 1 - Math.exp(-(targetMag > curMag ? 22 : 8.5) * safeDt);
      this._motionVel.x = THREE.MathUtils.lerp(this._motionVel.x, targetVx, velRate);
      this._motionVel.y = THREE.MathUtils.lerp(this._motionVel.y, targetVy, velRate);

      const zoomRate = 1 - Math.exp(-(Math.abs(targetZoom) > Math.abs(this._motionZoomVel) ? 22 : 8.5) * safeDt);
      this._motionZoomVel = THREE.MathUtils.lerp(this._motionZoomVel, targetZoom, zoomRate);

      if (this._motionVel.lengthSq() > 0.013 * 0.013) {
        this._motionVel.setLength(0.013);
      }
      this._motionZoomVel = THREE.MathUtils.clamp(this._motionZoomVel, -0.010, 0.010);

      if (this._motionVel.length() < 0.00035 && Math.abs(this._motionZoomVel) < 0.00035) {
        this._motionVel.set(0, 0);
        this._motionZoomVel = 0;
      }
      this._motionSpeed = THREE.MathUtils.clamp(
        this._motionVel.length() / 0.0095 + Math.abs(this._motionZoomVel) * 3.5,
        0,
        1
      );
    }

    this._prevCamDir.copy(this._camRel);
    this._prevCamDist = dist;
    this._camVelInit = true;

    const az = Math.atan2(this._camRel.x, this._camRel.z);
    const pol = Math.acos(THREE.MathUtils.clamp(this._camRel.y, -1, 1));
    const lightPhase =
      elapsed * 0.52 +
      az * 14.0 +
      pol * 12.0 +
      (this.wobble.cupPos.x + this.wobble.cupPos.y) * 5.0 +
      this.wobble.wobble.length() * 6.0;

    const cupMotion = THREE.MathUtils.clamp(
      this.wobble.cupVel.length() * 0.42 +
        this.wobble.wobbleVel.length() * 0.30 +
        (this._cupSwap?.active ? 0.72 : 0.0),
      0,
      1
    );
    const totalMotion = Math.max(this._motionSpeed, cupMotion);

    this.postFX.setMotionBlur(
      this._motionVel.x,
      this._motionVel.y,
      this._motionZoomVel,
      totalMotion,
      elapsed,
      lightPhase
    );
    if (this.cupFrontMat?.uniforms?.uLightPhase) {
      this.cupFrontMat.uniforms.uLightPhase.value = lightPhase;
    }
    if (this.lidRimMat?.uniforms?.uLightPhase) {
      this.lidRimMat.uniforms.uLightPhase.value = lightPhase;
    }
    if (this._outFrontMat?.uniforms?.uLightPhase) {
      this._outFrontMat.uniforms.uLightPhase.value = lightPhase;
    }
    if (this._outLidMat?.uniforms?.uLightPhase) {
      this._outLidMat.uniforms.uLightPhase.value = lightPhase;
    }
  }

  _syncCameraFovToFrame() {
    const frameFracH = this.postFX.frameBounds.size / Math.max(1, this.height);
    const targetHalfTan = Math.tan(THREE.MathUtils.degToRad(34 * 0.5)) * (0.82 / Math.max(0.35, frameFracH));
    this.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(targetHalfTan)), 26, 62);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const cssW = Math.max(1, this.canvas.clientWidth);
    const cssH = Math.max(1, this.canvas.clientHeight);
    const nextW = Math.max(1, Math.floor(cssW * this.dpr));
    const nextH = Math.max(1, Math.floor(cssH * this.dpr));
    if (
      nextW === this.width &&
      nextH === this.height &&
      cssW === this.postFX.logicalWidth &&
      cssH === this.postFX.logicalHeight
    ) {
      return;
    }

    if (nextW !== this.width || nextH !== this.height) {
      this.width = nextW;
      this.height = nextH;
      this.renderer.setSize(nextW, nextH, false);

      this.sceneTarget.setSize(nextW, nextH);
      this.refractTargetA.setSize(nextW, nextH);
      this.refractTargetB.setSize(nextW, nextH);
    }
    this.postFX.resize(nextW, nextH, cssW, cssH);
    this._syncCameraFovToFrame();
    this._syncResolutionUniforms(nextW, nextH);
    this._resetCameraMotionBlur();
  }

  getPaintBoundsCSS() {
    const b = this.postFX.frameBounds;
    return {
      left: b.left / this.dpr,
      top: b.top / this.dpr,
      size: b.size / this.dpr
    };
  }

  start(onFrame) {
    this._onFrame = onFrame;
    const loop = () => {
      this._rafId = requestAnimationFrame(loop);
      const dt = this._clock.getDelta();
      const elapsed = this._clock.elapsedTime;

      const pourInfo = this.drinkState.update(dt);
      if (pourInfo.isPouring) {
        this.wobble.wobbleVel.x += Math.sin(elapsed * 21.0) * 0.25 * Math.min(dt, 0.033);
        this.wobble.wobbleVel.y += Math.cos(elapsed * 18.0) * 0.25 * Math.min(dt, 0.033);
      }
      if (pourInfo.fusionTriggered) {
        this.sound.playChime('fusion');
      }

      if (this._cupSwap?.active) {
        this._updateCupSwap(dt, elapsed);
      } else {
        this._stepSquishSpring(this, '_cupSquish', '_cupSquishVel', dt, 230.0, 8.4);
        this._applySquishScale(this.cupRoot, this._cupSquish);
      }

      this.controls.update();
      this.wobble.update(dt, { skipSlide: Boolean(this._cupSwap?.active) });
      this._updateCameraMotionBlur(dt, elapsed);

      const motionSpeed = this.wobble.cupVel.length() + this.wobble.wobbleVel.length() * 0.42;
      if (this.wobble.isDraggingCup || motionSpeed > 0.72) {
        this.drinkState.addMotionMixing(motionSpeed, dt);
      }
      if (this.wobble.isDraggingCup && motionSpeed > 2.2) {
        this.sound.playShake();
      }

      const { optical, dispBonus, effectiveFill, shaderFill, waterSurfaceY } = this._computeSurfaceState();

      this.sound.updatePour(pourInfo.isPouring, effectiveFill / 0.88, optical.creaminess ?? 0);

      // Update glass stirring rod & drive liquid vortex + gentle rim shimmer
      this.stirRod.update(dt, {
        cavity: this.cupRig.cavity,
        wobbleVec: this.wobble.wobble,
        tiltVec: this.wobble.cupTilt
      });
      if (this.stirRod.active && Math.abs(this.stirRod.angularVel) > 0.2 && effectiveFill >= 0.04) {
        this.drinkState.addStirImpulse(this.stirRod.angularVel, dt);
        this.wobble.wobbleVel.x += this.stirRod.tipVel.x * 0.35 * Math.min(dt, 0.033);
        this.wobble.wobbleVel.y += this.stirRod.tipVel.y * 0.35 * Math.min(dt, 0.033);
        this.sound.updateStir(this.stirRod.angularVel, true);
      } else {
        this.sound.updateStir(0, false);
      }

      const stirState = this.stirRod.active
        ? {
            active: true,
            x: this.stirRod.tipPos.x,
            z: this.stirRod.tipPos.z,
            vx: this.stirRod.tipVel.x,
            vz: this.stirRod.tipVel.y,
            angularVel: this.stirRod.angularVel
          }
        : null;

      this.liquidVolume.syncFromDrinkState(this.drinkState, this.cupRig.cavity, dispBonus);
      this.pourStream.sync(this.drinkState, this.cupRig.cavity, this.wobble.cupPos, elapsed, dispBonus);
      this.toppingSystem.update(dt, {
        cavity: this.cupRig.cavity,
        fillLevel: effectiveFill,
        liquidCreaminess: optical.creaminess ?? 0,
        wobbleController: this.wobble,
        jellyTint: optical.jellyTint,
        waterSurfaceY,
        hasLiquidOverride: shaderFill > 0,
        surfaceColor: optical.surfaceColor,
        surfaceAbsorb: optical.surfaceAbsorb,
        surfaceCream: optical.surfaceCream,
        cupPos: this.wobble.cupPos,
        stirState,
        onSplash: (x, z, str) => this.drinkState.triggerSplash(x, z, str),
        onToppingImpact: (type, hasLiq) => this.sound.playToppingSplash(type, hasLiq),
        onPopBurst: (x, y, z, variant) => {
          this.poppingFX.emitPopBurst(x, y, z, variant, 5);
          this.sound.playPopCrackle();
        },
        onFizzBubble: (x, y, z, variant) => this.poppingFX.emitFizzBubble(x, y, z, variant)
      });
      this._syncFloatersToLiquid(shaderFill, waterSurfaceY);

      const surfaceY = Math.max(0.05, effectiveFill * this.cupRig.cavity.height);
      const fizz = this.drinkState.getFizzProfile();
      if (fizz.rate > 0.02 && effectiveFill >= 0.06 && !this._cupSwap?.active) {
        this._fizzAccum += fizz.rate * 28.0 * Math.min(dt, 0.05);
        while (this._fizzAccum >= 1.0) {
          this._fizzAccum -= 1.0;
          this.poppingFX.emitAmbientBubble(this.cupRig.cavity, surfaceY, fizz.tintHex);
        }
      } else {
        this._fizzAccum = 0;
      }

      this.poppingFX.update(dt, surfaceY, this.wobble.wobble, elapsed, this.cupRig.cavity);
      this.table.updateLiveDrinkMood(optical, dt);

      this._syncMotionUniforms(elapsed);

      this._renderMultiPass(
        this.sceneTarget,
        this.refractTargetA,
        this.refractTargetB,
        this.postFX,
        null,
        this.camera,
        this.width,
        this.height
      );

      this._onFrame?.();
    };
    loop();
  }

  dispose() {
    cancelAnimationFrame(this._rafId);
    this._finishCupSwapImmediately();
    this.wobble.dispose();
    this.controls.dispose();
    this.toppingSystem.dispose();
    this.liquidVolume.dispose();
    this.pourStream.dispose();
    this.stirRod.dispose();
    this.poppingFX.dispose();
    this.sound.dispose();
    this.postFX.dispose();
    this.sceneTarget.dispose();
    this.refractTargetA.dispose();
    this.refractTargetB.dispose();
    this.blitGeo.dispose();
    this.blitMat.dispose();
    this.cupRig?.dispose();
    this.cupBackMat?.dispose();
    this.cupFrontMat?.dispose();
    this.lidRimMat?.dispose();
    this._outBackMat?.dispose();
    this._outFrontMat?.dispose();
    this._outLidMat?.dispose();
    this._outLiquidMat?.dispose();
    this.table?.dispose();
    this.sparkles?.dispose();
    this.renderer.dispose();
  }
}
