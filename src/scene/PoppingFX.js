import * as THREE from 'three';

const POOL_SIZE = 240;

export const CANDY_PALETTE = [
  '#ff9ec7',
  '#8ef2c8',
  '#fff082',
  '#8ce6ff',
  '#dab6ff'
];

export function createPoppingFX() {
  const baseGeo = new THREE.PlaneGeometry(1, 1);

  const aPos = new Float32Array(POOL_SIZE * 3);
  const aScale = new Float32Array(POOL_SIZE);
  const aAlpha = new Float32Array(POOL_SIZE);
  const aKind = new Float32Array(POOL_SIZE);
  const aColor = new Float32Array(POOL_SIZE * 3);

  const attributes = [
    ['aPos', aPos, 3], ['aScale', aScale, 1], ['aAlpha', aAlpha, 1], ['aKind', aKind, 1], ['aColor', aColor, 3]
  ].map(([name, array, itemSize]) => {
    const attribute = new THREE.InstancedBufferAttribute(array, itemSize);
    attribute.setUsage(THREE.DynamicDrawUsage);
    baseGeo.setAttribute(name, attribute);
    return attribute;
  });

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      in vec3 aPos;
      in float aScale;
      in float aAlpha;
      in float aKind;
      in vec3 aColor;

      out vec2 vUv;
      out float vAlpha;
      out float vKind;
      out vec3 vColor;

      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        vKind = aKind;
        vColor = aColor;

        vec4 centerWorld = modelMatrix * vec4(aPos, 1.0);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = centerWorld.xyz + (right * position.x + up * position.y) * aScale;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      in vec2 vUv;
      in float vAlpha;
      in float vKind;
      in vec3 vColor;
      out vec4 fragColor;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float a = 0.0;
        vec3 col = vColor;

        if (vKind < 0.5) {
          // 0: Crackle 4-point pastel star spark
          float dStar = pow(abs(p.x) + 0.001, 0.52) + pow(abs(p.y) + 0.001, 0.52);
          a = 1.0 - smoothstep(0.55, 0.92, dStar);
          a = max(a, 1.0 - smoothstep(0.16, 0.34, length(p)));
          col = mix(vColor, vec3(1.0, 0.99, 0.96), 0.45);
        } else if (vKind < 1.5) {
          // 1: Candy pop fleck dot
          float r = length(p);
          a = 1.0 - smoothstep(0.45, 0.88, r);
        } else {
          // 2: Translucent rising micro-fizz bubble with bright rim highlight
          float r = length(p);
          float outer = 1.0 - smoothstep(0.70, 0.92, r);
          float ring = smoothstep(0.42, 0.78, r) * outer;
          float glint = 1.0 - smoothstep(0.12, 0.36, length(p - vec2(-0.32, 0.32)));
          a = clamp(outer * 0.24 + ring * 0.58 + glint * 0.85, 0.0, 1.0);
          col = mix(vColor, vec3(1.0, 1.0, 1.0), 0.65);
        }

        a *= vAlpha;
        if (a < 0.02) discard;
        fragColor = vec4(col, a);
      }
    `
  });

  const mesh = new THREE.InstancedMesh(baseGeo, material, POOL_SIZE);
  mesh.name = 'PoppingFX';
  mesh.layers.set(4);
  mesh.frustumCulled = false;
  mesh.count = 0;

  const identity = new THREE.Matrix4();
  for (let i = 0; i < POOL_SIZE; i++) {
    mesh.setMatrixAt(i, identity);
  }
  mesh.instanceMatrix.needsUpdate = true;

  const particles = [];
  const tmpColor = new THREE.Color();

  function spawn(p) {
    if (particles.length >= POOL_SIZE) {
      particles.shift();
    }
    particles.push(p);
  }

  function resolveColor(colorHexOrIdx) {
    const hex = typeof colorHexOrIdx === 'number'
      ? CANDY_PALETTE[Math.abs(colorHexOrIdx) % CANDY_PALETTE.length]
      : colorHexOrIdx || '#fff8e8';
    tmpColor.setStyle(hex, THREE.LinearSRGBColorSpace);
    return [tmpColor.r, tmpColor.g, tmpColor.b];
  }

  return {
    mesh,
    emitPopBurst(x, y, z, colorHexOrIdx, count = 6) {
      const rgb = resolveColor(colorHexOrIdx);
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.25 + Math.random() * 0.65;
        const isStar = i < 2;
        spawn({
          x: x + (Math.random() - 0.5) * 0.06,
          y: y + 0.02,
          z: z + (Math.random() - 0.5) * 0.06,
          vx: Math.cos(ang) * spd,
          vy: (isStar ? 1.45 : 1.05) + Math.random() * 1.15,
          vz: Math.sin(ang) * spd,
          kind: isStar ? 0 : 1,
          size: isStar ? 0.095 + Math.random() * 0.045 : 0.048 + Math.random() * 0.032,
          life: 0,
          maxLife: isStar ? 0.52 + Math.random() * 0.25 : 0.42 + Math.random() * 0.22,
          rgb
        });
      }
    },
    emitFizzBubble(x, y, z, colorHexOrIdx = '#ffffff') {
      const rgb = resolveColor(colorHexOrIdx);
      spawn({
        x: x + (Math.random() - 0.5) * 0.08,
        y,
        z: z + (Math.random() - 0.5) * 0.08,
        vx: (Math.random() - 0.5) * 0.14,
        vy: 0.42 + Math.random() * 0.34,
        vz: (Math.random() - 0.5) * 0.14,
        kind: 2,
        size: 0.045 + Math.random() * 0.035,
        life: 0,
        maxLife: 0.95 + Math.random() * 0.55,
        rgb
      });
    },
    emitAmbientBubble(cavity, surfaceY, colorHex = '#f2ffff') {
      if (!cavity || surfaceY <= 0.14) return;
      const rgb = resolveColor(colorHex);
      const y = 0.08 + Math.random() * Math.max(0.06, surfaceY - 0.14);
      const safeR = Math.max(0.06, cavity.getInnerRadius(Math.min(cavity.height, y)) * 0.84);
      const wallBias = 0.38 + 0.62 * Math.sqrt(Math.random());
      const ang = Math.random() * Math.PI * 2;
      spawn({
        x: Math.cos(ang) * safeR * wallBias,
        y,
        z: Math.sin(ang) * safeR * wallBias,
        vx: (Math.random() - 0.5) * 0.05,
        vy: 0.24 + Math.random() * 0.28,
        vz: (Math.random() - 0.5) * 0.05,
        kind: 2,
        size: 0.022 + Math.random() * 0.026,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.9,
        rgb
      });
    },
    update(dt, surfaceY, wobbleVec, elapsed, cavity = null) {
      const stepDt = Math.min(dt, 0.04);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += stepDt;
        if (p.life >= p.maxLife) {
          particles[i] = particles[particles.length - 1];
          particles.pop();
          continue;
        }

        if (p.kind < 1.5) {
          // Crackle sparks & pop flecks jump in lively gravity arc
          p.vy -= 4.2 * stepDt;
          p.x += p.vx * stepDt;
          p.y += p.vy * stepDt;
          p.z += p.vz * stepDt;
        } else {
          // Micro-fizz bubbles rise with gentle sinusoidal sway & pop at meniscus
          const sway = Math.sin(elapsed * 8.0 + i) * 0.16;
          p.x += (p.vx + sway + wobbleVec.x * 0.18) * stepDt;
          p.y += p.vy * stepDt;
          p.z += (p.vz + wobbleVec.y * 0.18) * stepDt;
          if (cavity) {
            const safeY = Math.min(cavity.height, Math.max(0.04, p.y));
            const maxR = Math.max(0.04, cavity.getInnerRadius(safeY) * 0.88);
            const r = Math.hypot(p.x, p.z);
            if (r > maxR && r > 0.0001) {
              const s = maxR / r;
              p.x *= s;
              p.z *= s;
            }
          }
          if (p.y > surfaceY + 0.03) {
            p.life = Math.max(p.life, p.maxLife - 0.08);
          }
        }
      }

      const n = particles.length;
      mesh.count = n;
      for (let i = 0; i < n; i++) {
        const p = particles[i];
        const t = p.life / p.maxLife;
        const fade = p.kind < 1.5
          ? Math.sin(Math.min(1, t * 2.5) * Math.PI * 0.5) * (1.0 - t * t)
          : Math.sin(Math.min(1, t * 3.0) * Math.PI * 0.5) * (1.0 - Math.pow(t, 3.0));

        aPos[i * 3] = p.x;
        aPos[i * 3 + 1] = p.y;
        aPos[i * 3 + 2] = p.z;
        aScale[i] = p.size * (p.kind < 1.5 ? (1.0 - t * 0.35) : (0.85 + 0.35 * t));
        aAlpha[i] = fade;
        aKind[i] = p.kind;
        aColor[i * 3] = p.rgb[0];
        aColor[i * 3 + 1] = p.rgb[1];
        aColor[i * 3 + 2] = p.rgb[2];
      }

      if (n > 0) {
        for (const attribute of attributes) attribute.needsUpdate = true;
      }
    },
    clear() {
      particles.length = 0;
      mesh.count = 0;
    },
    dispose() {
      baseGeo.dispose();
      material.dispose();
    }
  };
}
