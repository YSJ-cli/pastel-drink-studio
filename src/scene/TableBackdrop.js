import * as THREE from 'three';
import { pastelColor } from '../config/presets.js';

const WORLD_VERTEX = /* glsl */ `
  out vec3 vWorldPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export function createTableBackdrop(preset, cavity) {
  const group = new THREE.Group();
  group.name = 'TableBackdropGroup';

  const geometry = new THREE.PlaneGeometry(180, 180, 1, 1);
  geometry.rotateX(-Math.PI * 0.5);

  const domeGeometry = new THREE.SphereGeometry(95, 32, 20);

  const baseColor = pastelColor(preset.table.baseColor);
  const deepColor = pastelColor(preset.table.deepColor);
  const topMistColor = pastelColor(preset.table.topMistColor);
  const baseShadowColor = pastelColor(preset.table.shadowColor);
  const baseSunColor = pastelColor(preset.table.sunColor);
  const baseCausticColor = pastelColor(preset.table.causticColor);
  const targetBaseColor = baseColor.clone();
  const targetDeepColor = deepColor.clone();
  const targetTopMistColor = topMistColor.clone();
  const targetShadowColor = baseShadowColor.clone();
  const targetSunColor = baseSunColor.clone();
  const targetCausticColor = baseCausticColor.clone();
  const tmpColor = new THREE.Color();

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    toneMapped: false,
    uniforms: {
      uBaseColor: { value: baseColor.clone() },
      uDeepColor: { value: deepColor.clone() },
      uSunColor: { value: baseSunColor.clone() },
      uTopMistColor: { value: topMistColor.clone() },
      uShadowColor: { value: baseShadowColor.clone() },
      uCausticColor: { value: baseCausticColor.clone() },
      uShadowStrength: { value: 0.72 },
      uCausticStrength: { value: 0.46 },
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uCupPos: { value: new THREE.Vector2(0, 0) },
      uCupPos2: { value: new THREE.Vector2(99, 99) },
      uCup2ShadowStrength: { value: 0.0 },
      uCup2CausticStrength: { value: 0.0 },
      uCup2ShadowColor: { value: baseShadowColor.clone() },
      uCup2CausticColor: { value: baseCausticColor.clone() },
      uCup2RadiusBottom: { value: cavity.getInnerRadius(0.05) + 0.03 },
      uCup2RadiusTop: { value: cavity.getInnerRadius(cavity.height) + 0.14 },
      uCup2Height: { value: cavity.height },
      uCupRadiusBottom: { value: cavity.getInnerRadius(0.05) + 0.03 },
      uCupRadiusTop: { value: cavity.getInnerRadius(cavity.height) + 0.14 },
      uCupHeight: { value: cavity.height },
      uTime: { value: 0 }
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSunColor;
      uniform vec3 uTopMistColor;
      uniform vec3 uShadowColor;
      uniform vec3 uCausticColor;
      uniform float uShadowStrength;
      uniform float uCausticStrength;
      uniform vec3 uLightDir;
      uniform vec2 uCupPos;
      uniform vec2 uCupPos2;
      uniform float uCup2ShadowStrength;
      uniform float uCup2CausticStrength;
      uniform vec3 uCup2ShadowColor;
      uniform vec3 uCup2CausticColor;
      uniform float uCup2RadiusBottom;
      uniform float uCup2RadiusTop;
      uniform float uCup2Height;
      uniform float uCupRadiusBottom;
      uniform float uCupRadiusTop;
      uniform float uCupHeight;
      uniform float uTime;

      in vec3 vWorldPos;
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

      float noise(vec2 p) {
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
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02;
          a *= 0.5;
        }
        return v;
      }

      void evalCupShadowCaustic(
        vec2 xz,
        vec2 cupPos,
        float rBottom,
        float rTop,
        float cupH,
        vec3 rayDir,
        out float outShadow,
        out float outCaustic
      ) {
        outShadow = 0.0;
        outCaustic = 0.0;
        float contactDist = length(xz - cupPos);
        if (contactDist >= 6.5) return;

        const int STEPS = 10;
        float safeCupH = max(cupH, 0.01);
        for (int i = 1; i <= STEPS; i++) {
          float s = float(i) / float(STEPS);
          float h = s * safeCupH * 1.25;
          float tRay = h / max(0.25, rayDir.y);
          vec2 sampleXZ = xz + rayDir.xz * tRay - cupPos;
          float rAtH = mix(rBottom, rTop, clamp(h / safeCupH, 0.0, 1.0));
          float d = length(sampleXZ) - rAtH;

          float strokeBreakup = (fbm(sampleXZ * 3.8 + vec2(0.0, s * 2.0)) - 0.5) * 0.26;
          float occ = 1.0 - smoothstep(-0.18, 0.46, d + strokeBreakup);
          outShadow = max(outShadow, occ * mix(0.92, 0.45, s));

          float k = (d + 0.12) * 3.0;
          float core = exp(-(k * k));
          float causticWave = 0.5 + 0.5 * sin(sampleXZ.x * 11.5 - sampleXZ.y * 9.0 + uTime * 1.45 + s * 4.2)
                                  * cos(sampleXZ.x * 8.5 + sampleXZ.y * 13.0 - uTime * 1.15);
          float focusedK = (d + 0.06) * 4.6;
          float focusedRing = exp(-(focusedK * focusedK));
          outCaustic += (core * 0.16 + focusedRing * (0.06 + 0.13 * causticWave)) * (1.0 - s * 0.42);
        }

        float contact = 1.0 - smoothstep(rBottom * 0.72, rBottom + 0.24, contactDist);
        outShadow = max(outShadow, contact * 0.62);
      }

      void main() {
        vec2 xz = vWorldPos.xz;

        float washA = fbm(xz * 0.42 + vec2(2.3, -1.7));
        float washB = fbm(xz * 0.85 + vec2(-3.1, 4.2));

        vec3 col = mix(uDeepColor, uBaseColor, smoothstep(-1.4, 1.6, xz.x * 0.45 - xz.y * 0.45 + washA * 0.6));

        float sunZone = smoothstep(-0.35, 2.05, xz.x * 0.76 - xz.y * 0.78 + (washA - 0.5) * 0.72);
        col = mix(col, uSunColor, sunZone * 0.88);
        col += uSunColor * sunZone * 0.045;

        float topMist = smoothstep(-1.95, -3.55, xz.y + (washB - 0.5) * 0.55);
        col = mix(col, uTopMistColor, topMist * 0.46);

        vec3 rayDir = normalize(uLightDir);
        float shadow1, caustic1;
        evalCupShadowCaustic(xz, uCupPos, uCupRadiusBottom, uCupRadiusTop, uCupHeight, rayDir, shadow1, caustic1);
        float s1 = clamp(shadow1 * uShadowStrength, 0.0, 0.76);
        float c1 = clamp(smoothstep(0.12, 0.68, caustic1) * shadow1 * uCausticStrength, 0.0, 0.68);

        float s2 = 0.0;
        float c2 = 0.0;
        if (uCup2ShadowStrength > 0.004 || uCup2CausticStrength > 0.004) {
          float shadow2, caustic2;
          evalCupShadowCaustic(
            xz,
            uCupPos2,
            uCup2RadiusBottom,
            uCup2RadiusTop,
            uCup2Height,
            rayDir,
            shadow2,
            caustic2
          );
          s2 = clamp(shadow2 * uCup2ShadowStrength, 0.0, 0.76);
          c2 = clamp(smoothstep(0.12, 0.68, caustic2) * shadow2 * uCup2CausticStrength, 0.0, 0.68);
        }

        float sSum = s1 + s2;
        if (sSum > 0.001) {
          vec3 combinedShadowCol = mix(uShadowColor, uCup2ShadowColor, s2 / sSum);
          float sTotal = clamp(max(s1, s2) + min(s1, s2) * 0.22, 0.0, 0.78);
          col = mix(col, combinedShadowCol, sTotal);
        }

        float cSum = c1 + c2;
        if (cSum > 0.001) {
          vec3 combinedCausticCol = mix(uCausticColor, uCup2CausticColor, c2 / cSum);
          float cTotal = clamp(max(c1, c2) + min(c1, c2) * 0.18, 0.0, 0.72);
          float shimmerPeak = smoothstep(0.34, 0.68, cTotal);
          vec3 glowingCaustic = mix(combinedCausticCol, vec3(1.0, 0.995, 0.94), shimmerPeak * 0.32);
          col = mix(col, glowingCaustic, cTotal);
        }

        col *= 0.985 + 0.03 * (washB - 0.5);

        // Seamless distant blend into surrounding horizon dome
        float farDist = length(xz);
        float horizonFade = smoothstep(14.0, 56.0, farDist);
        vec2 dirXZ = normalize(xz + vec2(1e-5));
        float sunBias = smoothstep(-0.35, 0.85, dirXZ.x * 0.72 - dirXZ.y * 0.72);
        vec3 horizonCol = mix(
          mix(uBaseColor, uTopMistColor, 0.58),
          mix(uSunColor, uTopMistColor, 0.42),
          sunBias * 0.72
        );
        col = mix(col, horizonCol, horizonFade);

        fragColor = vec4(col, 1.0);
      }
    `
  });

  const domeMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    toneMapped: false,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uBaseColor: { value: baseColor.clone() },
      uDeepColor: { value: deepColor.clone() },
      uSunColor: { value: baseSunColor.clone() },
      uTopMistColor: { value: topMistColor.clone() }
    },
    vertexShader: WORLD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSunColor;
      uniform vec3 uTopMistColor;

      in vec3 vWorldPos;
      out vec4 fragColor;

      void main() {
        vec3 d = normalize(vWorldPos);
        vec2 dirXZ = normalize(d.xz + vec2(1e-5));
        float sunBias = smoothstep(-0.35, 0.85, dirXZ.x * 0.72 - dirXZ.y * 0.72);
        vec3 horizonCol = mix(
          mix(uBaseColor, uTopMistColor, 0.58),
          mix(uSunColor, uTopMistColor, 0.42),
          sunBias * 0.72
        );
        vec3 zenithCol = mix(uTopMistColor, uSunColor, sunBias * 0.35);
        float skyMix = smoothstep(0.0, 0.55, max(d.y, 0.0));
        vec3 col = mix(horizonCol, zenithCol, skyMix);
        fragColor = vec4(col, 1.0);
      }
    `
  });

  const tableMesh = new THREE.Mesh(geometry, material);
  tableMesh.name = 'TableBackdrop';
  tableMesh.layers.set(0);

  const domeMesh = new THREE.Mesh(domeGeometry, domeMaterial);
  domeMesh.name = 'StudioHorizonDome';
  domeMesh.layers.set(0);

  group.add(domeMesh, tableMesh);

  return {
    mesh: group,
    material,
    domeMaterial,
    updateCupCavity(nextCavity) {
      if (!nextCavity) return;
      material.uniforms.uCupRadiusBottom.value = nextCavity.getInnerRadius(0.05) + 0.03;
      material.uniforms.uCupRadiusTop.value = nextCavity.getInnerRadius(nextCavity.height) + 0.14;
      material.uniforms.uCupHeight.value = nextCavity.height;
    },
    setOutgoingShadow({
      x,
      z,
      radiusBottom,
      radiusTop,
      height,
      shadowStrength,
      causticStrength,
      shadowColor,
      causticColor
    }) {
      const u = material.uniforms;
      u.uCupPos2.value.set(x, z);
      u.uCup2RadiusBottom.value = radiusBottom;
      u.uCup2RadiusTop.value = radiusTop;
      u.uCup2Height.value = height;
      u.uCup2ShadowStrength.value = shadowStrength;
      u.uCup2CausticStrength.value = causticStrength;
      if (shadowColor) u.uCup2ShadowColor.value.copy(shadowColor);
      if (causticColor) u.uCup2CausticColor.value.copy(causticColor);
    },
    updateOutgoingShadow(x, z, shadowStrength, causticStrength) {
      const u = material.uniforms;
      u.uCupPos2.value.set(x, z);
      u.uCup2ShadowStrength.value = shadowStrength;
      u.uCup2CausticStrength.value = causticStrength;
    },
    clearOutgoingShadow() {
      const u = material.uniforms;
      u.uCup2ShadowStrength.value = 0.0;
      u.uCup2CausticStrength.value = 0.0;
      u.uCupPos2.value.set(99, 99);
    },
    updatePreset(nextPreset, nextCavity, instant = true) {
      targetBaseColor.copy(pastelColor(nextPreset.table.baseColor));
      targetDeepColor.copy(pastelColor(nextPreset.table.deepColor));
      targetTopMistColor.copy(pastelColor(nextPreset.table.topMistColor));

      baseSunColor.copy(pastelColor(nextPreset.table.sunColor));
      baseShadowColor.copy(pastelColor(nextPreset.table.shadowColor));
      baseCausticColor.copy(pastelColor(nextPreset.table.causticColor));

      if (instant) {
        material.uniforms.uBaseColor.value.copy(targetBaseColor);
        material.uniforms.uDeepColor.value.copy(targetDeepColor);
        material.uniforms.uTopMistColor.value.copy(targetTopMistColor);
        domeMaterial.uniforms.uBaseColor.value.copy(targetBaseColor);
        domeMaterial.uniforms.uDeepColor.value.copy(targetDeepColor);
        domeMaterial.uniforms.uTopMistColor.value.copy(targetTopMistColor);
        material.uniforms.uSunColor.value.copy(baseSunColor);
        material.uniforms.uShadowColor.value.copy(baseShadowColor);
        material.uniforms.uCausticColor.value.copy(baseCausticColor);
        domeMaterial.uniforms.uSunColor.value.copy(baseSunColor);
      }

      material.uniforms.uLightDir.value.set(...nextPreset.lightDir).normalize();
      this.updateCupCavity(nextCavity);
    },
    updateLiveDrinkMood(opticalSummary, dt, instant = false) {
      const rate = instant ? 1.0 : 1 - Math.exp(-4.2 * Math.min(dt, 0.05));
      material.uniforms.uBaseColor.value.lerp(targetBaseColor, rate);
      material.uniforms.uDeepColor.value.lerp(targetDeepColor, rate);
      material.uniforms.uTopMistColor.value.lerp(targetTopMistColor, rate);
      domeMaterial.uniforms.uBaseColor.value.copy(material.uniforms.uBaseColor.value);
      domeMaterial.uniforms.uDeepColor.value.copy(material.uniforms.uDeepColor.value);
      domeMaterial.uniforms.uTopMistColor.value.copy(material.uniforms.uTopMistColor.value);

      if (!opticalSummary.hasLiquid) {
        targetCausticColor.copy(pastelColor('#eef6f3'));
        targetShadowColor.copy(baseShadowColor);
        targetSunColor.copy(baseSunColor);
        material.uniforms.uShadowStrength.value = THREE.MathUtils.lerp(
          material.uniforms.uShadowStrength.value,
          0.38,
          rate
        );
        material.uniforms.uCausticStrength.value = THREE.MathUtils.lerp(
          material.uniforms.uCausticStrength.value,
          0.34,
          rate
        );
      } else {
        targetCausticColor.copy(pastelColor(opticalSummary.causticColor));
        tmpColor.copy(pastelColor(opticalSummary.shadowTint));
        targetShadowColor.copy(baseShadowColor).lerp(tmpColor, 0.45);
        tmpColor.copy(pastelColor(opticalSummary.sunTint));
        targetSunColor.copy(baseSunColor).lerp(tmpColor, 0.25);

        const fillMod = 0.48 + 0.28 * opticalSummary.fillFrac;
        material.uniforms.uShadowStrength.value = THREE.MathUtils.lerp(
          material.uniforms.uShadowStrength.value,
          fillMod,
          rate
        );
        material.uniforms.uCausticStrength.value = THREE.MathUtils.lerp(
          material.uniforms.uCausticStrength.value,
          0.48 + 0.22 * opticalSummary.fillFrac,
          rate
        );
      }

      material.uniforms.uCausticColor.value.lerp(targetCausticColor, rate);
      material.uniforms.uShadowColor.value.lerp(targetShadowColor, rate);
      material.uniforms.uSunColor.value.lerp(targetSunColor, rate);
      domeMaterial.uniforms.uSunColor.value.copy(material.uniforms.uSunColor.value);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      domeGeometry.dispose();
      domeMaterial.dispose();
    }
  };
}
