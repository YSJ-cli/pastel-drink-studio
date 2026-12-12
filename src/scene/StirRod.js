import * as THREE from 'three';
import { pastelColor } from '../config/presets.js';

export function createStirRod(preset) {
  const group = new THREE.Group();
  group.name = 'GlassStirRod';
  group.layers.set(2);
  group.visible = false;

  const rodLength = 1.95;
  const stemGeo = new THREE.CylinderGeometry(0.022, 0.017, rodLength, 16);
  stemGeo.translate(0, rodLength * 0.5, 0);

  const finialGeo = new THREE.SphereGeometry(0.056, 16, 14);
  finialGeo.translate(0, rodLength + 0.02, 0);

  const tipGeo = new THREE.SphereGeometry(0.024, 12, 10);

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    toneMapped: false,
    uniforms: {
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uTint: { value: pastelColor('#e2f7f4') },
      uFinialTint: { value: pastelColor('#f5c9dc') },
      uWobble: { value: new THREE.Vector2() },
      uCupTilt: { value: new THREE.Vector2() },
      uOpacity: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      uniform vec2 uWobble;
      uniform vec2 uCupTilt;
      out vec3 vWorldPos;
      out vec3 vWorldNormal;
      out float vLocalY;

      void main() {
        vLocalY = position.y;
        vec4 world = modelMatrix * vec4(position, 1.0);
        float tiltAngleX = uCupTilt.y * 0.35;
        float tiltAngleZ = -uCupTilt.x * 0.35;
        world.x += world.y * tiltAngleZ + uWobble.x * 0.04;
        world.z += world.y * tiltAngleX + uWobble.y * 0.04;
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uTint;
      uniform vec3 uFinialTint;
      uniform float uOpacity;

      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in float vLocalY;
      out vec4 fragColor;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(N, V));
        float fresnel = pow(1.0 - ndotv, 2.2);
        float ndotl = dot(N, normalize(uLightDir)) * 0.5 + 0.5;

        float isFinial = smoothstep(1.88, 1.94, vLocalY);
        vec3 baseCol = mix(uTint, uFinialTint, isFinial);
        vec3 lit = baseCol * (0.82 + 0.24 * ndotl);
        float spec = pow(max(dot(reflect(-normalize(uLightDir), N), V), 0.0), 32.0);
        vec3 col = mix(lit, vec3(1.0, 0.995, 0.98), clamp(fresnel * 0.65 + spec * 0.72, 0.0, 1.0));
        float alpha = uOpacity * mix(0.62, 0.94, clamp(fresnel * 0.8 + isFinial * 0.38, 0.0, 1.0));
        if (alpha < 0.02) discard;
        fragColor = vec4(col, alpha);
      }
    `
  });

  const meshes = [stemGeo, finialGeo, tipGeo].map((geometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.set(2);
    return mesh;
  });
  group.add(...meshes);

  let active = false;
  let insertProgress = 0;
  let idleOrbitAngle = 0;
  let hasTarget = false;
  const targetXZ = new THREE.Vector2(0.18, 0.0);
  const currentXZ = new THREE.Vector2(0.18, 0.0);
  const prevXZ = new THREE.Vector2(0.18, 0.0);
  const tipPos = new THREE.Vector3(0.18, 0.22, 0.0);
  const tipVel = new THREE.Vector2();
  let angularVel = 0;

  return {
    group,
    material,
    get active() {
      return active;
    },
    get insertProgress() {
      return insertProgress;
    },
    tipPos,
    tipVel,
    get angularVel() {
      return angularVel;
    },
    setActive(next) {
      active = Boolean(next);
      if (!active) {
        hasTarget = false;
      }
    },
    setTargetFromLocalXZ(x, z, cavity) {
      const maxR = Math.max(0.10, (cavity?.getInnerRadius(0.65) ?? 0.62) * 0.58);
      const dist = Math.hypot(x, z);
      if (dist > maxR && dist > 0.0001) {
        const s = maxR / dist;
        targetXZ.set(x * s, z * s);
      } else {
        targetXZ.set(x, z);
      }
      hasTarget = true;
    },
    clearManualTarget() {
      hasTarget = false;
    },
    update(dt, { cavity, wobbleVec, tiltVec }) {
      const stepDt = Math.min(dt, 0.033);
      if (stepDt <= 0.0001) return;

      const targetInsert = active ? 1.0 : 0.0;
      insertProgress += (targetInsert - insertProgress) * (1.0 - Math.exp(-10.5 * stepDt));
      if (!active && insertProgress < 0.015) {
        insertProgress = 0;
        group.visible = false;
        tipVel.set(0, 0);
        angularVel = 0;
        return;
      }

      group.visible = true;
      prevXZ.copy(currentXZ);

      if (active && !hasTarget) {
        // Gentle idle bob near cup side when waiting for manual stir drag
        idleOrbitAngle += stepDt * 1.1;
        const waitR = Math.max(0.10, (cavity?.getInnerRadius(0.65) ?? 0.62) * 0.28);
        targetXZ.set(Math.cos(idleOrbitAngle) * waitR, Math.sin(idleOrbitAngle) * waitR);
      }

      const follow = 1.0 - Math.exp(-18.0 * stepDt);
      currentXZ.lerp(targetXZ, follow);

      const invDt = 1.0 / Math.max(stepDt, 0.005);
      const vx = (currentXZ.x - prevXZ.x) * invDt;
      const vz = (currentXZ.y - prevXZ.y) * invDt;
      tipVel.set(vx, vz);

      // Compute signed angular velocity around cup center (x * vz - z * vx) / max(r^2, 0.04)
      const rSq = Math.max(0.05, currentXZ.x * currentXZ.x + currentXZ.y * currentXZ.y);
      const instOmega = (currentXZ.x * vz - currentXZ.y * vx) / rSq;
      const smoothOmega = hasTarget ? THREE.MathUtils.clamp(instOmega, -10.0, 10.0) : 0;
      angularVel += (smoothOmega - angularVel) * (1.0 - Math.exp(-12.0 * stepDt));

      const restY = 0.22;
      const liftedY = (cavity?.height ?? 1.52) + 1.45;
      const posY = THREE.MathUtils.lerp(liftedY, restY, 1.0 - Math.pow(1.0 - insertProgress, 2.2));

      group.position.set(currentXZ.x, posY, currentXZ.y);
      tipPos.set(currentXZ.x, posY, currentXZ.y);

      // Lean outward from cup center rim naturally while stirring
      group.rotation.z = THREE.MathUtils.clamp(-currentXZ.x * 0.24 - vx * 0.03, -0.26, 0.26);
      group.rotation.x = THREE.MathUtils.clamp(currentXZ.y * 0.24 + vz * 0.03, -0.26, 0.26);

      material.uniforms.uOpacity.value = Math.min(1.0, insertProgress * 1.25);
      material.uniforms.uWobble.value.copy(wobbleVec);
      material.uniforms.uCupTilt.value.copy(tiltVec);
    },
    dispose() {
      stemGeo.dispose();
      finialGeo.dispose();
      tipGeo.dispose();
      material.dispose();
    }
  };
}
