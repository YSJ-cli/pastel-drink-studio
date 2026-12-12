import * as THREE from 'three';
import { pastelColor } from '../config/presets.js';

function createRoundedSquareShape(halfSize, cornerRadius) {
  const s = new THREE.Shape();
  const w = halfSize;
  const r = cornerRadius;
  s.moveTo(-w + r, -w);
  s.lineTo(w - r, -w);
  s.quadraticCurveTo(w, -w, w, -w + r);
  s.lineTo(w, w - r);
  s.quadraticCurveTo(w, w, w - r, w);
  s.lineTo(-w + r, w);
  s.quadraticCurveTo(-w, w, -w, w - r);
  s.lineTo(-w, -w + r);
  s.quadraticCurveTo(-w, -w, -w + r, -w);
  return s;
}

// 共享挤出流程，各行保留原形状的轮廓与光学参数。
const ROUNDED_FRUIT = {
  ice:        { halfSize: 0.088, cornerRadius: 0.028, depth: 0.12, bevelSegments: 4, bevel: 0.042, curves: 12, z: -0.06 },
  jelly_cube: { halfSize: 0.068, cornerRadius: 0.024, depth: 0.09, bevelSegments: 3, bevel: 0.032, curves: 10, z: -0.045 },
  jelly:      { halfSize: 0.074, cornerRadius: 0.028, depth: 0.092, bevelSegments: 3, bevel: 0.034, curves: 12, z: -0.046 },
  nata_coco:  { halfSize: 0.064, cornerRadius: 0.022, depth: 0.072, bevelSegments: 3, bevel: 0.022, curves: 10, z: -0.036 }
};

function extrudeFruit(shape, depth, bevelSegments, bevelSize, bevelThickness, curveSegments, x, y, z) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments, steps: 1, bevelSize, bevelThickness, curveSegments
  });
  geo.translate(x, y, z);
  geo.computeVertexNormals();
  return geo;
}

