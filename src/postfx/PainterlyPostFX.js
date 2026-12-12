import * as THREE from 'three';
import { pastelColor } from '../config/presets.js';

function createFullscreenTriangle() {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
  const uvs = new Float32Array([0, 0, 2, 0, 0, 2]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

const FULLSCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const GLSL_NOISE_LIB = /* glsl */ `
  uvec2 pcg2d(uvec2 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v = v ^ (v >> 16u);
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v = v ^ (v >> 16u);
    return v;
  }

  vec2 rand2(vec2 p) {
    ivec2 ip = ivec2(floor(p));
    uvec2 q = pcg2d(uvec2(uint(ip.x) ^ 0x9e3779b9u, uint(ip.y) ^ 0x85ebca6bu));
    return vec2(q >> 8u) * (1.0 / 16777216.0);
  }

  float hash21(vec2 p) {
    return rand2(p).x;
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = r * p * 2.04;
      a *= 0.5;
    }
    return s;
  }
`;

// 创建、缩放和销毁始终使用相同的渲染目标顺序。
const RENDER_TARGETS = [
  ['paperFrameRT'], ['strokeNoiseRT'],
  ['tensorRT', true], ['blurHRT', true], ['blurSharpRT', true],
  ['blurWideHRT', true], ['blurWideRT', true], ['flowRT', true],
  ['strokeRT'], ['currFrameRT', false, true],
  ['prevHistoryRT', false, true], ['nextHistoryRT', false, true]
];

export class PainterlyPostFX {
  constructor(renderer, width, height, options = {}) {
    this.renderer = renderer;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.logicalWidth = Math.max(1, options.logicalWidth ?? this.width);
    this.logicalHeight = Math.max(1, options.logicalHeight ?? this.height);
    this.isThumbnail = Boolean(options.isThumbnail);
    this.isStacked = false;

    this.params = {
      styleStrength: options.styleStrength ?? 1.0,
      strokeLength: options.strokeLength ?? 16.0,
      colorSigma: options.colorSigma ?? 0.16,
      impastoStrength: options.impastoStrength ?? 0.0,
      paperStrength: options.paperStrength ?? 0.0,
      speckleStrength: options.speckleStrength ?? 1.05,
      frostStrength: options.frostStrength ?? 0.82,
      kuwaharaStrength: options.kuwaharaStrength ?? 0.58,
      motionBlurStrength: options.motionBlurStrength ?? 0.85,
      deckleRoughness: options.deckleRoughness ?? 1.0,
      rawSplit: options.rawSplit ?? 0.0,
      paperColor: pastelColor(options.paperColor ?? '#f8f6f0')
    };

    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = createFullscreenTriangle();
    this.passScene = new THREE.Scene();
    this.passMesh = new THREE.Mesh(this.quadGeo, new THREE.MeshBasicMaterial());
    this.passMesh.frustumCulled = false;
    this.passScene.add(this.passMesh);

    this.frameBounds = { left: 0, top: 0, size: 100 };
    this._paperDirty = true;
    this._motionVec = new THREE.Vector2(0, 0);
    this._motionZoom = 0;
    this._motionSpeed = 0;
    this._motionTime = 0;
    this._lightPhase = 0;
    this._hasHistory = false;

    this._createRenderTargets();
    this._createMaterials();
    this._updateFrameUniforms();
  }

  _makeRT(w, h, filter = THREE.LinearFilter) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: filter,
      magFilter: filter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    });
  }

  _createRenderTargets() {
    const hw = Math.max(1, Math.floor(this.width * 0.5));
    const hh = Math.max(1, Math.floor(this.height * 0.5));
    for (const [name, halfSize, historyOnly] of RENDER_TARGETS) {
      if (!historyOnly || !this.isThumbnail) {
        this[name] = this._makeRT(halfSize ? hw : this.width, halfSize ? hh : this.height);
      }
    }
  }

  _updateFrameUniforms() {
    const w = this.width;
    const h = this.height;
    const hw = Math.max(1, Math.floor(w * 0.5));
    const hh = Math.max(1, Math.floor(h * 0.5));
    const lw = Math.max(1, this.logicalWidth);
    const lh = Math.max(1, this.logicalHeight);
    let sqFracX;
    let sqFracY;
    let center;

    if (this.isThumbnail) {
      this.isStacked = false;
      sqFracX = 0.88;
      sqFracY = 0.88;
      center = new THREE.Vector2(0.5, 0.5);
    } else {
      this.isStacked = lw < 860 || lw / Math.max(1, lh) < 0.92;
      if (this.isStacked) {
        const topPad = 64;
        const bottomPad = Math.min(220, Math.max(178, lh * 0.23));
        const sidePad = 18;
        const availH = Math.max(160, lh - topPad - bottomPad);
        const availW = Math.max(160, lw - sidePad * 2);
        const sqCss = Math.min(availH, availW, lh * 0.56);
        const centerYCss = topPad + availH * 0.5;
        sqFracX = sqCss / lw;
        sqFracY = sqCss / lh;
        center = new THREE.Vector2(0.5, 1.0 - centerYCss / lh);
      } else {
        const sideMin = lw >= 1220 ? 256 : 206;
        const sqCss = Math.max(260, Math.min(lh * 0.82, lw - sideMin * 2));
        sqFracX = sqCss / lw;
        sqFracY = sqCss / lh;
        center = new THREE.Vector2(0.5, 0.50);
      }
    }
    const halfSize = new THREE.Vector2(sqFracX * 0.5, sqFracY * 0.5);

    this.frameBounds = {
      left: (center.x - halfSize.x) * w,
      top: (1.0 - (center.y + halfSize.y)) * h,
      size: halfSize.x * 2.0 * w
    };

    if (this.paperMat) {
      this.paperMat.uniforms.uResolution.value.set(w, h);
      this.paperMat.uniforms.uFrameCenter.value.copy(center);
      this.paperMat.uniforms.uFrameHalf.value.copy(halfSize);
      this.paperMat.uniforms.uDeckleRoughness.value = this.params.deckleRoughness;
    }
    if (this.strokeNoiseMat) {
      this.strokeNoiseMat.uniforms.uResolution.value.set(w, h);
    }
    if (this.compositeMat) {
      this.compositeMat.uniforms.uResolution.value.set(w, h);
      this.compositeMat.uniforms.uFrameCenter.value.copy(center);
      this.compositeMat.uniforms.uFrameHalf.value.copy(halfSize);
    }
    if (this.tensorMat) {
      this.tensorMat.uniforms.uResolution.value.set(w, h);
    }
    this.blurHMat?.uniforms.uHalfRes.value.set(hw, hh);
    this.blurSharpVMat?.uniforms.uHalfRes.value.set(hw, hh);
    this.blurWideHMat?.uniforms.uHalfRes.value.set(hw, hh);
    this.blurWideVMat?.uniforms.uHalfRes.value.set(hw, hh);
    this.flowMat?.uniforms.uHalfRes.value.set(hw, hh);
    this.strokeMat?.uniforms.uResolution.value.set(w, h);
    this.temporalMat?.uniforms.uResolution.value.set(w, h);
  }

  _createBlurMaterial(strideX, strideY) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uInputTex: { value: null },
        uHalfRes: { value: new THREE.Vector2(this.width * 0.5, this.height * 0.5) }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uInputTex;
        uniform vec2 uHalfRes;
        in vec2 vUv;
        out vec4 fragColor;

        void main() {
          vec2 stepUv = vec2(${strideX.toFixed(2)}, ${strideY.toFixed(2)}) / max(uHalfRes, vec2(1.0));
          float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
          vec4 acc = texture(uInputTex, vUv) * w[0];
          for (int i = 1; i < 5; i++) {
            vec2 off = stepUv * float(i);
            acc += texture(uInputTex, clamp(vUv + off, vec2(0.002), vec2(0.998))) * w[i];
            acc += texture(uInputTex, clamp(vUv - off, vec2(0.002), vec2(0.998))) * w[i];
          }
          fragColor = acc;
        }
      `
    });
  }

  _createMaterials() {
    // Pass 0a: Cached Paper Grain, Bristle Height & Deckled Frame Mask
    this.paperMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uFrameCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uFrameHalf: { value: new THREE.Vector2(0.3, 0.4) },
        uDeckleRoughness: { value: this.params.deckleRoughness },
        uIsThumbnail: { value: this.isThumbnail ? 1.0 : 0.0 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform vec2 uResolution;
        uniform vec2 uFrameCenter;
        uniform vec2 uFrameHalf;
        uniform float uDeckleRoughness;
        uniform float uIsThumbnail;
        in vec2 vUv;
        out vec4 fragColor;

        ${GLSL_NOISE_LIB}

        void main() {
          vec2 px = vUv * uResolution;
          float scale = mix(1.0, 0.55, uIsThumbnail);

          // Subtle background paper tooth + soft fbm mist
          float fineSand = hash21(floor(px));
          float softMist = fbm(px * 0.16 + vec2(5.1, 2.3));
          float pebble = fbm(px * 0.22);
          float paperGrain = clamp(fineSand * 0.72 + softMist * 0.28, 0.0, 1.0);
          float bristle = clamp(fbm(px * 0.14 + vec2(3.7, 9.2)) * 0.68 + softMist * 0.32, 0.0, 1.0);

          // Organic deckled dry-brush square frame
          vec2 halfPx = uFrameHalf * uResolution;
          vec2 relPx = (vUv - uFrameCenter) * uResolution;
          vec2 dBox = abs(relPx) - halfPx;
          float boxSdf = length(max(dBox, 0.0)) + min(max(dBox.x, dBox.y), 0.0);

          float edgeAngleNoise = fbm(relPx * 0.016 * scale + vec2(3.4, 8.1)) - 0.5;
          float fineWobble = (fbm(relPx * 0.095 * scale + vec2(12.2, 4.7)) - 0.5);
          float bristleDrag = (vnoise(vec2(relPx.x * 0.14, relPx.y * 0.42) * scale) - 0.5);

          float rough = uDeckleRoughness * mix(1.0, 0.55, uIsThumbnail);
          float perturb = edgeAngleNoise * 14.0 * rough + fineWobble * 8.5 * rough + bristleDrag * 5.5 * rough;

          float edgeDist = boxSdf + perturb;
          float feather = mix(2.2, 3.8, pebble) * rough;
          float frameMask = 1.0 - smoothstep(-feather * 0.6, feather, edgeDist);

          float outsideBand = smoothstep(1.5, 4.0, edgeDist) * (1.0 - smoothstep(12.0 * rough, 24.0 * rough, edgeDist));
          float cell = vnoise(px * 0.38);
          float fleck = smoothstep(0.87, 0.935, cell) * outsideBand;
          float edgePool = smoothstep(-7.0 * rough, -0.5, edgeDist) * (1.0 - smoothstep(-0.5, 2.5, edgeDist));

          fragColor = vec4(paperGrain, bristle, clamp(frameMask, 0.0, 1.0), clamp(max(fleck, edgePool * 0.5), 0.0, 1.0));
        }
      `
    });

    // Pass 0b: Cached Voronoi Circular Brush-Dab Field (matched identically in strokeMat.snapDabCenter)
    this.strokeNoiseMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uIsThumbnail: { value: this.isThumbnail ? 1.0 : 0.0 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform vec2 uResolution;
        uniform float uIsThumbnail;
        in vec2 vUv;
        out vec4 fragColor;

        ${GLSL_NOISE_LIB}

        void main() {
          vec2 px = vUv * uResolution;
          float strokeWidth = mix(26.0, 12.0, uIsThumbnail);
          float cellPx = strokeWidth * 1.7;
          vec2 uvCell = px / cellPx;
          vec2 ip = floor(uvCell);

          vec2 center = rand2(ip + vec2(13.7, 29.1)) * 0.40 + 0.30;
          float distPx = length(fract(uvCell) - center) * cellPx;
          float radPx = (0.32 + 0.28 * hash21(ip + vec2(41.9, 2.3))) * strokeWidth;

          float dabMask = 1.0 - smoothstep(radPx - strokeWidth * 0.10, radPx + strokeWidth * 0.06, distPx);
          float dabId = hash21(ip + vec2(5.1, 3.7));
          float bristle = clamp(
            vnoise(px / (strokeWidth * 0.1 + 1.6) + 41.3) * 0.35 +
            vnoise(px / (strokeWidth * 0.03 + 0.9) + 17.9) * 0.15 +
            0.5,
            0.0,
            1.0
          );

          fragColor = vec4(dabMask, dabId, bristle, 1.0);
        }
      `
    });

    // Pass 1: Full RGB 3x3 Sobel Structure Tensor (captures isoluminant fruit & pastel boundaries)
    this.tensorMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uSceneTex: { value: null },
        uResolution: { value: new THREE.Vector2(this.width, this.height) }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSceneTex;
        uniform vec2 uResolution;
        in vec2 vUv;
        out vec4 fragColor;

        vec3 sampleRgb(vec2 uv) {
          return texture(uSceneTex, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
        }

        void main() {
          vec2 t = 1.0 / max(uResolution, vec2(1.0));
          vec3 tl = sampleRgb(vUv + vec2(-t.x,  t.y));
          vec3 tc = sampleRgb(vUv + vec2( 0.0,  t.y));
          vec3 tr = sampleRgb(vUv + vec2( t.x,  t.y));
          vec3 ml = sampleRgb(vUv + vec2(-t.x,  0.0));
          vec3 mr = sampleRgb(vUv + vec2( t.x,  0.0));
          vec3 bl = sampleRgb(vUv + vec2(-t.x, -t.y));
          vec3 bc = sampleRgb(vUv + vec2( 0.0, -t.y));
          vec3 br = sampleRgb(vUv + vec2( t.x, -t.y));

          vec3 gx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * 0.25;
          vec3 gy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * 0.25;

          float jxx = dot(gx, gx);
          float jyy = dot(gy, gy);
          float jxy = dot(gx, gy);
          float trace = jxx + jyy;
          float denom = trace + 0.02;

          float nxx = clamp(jxx / denom, 0.0, 1.0);
          float nyy = clamp(jyy / denom, 0.0, 1.0);
          float nxy = clamp((jxy / denom) + 0.5, 0.0, 1.0);
          float edgeMag = clamp(trace * 2.5, 0.0, 1.0);

          fragColor = vec4(nxx, nyy, nxy, edgeMag);
        }
      `
    });

    // Pass 2: Dual-Scale Separable Gaussian Blurs (sharp + wide radiating halo)
    this.blurHMat = this._createBlurMaterial(1.0, 0.0);
    this.blurSharpVMat = this._createBlurMaterial(0.0, 1.0);
    this.blurWideHMat = this._createBlurMaterial(3.5, 0.0);
    this.blurWideVMat = this._createBlurMaterial(0.0, 3.5);

    // Pass 3: Dual-Scale Halo Double-Angle Edge Tangent Flow (ETF)
    this.flowMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uSharpTex: { value: null },
        uWideTex: { value: null },
        uHalfRes: { value: new THREE.Vector2(this.width * 0.5, this.height * 0.5) }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSharpTex;
        uniform sampler2D uWideTex;
        uniform vec2 uHalfRes;
        in vec2 vUv;
        out vec4 fragColor;

        ${GLSL_NOISE_LIB}

        void main() {
          vec4 s = texture(uSharpTex, vUv);
          vec4 w = texture(uWideTex, vUv);
          vec3 sT = vec3(s.r, s.g, s.b - 0.5);
          vec3 wT = vec3(w.r, w.g, w.b - 0.5);

          float baseA = 0.28 + (vnoise(vUv * 4.5 + 23.1) - 0.5) * 0.42;
          vec2 baseDir = vec2(-sin(baseA), cos(baseA));
          vec3 defT = vec3(baseDir.x * baseDir.x, baseDir.y * baseDir.y, baseDir.x * baseDir.y) * 0.08;

          vec3 comb = sT + wT * 8.0 + defT;
          vec2 dbl = vec2(-(comb.x - comb.y), -2.0 * comb.z);
          vec2 dblUnit = dbl / max(length(dbl), 1e-6);

          float wAng = (vnoise(vUv * 12.0 + 77.7) - 0.5) * 0.40;
          float cW = cos(wAng);
          float sW = sin(wAng);
          vec2 wandered = vec2(dblUnit.x * cW - dblUnit.y * sW, dblUnit.x * sW + dblUnit.y * cW);

          fragColor = vec4(wandered * 0.5 + 0.5, sqrt(max(s.a, 0.0)), sqrt(max(w.a, 0.0)));
        }
      `
    });

    // Pass 4: Bidirectional Streamline LIC + Voronoi Cell-Snapped Flat Gouache Brush Dabs
    this.strokeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uSceneTex: { value: null },
        uFlowTex: { value: null },
        uStrokeNoiseTex: { value: null },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uStrokeLength: { value: this.params.strokeLength },
        uKuwaharaStrength: { value: this.params.kuwaharaStrength },
        uIsThumbnail: { value: this.isThumbnail ? 1.0 : 0.0 },
        uTime: { value: 0.0 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSceneTex;
        uniform sampler2D uFlowTex;
        uniform sampler2D uStrokeNoiseTex;
        uniform vec2 uResolution;
        uniform float uStrokeLength;
        uniform float uKuwaharaStrength;
        uniform float uIsThumbnail;
        uniform float uTime;

        in vec2 vUv;
        out vec4 fragColor;

        ${GLSL_NOISE_LIB}

        vec2 readTangent(vec2 uv) {
          vec2 flow = texture(uFlowTex, clamp(uv, vec2(0.002), vec2(0.998))).rg * 2.0 - 1.0;
          float halfAng = 0.5 * atan(flow.y, flow.x);
          return vec2(cos(halfAng), sin(halfAng));
        }

        vec2 snapDabCenter(vec2 pxPos, float cellPx) {
          vec2 ip = floor(pxPos / cellPx);
          return (ip + rand2(ip + vec2(13.7, 29.1)) * 0.40 + 0.30) * cellPx;
        }

        void main() {
          vec2 px = vUv * uResolution;
          vec2 texel = 1.0 / max(uResolution, vec2(1.0));
          vec3 centerCol = texture(uSceneTex, vUv).rgb;
          vec4 sn0 = texture(uStrokeNoiseTex, vUv);

          float strokeWidth = mix(26.0, 12.0, uIsThumbnail);
          float cellPx = strokeWidth * 1.7;
          float density = 0.34;
          float stepPx = max(0.5, uStrokeLength * mix(0.36, 0.18, uIsThumbnail));
          float jitter = (sn0.b - 0.5) * 0.45;

          vec3 E = centerCol;
          float T = 1.0;
          vec2 startDir = readTangent(vUv);

          vec2 bestPos = px;
          float bestId = sn0.g;
          float act0 = step(sn0.g, density);
          float var0 = fract(sn0.g / max(density, 0.001) * 7.31) * 0.45 + 0.55;
          float bestScore = sn0.r * act0 * var0;

          for (int dirSign = -1; dirSign <= 1; dirSign += 2) {
            vec2 pos = px;
            vec2 curDir = startDir * float(dirSign);
            for (int i = 1; i <= 10; i++) {
              float tNorm = float(i) / 10.0;
              vec2 nextDir = readTangent(pos * texel);
              if (dot(nextDir, curDir) < 0.0) nextDir = -nextDir;
              curDir = normalize(mix(curDir, nextDir, 0.65));
              pos += curDir * stepPx;

              vec2 uvPos = clamp(pos * texel, vec2(0.002), vec2(0.998));
              vec3 sampleCol = texture(uSceneTex, uvPos).rgb;
              float k = 0.5 + 0.5 * cos(tNorm * 3.14159265);
              E += sampleCol * k;
              T += k;

              vec4 sn = texture(uStrokeNoiseTex, uvPos);
              float dabActive = step(sn.g, density);
              float varW = fract(sn.g / max(density, 0.001) * 7.31) * 0.45 + 0.55;
              float score = sn.r * dabActive * varW * smoothstep(1.0, 0.55, tNorm + jitter);
              if (score > bestScore) {
                bestScore = score;
                bestPos = pos;
                bestId = sn.g;
              }
            }
          }

          vec2 dabUv = clamp(snapDabCenter(bestPos, cellPx) * texel, vec2(0.002), vec2(0.998));
          vec3 dabCol = texture(uSceneTex, dabUv).rgb * (1.0 + (fract(bestId * 13.7) - 0.5) * 0.07);
          vec3 contourSmear = E / max(T, 1e-4);
          vec3 painted = mix(
            contourSmear,
            dabCol,
            smoothstep(0.02, 0.22, bestScore) * clamp(uKuwaharaStrength, 0.0, 1.0)
          );

          fragColor = vec4(painted, bestScore);
        }
      `
    });

    // Pass 5: Similarity-Gated Gouache Smear + Edge-Crossing Circular Stipple Swap + 9-Level Pastel Dither
    this.compositeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      toneMapped: false,
      uniforms: {
        uSceneTex: { value: null },
        uStrokeTex: { value: null },
        uPaperTex: { value: null },
        uFlowTex: { value: null },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uFrameCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uFrameHalf: { value: new THREE.Vector2(0.3, 0.4) },
        uPaperColor: { value: this.params.paperColor },
        uStyleStrength: { value: this.params.styleStrength },
        uImpastoStrength: { value: this.params.impastoStrength },
        uPaperStrength: { value: this.params.paperStrength },
        uSpeckleStrength: { value: this.params.speckleStrength },
        uFrostStrength: { value: this.params.frostStrength },
        uMotionVec: { value: new THREE.Vector2(0, 0) },
        uMotionZoom: { value: 0.0 },
        uMotionSpeed: { value: 0.0 },
        uLightPhase: { value: 0.0 },
        uTime: { value: 0.0 },
        uIsThumbnail: { value: this.isThumbnail ? 1.0 : 0.0 },
        uRawSplit: { value: this.params.rawSplit }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSceneTex;
        uniform sampler2D uStrokeTex;
        uniform sampler2D uPaperTex;
        uniform sampler2D uFlowTex;
        uniform vec2 uResolution;
        uniform vec2 uFrameCenter;
        uniform vec2 uFrameHalf;
        uniform vec3 uPaperColor;
        uniform float uStyleStrength;
        uniform float uImpastoStrength;
        uniform float uPaperStrength;
        uniform float uSpeckleStrength;
        uniform float uFrostStrength;
        uniform vec2 uMotionVec;
        uniform float uMotionZoom;
        uniform float uMotionSpeed;
        uniform float uLightPhase;
        uniform float uTime;
        uniform float uIsThumbnail;
        uniform float uRawSplit;

        in vec2 vUv;
        out vec4 fragColor;

        ${GLSL_NOISE_LIB}

        vec2 pixRand(uvec2 pix, uvec2 salt) {
          uvec2 q = pcg2d(pix ^ salt);
          return vec2(q >> 8u) * (1.0 / 16777216.0);
        }

        vec2 phaseRand(uvec2 cell, int p0, float pf, uvec2 salt) {
          uvec2 s0 = salt ^ uvec2(uint(p0) * 1664525u, uint(p0) * 2246822519u);
          uvec2 s1 = salt ^ uvec2(uint(p0 + 1) * 1664525u, uint(p0 + 1) * 2246822519u);
          vec2 r0 = pixRand(cell, s0);
          vec2 r1 = pixRand(cell, s1);
          return mix(r0, r1, pf);
        }

        void main() {
          vec4 paperData = texture(uPaperTex, vUv);
          vec2 texel = 1.0 / max(uResolution, vec2(1.0));
          vec2 px = vUv * uResolution;
          float paperGrain = paperData.r;
          float frameMask = paperData.b;
          float edgeExtra = paperData.a;
          uvec2 pix = uvec2(gl_FragCoord.xy);

          // Raw split wipe for #debug visual inspection
          if (uRawSplit > 0.001 && vUv.x < uRawSplit) {
            if (abs(vUv.x - uRawSplit) < texel.x * 1.6) {
              fragColor = vec4(vec3(0.25), 1.0);
              return;
            }
            fragColor = vec4(texture(uSceneTex, vUv).rgb, 1.0);
            return;
          }

          vec3 orig = texture(uSceneTex, vUv).rgb;
          vec4 strokeData = texture(uStrokeTex, vUv);

          // A. Silky aperiodic-jittered directional orbit motion blur when camera orbits
          if (uMotionSpeed > 0.002 && uIsThumbnail < 0.5) {
            vec2 mVec = uMotionVec + (vUv - uFrameCenter) * uMotionZoom;
            if (dot(mVec, mVec) > 1e-7) {
              float jitter = pixRand(pix, uvec2(uint(floor(max(uTime, 0.0) * 1000.0)) * 1664525u, 0x9e3779b9u)).x;
              vec3 origAcc = vec3(0.0);
              vec4 strokeAcc = vec4(0.0);
              float mWSum = 0.0;
              for (int i = 0; i < 9; i++) {
                float t = ((float(i) + jitter) / 9.0 - 0.5) * 1.15;
                float mw = max(0.08, 1.0 - 0.55 * abs(t * 1.7));
                vec2 mUv = clamp(vUv + mVec * t, vec2(0.002), vec2(0.998));
                origAcc += texture(uSceneTex, mUv).rgb * mw;
                strokeAcc += texture(uStrokeTex, mUv) * mw;
                mWSum += mw;
              }
              orig = origAcc / max(mWSum, 1e-4);
              strokeData = strokeAcc / max(mWSum, 1e-4);
            }
          }

          // B. Color-Similarity-Gated Gouache Smear (preserves sharp glass glints & vivid fruit rims)
          vec3 rawCol = clamp(orig, 0.0, 1.0);
          vec3 strokeCol = clamp(strokeData.rgb, 0.0, 1.0);
          vec3 sDiff = strokeCol - rawCol;
          float simGate = exp(-dot(sDiff, sDiff) * 10.0);
          vec3 col = mix(rawCol, strokeCol, clamp(uStyleStrength * 0.52 * simGate, 0.0, 1.0));

          // C. Perpendicular Edge-Crossing Circular Stipple Color-Swap
          vec4 flowSample = texture(uFlowTex, vUv);
          vec2 dblFlow = flowSample.rg * 2.0 - 1.0;
          float flowAng = 0.5 * atan(dblFlow.y, dblFlow.x);
          vec2 perp = vec2(-sin(flowAng), cos(flowAng));
          float sharpEdge = flowSample.b;
          float wideEdge = flowSample.a;

          if (uSpeckleStrength > 0.001) {
            float cellSize = mix(1.90, 1.30, uIsThumbnail);
            vec2 spCoord = px / cellSize;
            vec2 spCell = floor(spCoord);
            float hProb = hash21(spCell + vec2(33.0, 17.0));
            float hSign = hash21(spCell + vec2(88.1, 71.1));
            float sgn = hSign < 0.5 ? 1.0 : -1.0;
            float jumpPx = cellSize * (1.2 + hProb * 3.0);
            vec2 swapUv = clamp(vUv + perp * sgn * jumpPx * texel, vec2(0.002), vec2(0.998));

            vec2 caOff = perp * (0.45 * sharpEdge) * texel;
            float swR = texture(uSceneTex, clamp(swapUv + caOff, vec2(0.002), vec2(0.998))).r;
            float swG = texture(uSceneTex, swapUv).g;
            float swB = texture(uSceneTex, clamp(swapUv - caOff, vec2(0.002), vec2(0.998))).b;
            vec3 swapCol = vec3(swR, swG, swB);

            float edgeGate = smoothstep(0.02, 0.11, wideEdge) * 0.85
                           + smoothstep(0.03, 0.20, sharpEdge) * 0.30
                           + 0.04;
            float clumpNoise = vnoise(px * 0.045 + vec2(12.7, 5.1)) + vnoise(px * 0.14 + vec2(3.3, 9.4)) * 0.35;
            float clumpMask = smoothstep(0.18, 0.85, clumpNoise);

            vec2 dotJitter = rand2(spCell + vec2(5.5, 11.3));
            float dotRad = hSign * 0.30 + 0.15;
            float dotDist = length(fract(spCoord) - (dotJitter * 0.50 + 0.25));
            float dotMask = 1.0 - smoothstep(dotRad - 0.08, dotRad + 0.04, dotDist);

            float probThresh = uSpeckleStrength * min(1.4, uStyleStrength) * edgeGate * clumpMask * 1.15 * (1.0 - min(1.0, uMotionSpeed) * 0.35);
            float swapMask = step(hProb, probThresh) * dotMask;
            col = mix(col, swapCol, swapMask);
          }

          // D. 9-Level Organic Pastel Dither Quantization
          if (uFrostStrength > 0.001) {
            float dPhase = (uIsThumbnail < 0.5 ? uLightPhase : 0.0) * 0.22;
            int dp0 = int(floor(dPhase));
            float dpf = smoothstep(0.0, 1.0, fract(dPhase));
            float pixDither = phaseRand(pix, dp0, dpf, uvec2(0x68bc21ebu, 0x02e5be93u)).x;
            float mistDither = vnoise(px * 0.65 + vec2(9.1, 4.7));
            float dField = clamp(mistDither * 0.58 + pixDither * 0.42 + 0.06, 0.0, 1.0);
            vec3 quantCol = floor(col * 9.0 + dField) / 9.0;
            float qMix = clamp(uFrostStrength * 0.54 * min(1.3, uStyleStrength) * (1.0 - min(1.0, uMotionSpeed) * 0.35), 0.0, 0.68);
            col = mix(col, quantCol, qMix);
          }

          // E. Optional subtle stroke relief & paper tooth (default 0) + clean deckled border composite
          if (uImpastoStrength > 0.0005) {
            float hR = texture(uStrokeTex, vUv + vec2(texel.x * 1.6, 0.0)).a;
            float hL = texture(uStrokeTex, vUv - vec2(texel.x * 1.6, 0.0)).a;
            float hU = texture(uStrokeTex, vUv + vec2(0.0, texel.y * 1.6)).a;
            float hD = texture(uStrokeTex, vUv - vec2(0.0, texel.y * 1.6)).a;
            vec2 gradH = vec2(hR - hL, hU - hD);
            col += dot(gradH, normalize(vec2(-0.65, 0.76))) * uImpastoStrength;
          }
          if (uPaperStrength > 0.0005) {
            float luma = dot(col, vec3(0.299, 0.587, 0.114));
            float midMask = 1.0 - smoothstep(0.76, 0.99, luma) * 0.55;
            col += (paperGrain - 0.5) * 2.0 * uPaperStrength * midMask * 0.35;
          }

          col *= 1.0 - edgeExtra * 0.045 * frameMask;

          vec3 paperBg = uPaperColor;
          vec2 inwardDir = normalize(uFrameCenter - vUv + vec2(1e-5));
          vec3 fleckColor = texture(uStrokeTex, clamp(vUv + inwardDir * texel * 14.0, vec2(0.01), vec2(0.99))).rgb;

          float paintAlpha = max(frameMask, edgeExtra * 0.82);
          vec3 paintCol = mix(fleckColor, col, smoothstep(0.05, 0.65, frameMask));
          vec3 finalCol = mix(paperBg, paintCol, clamp(paintAlpha, 0.0, 1.0));

          fragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
        }
      `
    });

    if (!this.isThumbnail) {
      // Pass 6: Clean Motion-Only Afterimage Cohesion (stationary trailWeight === 0.0 for full crispness)
      this.temporalMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        toneMapped: false,
        uniforms: {
          uCurrTex: { value: null },
          uPrevTex: { value: null },
          uPaperTex: { value: null },
          uFlowTex: { value: null },
          uResolution: { value: new THREE.Vector2(this.width, this.height) },
          uTime: { value: 0.0 },
          uMotionSpeed: { value: 0.0 },
          uTrailWeight: { value: 0.0 }
        },
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D uCurrTex;
          uniform sampler2D uPrevTex;
          uniform sampler2D uPaperTex;
          uniform sampler2D uFlowTex;
          uniform vec2 uResolution;
          uniform float uTime;
          uniform float uMotionSpeed;
          uniform float uTrailWeight;
          in vec2 vUv;
          out vec4 fragColor;

          void main() {
            vec3 curr = texture(uCurrTex, vUv).rgb;
            if (uTrailWeight <= 0.001) {
              fragColor = vec4(curr, 1.0);
              return;
            }
            vec2 dblFlow = texture(uFlowTex, vUv).rg * 2.0 - 1.0;
            float ang = 0.5 * atan(dblFlow.y, dblFlow.x);
            vec2 tangent = vec2(cos(ang), sin(ang));
            vec2 texel = 1.0 / max(uResolution, vec2(1.0));
            float osc = sin(uTime * 1.05 + vUv.x * 11.0 + vUv.y * 8.5);
            vec2 meltOff = tangent * osc * texel * (min(1.0, uMotionSpeed) * 1.35);

            vec3 prev = texture(uPrevTex, clamp(vUv + meltOff, vec2(0.002), vec2(0.998))).rgb;
            float frameMask = texture(uPaperTex, vUv).b;
            float w = clamp(uTrailWeight * smoothstep(0.08, 0.65, frameMask), 0.0, 0.78);
            fragColor = vec4(mix(curr, prev, w), 1.0);
          }
        `
      });

      this.blitMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        toneMapped: false,
        uniforms: {
          uSrc: { value: null }
        },
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D uSrc;
          in vec2 vUv;
          out vec4 fragColor;
          void main() {
            fragColor = vec4(texture(uSrc, vUv).rgb, 1.0);
          }
        `
      });
    }
  }

  setParam(key, value) {
    if (key === 'paperColor') {
      this.params.paperColor.copy(pastelColor(value));
      this.compositeMat.uniforms.uPaperColor.value.copy(this.params.paperColor);
      return;
    }
    if (key in this.params) {
      this.params[key] = value;
    }
    if (key === 'deckleRoughness') {
      this.paperMat.uniforms.uDeckleRoughness.value = value;
      this._paperDirty = true;
    } else if (key === 'strokeLength') {
      this.strokeMat.uniforms.uStrokeLength.value = value;
    } else if (key === 'colorSigma') {
      this.params.colorSigma = value;
    } else if (key === 'styleStrength') {
      this.compositeMat.uniforms.uStyleStrength.value = value;
    } else if (key === 'impastoStrength') {
      this.compositeMat.uniforms.uImpastoStrength.value = value;
    } else if (key === 'paperStrength') {
      this.compositeMat.uniforms.uPaperStrength.value = value;
    } else if (key === 'speckleStrength') {
      this.compositeMat.uniforms.uSpeckleStrength.value = value;
    } else if (key === 'frostStrength') {
      this.compositeMat.uniforms.uFrostStrength.value = value;
    } else if (key === 'kuwaharaStrength') {
      this.strokeMat.uniforms.uKuwaharaStrength.value = value;
    } else if (key === 'motionBlurStrength') {
      this.params.motionBlurStrength = value;
    } else if (key === 'rawSplit') {
      this.compositeMat.uniforms.uRawSplit.value = value;
    }
  }

  setMotionBlur(vx, vy, zoomVel, speed, time = 0, lightPhase = 0) {
    const scale = this.isThumbnail ? 0 : this.params.motionBlurStrength;
    const svx = vx * scale;
    const svy = vy * scale;
    const sz = zoomVel * scale;
    const spd = Math.min(1.5, speed * scale);
    this._motionVec.set(svx, svy);
    this._motionZoom = sz;
    this._motionSpeed = spd;
    this._motionTime = time;
    this._lightPhase = this.isThumbnail ? 0 : lightPhase;
    this.compositeMat.uniforms.uMotionVec.value.set(svx, svy);
    this.compositeMat.uniforms.uMotionZoom.value = sz;
    this.compositeMat.uniforms.uMotionSpeed.value = spd;
    this.compositeMat.uniforms.uTime.value = time;
    this.compositeMat.uniforms.uLightPhase.value = this._lightPhase;
    this.strokeMat.uniforms.uTime.value = this.isThumbnail ? 0 : time;
    if (this.temporalMat) {
      this.temporalMat.uniforms.uTime.value = time;
      this.temporalMat.uniforms.uMotionSpeed.value = spd;
    }
  }

  resetMotionHistory() {
    this._hasHistory = false;
    this.setMotionBlur(0, 0, 0, 0, this._motionTime, this._lightPhase);
  }

  resize(width, height, logicalWidth = width, logicalHeight = height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const lw = Math.max(1, logicalWidth);
    const lh = Math.max(1, logicalHeight);
    if (w === this.width && h === this.height && lw === this.logicalWidth && lh === this.logicalHeight) {
      return;
    }
    this.logicalWidth = lw;
    this.logicalHeight = lh;
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      const hw = Math.max(1, Math.floor(w * 0.5));
      const hh = Math.max(1, Math.floor(h * 0.5));
      for (const [name, halfSize] of RENDER_TARGETS) {
        this[name]?.setSize(halfSize ? hw : w, halfSize ? hh : h);
      }
      this._hasHistory = false;
      this._paperDirty = true;
    } else {
      this._paperDirty = true;
    }
    this._updateFrameUniforms();
  }

  _runPass(material, target) {
    this.passMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.passScene, this.orthoCamera);
  }

  render(sceneTexture, outputTarget = null) {
    if (this._paperDirty) {
      this._runPass(this.paperMat, this.paperFrameRT);
      this._runPass(this.strokeNoiseMat, this.strokeNoiseRT);
      this._paperDirty = false;
    }

    // Pass 1: RGB 3x3 Sobel structure tensor
    this.tensorMat.uniforms.uSceneTex.value = sceneTexture;
    this._runPass(this.tensorMat, this.tensorRT);

    // Pass 2a & 2b: Sharp blur + wide radiating halo blur
    this.blurHMat.uniforms.uInputTex.value = this.tensorRT.texture;
    this._runPass(this.blurHMat, this.blurHRT);
    this.blurSharpVMat.uniforms.uInputTex.value = this.blurHRT.texture;
    this._runPass(this.blurSharpVMat, this.blurSharpRT);

    this.blurWideHMat.uniforms.uInputTex.value = this.blurSharpRT.texture;
    this._runPass(this.blurWideHMat, this.blurWideHRT);
    this.blurWideVMat.uniforms.uInputTex.value = this.blurWideHRT.texture;
    this._runPass(this.blurWideVMat, this.blurWideRT);

    // Pass 3: Dual-scale halo double-angle ETF
    this.flowMat.uniforms.uSharpTex.value = this.blurSharpRT.texture;
    this.flowMat.uniforms.uWideTex.value = this.blurWideRT.texture;
    this._runPass(this.flowMat, this.flowRT);

    // Pass 4: Bidirectional streamline LIC + Voronoi cell-snapped gouache brush dabs
    this.strokeMat.uniforms.uSceneTex.value = sceneTexture;
    this.strokeMat.uniforms.uFlowTex.value = this.flowRT.texture;
    this.strokeMat.uniforms.uStrokeNoiseTex.value = this.strokeNoiseRT.texture;
    this._runPass(this.strokeMat, this.strokeRT);

    // Pass 5: Similarity-gated smear + perpendicular stipple swap + 9-level pastel dither
    this.compositeMat.uniforms.uSceneTex.value = sceneTexture;
    this.compositeMat.uniforms.uStrokeTex.value = this.strokeRT.texture;
    this.compositeMat.uniforms.uPaperTex.value = this.paperFrameRT.texture;
    this.compositeMat.uniforms.uFlowTex.value = this.flowRT.texture;

    if (this.isThumbnail || outputTarget !== null || !this.currFrameRT) {
      this._runPass(this.compositeMat, outputTarget);
      return;
    }

    this._runPass(this.compositeMat, this.currFrameRT);

    // Pass 6: Motion-only afterimage trail (zero static temporal smudge)
    const activeTrail =
      THREE.MathUtils.smoothstep(this._motionSpeed, 0.015, 0.55) * 0.72 * Math.min(1.25, this.params.motionBlurStrength);
    const trailWeight = this._hasHistory ? Math.min(0.76, activeTrail) : 0.0;
    this.temporalMat.uniforms.uCurrTex.value = this.currFrameRT.texture;
    this.temporalMat.uniforms.uPrevTex.value = this.prevHistoryRT.texture;
    this.temporalMat.uniforms.uPaperTex.value = this.paperFrameRT.texture;
    this.temporalMat.uniforms.uFlowTex.value = this.flowRT.texture;
    this.temporalMat.uniforms.uTrailWeight.value = trailWeight;
    this._runPass(this.temporalMat, this.nextHistoryRT);

    this.blitMat.uniforms.uSrc.value = this.nextHistoryRT.texture;
    this._runPass(this.blitMat, null);

    const swap = this.prevHistoryRT;
    this.prevHistoryRT = this.nextHistoryRT;
    this.nextHistoryRT = swap;
    this._hasHistory = true;
  }

  dispose() {
    this.quadGeo.dispose();
    for (const [name] of RENDER_TARGETS) {
      this[name]?.dispose();
    }
    this.paperMat.dispose();
    this.strokeNoiseMat.dispose();
    this.tensorMat.dispose();
    this.blurHMat.dispose();
    this.blurSharpVMat.dispose();
    this.blurWideHMat.dispose();
    this.blurWideVMat.dispose();
    this.flowMat.dispose();
    this.strokeMat.dispose();
    this.compositeMat.dispose();
    this.temporalMat?.dispose();
    this.blitMat?.dispose();
  }
}
