import * as THREE from 'three';
import { pastelColor } from '../config/presets.js';
import { MAX_LAYERS } from '../state/DrinkState.js';

export const MAX_FLOATERS = 8;

function buildUnitLiquidGeometry(radialSegments = 72, heightSegments = 36, capRings = 12) {
  const cols = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const angles = [];
  const heightFracs = [];
  const radialFracs = [];
  const isCaps = [];
  const indices = [];

  for (let i = 0; i <= heightSegments; i++) {
    const v = i / heightSegments;
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const ang = u * Math.PI * 2;
      positions.push(Math.cos(ang), v, Math.sin(ang));
      uvs.push(u, v);
      angles.push(ang);
      heightFracs.push(v);
      radialFracs.push(1.0);
      isCaps.push(0.0);
    }
  }

  for (let i = 0; i < heightSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const capBase = positions.length / 3;
  for (let k = 0; k <= capRings; k++) {
    const rFrac = k / capRings;
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const ang = u * Math.PI * 2;
      positions.push(Math.cos(ang) * rFrac, 1.0, Math.sin(ang) * rFrac);
      uvs.push(0.5 + Math.cos(ang) * 0.5 * rFrac, 0.5 + Math.sin(ang) * 0.5 * rFrac);
      angles.push(ang);
      heightFracs.push(1.0);
      radialFracs.push(rFrac);
      isCaps.push(1.0);
    }
  }

  for (let k = 0; k < capRings; k++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = capBase + k * cols + j;
      const b = a + 1;
      const c = capBase + (k + 1) * cols + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aAngle', new THREE.Float32BufferAttribute(angles, 1));
  geo.setAttribute('aHeightFrac', new THREE.Float32BufferAttribute(heightFracs, 1));
  geo.setAttribute('aRadialFrac', new THREE.Float32BufferAttribute(radialFracs, 1));
  geo.setAttribute('aIsCap', new THREE.Float32BufferAttribute(isCaps, 1));
  geo.setIndex(indices);
  return geo;
}

const CUP_TYPES = ['deli', 'tulip', 'jar', 'coupe', 'ribbed', 'goblet', 'bubble', 'chalice', 'square'];
function cupTypeToIndex(ct) {
  return CUP_TYPES.indexOf(ct) + 1;
}

