import * as THREE from 'three';
import { pastelColor } from '../config/presets.js';

const SHARED_WOBBLE_VERT = /* glsl */ `
  in float aHeightNorm;
  in float aRimWeight;

  uniform vec2 uWobble;
  uniform vec2 uCupTilt;
  uniform float uTime;

  out vec3 vWorldPos;
  out vec3 vWorldNormal;
  out vec2 vUv;
  out float vHeightNorm;
  out float vRimWeight;

  vec3 applyCupMotion(vec3 pos, float hNorm) {
    // Tilt rigid cup slightly from drag physics
    float tiltAngleX = uCupTilt.y * 0.42;
    float tiltAngleZ = -uCupTilt.x * 0.42;
    vec3 p = pos;
    p.x += p.y * tiltAngleZ;
    p.z += p.y * tiltAngleX;

    // Subtle organic jelly coupling near mid-upper wall
    float flex = smoothstep(0.15, 0.95, hNorm) * 0.025;
    p.x += uWobble.x * flex;
    p.z += uWobble.y * flex;
    return p;
  }
`;

const CUP_VERTEX = /* glsl */ `
  ${SHARED_WOBBLE_VERT}
  void main() {
    vUv = uv;
    vHeightNorm = aHeightNorm;
    vRimWeight = aRimWeight;
    vec3 moved = applyCupMotion(position, aHeightNorm);
    vec4 world = modelMatrix * vec4(moved, 1.0);
    vWorldPos = world.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

function createMotionUniforms() {
  return {
    uWobble: { value: new THREE.Vector2() }, uCupTilt: { value: new THREE.Vector2() },
    uLightPhase: { value: 0 }, uTime: { value: 0 }
  };
}

export function createCupBackMaterial(preset) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    customProgramCacheKey: () => 'atelier_cup_back_v3',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
    toneMapped: false,
    uniforms: {
      uGlassTint: { value: pastelColor(preset.glass.tint) },
      uRimColor: { value: pastelColor(preset.glass.rimHighlight) },
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uGlassWeight: { value: 1.0 },
      ...createMotionUniforms()
    },
    vertexShader: CUP_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uGlassTint;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      uniform float uGlassWeight;
      uniform float uTime;
      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in vec2 vUv;
      in float vHeightNorm;
      in float vRimWeight;
      out vec4 fragColor;

      void main() {
        vec3 inN = -normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        // BackSide normal faces inward; use crisp crystal Fresnel + backlit speculars
        float ndotv = abs(dot(inN, V));
        float fresnel = pow(max(1.0 - ndotv, 1e-4), 2.8);
        vec3 H = normalize(uLightDir + V);
        float backSpec = pow(max(dot(inN, H), 1e-4), 56.0);
        float sunFace = smoothstep(-0.1, 0.8, dot(inN, uLightDir));
        float shimmerWave = 0.5 + 0.5 * sin(vUv.x * 26.0 - vHeightNorm * 7.5 + uTime * 1.4);
        float shimmer = pow(max(shimmerWave, 1e-4), 4.0) * sunFace;
        float wDelta = uGlassWeight - 1.0;

        vec3 coolEdge = mix(uGlassTint * vec3(0.76, 0.86, 0.96), uGlassTint, 0.35);
        float alpha = mix(0.025, 0.19, fresnel) * (1.0 + wDelta * 0.32)
          + vRimWeight * (0.14 + wDelta * 0.045)
          + backSpec * 0.28
          + shimmer * 0.06;
        vec3 col = mix(coolEdge, uRimColor, clamp(fresnel * 0.84 + vRimWeight * 0.52 + backSpec * 0.72 + shimmer * 0.30, 0.0, 1.0));
        fragColor = vec4(col, clamp(alpha, 0.0, clamp(0.40 + wDelta * 0.10, 0.30, 0.48)));
      }
    `
  });
}