export function createFruitGeometry(type) {
  if (type === 'kiwi' || type === 'lemon') {
    const shape = new THREE.Shape();
    const isKiwi = type === 'kiwi';
    const r = isKiwi ? 0.25 : 0.24;
    shape.absarc(0, 0, r, 0, Math.PI, false);
    shape.lineTo(-r, 0);
    const bevel = isKiwi ? 0.018 : 0.014;
    return extrudeFruit(shape, isKiwi ? 0.065 : 0.045, 3, bevel, bevel, 24,
      0, isKiwi ? -0.06 : -0.05, isKiwi ? -0.0325 : -0.0225);
  }
  if (type === 'citrus') {
    const shape = new THREE.Shape();
    const r = 0.28;
    shape.moveTo(0, 0);
    shape.absarc(0, 0, r, -0.58, 0.58, false);
    shape.lineTo(0, 0);
    return extrudeFruit(shape, 0.11, 4, 0.025, 0.028, 20, -0.11, 0, -0.055);
  }
  if (type === 'pineapple') {
    const shape = new THREE.Shape();
    shape.moveTo(-0.14, -0.11);
    shape.quadraticCurveTo(0.0, -0.14, 0.14, -0.09);
    shape.quadraticCurveTo(0.16, 0.04, 0.09, 0.12);
    shape.quadraticCurveTo(-0.02, 0.14, -0.13, 0.09);
    shape.closePath();
    return extrudeFruit(shape, 0.11, 3, 0.026, 0.026, 14, 0, 0, -0.055);
  }

  if (type === 'cherry') {
    const geo = new THREE.SphereGeometry(0.145, 24, 20);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const topR = Math.hypot(x, z);
      if (y > 0.04 && topR < 0.09) {
        y -= (0.09 - topR) * 0.45;
      }
      x *= 1.06;
      z *= 0.98;
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  if (typeof type === 'string' && Object.hasOwn(ROUNDED_FRUIT, type)) {
    const spec = ROUNDED_FRUIT[type];
    const shape = createRoundedSquareShape(spec.halfSize, spec.cornerRadius);
    return extrudeFruit(shape, spec.depth, spec.bevelSegments, spec.bevel, spec.bevel, spec.curves, 0, 0, spec.z);
  }

  if (type === 'boba') {
    const geo = new THREE.SphereGeometry(0.078, 18, 16);
    geo.computeVertexNormals();
    return geo;
  }

  if (type === 'mint') {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.14);
    shape.quadraticCurveTo(0.11, -0.03, 0.06, 0.10);
    shape.quadraticCurveTo(0.0, 0.16, 0.0, 0.16);
    shape.quadraticCurveTo(-0.06, 0.10, -0.11, -0.03);
    shape.quadraticCurveTo(0, -0.14, 0, -0.14);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      curveSegments: 16
    });
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Gentle natural leaf arch
      pos.setY(i, y + 0.032 * Math.cos(z * 11.0) - Math.abs(x) * 0.12);
    }
    geo.computeVertexNormals();
    return geo;
  }

  if (type === 'cream_puff') {
    const geo = new THREE.SphereGeometry(0.115, 22, 16);
    geo.scale(1.06, 0.80, 1.0);
    geo.computeVertexNormals();
    return geo;
  }

  if (type === 'pudding') {
    // Classic Japanese custard pudding frustum with gentle caramel crown
    const pts = [
      new THREE.Vector2(0.001, -0.09),
      new THREE.Vector2(0.165, -0.09),
      new THREE.Vector2(0.17, -0.065),
      new THREE.Vector2(0.145, 0.015),
      new THREE.Vector2(0.122, 0.072),
      new THREE.Vector2(0.102, 0.09),
      new THREE.Vector2(0.001, 0.092)
    ];
    const geo = new THREE.LatheGeometry(pts, 28);
    geo.computeVertexNormals();
    return geo;
  }

  if (type === 'taro_paste') {
    const geo = new THREE.SphereGeometry(0.155, 24, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      // Organic ice-cream scoop ruffle near lower edge & soft texture bumps
      const ruffle = y < -0.02 ? 1.0 + 0.12 * Math.sin(ang * 7.0) * Math.min(1.0, (-y - 0.02) * 10.0) : 1.0;
      const bump = 1.0 + 0.045 * Math.sin(x * 28.0 + y * 19.0) * Math.cos(z * 24.0);
      x *= ruffle * bump;
      z *= ruffle * bump;
      y = y * 0.88;
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  if (type === 'popping_candy') {
    const geo = new THREE.OctahedronGeometry(0.056, 0);
    geo.scale(1.12, 0.85, 0.96);
    geo.computeVertexNormals();
    return geo;
  }

  // shiratama mochi ball
  const geo = new THREE.SphereGeometry(0.14, 24, 18);
  geo.scale(1.08, 0.86, 1.05);
  geo.computeVertexNormals();
  return geo;
}

const FRUIT_TYPE_ID = {
  kiwi: 0,
  citrus: 1,
  pineapple: 2,
  cherry: 3,
  shiratama: 4,
  ice: 5,
  boba: 6,
  lemon: 7,
  mint: 8,
  jelly_cube: 9,
  cream_puff: 10,
  pudding: 11,
  jelly: 12,
  taro_paste: 13,
  nata_coco: 14,
  popping_candy: 15
};

export function createFruitMaterial(type, preset, lagOffset = 0, variant = 0) {
  const typeId = FRUIT_TYPE_ID[type] ?? 0;
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    customProgramCacheKey: () => 'atelier_fruit_v4',
    toneMapped: false,
    uniforms: {
      uTypeId: { value: typeId },
      uLightDir: { value: new THREE.Vector3(...preset.lightDir).normalize() },
      uJellyTint: { value: pastelColor(preset.jelly.tintColor) },
      uWobble: { value: new THREE.Vector2() },
      uCupTilt: { value: new THREE.Vector2() },
      uLagOffset: { value: lagOffset },
      uVariant: { value: variant },
      uTime: { value: 0 },
      uWaterY: { value: 1.0 },
      uHasLiquid: { value: 1.0 },
      uSurfaceColor: { value: pastelColor(preset.jelly.tintColor) },
      uSurfaceAbsorb: { value: pastelColor(preset.jelly.absorbColor) },
      uSurfaceCream: { value: 0.35 },
      uCupPos: { value: new THREE.Vector2() }
    },
    vertexShader: /* glsl */ `
      uniform vec2 uWobble;
      uniform vec2 uCupTilt;
      uniform float uLagOffset;
      uniform float uTime;

      out vec3 vLocalPos;
      out vec3 vWorldPos;
      out vec3 vWorldNormal;

      void main() {
        vLocalPos = position;

        vec4 localCenterWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec4 world = modelMatrix * vec4(position, 1.0);

        float tiltAngleX = uCupTilt.y * 0.42;
        float tiltAngleZ = -uCupTilt.x * 0.42;
        world.x += world.y * tiltAngleZ;
        world.z += world.y * tiltAngleX;

        float hWeight = smoothstep(0.16, 0.95, localCenterWorld.y) * 0.88;
        float lagPhase = sin(uTime * 5.2 + uLagOffset * 3.0) * 0.005 * hWeight;
        world.x += uWobble.x * 0.085 * hWeight + lagPhase;
        world.z += uWobble.y * 0.085 * hWeight - lagPhase;

        float waveRide = smoothstep(0.28, 1.10, localCenterWorld.y);
        world.y += dot(localCenterWorld.xz, uWobble) * 0.22 * waveRide;
        vec3 rel = world.xyz - localCenterWorld.xyz;
        world.y += dot(rel.xz, uWobble) * 0.32;

        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform int uTypeId;
      uniform vec3 uLightDir;
      uniform vec3 uJellyTint;
      uniform float uVariant;
      uniform float uLagOffset;
      uniform float uTime;
      uniform float uWaterY;
      uniform float uHasLiquid;
      uniform vec3 uSurfaceColor;
      uniform vec3 uSurfaceAbsorb;
      uniform float uSurfaceCream;
      uniform vec2 uCupPos;
      uniform vec2 uWobble;

      in vec3 vLocalPos;
      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      out vec4 fragColor;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = max(0.0, abs(dot(N, V)));

        vec3 albedo = vec3(0.6, 0.8, 0.3);
        vec3 sssColor = vec3(0.85, 0.95, 0.45);
        float sssPower = 2.6;
        float sssStrength = 0.55;
        float specBoost = 0.14;
        float immersionWeight = 0.12;

        if (uTypeId == 0) {
          // Kiwi slice
          vec2 p = vLocalPos.xy - vec2(0.0, -0.06);
          float r = length(p) / 0.25;
          float ang = atan(p.y, p.x);

          vec3 coreCol = vec3(0.88, 0.94, 0.65);
          vec3 fleshCol = mix(vec3(0.49, 0.78, 0.19), vec3(0.36, 0.65, 0.16), smoothstep(0.35, 0.95, r));
          float rayPattern = 0.5 + 0.5 * cos(ang * 16.0);
          albedo = mix(coreCol, fleshCol, smoothstep(0.18, 0.36, r));
          albedo = mix(albedo, coreCol, rayPattern * 0.22 * smoothstep(0.85, 0.24, r));

          float seedRing = exp(-pow((r - 0.39) * 14.0, 2.0));
          float seedAng = pow(max(0.0, cos(ang * 14.0)), 14.0);
          float seedMask = smoothstep(0.38, 0.72, seedRing * seedAng);
          albedo = mix(albedo, vec3(0.16, 0.14, 0.08), seedMask * 0.92);

          sssColor = vec3(0.75, 0.96, 0.42);
          sssStrength = 0.56;
          specBoost = 0.26;
        } else if (uTypeId == 1) {
          // Citrus orange wedge
          vec2 p = vLocalPos.xy - vec2(-0.11, 0.0);
          float r = length(p) / 0.28;
          float ang = atan(p.y, p.x);
          float membrane = pow(abs(sin(ang * 5.0)), 10.0);
          vec3 pulp = mix(vec3(0.99, 0.56, 0.28), vec3(0.95, 0.43, 0.21), smoothstep(0.2, 0.85, r));
          albedo = mix(pulp, vec3(0.99, 0.76, 0.52), membrane * 0.34 + smoothstep(0.82, 0.98, r) * 0.62);
          sssColor = vec3(1.0, 0.68, 0.34);
          sssStrength = 0.84;
          specBoost = 0.26;
          immersionWeight = 0.08;
        } else if (uTypeId == 2) {
          // Pineapple chunk
          float fiber = 0.5 + 0.5 * sin(vLocalPos.x * 46.0 + vLocalPos.y * 12.0);
          albedo = mix(vec3(0.95, 0.82, 0.34), vec3(0.99, 0.91, 0.50), fiber * 0.45);
          sssColor = vec3(1.0, 0.92, 0.52);
          sssStrength = 0.62;
        } else if (uTypeId == 3) {
          // Ruby cherry
          albedo = mix(vec3(0.88, 0.24, 0.40), vec3(0.96, 0.42, 0.56), smoothstep(-0.1, 0.12, vLocalPos.y));
          sssColor = vec3(1.0, 0.48, 0.64);
          sssStrength = 0.82;
          specBoost = 0.48;
        } else if (uTypeId == 4) {
          // Shiratama mochi ball
          albedo = vec3(0.98, 0.94, 0.95);
          sssColor = vec3(1.0, 0.91, 0.94);
          sssStrength = 0.45;
        } else if (uTypeId == 5) {
          // Frosty pastel ice cube tinted naturally by the drink surface
          float rim = pow(max(1.0 - ndotv, 1e-4), 1.9);
          float facet = 0.5 + 0.5 * sin(vLocalPos.x * 22.0 + vLocalPos.y * 18.0);
          vec3 coolIce = vec3(0.84, 0.95, 0.99);
          vec3 drinkIce = mix(coolIce, mix(uSurfaceColor, vec3(0.99, 0.98, 0.96), 0.38), uHasLiquid * (0.48 + 0.22 * uSurfaceCream));
          albedo = mix(drinkIce, vec3(0.98, 0.99, 1.0), rim * 0.68 + facet * 0.12);
          sssColor = mix(vec3(0.92, 0.99, 1.0), mix(uSurfaceColor, vec3(1.0), 0.48), uHasLiquid * 0.55);
          sssPower = 2.0;
          sssStrength = 0.58;
          specBoost = 0.56;
          immersionWeight = 0.12;
        } else if (uTypeId == 6) {
          // Caramel brown-sugar boba pearl (never muddy black)
          albedo = mix(vec3(0.32, 0.20, 0.16), vec3(0.56, 0.36, 0.24), smoothstep(-0.04, 0.06, vLocalPos.y));
          sssColor = vec3(0.82, 0.52, 0.30);
          sssPower = 2.4;
          sssStrength = 0.65;
          specBoost = 0.34;
        } else if (uTypeId == 7) {
          // Sunny lemon half-wheel
          vec2 p = vLocalPos.xy - vec2(0.0, -0.05);
          float r = length(p) / 0.24;
          float ang = atan(p.y, p.x);
          float seg = pow(abs(sin(ang * 8.0)), 12.0);
          vec3 pulp = mix(vec3(0.99, 0.94, 0.54), vec3(0.97, 0.87, 0.36), smoothstep(0.18, 0.78, r));
          albedo = mix(pulp, vec3(0.99, 0.97, 0.86), seg * 0.42 + smoothstep(0.78, 0.96, r) * 0.85);
          sssColor = vec3(1.0, 0.96, 0.62);
          sssStrength = 0.66;
          immersionWeight = 0.08;
        } else if (uTypeId == 8) {
          // Fresh mint leaf with delicate midrib vein
          float midrib = exp(-abs(vLocalPos.x) * 44.0);
          float sideRib = exp(-abs(sin(vLocalPos.z * 38.0 - abs(vLocalPos.x) * 28.0)) * 8.0) * 0.35;
          albedo = mix(vec3(0.35, 0.76, 0.45), vec3(0.68, 0.91, 0.66), clamp(midrib * 0.7 + sideRib, 0.0, 1.0));
          sssColor = vec3(0.68, 0.96, 0.60);
          sssStrength = 0.62;
          immersionWeight = 0.06;
        } else if (uTypeId == 9) {
          // Honey-coconut translucent jelly cube
          float rim = pow(max(1.0 - ndotv, 1e-4), 2.2);
          albedo = mix(vec3(0.96, 0.94, 0.86), vec3(1.0, 0.99, 0.95), rim * 0.55);
          sssColor = vec3(1.0, 0.97, 0.88);
          sssStrength = 0.65;
          specBoost = 0.24;
          immersionWeight = 0.28;
        } else if (uTypeId == 10) {
          // Taro / golden sweet-potato mochi balls (uVariant alternates gold & lilac)
          vec3 goldBall = vec3(0.95, 0.83, 0.48);
          vec3 taroBall = vec3(0.84, 0.74, 0.95);
          albedo = mix(goldBall, taroBall, step(0.5, uVariant));
          sssColor = mix(vec3(1.0, 0.90, 0.62), vec3(0.94, 0.86, 1.0), step(0.5, uVariant));
          sssStrength = 0.52;
        } else if (uTypeId == 11) {
          // Caramel custard pudding dome
          float drip = 0.015 * sin(atan(vLocalPos.z, vLocalPos.x) * 6.0);
          float topMask = smoothstep(0.025, 0.055, vLocalPos.y + drip);
          vec3 custard = mix(vec3(0.96, 0.87, 0.48), vec3(0.99, 0.94, 0.64), smoothstep(-0.08, 0.04, vLocalPos.y));
          vec3 caramel = mix(vec3(0.82, 0.49, 0.22), vec3(0.68, 0.36, 0.16), smoothstep(0.05, 0.09, vLocalPos.y));
          albedo = mix(custard, caramel, topMask);
          sssColor = mix(vec3(1.0, 0.92, 0.58), vec3(0.96, 0.66, 0.34), topMask);
          sssStrength = 0.56;
          specBoost = mix(0.14, 0.34, topMask);
        } else if (uTypeId == 12) {
          // Translucent bouncy jelly cube (alternates mint-lime & peach-apricot)
          float rim = pow(max(1.0 - ndotv, 1e-4), 2.1);
          vec3 limeJ = vec3(0.49, 0.88, 0.44);
          vec3 peachJ = vec3(0.97, 0.64, 0.54);
          vec3 baseJ = mix(limeJ, peachJ, step(0.5, uVariant));
          albedo = mix(baseJ, vec3(0.99, 0.98, 0.95), rim * 0.46);
          sssColor = mix(vec3(0.76, 0.98, 0.64), vec3(1.0, 0.82, 0.72), step(0.5, uVariant));
          sssStrength = 0.78;
          specBoost = 0.30;
          immersionWeight = 0.24;
        } else if (uTypeId == 13) {
          // Creamy textured taro paste scoop with soft lavender & cream specks
          float speck = 0.5 + 0.5 * sin(vLocalPos.x * 62.0 + vLocalPos.z * 58.0) * cos(vLocalPos.y * 54.0);
          albedo = mix(vec3(0.74, 0.61, 0.88), vec3(0.85, 0.76, 0.95), smoothstep(-0.1, 0.11, vLocalPos.y));
          albedo = mix(albedo, vec3(0.94, 0.89, 0.98), smoothstep(0.78, 0.95, speck) * 0.45);
          sssColor = vec3(0.90, 0.82, 0.99);
          sssStrength = 0.42;
          specBoost = 0.08;
        } else if (uTypeId == 14) {
          // Crisp milky-ivory nata de coco cube
          float rim = pow(max(1.0 - ndotv, 1e-4), 2.0);
          albedo = mix(vec3(0.95, 0.96, 0.92), vec3(1.0, 1.0, 0.99), rim * 0.68);
          sssColor = vec3(0.98, 0.99, 0.96);
          sssStrength = 0.68;
          specBoost = 0.28;
          immersionWeight = 0.26;
        } else {
          // Sparkling popping candy crystal (5 pastel candy shades + shimmer)
          float shimmer = 0.5 + 0.5 * sin(uTime * 11.0 + uLagOffset * 24.0);
          vec3 c0 = vec3(1.00, 0.62, 0.78);
          vec3 c1 = vec3(0.56, 0.95, 0.78);
          vec3 c2 = vec3(1.00, 0.94, 0.52);
          vec3 c3 = vec3(0.55, 0.90, 1.00);
          vec3 c4 = vec3(0.86, 0.72, 1.00);
          vec3 candy = c0;
          if (uVariant > 0.5 && uVariant < 1.5) candy = c1;
          else if (uVariant >= 1.5 && uVariant < 2.5) candy = c2;
          else if (uVariant >= 2.5 && uVariant < 3.5) candy = c3;
          else if (uVariant >= 3.5) candy = c4;

          float facet = pow(max(1.0 - ndotv, 1e-4), 1.6);
          albedo = mix(candy, vec3(1.0, 0.99, 0.98), facet * 0.55 + shimmer * 0.28);
          sssColor = mix(candy, vec3(1.0), 0.45);
          sssStrength = 0.85;
          specBoost = 0.42 + shimmer * 0.24;
          immersionWeight = 0.05;
        }

        float ndotl = dot(N, uLightDir);
        float wrap = clamp((ndotl + 0.68) / 1.68, 0.0, 1.0);
        vec3 halfBack = normalize(uLightDir + N * 0.45);
        float backScatter = pow(clamp(dot(V, -halfBack), 0.0, 1.0), sssPower) * sssStrength;

        vec3 lit = albedo * (0.68 + 0.46 * wrap) + sssColor * backScatter;
        lit = mix(lit, lit * mix(vec3(1.0), uJellyTint * 1.24, 0.22), immersionWeight);

        vec3 H = normalize(uLightDir + V);
        float specTight = pow(max(dot(N, H), 1e-4), 56.0);
        float specSoft = pow(max(dot(N, H), 1e-4), 16.0);
        lit += vec3(1.0, 0.995, 0.97) * (specTight * specBoost * 1.35 + specSoft * specBoost * 0.45);

        if (uHasLiquid > 0.5) {
          float waterHere = uWaterY + dot(vWorldPos.xz - uCupPos, uWobble) * 0.285;
          float signedAbove = vWorldPos.y - waterHere;
          float submergeMask = uHasLiquid * (1.0 - smoothstep(-0.045, 0.045, signedAbove));
          float wetBand = uHasLiquid * exp(-pow((signedAbove - 0.012) / 0.044, 2.0));

          // 1. Jewel-clear dye glaze in translucent drinks; velvety veil only in creamy bases
          vec3 wetColor = mix(uSurfaceColor * 1.04, uSurfaceAbsorb * 1.16, 0.22);
          float clearDye = mix(0.24, 0.38, uSurfaceCream);
          float belowBlend = mix(0.05, 0.58, smoothstep(0.08, 0.85, uSurfaceCream));
          float subAmt = submergeMask * mix(0.44, 0.72, uSurfaceCream);
          vec3 tintedFruit = lit * mix(vec3(1.0), clamp(uSurfaceColor * 1.20 + vec3(0.08), 0.0, 1.32), clearDye);
          lit = mix(lit, mix(tintedFruit, wetColor, belowBlend), subAmt);

          // 2. Capillary wetting collar right along the water intersection band
          float collarAmt = wetBand * mix(0.32, 0.58, uSurfaceCream);
          lit = mix(lit, mix(lit, wetColor, 0.65), collarAmt);

          // 3. Delicate wet meniscus highlight hugging the contact rim
          float rimSheen = pow(max(1.0 - ndotv, 1e-4), 1.6);
          lit += mix(vec3(1.0, 0.995, 0.97), uSurfaceColor + 0.25, 0.30)
            * wetBand * (0.16 + 0.22 * rimSheen) * (1.0 - uSurfaceCream * 0.35);
        }

        fragColor = vec4(lit, 1.0);
      }
    `
  });
}

const GEOMETRY_CACHE = new Map();

export function getSharedFruitGeometry(type) {
  let geo = GEOMETRY_CACHE.get(type);
  if (!geo) {
    geo = createFruitGeometry(type);
    GEOMETRY_CACHE.set(type, geo);
  }
  return geo;
}

export function createToppingMesh(type, preset, options = {}) {
  const geo = getSharedFruitGeometry(type);
  const mat = createFruitMaterial(type, preset, options.lagOffset ?? 0, options.variant ?? 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.layers.set(0);
  if (options.scale) {
    mesh.scale.set(...options.scale);
  }
  return { mesh, geometry: geo, material: mat, sharedGeometry: true };
}

export function createFruitCluster(preset) {
  const group = new THREE.Group();
  group.name = 'FruitCluster';
  const materials = [];

  for (const spec of preset.fruits) {
    const { mesh, material } = createToppingMesh(spec.type, preset, {
      lagOffset: spec.lagOffset ?? 0,
      scale: spec.scale
    });
    mesh.position.set(...spec.position);
    mesh.rotation.set(...spec.rotation);
    group.add(mesh);

    materials.push(material);
  }

  return {
    group,
    materials,
    dispose() {
      materials.forEach((m) => m.dispose());
    }
  };
}