export function createMultiLayerLiquidVolume(preset) {
  const geometry = buildUnitLiquidGeometry(72, 36, 20);

  const defaultColors = Array.from({ length: MAX_LAYERS }, () => pastelColor('#78de65'));
  const defaultAbsorbs = Array.from({ length: MAX_LAYERS }, () => pastelColor('#46b04d'));
  const defaultTops = new Float32Array(MAX_LAYERS).fill(1.0);
  const defaultCreams = new Float32Array(MAX_LAYERS).fill(0.4);

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    customProgramCacheKey: () => 'atelier_liquid_vol_v10',
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    toneMapped: false,
    uniforms: {
      uRefractTex: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 800) },
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uCupType: { value: cupTypeToIndex(preset.cupType) },
      uCupHeight: { value: preset.cupType === 'deli' ? 1.18 : 1.52 },
      uFillLevel: { value: 0.65 },
      uMeniscusHeight: { value: 0.048 },
      uWobble: { value: new THREE.Vector2() },
      uCupTilt: { value: new THREE.Vector2() },
      uSplashCenter: { value: new THREE.Vector2() },
      uPourRipple: { value: 0.0 },
      uTime: { value: 0.0 },
      uLayerCount: { value: 2 },
      uLayerColors: { value: defaultColors },
      uLayerAbsorbs: { value: defaultAbsorbs },
      uLayerTops: { value: defaultTops },
      uLayerCreams: { value: defaultCreams },
      uDiffusion: { value: 0.08 },
      uMixProgress: { value: 0.0 },
      uSwirlPhase: { value: 0.0 },
      uBlendedColor: { value: pastelColor('#78de65') },
      uBlendedAbsorb: { value: pastelColor('#46b04d') },
      uBlendedCream: { value: 0.4 },
      uFloaterCount: { value: 0 },
      uFloaters: { value: Array.from({ length: MAX_FLOATERS }, () => new THREE.Vector4(99, 99, 0.001, 0)) }
    },
    vertexShader: /* glsl */ `
      in float aAngle;
      in float aHeightFrac;
      in float aRadialFrac;
      in float aIsCap;

      uniform int uCupType;
      uniform float uCupHeight;
      uniform float uFillLevel;
      uniform float uMeniscusHeight;
      uniform vec2 uWobble;
      uniform vec2 uCupTilt;
      uniform vec2 uSplashCenter;
      uniform float uPourRipple;
      uniform float uTime;

      out vec3 vLocalPos;
      out vec3 vWorldPos;
      out vec3 vWorldNormal;
      out vec2 vUv;
      out float vAngle;
      out float vLayerCoord;
      out float vMeniscus;
      out float vIsCap;
      out float vRadialFrac;

      float getPolygonFactor(float angle, float sides, float roundness) {
        float sector = 6.2831853 / sides;
        float halfSector = sector * 0.5;
        float local = abs(mod(mod(angle, sector) + sector, sector) - halfSector);
        float poly = cos(halfSector) / max(0.45, cos(local));
        return mix(poly, 1.0, roundness);
      }

      float getInnerRadius(float y) {
        float t = clamp(y / uCupHeight, 0.0, 1.0);
        if (uCupType == 9) {
          if (t < 0.09) {
            return 0.62 + 0.14 * sin((t / 0.09) * 1.5707963);
          }
          float w = (t - 0.09) / 0.91;
          return mix(0.76, 0.85, pow(max(w, 1e-4), 0.95));
        }
        if (uCupType == 8) {
          if (t < 0.14) {
            return 0.36 + 0.08 * sin((t / 0.14) * 1.5707963);
          }
          float w = (t - 0.14) / 0.86;
          return 0.44 + 0.72 * pow(max(w, 1e-4), 0.78);
        }
        if (uCupType == 7) {
          if (t < 0.10) {
            return 0.50 + 0.18 * sin((t / 0.10) * 1.5707963);
          }
          float w = (t - 0.10) / 0.90;
          return mix(0.68, 0.74, w) + sin(w * 9.42477796) * 0.145 + pow(max(0.0, (w - 0.88) / 0.12), 2.0) * 0.06;
        }
        if (uCupType == 6) {
          if (t < 0.09) {
            return 0.42 + 0.08 * sin((t / 0.09) * 1.5707963);
          }
          if (t < 0.30) {
            float w1 = (t - 0.09) / 0.21;
            return mix(0.50, 0.42, w1) - sin(w1 * 3.14159265) * 0.09;
          }
          float w2 = (t - 0.30) / 0.70;
          return 0.42 + 0.52 * pow(max(w2, 1e-4), 0.72) + sin(w2 * 3.14159265) * 0.07;
        }
        if (uCupType == 5) {
          if (t < 0.08) {
            return 0.50 + 0.07 * sin((t / 0.08) * 1.5707963);
          }
          if (t < 0.28) {
            float w1 = (t - 0.08) / 0.20;
            return mix(0.57, 0.71, smoothstep(0.0, 1.0, w1));
          }
          float w2 = (t - 0.28) / 0.72;
          return mix(0.71, 0.77, w2);
        }
        if (uCupType == 4) {
          if (t < 0.14) {
            return 0.40 + 0.08 * sin((t / 0.14) * 1.5707963);
          }
          float w = (t - 0.14) / 0.86;
          return 0.48 + 0.54 * pow(max(w, 1e-4), 0.62) + sin(w * 3.14159265) * 0.055;
        }
        if (uCupType == 3) {
          if (t < 0.12) {
            return 0.56 + 0.16 * sin((t / 0.12) * 1.5707963);
          }
          float w = (t - 0.12) / 0.88;
          float shoulder = mix(0.72, 0.59, smoothstep(0.28, 0.85, w));
          float belly = sin(pow(max(w, 1e-4), 0.75) * 3.14159265) * 0.14;
          float lip = pow(max(1e-4, (w - 0.80) / 0.20), 2.0) * 0.075;
          return shoulder + belly + lip;
        }
        if (uCupType == 2) {
          if (t < 0.10) {
            return 0.36 + 0.06 * sin((t / 0.10) * 1.5707963);
          }
          float w = (t - 0.10) / 0.90;
          float base = mix(0.42, 0.64, pow(max(w, 1e-4), 0.65));
          float belly = sin(pow(max(w, 1e-4), 0.85) * 3.14159265) * 0.19;
          float tuck = -sin(max(0.0, (w - 0.55) / 0.45) * 3.14159265) * 0.065;
          float lipFlare = pow(max(1e-4, (w - 0.78) / 0.22), 2.0) * 0.075;
          return base + belly + tuck + lipFlare;
        }
        if (uCupType == 1) {
          if (t < 0.08) {
            return 0.54 + 0.09 * sin((t / 0.08) * 1.5707963);
          }
          float wall = (t - 0.08) / 0.92;
          return mix(0.63, 0.94, pow(max(wall, 1e-4), 0.92));
        }
        if (t < 0.09) {
          return 0.46 + 0.10 * sin((t / 0.09) * 1.5707963);
        }
        float wall = (t - 0.09) / 0.91;
        return mix(0.56, 0.87, pow(max(wall, 1e-4), 0.94));
      }

      float getPolyScale(float angle, float yNorm) {
        if (uCupType == 9) {
          float roundness = mix(0.42, 0.24, clamp(yNorm, 0.0, 1.0));
          return getPolygonFactor(angle + 0.52, 4.0, roundness);
        }
        if (uCupType == 8) {
          float yn = clamp(yNorm, 0.0, 1.0);
          float petalMask = smoothstep(0.20, 0.95, yn);
          return 1.0 + 0.055 * petalMask * cos(angle * 8.0);
        }
        if (uCupType == 7) {
          return 1.0 + 0.010 * cos(angle * 8.0);
        }
        if (uCupType == 6) {
          float roundness = mix(0.56, 0.22, clamp(yNorm, 0.0, 1.0));
          return getPolygonFactor(angle + 0.15, 6.0, roundness);
        }
        if (uCupType == 5) {
          float yn = clamp(yNorm, 0.0, 1.0);
          float ribMask = smoothstep(0.24, 0.34, yn) * (1.0 - smoothstep(0.90, 0.99, yn));
          return 1.0 + 0.026 * ribMask * cos(angle * 16.0);
        }
        if (uCupType == 4) {
          float yn = clamp(yNorm, 0.0, 1.0);
          float waveMask = smoothstep(0.30, 0.90, yn);
          return 1.0 + 0.024 * waveMask * cos(angle * 10.0);
        }
        if (uCupType == 3) {
          return 1.0 + 0.006 * cos(angle * 4.0);
        }
        if (uCupType == 2) {
          float yn = clamp(yNorm, 0.0, 1.0);
          float fluteMask = smoothstep(0.08, 0.24, yn) * (1.0 - smoothstep(0.84, 0.98, yn));
          return 1.0 + 0.028 * fluteMask * cos(angle * 12.0);
        }
        if (uCupType == 1) {
          return 1.0 + 0.008 * cos(angle * 3.0 + yNorm);
        }
        float roundness = mix(0.68, 0.44, clamp(yNorm, 0.0, 1.0));
        return getPolygonFactor(angle + 0.22, 8.0, roundness);
      }

      float getBaseFrac() {
        if (uCupType == 9) return 0.064;
        if (uCupType == 3) return 0.076;
        if (uCupType == 5) return 0.072;
        if (uCupType == 6) return 0.048;
        if (uCupType == 7) return 0.038;
        if (uCupType == 2) return 0.028;
        if (uCupType == 8) return 0.024;
        if (uCupType == 4) return 0.022;
        return 0.024;
      }

      float getWallInset() {
        if (uCupType == 9) return 0.020;
        if (uCupType == 3) return 0.024;
        if (uCupType == 5) return 0.022;
        if (uCupType == 6) return 0.019;
        if (uCupType == 7) return 0.018;
        if (uCupType == 2) return 0.015;
        if (uCupType == 8) return 0.013;
        if (uCupType == 4) return 0.012;
        return 0.018;
      }

      vec3 evalLiquidPos(float ang, float hFrac, float rFrac, float isCap) {
        float minY = getBaseFrac() * uCupHeight;
        float maxY = max(minY + 0.025, uFillLevel * uCupHeight);
        float baseY = mix(minY, maxY, hFrac);

        float menRise = 0.0;
        if (isCap > 0.5) {
          menRise = pow(max(rFrac, 1e-4), 6.0) * uMeniscusHeight * 0.62;
        } else if (hFrac > 0.93) {
          float mf = (hFrac - 0.93) / 0.07;
          menRise = mf * mf * uMeniscusHeight * 0.62;
        }

        float wave = 0.006 * sin(ang * 3.0 + 0.5) * mix(hFrac, rFrac, isCap);
        float y = baseY + menRise + wave;
        float yNorm = y / uCupHeight;
        float edgeR = max(0.015, getInnerRadius(y) * getPolyScale(ang, yNorm) - getWallInset());
        float r = edgeR * rFrac;
        vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);

        if (isCap > 0.5 && uPourRipple > 0.001) {
          float dist = length(p.xz - uSplashCenter);
          float ring = sin(dist * 24.0 - uTime * 11.5) * exp(-dist * 3.2);
          p.y += ring * uPourRipple * 0.024 * (1.0 - rFrac * 0.4);
        }

        float tiltAngleX = uCupTilt.y * 0.42;
        float tiltAngleZ = -uCupTilt.x * 0.42;
        p.x += p.y * tiltAngleZ;
        p.z += p.y * tiltAngleX;

        float wWeight = smoothstep(0.08, 0.90, yNorm);
        p.x += uWobble.x * wWeight * 0.125;
        p.z += uWobble.y * wWeight * 0.125;
        if (isCap > 0.5 || hFrac > 0.82) {
          float menWeight = mix(smoothstep(0.82, 1.0, hFrac), 0.35 + 0.65 * rFrac, isCap);
          p.y += dot(p.xz, uWobble) * 0.285 * menWeight;
        }
        p.y = min(p.y, uCupHeight - 0.015);
        return p;
      }

      void main() {
        vUv = uv;
        vAngle = aAngle;
        vLayerCoord = aIsCap > 0.5 ? 1.0 : aHeightFrac;
        vMeniscus = aIsCap > 0.5 ? smoothstep(0.84, 1.0, aRadialFrac) : smoothstep(0.92, 1.0, aHeightFrac);
        vIsCap = aIsCap;
        vRadialFrac = aRadialFrac;

        vec3 p = evalLiquidPos(aAngle, aHeightFrac, aRadialFrac, aIsCap);
        vLocalPos = p;
        vec3 localN;
        if (aIsCap > 0.5) {
          float dr = 0.04;
          float da = 0.06;
          float rNext = min(1.0, aRadialFrac + dr);
          float rPrev = max(0.0, aRadialFrac - dr);
          vec3 dR = evalLiquidPos(aAngle, 1.0, rNext, 1.0) - evalLiquidPos(aAngle, 1.0, rPrev, 1.0);
          float safeR = max(0.06, aRadialFrac);
          vec3 dA = evalLiquidPos(aAngle + da, 1.0, safeR, 1.0) - evalLiquidPos(aAngle - da, 1.0, safeR, 1.0);
          localN = normalize(cross(dA, dR));
          if (localN.y < 0.0) localN = -localN;
        } else {
          float da = 0.05;
          float dh = 0.04;
          vec3 dA = evalLiquidPos(aAngle + da, aHeightFrac, 1.0, 0.0) - evalLiquidPos(aAngle - da, aHeightFrac, 1.0, 0.0);
          vec3 dH = evalLiquidPos(aAngle, min(1.0, aHeightFrac + dh), 1.0, 0.0) - evalLiquidPos(aAngle, max(0.0, aHeightFrac - dh), 1.0, 0.0);
          localN = normalize(cross(dH, dA));
          vec2 radialOut = normalize(vec2(p.x, p.z) + vec2(1e-5));
          if (dot(localN.xz, radialOut) < 0.0) localN = -localN;
        }

        // Continuous tight capillary meniscus fillet across cap-wall waterline rim
        vec3 radialDir = normalize(vec3(p.x, 0.0, p.z) + vec3(1e-5, 0.0, 0.0));
        vec3 rimMidN = normalize(radialDir * 0.68 + vec3(0.0, 0.73, 0.0));
        if (aIsCap > 0.5) {
          float capFillet = smoothstep(0.91, 1.0, aRadialFrac);
          localN = normalize(mix(localN, rimMidN, capFillet * 0.72));
        } else {
          float wallFillet = smoothstep(0.94, 1.0, aHeightFrac);
          localN = normalize(mix(localN, rimMidN, wallFillet * 0.72));
        }

        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localN);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRefractTex;
      uniform vec2 uResolution;
      uniform vec3 uLightDir;
      uniform int uLayerCount;
      uniform vec3 uLayerColors[${MAX_LAYERS}];
      uniform vec3 uLayerAbsorbs[${MAX_LAYERS}];
      uniform float uLayerTops[${MAX_LAYERS}];
      uniform float uLayerCreams[${MAX_LAYERS}];

      uniform vec2 uWobble;
      uniform float uPourRipple;
      uniform float uTime;
      uniform float uDiffusion;
      uniform float uMixProgress;
      uniform float uSwirlPhase;
      uniform vec3 uBlendedColor;
      uniform vec3 uBlendedAbsorb;
      uniform float uBlendedCream;
      uniform int uFloaterCount;
      uniform vec4 uFloaters[${MAX_FLOATERS}];

      in vec3 vLocalPos;
      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in vec2 vUv;
      in float vAngle;
      in float vLayerCoord;
      in float vMeniscus;
      in float vIsCap;
      in float vRadialFrac;
      out vec4 fragColor;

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

      float randAngle(vec2 p) {
        uvec2 q = pcg2d(uvec2(gl_FragCoord.xy) ^ uvec2(0x9e3779b9u, 0x85ebca6bu));
        return float(q.x >> 8u) * (6.2831853 / 16777216.0);
      }

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash31(i + vec3(0, 0, 0)), hash31(i + vec3(1, 0, 0)), f.x),
            mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), f.x),
            f.y
          ),
          mix(
            mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), f.x),
            mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise3(p);
          p = p * 2.03 + vec3(1.7, 9.2, 4.1);
          a *= 0.5;
        }
        return v;
      }

      vec3 sampleSoftRefract(vec2 baseUv, vec2 dir, float mip, float clarity) {
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));
        float angle = randAngle(gl_FragCoord.xy);
        mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
        float spread = mix(1.05, 0.22, clarity) * exp2(mip * 0.40);
        vec2 chShift = dir * 0.11 * clarity;

        vec2 cUv = clamp(baseUv, vec2(0.015), vec2(0.985));
        float cr = textureLod(uRefractTex, clamp(cUv + chShift, vec2(0.015), vec2(0.985)), mip).r;
        float cg = textureLod(uRefractTex, cUv, mip).g;
        float cb = textureLod(uRefractTex, clamp(cUv - chShift, vec2(0.015), vec2(0.985)), mip).b;
        vec3 centerCol = vec3(cr, cg, cb);
        float centerW = mix(0.52, 0.80, clarity);
        float outerW = (1.0 - centerW) * 0.25;
        vec3 sum = centerCol * centerW;

        vec2 offsets[4] = vec2[4](
          vec2(1.0, 0.0),
          vec2(-1.0, 0.0),
          vec2(0.0, 1.0),
          vec2(0.0, -1.0)
        );
        for (int i = 0; i < 4; i++) {
          vec2 o = rot * offsets[i] * texel * spread + dir * 0.10;
          sum += textureLod(uRefractTex, clamp(baseUv + o, vec2(0.015), vec2(0.985)), mip).rgb * outerW;
        }
        return sum;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 viewN = normalize((viewMatrix * vec4(N, 0.0)).xyz);

        // Seamless cylindrical 3D coordinates (zero seam at angle 0 / 2pi)
        float swirlTwist = vAngle + vLayerCoord * (1.5 + uMixProgress * 7.2) + uSwirlPhase;
        float rad = mix(1.55, 0.45 + vRadialFrac * 1.15, vIsCap);
        vec3 cyl = vec3(cos(swirlTwist) * rad, sin(swirlTwist) * rad, vLayerCoord * 3.1);

        float drift = uTime * 0.14;
        float q1 = fbm3(cyl + vec3(0.0, 0.0, -drift));
        float q2 = fbm3(cyl * 1.72 + vec3(q1 * 1.45, -q1 * 1.25, drift * 0.7));
        float plume = (q1 * 0.55 + q2 * 0.45) - 0.5;

        // Organic watercolor bleeding coordinate across side walls and top surface
        float warpAmp = 0.10 + uDiffusion * 0.30 + uMixProgress * 0.46;
        float h;
        if (vIsCap < 0.5) {
          h = clamp(vLayerCoord + plume * warpAmp, 0.0, 1.0);
        } else {
          float topPull = (1.0 - vRadialFrac * 0.55) * (0.08 + uDiffusion * 0.26 + uMixProgress * 0.50);
          h = clamp(1.0 - topPull + plume * (0.16 + uMixProgress * 0.44), 0.0, 1.0);
        }

        vec3 layerCol = uLayerColors[0];
        vec3 layerAbs = uLayerAbsorbs[0];
        float layerCream = uLayerCreams[0];
        float blendW = 0.11 + uDiffusion * 0.50 + uMixProgress * 0.35;

        for (int i = 1; i < ${MAX_LAYERS}; i++) {
          if (i >= uLayerCount) break;
          float boundary = uLayerTops[i - 1];
          float m = smoothstep(boundary - blendW, boundary + blendW, h);
          layerCol = mix(layerCol, uLayerColors[i], m);
          layerAbs = mix(layerAbs, uLayerAbsorbs[i], m);
          layerCream = mix(layerCream, uLayerCreams[i], m);
        }

        // Marbled mid-shake swirl wisps transitioning smoothly to full homogenized new color
        if (uLayerCount >= 2 && uMixProgress > 0.001) {
          float homo = smoothstep(0.36, 0.96, uMixProgress);
          float wisp = sin(clamp(uMixProgress, 0.0, 1.0) * 3.1415926) * (q2 - 0.5) * 0.24;
          layerCol = mix(layerCol, uBlendedColor, homo) + (uBlendedColor - layerCol) * wisp;
          layerAbs = mix(layerAbs, uBlendedAbsorb, homo);
          layerCream = mix(layerCream, uBlendedCream, homo);
        }

        // 1. Creamy / milky velvety path
        float ndotl = dot(N, uLightDir);
        float wrap = clamp((ndotl + 0.72) / 1.72, 0.0, 1.0);
        float rim = pow(max(1.0 - max(dot(N, V), 0.0), 1e-4), 2.2);
        vec3 creamyCol = mix(layerAbs, layerCol * 1.06, wrap);
        creamyCol += layerCol * (rim * 0.14 + vMeniscus * 0.05);

        // 2. Crystal translucent jelly/tea/soda refraction path + floater contact softening
        float contactShadow = 0.0;
        float contactMeniscus = 0.0;
        float contactDamp = 0.0;
        float shallowPeek = 0.0;
        float floaterZone = mix(smoothstep(0.76, 1.0, vLayerCoord), 1.0, vIsCap);
        if (floaterZone > 0.001 && uFloaterCount > 0) {
          for (int i = 0; i < ${MAX_FLOATERS}; i++) {
            if (i >= uFloaterCount) break;
            vec4 fl = uFloaters[i];
            float w = fl.w * floaterZone;
            if (w <= 0.001) continue;
            float r = max(fl.z, 0.05);
            float d = length(vLocalPos.xz - fl.xy);
            float edgeNorm = (d - r * 0.86) / r;
            float ao = exp(-pow(max(edgeNorm, 0.0) / 0.46, 2.0)) * smoothstep(-0.35, 0.08, edgeNorm);
            contactShadow = max(contactShadow, ao * w);
            float men = exp(-pow((edgeNorm - 0.06) / 0.16, 2.0));
            contactMeniscus = max(contactMeniscus, men * w);
            float nearEdge = exp(-pow(edgeNorm / 0.42, 2.0));
            contactDamp = max(contactDamp, nearEdge * w);
            float under = 1.0 - smoothstep(r * 0.65, r * 1.38, d);
            shallowPeek = max(shallowPeek, under * w);
          }
        }

        vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
        float ndotv = abs(dot(N, V));

        // Tight capillary meniscus seam band around the cap-wall junction
        float rimSeam = mix(smoothstep(0.92, 1.0, vLayerCoord), smoothstep(0.89, 1.0, vRadialFrac), vIsCap);
        float seamDamp = 1.0 - rimSeam * 0.84;
        float capSeamBlend = mix(vIsCap, 0.5, rimSeam);

        // True Snell ray deviation: gentle glass->water (1.08) on side wall, air->water (1.333) on top cap
        vec3 rayIn = -V;
        float eta = mix(1.0 / 1.08, 1.0 / 1.333, capSeamBlend);
        vec3 rayRefr = refract(rayIn, N, eta);
        vec3 devWorld = rayRefr - rayIn;
        vec2 devView = (viewMatrix * vec4(devWorld, 0.0)).xy;

        // Suppress side-wall vertical jump since outer glass refracts in Pass 3
        devView.y *= mix(0.32, 0.78, capSeamBlend);

        float edgeGuard = smoothstep(0.03, 0.28, ndotv);
        float refrScale = mix(0.022, 0.040, capSeamBlend) * (0.45 + 0.55 * edgeGuard) * seamDamp * (1.0 - contactDamp * 0.78);
        vec2 refractShift = devView * refrScale;

        float refractMip = mix(0.02, 0.74, smoothstep(0.08, 0.65, layerCream)) + rimSeam * 0.22;
        float clarity = (1.0 - smoothstep(0.05, 0.35, layerCream)) * (1.0 - rimSeam * 0.30);
        vec3 bg = sampleSoftRefract(screenUv + refractShift, refractShift, refractMip, clarity);

        float pathLen = mix(0.28, 0.90, 1.0 - ndotv);
        pathLen *= mix(1.0, 0.64, vIsCap * (1.0 - vRadialFrac * 0.45));
        float unifiedDye = mix(mix(0.34, 0.25, vIsCap), 0.29, rimSeam);
        vec3 dyeTint = mix(vec3(1.0), clamp(layerCol * 1.12, 0.0, 1.14), unifiedDye);
        vec3 absorb = exp(-(vec3(1.0) - clamp(layerAbs * 1.10, 0.0, 0.99)) * pathLen * 0.52);
        vec3 transmitted = bg * dyeTint * mix(vec3(1.0), absorb, 0.38);

        float wrapL = clamp(ndotl * 0.5 + 0.5, 0.0, 1.0);
        float backScatter = pow(max(dot(V, -uLightDir), 1e-4), 2.4);
        vec3 jellyGlow = layerCol * (0.82 + 0.28 * wrapL + 0.26 * backScatter) + vec3(0.03, 0.04, 0.03) * backScatter;

        float fresnel = pow(max(1.0 - ndotv, 1e-4), 3.05);
        float sideTint = 0.04 + fresnel * 0.22 + vMeniscus * 0.11;
        float capTint = 0.03 + smoothstep(0.68, 1.0, vRadialFrac) * 0.12 + vMeniscus * 0.12 + fresnel * 0.14;
        float rimBlendTint = 0.08 + fresnel * 0.16 + vMeniscus * 0.11;
        float tintMix = clamp(mix(mix(sideTint, capTint, vIsCap), rimBlendTint, rimSeam), 0.03, 0.30);
        vec3 jellyCol = mix(transmitted, jellyGlow, tintMix);

        // Organic noise-warped water ripple glints (zero periodic checkerboard dots!)
        float tRip = uTime * 1.35;
        float ripBoost = 1.0 + uPourRipple * 0.40;
        vec3 ripSamplePos = vec3(vLocalPos.x * 6.5 + q1 * 1.8, vLocalPos.y * 5.0 - tRip * 0.35, vLocalPos.z * 6.5 - q2 * 1.8);
        float organicWaveA = noise3(ripSamplePos) - 0.5;
        float organicWaveB = noise3(ripSamplePos * 1.75 + vec3(3.1, tRip * 0.48, -2.4)) - 0.5;
        float ringWave = sin(length(vLocalPos.xz) * 15.0 + q1 * 5.2 - tRip * 1.6) * 0.35;
        vec3 ripN = normalize(N + vec3((organicWaveA * 1.35 + ringWave) * 0.055 * ripBoost, 0.0, (organicWaveB * 1.35 - ringWave) * 0.055 * ripBoost) * mix(0.45, 1.0, vIsCap));

        vec3 Hsun = normalize(uLightDir + V);
        vec3 Hsky = normalize(normalize(vec3(0.58, 0.82, 0.36)) + V);
        float specSharp = pow(max(dot(ripN, Hsun), 1e-4), 108.0);
        float specBroad = pow(max(dot(ripN, Hsun), 1e-4), 24.0);
        float specSky = pow(max(dot(ripN, Hsky), 1e-4), 48.0);

        float sparkNoise = noise3(vec3(vLocalPos.xz * 12.5 + q2 * 2.2, tRip * 0.55));
        float organicSparkle = smoothstep(0.75, 0.90, sparkNoise * 0.65 + q1 * 0.35) * (0.35 + 0.65 * wrapL) * vIsCap;
        float meniscusSparkle = vMeniscus * (0.18 + 0.82 * pow(max(dot(N, Hsun), 1e-4), 7.5));
        vec3 sunGlintCol = vec3(1.0, 0.995, 0.97);
        jellyCol += sunGlintCol * (
          specSharp * 0.74 * (1.0 - rimSeam * 0.72) +
          specBroad * 0.14 +
          specSky * 0.28 +
          organicSparkle * 0.26 +
          meniscusSparkle * 0.14 +
          fresnel * 0.10
        );
        creamyCol += sunGlintCol * (specBroad * 0.09 + meniscusSparkle * 0.07);

        creamyCol = mix(creamyCol, mix(transmitted, creamyCol, 0.64), shallowPeek * 0.55);
        vec3 finalCol = mix(jellyCol, creamyCol, clamp(layerCream, 0.0, 1.0));
        finalCol = mix(finalCol, finalCol * mix(vec3(0.84), layerAbs * 1.08, 0.55), contactShadow * 0.42);
        finalCol += mix(vec3(0.98, 0.99, 0.97), layerCol + 0.24, 0.35) * contactMeniscus * mix(0.20, 0.11, layerCream);

        float alpha = mix(0.95, 1.0, smoothstep(0.55, 0.90, layerCream));
        alpha = mix(alpha, 0.82, shallowPeek * clamp(layerCream, 0.0, 1.0) * 0.55);

        fragColor = vec4(finalCol, alpha);
      }
    `
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'LiquidVolume';
  mesh.layers.set(2);

  return {
    mesh,
    material,
    syncFromDrinkState(drinkState, cavity, displacementBonus = 0) {
      const payload = drinkState.getShaderLayers(displacementBonus);
      const visible = payload.fillLevel >= 0.014 && payload.count > 0;
      mesh.visible = visible;
      if (!visible) return;

      const ct = drinkState.cupType;
      material.uniforms.uCupType.value = cupTypeToIndex(ct);
      material.uniforms.uCupHeight.value = cavity.height;
      material.uniforms.uFillLevel.value = payload.fillLevel;
      material.uniforms.uLayerCount.value = payload.count;
      material.uniforms.uLayerColors.value = payload.colors;
      material.uniforms.uLayerAbsorbs.value = payload.absorbs;
      material.uniforms.uLayerTops.value = payload.tops;
      material.uniforms.uLayerCreams.value = payload.creams;
      material.uniforms.uDiffusion.value = payload.diffusion;
      material.uniforms.uMixProgress.value = payload.mixProgress;
      material.uniforms.uSwirlPhase.value = payload.swirlPhase;
      material.uniforms.uBlendedColor.value.copy(payload.blendedColor);
      material.uniforms.uBlendedAbsorb.value.copy(payload.blendedAbsorb);
      material.uniforms.uBlendedCream.value = payload.blendedCream;
      material.uniforms.uPourRipple.value = drinkState.pourRipple;
      material.uniforms.uSplashCenter.value.copy(drinkState.splashCenter);
    },
    setFloaters(count, vec4Array) {
      const clamped = Math.min(count, MAX_FLOATERS);
      material.uniforms.uFloaterCount.value = clamped;
      const target = material.uniforms.uFloaters.value;
      for (let i = 0; i < clamped; i++) {
        target[i].copy(vec4Array[i]);
      }
    },
    copyUniformsTo(dstMat) {
      const s = material.uniforms;
      const d = dstMat.uniforms;
      d.uRefractTex.value = s.uRefractTex.value;
      d.uResolution.value.copy(s.uResolution.value);
      d.uLightDir.value.copy(s.uLightDir.value);
      d.uCupType.value = s.uCupType.value;
      d.uCupHeight.value = s.uCupHeight.value;
      d.uFillLevel.value = s.uFillLevel.value;
      d.uMeniscusHeight.value = s.uMeniscusHeight.value;
      d.uWobble.value.copy(s.uWobble.value);
      d.uCupTilt.value.copy(s.uCupTilt.value);
      d.uSplashCenter.value.copy(s.uSplashCenter.value);
      d.uPourRipple.value = s.uPourRipple.value;
      d.uTime.value = s.uTime.value;
      d.uLayerCount.value = s.uLayerCount.value;
      for (let i = 0; i < MAX_LAYERS; i++) {
        d.uLayerColors.value[i].copy(s.uLayerColors.value[i]);
        d.uLayerAbsorbs.value[i].copy(s.uLayerAbsorbs.value[i]);
      }
      d.uLayerTops.value.set(s.uLayerTops.value);
      d.uLayerCreams.value.set(s.uLayerCreams.value);
      d.uDiffusion.value = s.uDiffusion.value;
      d.uMixProgress.value = s.uMixProgress.value;
      d.uSwirlPhase.value = s.uSwirlPhase.value;
      d.uBlendedColor.value.copy(s.uBlendedColor.value);
      d.uBlendedAbsorb.value.copy(s.uBlendedAbsorb.value);
      d.uBlendedCream.value = s.uBlendedCream.value;
      d.uFloaterCount.value = s.uFloaterCount.value;
      for (let i = 0; i < MAX_FLOATERS; i++) {
        d.uFloaters.value[i].copy(s.uFloaters.value[i]);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    }
  };
}