export function createLiquidMaterial(preset) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    toneMapped: false,
    uniforms: {
      uRefractTex: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 800) },
      uTintColor: { value: pastelColor(preset.jelly.tintColor) },
      uAbsorbColor: { value: pastelColor(preset.jelly.absorbColor) },
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uOpacity: { value: preset.jelly.opacity },
      uIorOffset: { value: preset.jelly.iorOffset },
      uBlurMip: { value: preset.jelly.blurMip },
      ...createMotionUniforms()
    },
    vertexShader: /* glsl */ `
      ${SHARED_WOBBLE_VERT}
      in float aMeniscus;
      out float vMeniscus;

      void main() {
        vUv = uv;
        vHeightNorm = aHeightNorm;
        vRimWeight = aRimWeight;
        vMeniscus = aMeniscus;

        vec3 p = position;
        float tiltAngleX = uCupTilt.y * 0.42;
        float tiltAngleZ = -uCupTilt.x * 0.42;
        p.x += p.y * tiltAngleZ;
        p.z += p.y * tiltAngleX;

        // Soft-body shear wobble inside the jelly
        float wWeight = smoothstep(0.28, 0.92, aHeightNorm);
        p.x += uWobble.x * wWeight * 0.14;
        p.z += uWobble.y * wWeight * 0.14;
        // Surface slosh height tilt along wobble direction
        if (aMeniscus > 0.001) {
          float slosh = dot(p.xz, uWobble) * 0.22 * aMeniscus;
          p.y += slosh;
        }

        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRefractTex;
      uniform vec2 uResolution;
      uniform vec3 uTintColor;
      uniform vec3 uAbsorbColor;
      uniform vec3 uLightDir;
      uniform float uOpacity;
      uniform float uIorOffset;
      uniform float uBlurMip;
      uniform float uTime;

      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in vec2 vUv;
      in float vHeightNorm;
      in float vRimWeight;
      in float vMeniscus;
      out vec4 fragColor;

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      vec3 sampleSoftRefract(vec2 baseUv, vec2 dir, float mip) {
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));
        float angle = ign(gl_FragCoord.xy) * 6.2831853;
        mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
        float spread = 1.8 * exp2(mip * 0.55);

        vec3 sum = textureLod(uRefractTex, clamp(baseUv, vec2(0.015), vec2(0.985)), mip).rgb * 0.32;
        vec2 offsets[4] = vec2[4](
          vec2(1.0, 0.0),
          vec2(-1.0, 0.0),
          vec2(0.0, 1.0),
          vec2(0.0, -1.0)
        );
        for (int i = 0; i < 4; i++) {
          vec2 o = rot * offsets[i] * texel * spread + dir * 0.15;
          sum += textureLod(uRefractTex, clamp(baseUv + o, vec2(0.015), vec2(0.985)), mip).rgb * 0.17;
        }
        return sum;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 viewN = normalize((viewMatrix * vec4(N, 0.0)).xyz);

        vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
        float edgeGuard = smoothstep(0.02, 0.25, abs(dot(N, V)));
        vec2 refractShift = -viewN.xy * uIorOffset * (0.45 + 0.55 * edgeGuard);

        vec3 bg = sampleSoftRefract(screenUv + refractShift, refractShift, uBlurMip);

        // Beer-Lambert depth absorption tinted toward clear luminous jelly (keeps submerged fruit readable!)
        float pathLen = mix(0.38, 1.05, 1.0 - abs(dot(N, V)));
        vec3 absorb = exp(-(vec3(1.0) - uAbsorbColor) * pathLen * 0.72);
        vec3 transmitted = bg * mix(vec3(1.0), uTintColor * 1.15, 0.34) * mix(vec3(1.0), absorb, 0.35);

        // Soft luminous jelly body scatter concentrated near top surface & rim
        float wrapL = clamp(dot(N, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
        float backScatter = pow(clamp(dot(V, -uLightDir), 0.0, 1.0), 2.5);
        vec3 jellyGlow = uTintColor * (0.74 + 0.34 * wrapL + 0.22 * backScatter);

        float fresnel = pow(1.0 - abs(dot(N, V)), 2.8);
        float topBias = smoothstep(0.55, 0.88, vHeightNorm) * 0.28 + vMeniscus * 0.16;
        float tintMix = clamp(uOpacity * 0.26 + topBias + fresnel * 0.20, 0.0, 0.62);
        vec3 col = mix(transmitted, jellyGlow, tintMix);

        // Top meniscus & delicate highlight
        float spec = pow(max(dot(reflect(-uLightDir, N), V), 0.0), 28.0);
        col += vec3(0.94, 1.0, 0.94) * (spec * 0.16 + vMeniscus * 0.10 + fresnel * 0.08);

        fragColor = vec4(col, 0.94);
      }
    `
  });
}

export function createCupFrontMaterial(preset, doubleSided = false) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    customProgramCacheKey: () => (doubleSided ? 'atelier_cup_front_ds_v12' : 'atelier_cup_front_fs_v12'),
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    toneMapped: false,
    uniforms: {
      uRefractTex: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 800) },
      uGlassTint: { value: pastelColor(preset.glass.tint) },
      uRimColor: { value: pastelColor(preset.glass.rimHighlight) },
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uIorOffset: { value: preset.glass.iorOffset },
      uBlurMip: { value: preset.glass.blurMip },
      uGlassWeight: { value: 1.0 },
      ...createMotionUniforms()
    },
    vertexShader: CUP_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRefractTex;
      uniform vec2 uResolution;
      uniform vec3 uGlassTint;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      uniform float uIorOffset;
      uniform float uBlurMip;
      uniform float uGlassWeight;
      uniform vec2 uWobble;
      uniform float uLightPhase;
      uniform float uTime;

      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in vec2 vUv;
      in float vHeightNorm;
      in float vRimWeight;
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

      vec2 rand2(vec2 p) {
        ivec2 ip = ivec2(floor(p));
        uvec2 q = pcg2d(uvec2(uint(ip.x) ^ 0x9e3779b9u, uint(ip.y) ^ 0x85ebca6bu));
        return vec2(q >> 8u) * (1.0 / 16777216.0);
      }

      float hash21(vec2 p) {
        return rand2(p).x;
      }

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

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      // World-space biplanar Interleaved Gradient Noise anchored physically to the 3D cup wall
      vec2 biplanarIGN2(vec3 posWS, vec3 n, float scale) {
        vec3 an = abs(n);
        vec3 sp = posWS * scale;
        float wSum = an.x + an.y + an.z + 1e-5;
        vec3 w = an / wSum;
        float a = ign(floor(sp.zy)) * w.x
                + ign(floor(sp.xz)) * w.y
                + ign(floor(sp.xy)) * w.z;
        float b = ign(floor(sp.zy + vec2(17.0, 59.0))) * w.x
                + ign(floor(sp.xz + vec2(17.0, 59.0))) * w.y
                + ign(floor(sp.xy + vec2(17.0, 59.0))) * w.z;
        return vec2(a, b);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      // Evaluates sparse meandering chilled water droplets and cleared condensation wet wakes.
      // Returns vec4(gradX, gradY, beadMask, clearTrail).
      vec4 evalDripLayer(vec2 cylUv, float cols, float speed, float seedOff, float t) {
        vec2 p = vec2(cylUv.x * cols, cylUv.y);
        float colIdx = mod(floor(p.x), cols);
        float r0 = hash21(vec2(colIdx, seedOff));
        if (r0 < 0.44) {
          return vec4(0.0);
        }
        float r1 = hash21(vec2(colIdx + 19.3, seedOff + 3.7));
        float r2 = hash21(vec2(colIdx + 53.1, seedOff + 8.9));

        float fallPos = fract(r1 + t * speed * (0.68 + 0.64 * r2));
        float headY = mix(0.84, 0.08, fallPos);
        float activeFade = smoothstep(0.85, 0.72, headY) * smoothstep(0.05, 0.16, headY);

        float meander = sin(cylUv.y * (13.0 + 9.0 * r1) + r0 * 6.2831853) * 0.16
                      + sin(cylUv.y * 29.0 + r2 * 6.2831853) * 0.07;
        float dx = fract(p.x) - (0.5 + meander);

        float dyScaled = (cylUv.y - headY) * (4.6 * (cols / 18.0));
        float rad = mix(0.088, 0.145, fract(r0 * 7.13));

        float tearY = dyScaled > 0.0 ? dyScaled * 0.62 : dyScaled * 1.14;
        float dist = length(vec2(dx, tearY));
        float beadMask = activeFade * smoothstep(rad, rad * 0.16, dist);
        vec2 beadGrad = (vec2(-dx, -tearY) / max(rad, 1e-3)) * beadMask * 1.95;

        float above = cylUv.y - headY;
        float trailHalfW = mix(rad * 0.90, rad * 0.34, clamp(above * 1.95, 0.0, 1.0));
        float inWake = smoothstep(-rad * 0.20, rad * 0.18, dyScaled)
                     * (1.0 - smoothstep(0.12, 0.56, above));
        float wakeCross = smoothstep(trailHalfW, trailHalfW * 0.25, abs(dx));
        float wakeBank = smoothstep(trailHalfW * 1.55, trailHalfW, abs(dx)) * (1.0 - wakeCross) * inWake * activeFade;
        float clearTrail = clamp(max(beadMask, activeFade * inWake * wakeCross) - wakeBank * 0.25, 0.0, 1.0);

        // Micro-meniscus ridge pushed outward onto banks of wiped frost track
        vec2 bankGrad = vec2(-sign(dx), 0.0) * wakeBank * 0.24;
        return vec4(beadGrad + bankGrad, beadMask, clearTrail);
      }

      void main() {
        vec3 rawN = normalize(vWorldNormal);
        if (!gl_FrontFacing) rawN = -rawN;

        // Evaluate chilled water-vapor condensation breath and sparse sliding droplet wakes
        float mistPatch = valueNoise(vec2(vUv.x * 11.0, vHeightNorm * 6.5)) * 0.65
                        + valueNoise(vec2(vUv.x * 23.0 + 4.2, vHeightNorm * 13.0)) * 0.35;
        float chilledZone = smoothstep(0.04, 0.20, vHeightNorm) * (1.0 - smoothstep(0.68, 0.92, vHeightNorm));
        vec2 cylUv = vec2(fract(vUv.x), vHeightNorm);
        vec4 dripPrimary = evalDripLayer(cylUv, 18.0, 0.024, 1.3, uTime);
        vec4 dripFine = evalDripLayer(cylUv + vec2(0.037, 0.0), 29.0, 0.017, 7.9, uTime);
        float dropBead = clamp(max(dripPrimary.z, dripFine.z * 0.85) * chilledZone, 0.0, 1.0);
        float clearTrail = clamp(max(dripPrimary.w, dripFine.w * 0.82) * chilledZone, 0.0, 1.0);
        vec2 dripGrad = (dripPrimary.xy + dripFine.xy * 0.78) * chilledZone;
        float vaporMask = chilledZone * (0.46 + 0.62 * smoothstep(0.24, 0.78, mistPatch)) * (1.0 - clearTrail * 0.92);

        // Delicate crystal micro-surface perturbation + convex water-droplet lens normals
        float n1 = valueNoise(vec2(vUv.x * 18.0, vHeightNorm * 8.0)) - 0.5;
        float n2 = valueNoise(vec2(vUv.x * 32.0 + 7.1, vHeightNorm * 14.0)) - 0.5;
        vec3 upRef = abs(rawN.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 tangU = normalize(cross(upRef, rawN));
        vec3 tangV = normalize(cross(rawN, tangU));
        vec3 N = normalize(
          rawN
          + vec3(n1 * 0.020, n2 * 0.013, n1 * 0.020)
          + tangU * (dripGrad.x * 0.48)
          + tangV * (dripGrad.y * 0.48)
        );

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 viewN = normalize((viewMatrix * vec4(N, 0.0)).xyz);
        vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));

        float ndotv = abs(dot(N, V));
        float fresnel = pow(max(1.0 - ndotv, 1e-4), 3.15);
        float broadFresnel = pow(max(1.0 - ndotv, 1e-4), 1.85);
        float wDelta = uGlassWeight - 1.0;

        // Crisp 1x1 dynamic condensation mist + convex sliding droplet lens bending & double-wall echoes
        uvec2 gPix = uvec2(gl_FragCoord.xy);
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));
        float guard = smoothstep(0.04, 0.36, ndotv);
        vec2 viewDrip = (viewMatrix * vec4(tangU * dripGrad.x + tangV * dripGrad.y, 0.0)).xy;
        vec2 baseOff = -viewN.xy * uIorOffset * (0.28 + 0.72 * guard) - viewDrip * 0.024;
        vec2 disp = baseOff * (0.34 + 0.30 * fresnel + 0.24 * vRimWeight + 0.38 * dropBead);

        float gPhase = uLightPhase + dot(rawN, uLightDir) * 3.5 + vHeightNorm * 2.2;
        int gp0 = int(floor(gPhase));
        float gpf = smoothstep(0.0, 1.0, fract(gPhase));

        float frostRadPx = (0.35 + 1.05 * broadFresnel + 0.72 * vaporMask + 0.32 * vRimWeight) * (0.85 + wDelta * 0.22) * (1.0 - clearTrail * 0.88);
        float mip = mix(uBlurMip * 0.04, uBlurMip * 0.34, fresnel) * (1.0 - clearTrail * 0.88);

        uvec2 gSalts[4] = uvec2[4](
          uvec2(0x9e3779b9u, 0x85ebca6bu),
          uvec2(0xc2b2ae35u, 0x27d4eb2du),
          uvec2(0x165667b1u, 0xd3a2646cu),
          uvec2(0xfd7046c5u, 0xb55a4f09u)
        );
        vec3 frostAcc = vec3(0.0);
        vec3 singleTap = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          vec2 bioRnd = biplanarIGN2(vWorldPos + vec3(float(i) * 0.13, float(i) * 0.27, 0.0), rawN, 72.0);
          vec2 rnd = mix(bioRnd, phaseRand(gPix, gp0, gpf, gSalts[i]), 0.42);
          float a = rnd.x * 6.2831853;
          float rad = sqrt(rnd.y) * frostRadPx;
          vec2 jOff = vec2(cos(a), sin(a)) * texel * rad;
          vec2 uvC = screenUv + baseOff + jOff;
          float r = textureLod(uRefractTex, clamp(uvC + disp, vec2(0.015), vec2(0.985)), mip).r;
          float g = textureLod(uRefractTex, clamp(uvC, vec2(0.015), vec2(0.985)), mip).g;
          float b = textureLod(uRefractTex, clamp(uvC - disp, vec2(0.015), vec2(0.985)), mip).b;
          vec3 rgb = vec3(r, g, b);
          if (i == 0) singleTap = rgb;
          frostAcc += rgb;
        }
        vec3 refracted = mix(frostAcc * 0.25, singleTap, mix(0.46, 0.72, dropBead));

        // Crystal-clear steamed-glass micro veil behind condensation droplets (cleared inside droplet tracks)
        vec3 steamedBlur = textureLod(uRefractTex, clamp(screenUv + baseOff * 0.85, vec2(0.015), vec2(0.985)), mip + 1.05 * (1.0 - clearTrail * 0.90)).rgb;
        refracted = mix(refracted, steamedBlur, clamp(vaporMask * 0.09, 0.0, 0.11));

        // Double-wall internal refraction ghost echo + delicate 3rd grazing prism echo along rim & curves
        vec2 ghostOff1 = baseOff * 2.55 + vec2(viewN.x, -viewN.y) * (0.016 + 0.009 * wDelta);
        vec2 ghostDisp1 = disp * 1.55;
        vec2 gUv1 = screenUv + ghostOff1;
        float ghostMip = mip + 0.55;
        float gr = textureLod(uRefractTex, clamp(gUv1 + ghostDisp1, vec2(0.015), vec2(0.985)), ghostMip).r;
        float gg = textureLod(uRefractTex, clamp(gUv1, vec2(0.015), vec2(0.985)), ghostMip).g;
        float gb = textureLod(uRefractTex, clamp(gUv1 - ghostDisp1, vec2(0.015), vec2(0.985)), ghostMip).b;
        vec3 refractedGhost1 = vec3(gr, gg, gb);
        float ghostWeight1 = clamp((0.14 + 0.30 * broadFresnel + 0.24 * vRimWeight) * (0.85 + wDelta * 0.25), 0.10, 0.40);
        refracted = mix(refracted, refractedGhost1, ghostWeight1);

        vec2 ghostOff2 = -baseOff * 1.35 + vec2(-viewN.y, viewN.x) * 0.012;
        vec3 refractedGhost2 = textureLod(uRefractTex, clamp(screenUv + ghostOff2, vec2(0.015), vec2(0.985)), ghostMip + 0.25).rgb;
        float ghostWeight2 = clamp((0.18 * fresnel + 0.14 * vRimWeight) * (0.85 + wDelta * 0.25), 0.0, 0.24);
        refracted = mix(refracted, refractedGhost2, ghostWeight2);

        // Double-edge optical glass contour: cool sky-tinted internal refraction band beside rim
        float edgeBand = smoothstep(0.16, 0.58, fresnel) * (1.0 - smoothstep(0.68, 0.96, fresnel));
        float lipCrease = vRimWeight * smoothstep(0.12, 0.56, ndotv) * (1.0 - smoothstep(0.66, 0.94, ndotv));
        vec3 coolEdgeTint = mix(vec3(0.64, 0.77, 0.93), uGlassTint * 0.70, 0.42);
        refracted *= mix(
          vec3(1.0),
          coolEdgeTint,
          clamp((edgeBand * 0.25 + lipCrease * 0.20) * (0.88 + wDelta * 0.30), 0.0, 0.34)
        );

        // Specular anti-aliasing & dual sunlit + sky glass catchlights
        vec3 dndu = dFdx(rawN);
        vec3 dndv = dFdy(rawN);
        float variance = dot(dndu, dndu) + dot(dndv, dndv);
        float aa = clamp(variance * 2.2, 0.0, 1.0);

        vec3 H1 = normalize(uLightDir + V);
        vec3 H2 = normalize(normalize(vec3(0.60, 0.80, 0.40)) + V);
        float specSunSharp = pow(max(dot(N, H1), 1e-4), mix(132.0, 34.0, aa));
        float specSunBroad = pow(max(dot(N, H1), 1e-4), mix(26.0, 11.0, aa));
        float specSky = pow(max(dot(N, H2), 1e-4), mix(74.0, 22.0, aa));
        float specSkyBroad = pow(max(dot(N, H2), 1e-4), mix(18.0, 9.0, aa));

        float sunSide = smoothstep(-0.22, 0.82, dot(rawN, uLightDir));
        float facetCrease = smoothstep(0.016, 0.14, sqrt(max(variance, 0.0))) * (0.42 + 0.58 * sunSide);
        float rimRimMask = 0.14 + 0.86 * clamp(fresnel * 0.72 + facetCrease * 0.75, 0.0, 1.0);
        float rimArc = vRimWeight * rimRimMask * (
          0.48 * pow(max(dot(N, H1), 1e-4), 20.0) +
          0.32 * pow(max(dot(N, H2), 1e-4), 22.0) +
          0.36 * fresnel * (0.45 + 0.55 * sunSide)
        );

        // Animated organic sunlit wave & caustic shimmer playing across glass walls
        float tWave = uTime * 1.35;
        vec2 wShift = uWobble * 2.2;
        float ribbonA = sin(vUv.x * 16.0 + n1 * 7.5 + vHeightNorm * 9.0 - tWave + wShift.x * 1.8);
        float ribbonB = valueNoise(vec2(vUv.x * 14.0 + wShift.y * 1.5 - tWave * 0.28, vHeightNorm * 10.0 + n2 * 2.5));
        float causticNet = pow(max(1e-4, 0.5 + 0.5 * (ribbonA * 0.55 + (ribbonB - 0.5) * 0.90)), 3.8);
        float glintNoise = valueNoise(vec2(vUv.x * 36.0 + tWave * 0.32, vHeightNorm * 20.0 - tWave * 0.20));
        float sparkleGlint = smoothstep(0.75, 0.96, glintNoise) * pow(max(dot(N, H1), 1e-4), 9.0);
        float sunMask = smoothstep(-0.15, 0.72, dot(rawN, uLightDir)) * (0.35 + 0.65 * broadFresnel);
        float liquidBand = smoothstep(0.04, 0.20, vHeightNorm) * (1.0 - smoothstep(0.74, 0.96, vHeightNorm));
        float shimmer = (causticNet * 0.36 * liquidBand + sparkleGlint * 0.95) * sunMask;

        float rimGlow = clamp(
          fresnel * (0.50 + wDelta * 0.22) + vRimWeight * (0.04 + 0.58 * fresnel) * (1.0 + wDelta * 0.20),
          0.0,
          clamp(0.78 + wDelta * 0.08, 0.68, 0.86)
        );
        vec3 col = mix(
          refracted * mix(vec3(1.0), uGlassTint, clamp(0.06 + wDelta * 0.04, 0.03, 0.14)),
          uRimColor,
          rimGlow * 0.44
        );
        vec3 vaporCol = mix(uGlassTint, vec3(0.97, 0.99, 1.0), 0.58);
        col = mix(col, vaporCol, clamp(vaporMask * (0.03 + 0.06 * broadFresnel), 0.0, 0.08));
        float iridPhase = ndotv * 5.2 + vHeightNorm * 2.4;
        vec3 iridCol = 0.55 + 0.45 * cos(iridPhase + vec3(0.0, 2.094, 4.188));
        col += iridCol * fresnel * (0.14 + 0.16 * vRimWeight);
        float dropSpec = dropBead * (specSunSharp * 0.78 + specSunBroad * 0.38 + rimArc * 0.32 + 0.11);
        vec3 sunWhite = vec3(1.0, 0.995, 0.96);
        col += sunWhite * (
          specSunSharp * (1.02 + wDelta * 0.18) +
          specSunBroad * 0.22 +
          specSky * 0.56 +
          specSkyBroad * 0.10 +
          rimArc * 0.64 +
          facetCrease * 0.30 +
          shimmer * 0.44 +
          dropSpec
        );

        float rimBevel = vRimWeight * clamp(facetCrease * 1.45 + fresnel * 0.85, 0.0, 1.0);
        float specEnergy = specSunSharp * 0.94 + specSky * 0.50 + rimArc * 0.60 + shimmer * 0.38 + facetCrease * 0.24;
        float alpha = clamp(
          (0.09 + wDelta * 0.02) + fresnel * (0.64 + wDelta * 0.16) + rimBevel * (0.34 + wDelta * 0.10) + specEnergy,
          0.06,
          0.96
        );
        fragColor = vec4(col, alpha);
      }
    `
  });
}

export function syncGlassMaterialFromPreset(mat, preset, isFront = false, cavity = null) {
  if (!mat || !preset) return;
  const u = mat.uniforms;
  const weight = cavity?.wallOpticalWeight ?? 1.0;
  u.uGlassTint.value.setStyle(preset.glass.tint, THREE.LinearSRGBColorSpace);
  u.uRimColor.value.setStyle(preset.glass.rimHighlight, THREE.LinearSRGBColorSpace);
  u.uLightDir.value.set(...preset.lightDir).normalize();
  u.uGlassWeight.value = weight;
  if (isFront) {
    u.uIorOffset.value = preset.glass.iorOffset * THREE.MathUtils.clamp(weight, 0.65, 1.55);
    u.uBlurMip.value = preset.glass.blurMip;
  }
}

export function copyGlassUniforms(srcMat, dstMat, isFront = false) {
  if (!srcMat || !dstMat) return;
  const s = srcMat.uniforms;
  const d = dstMat.uniforms;
  d.uGlassTint.value.copy(s.uGlassTint.value);
  d.uRimColor.value.copy(s.uRimColor.value);
  d.uLightDir.value.copy(s.uLightDir.value);
  d.uGlassWeight.value = s.uGlassWeight.value;
  d.uWobble.value.copy(s.uWobble.value);
  d.uCupTilt.value.copy(s.uCupTilt.value);
  d.uTime.value = s.uTime.value;
  if (isFront) {
    d.uResolution.value.copy(s.uResolution.value);
    d.uIorOffset.value = s.uIorOffset.value;
    d.uBlurMip.value = s.uBlurMip.value;
    d.uRefractTex.value = s.uRefractTex.value;
    if (d.uLightPhase && s.uLightPhase) {
      d.uLightPhase.value = s.uLightPhase.value;
    }
  }
}
