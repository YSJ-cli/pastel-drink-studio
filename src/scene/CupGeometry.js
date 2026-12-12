import * as THREE from 'three';

function getPolygonFactor(angle, sides, roundness) {
  if (!sides || sides <= 0) return 1.0;
  const sector = (Math.PI * 2) / sides;
  const halfSector = sector * 0.5;
  const local = Math.abs((((angle % sector) + sector) % sector) - halfSector);
  const poly = Math.cos(halfSector) / Math.max(0.45, Math.cos(local));
  return THREE.MathUtils.lerp(poly, 1.0, roundness);
}

function createProfileSpec(cupType) {
  // metrics 顺序：height、minY、topInset、outerRadiusTop、wallThickness、
  // liquidBaseFrac、liquidFloorY、wallOpticalWeight、baseGlow。
  // base 顺序：底部过渡高度比例、底部半径、圆角增加的半径。
  const profiles = new Map([
    ['deli', {
      metrics: [1.18, 0.02, 0.03, 1.03, 0.022, 0.024, 0.028, 1.0, 0.0],
      base: [0.08, 0.54, 0.09],
      wall(t) {
        const wall = (t - 0.08) / 0.92;
        return THREE.MathUtils.lerp(0.63, 0.94, Math.pow(wall, 0.92));
      },
      getPolygonScale: (angle, yNorm) => 1.0 + 0.008 * Math.cos(angle * 3.0 + yNorm)
    }],
    ['jar', {
      metrics: [1.44, 0.025, 0.03, 0.800, 0.060, 0.076, 0.109, 1.50, 0.46],
      base: [0.12, 0.56, 0.16],
      wall(t) {
        const w = (t - 0.12) / 0.88;
        const shoulder = THREE.MathUtils.lerp(0.72, 0.59, THREE.MathUtils.smoothstep(w, 0.28, 0.85));
        const belly = Math.sin(Math.pow(Math.max(w, 1e-4), 0.75) * Math.PI) * 0.14;
        const lip = Math.pow(Math.max(0, (w - 0.80) / 0.20), 2.0) * 0.075;
        return shoulder + belly + lip;
      },
      getPolygonScale: (angle) => 1.0 + 0.006 * Math.cos(angle * 4.0)
    }],
    ['tulip', {
      metrics: [1.72, 0.025, 0.03, 0.760, 0.018, 0.028, 0.048, 0.80, 0.0],
      base: [0.10, 0.36, 0.06],
      wall(t) {
        const w = (t - 0.10) / 0.90;
        const base = THREE.MathUtils.lerp(0.42, 0.64, Math.pow(w, 0.65));
        const belly = Math.sin(Math.pow(w, 0.85) * Math.PI) * 0.19;
        const tuck = -Math.sin(Math.max(0, (w - 0.55) / 0.45) * Math.PI) * 0.065;
        const lipFlare = Math.pow(Math.max(0, w - 0.78) / 0.22, 2.0) * 0.075;
        return base + belly + tuck + lipFlare;
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const yn = THREE.MathUtils.clamp(yNorm, 0, 1);
        const fluteMask = THREE.MathUtils.smoothstep(yn, 0.08, 0.24)
          * (1.0 - THREE.MathUtils.smoothstep(yn, 0.84, 0.98));
        return 1.0 + 0.028 * fluteMask * Math.cos(angle * 12.0);
      }
    }],
    ['coupe', {
      metrics: [1.36, 0.025, 0.03, 1.055, 0.013, 0.022, 0.030, 0.68, 0.0],
      base: [0.14, 0.40, 0.08],
      wall(t) {
        const w = (t - 0.14) / 0.86;
        return 0.48 + 0.54 * Math.pow(Math.max(w, 1e-4), 0.62) + Math.sin(w * Math.PI) * 0.055;
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const yn = THREE.MathUtils.clamp(yNorm, 0, 1);
        const waveMask = THREE.MathUtils.smoothstep(yn, 0.30, 0.90);
        return 1.0 + 0.024 * waveMask * Math.cos(angle * 10.0);
      }
    }],
    ['ribbed', {
      metrics: [1.66, 0.025, 0.03, 0.875, 0.054, 0.072, 0.120, 1.42, 0.42],
      base: [0.08, 0.50, 0.07],
      wall(t) {
        if (t < 0.28) {
          const w1 = (t - 0.08) / 0.20;
          return THREE.MathUtils.lerp(0.57, 0.71, THREE.MathUtils.smoothstep(w1, 0.0, 1.0));
        }
        const w2 = (t - 0.28) / 0.72;
        return THREE.MathUtils.lerp(0.71, 0.77, w2);
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const yn = THREE.MathUtils.clamp(yNorm, 0, 1);
        const ribMask = THREE.MathUtils.smoothstep(yn, 0.24, 0.34)
          * (1.0 - THREE.MathUtils.smoothstep(yn, 0.90, 0.99));
        return 1.0 + 0.026 * ribMask * Math.cos(angle * 16.0);
      }
    }],
    ['goblet', {
      metrics: [1.78, 0.025, 0.03, 1.025, 0.038, 0.048, 0.085, 1.22, 0.26],
      base: [0.09, 0.42, 0.08],
      wall(t) {
        if (t < 0.30) {
          const w1 = (t - 0.09) / 0.21;
          return THREE.MathUtils.lerp(0.50, 0.42, w1) - Math.sin(w1 * Math.PI) * 0.09;
        }
        const w2 = (t - 0.30) / 0.70;
        return 0.42 + 0.52 * Math.pow(Math.max(w2, 1e-4), 0.72) + Math.sin(w2 * Math.PI) * 0.07;
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const roundness = THREE.MathUtils.lerp(0.56, 0.22, THREE.MathUtils.clamp(yNorm, 0, 1));
        return getPolygonFactor(angle + 0.15, 6, roundness);
      }
    }],
    ['bubble', {
      metrics: [1.54, 0.025, 0.03, 0.870, 0.030, 0.038, 0.059, 1.08, 0.14],
      base: [0.10, 0.50, 0.18],
      wall(t) {
        const w = (t - 0.10) / 0.90;
        return THREE.MathUtils.lerp(0.68, 0.74, w)
          + Math.sin(w * Math.PI * 3.0) * 0.145
          + Math.pow(Math.max(0, (w - 0.88) / 0.12), 2.0) * 0.06;
      },
      getPolygonScale: (angle) => 1.0 + 0.010 * Math.cos(angle * 8.0)
    }],
    ['chalice', {
      metrics: [1.16, 0.025, 0.03, 1.200, 0.015, 0.024, 0.028, 0.72, 0.0],
      base: [0.14, 0.36, 0.08],
      wall(t) {
        const w = (t - 0.14) / 0.86;
        return 0.44 + 0.72 * Math.pow(Math.max(w, 1e-4), 0.78);
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const petalMask = THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(yNorm, 0, 1), 0.20, 0.95);
        return 1.0 + 0.055 * petalMask * Math.cos(angle * 8.0);
      }
    }],
    ['square', {
      metrics: [1.58, 0.025, 0.03, 0.930, 0.042, 0.064, 0.101, 1.30, 0.34],
      base: [0.09, 0.62, 0.14],
      wall(t) {
        const w = (t - 0.09) / 0.91;
        return THREE.MathUtils.lerp(0.76, 0.85, Math.pow(Math.max(w, 1e-4), 0.95));
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const roundness = THREE.MathUtils.lerp(0.42, 0.24, THREE.MathUtils.clamp(yNorm, 0, 1));
        return getPolygonFactor(angle + 0.52, 4, roundness);
      }
    }],
    ['bulky', {
      metrics: [1.52, 0.025, 0.04, 1.06, 0.024, 0.024, 0.036, 1.0, 0.0],
      base: [0.09, 0.46, 0.10],
      wall(t) {
        const wall = (t - 0.09) / 0.91;
        return THREE.MathUtils.lerp(0.56, 0.87, Math.pow(wall, 0.94));
      },
      getPolygonScale: (angle, yNorm = 0.5) => {
        const roundness = THREE.MathUtils.lerp(0.68, 0.44, THREE.MathUtils.clamp(yNorm, 0, 1));
        return getPolygonFactor(angle + 0.22, 8, roundness);
      }
    }]
  ]);
  cupType = profiles.has(cupType) ? cupType : 'bulky';
  const { metrics, base, wall, getPolygonScale } = profiles.get(cupType);
  const [height, minY, topInset, outerRadiusTop, wallThickness,
    liquidBaseFrac, liquidFloorY, wallOpticalWeight, baseGlow] = metrics;
  const [baseEnd, floorRadius, filletRadius] = base;
  const getInnerRadius = (y) => {
    const t = THREE.MathUtils.clamp(y / height, 0, 1);
    if (t < baseEnd) {
      const b = t / baseEnd;
      return floorRadius + filletRadius * Math.sin(b * Math.PI * 0.5);
    }
    // 保留各杯壁的原始除数和运算顺序，保证 CPU 轮廓精确一致。
    return wall(t);
  };
  return {
    cupType,
    height,
    minY,
    maxY: height - topInset,
    outerRadiusTop,
    wallThickness,
    liquidBaseFrac,
    liquidFloorY,
    wallOpticalWeight,
    baseGlow,
    getInnerRadius,
    getPolygonScale
  };
}

// 点数据依次为 [radius, y, rimWeight]；杯口、杯领的半径和高度使用偏移量。
const FOOT_SPECS = new Map([
  ['tulip', [[0.48, 0.006, 0.36], [0.49, 0.017, 0.48], [0.376, 0.052, 0.14]]],
  ['coupe', [[0.55, 0.006, 0.34], [0.565, 0.016, 0.46], [0.422, 0.054, 0.14]]],
  ['goblet', [[0.59, 0.006, 0.40], [0.61, 0.022, 0.55], [0.466, 0.062, 0.20]]],
  ['chalice', [[0.56, 0.006, 0.34], [0.575, 0.018, 0.46], [0.388, 0.046, 0.14]]]
]);

const LIP_SPECS = new Map([
  ['bulky', [[0.038, 0.010, 0.85], [0.086, 0.012, 1.0], [0.098, -0.004, 0.88], [0.082, -0.020, 0.6]]],
  ['coupe', [[0.015, 0.010, 0.92], [0.019, 0.001, 0.98], [0.008, -0.009, 0.58]]],
  ['chalice', [[0.017, 0.011, 0.92], [0.021, 0.001, 0.98], [0.009, -0.010, 0.58]]],
  ['tulip', [[0.019, 0.012, 0.94], [0.024, 0.002, 1.0], [0.011, -0.010, 0.60]]],
  ['bubble', [[0.028, 0.014, 0.95], [0.036, 0.002, 1.0], [0.016, -0.013, 0.65]]],
  ['goblet', [[0.034, 0.016, 0.96], [0.044, 0.002, 1.0], [0.020, -0.015, 0.66]]],
  ['ribbed', [[0.038, 0.018, 0.96], [0.048, 0.002, 1.0], [0.022, -0.018, 0.68]]],
  ['jar', [[0.052, 0.022, 0.94], [0.068, -0.006, 1.0], [0.036, -0.034, 0.66]]],
  ['square', [[0.028, 0.015, 0.95], [0.036, 0.002, 1.0], [0.016, -0.014, 0.65]]],
  ['deli', [[0.038, 0.010, 0.85], [0.062, -0.004, 0.95], [0.040, -0.020, 0.55]]]
]);

const COLLAR_SPECS = new Map([
  ['jar', [
    [0.070, -0.026, 0.66], [0.074, 0.026, 0.96], [0.036, 0.056, 1.0],
    [-0.018, 0.052, 0.90], [-0.048, 0.016, 0.60]
  ]],
  ['ribbed', [
    [0.046, -0.014, 0.68], [0.050, 0.020, 0.98], [0.024, 0.040, 1.0],
    [-0.014, 0.036, 0.90], [-0.040, 0.010, 0.58]
  ]],
  ['square', [
    [0.036, -0.012, 0.66], [0.039, 0.017, 0.97], [0.020, 0.034, 1.0],
    [-0.010, 0.030, 0.89], [-0.032, 0.009, 0.56]
  ]],
  ['goblet', [
    [0.036, -0.011, 0.66], [0.039, 0.017, 0.97], [0.020, 0.035, 1.0],
    [-0.008, 0.031, 0.89], [-0.030, 0.009, 0.56]
  ]],
  ['bubble', [
    [0.030, -0.010, 0.65], [0.032, 0.015, 0.96], [0.016, 0.029, 1.0],
    [-0.006, 0.026, 0.88], [-0.024, 0.008, 0.55]
  ]],
  ['tulip', [
    [0.021, -0.008, 0.62], [0.023, 0.011, 0.95], [0.012, 0.022, 1.0],
    [-0.004, 0.019, 0.86], [-0.016, 0.006, 0.52]
  ]],
  ['chalice', [
    [0.018, -0.007, 0.60], [0.020, 0.009, 0.94], [0.010, 0.019, 0.98],
    [-0.003, 0.016, 0.84], [-0.014, 0.005, 0.50]
  ]],
  ['coupe', [
    [0.016, -0.006, 0.58], [0.018, 0.008, 0.92], [0.009, 0.017, 0.96],
    [-0.003, 0.014, 0.82], [-0.012, 0.004, 0.48]
  ]],
  ['deli', [
    [0.072, -0.012, 0.55], [0.076, 0.036, 0.92], [0.036, 0.058, 1.0],
    [-0.018, 0.062, 0.85], [-0.048, 0.028, 0.72], [-0.095, 0.018, 0.5]
  ]],
  ['bulky', [
    [0.102, -0.018, 0.62], [0.106, 0.032, 0.96], [0.070, 0.068, 1.0],
    [0.022, 0.080, 0.94], [0.008, 0.120, 1.0], [-0.048, 0.132, 0.92],
    [-0.086, 0.092, 0.85], [-0.160, 0.082, 0.45]
  ]]
]);

function createProfilePoints(rows, radius = 0, height = 0) {
  return rows.map(([r, y, rimWeight]) => ({ r: radius + r, y: height + y, rimWeight }));
}

function buildRevolvedGeometry({
  radialSegments,
  profilePoints,
  getPolygonScale,
  cupHeight
}) {
  const ringCount = profilePoints.length;
  const cols = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const heightNorms = [];
  const rimWeights = [];
  const indices = [];

  for (let i = 0; i < ringCount; i++) {
    const pt = profilePoints[i];
    const v = i / (ringCount - 1);
    const yNorm = THREE.MathUtils.clamp(pt.y / cupHeight, 0, 1.2);
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const angle = u * Math.PI * 2;
      const polyScale = getPolygonScale(angle, yNorm);
      const r = pt.r * polyScale;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      positions.push(x, pt.y, z);
      uvs.push(u, v);
      heightNorms.push(yNorm);
      rimWeights.push(pt.rimWeight ?? 0.0);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(heightNorms, 1));
  geom.setAttribute('aRimWeight', new THREE.Float32BufferAttribute(rimWeights, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function generateCupBodyProfile(cavity) {
  const points = [];
  const h = cavity.height;
  const steps = 44;

  // Flat slightly recessed bottom disc up to fillet
  points.push({ r: 0.001, y: 0.006, rimWeight: 0.0 });
  points.push({
    r: cavity.getInnerRadius(0.01) * 0.82,
    y: 0.006,
    rimWeight: Math.max(0.1, (cavity.baseGlow ?? 0) * 0.85)
  });

  const foot = FOOT_SPECS.get(cavity.cupType);
  if (foot) points.push(...createProfilePoints(foot));
  const startStep = foot ? 2 : 0;
  for (let i = startStep; i <= steps; i++) {
    const t = i / steps;
    const y = t * h;
    const r = cavity.getInnerRadius(y) + cavity.wallThickness;
    const rimBoost = THREE.MathUtils.smoothstep(t, 0.86, 1.0) * 0.45;
    const baseBoost = cavity.baseGlow
      ? (1.0 - THREE.MathUtils.smoothstep(t, 0.0, cavity.liquidBaseFrac * 1.25)) * cavity.baseGlow
      : 0.0;
    points.push({ r, y, rimWeight: Math.min(0.62, rimBoost + baseBoost) });
  }

  const topR = cavity.getInnerRadius(h) + cavity.wallThickness;
  const lip = LIP_SPECS.get(cavity.cupType) ?? LIP_SPECS.get('deli');
  points.push(...createProfilePoints(lip, topR, h));
  return points;
}

function generateLidCollarProfile(cavity) {
  const h = cavity.height;
  const topR = cavity.getInnerRadius(h) + cavity.wallThickness;
  const collar = COLLAR_SPECS.get(cavity.cupType) ?? COLLAR_SPECS.get('bulky');
  return createProfilePoints(collar, topR, h);
}

const CUP_GEO_CACHE = new Map();

export function createCupRig(cupType = 'bulky') {
  let cached = CUP_GEO_CACHE.get(cupType);
  if (!cached) {
    const cavity = createProfileSpec(cupType);
    const bodyGeometry = buildRevolvedGeometry({
      radialSegments: 96,
      profilePoints: generateCupBodyProfile(cavity),
      getPolygonScale: cavity.getPolygonScale,
      cupHeight: cavity.height
    });
    const lidGeometry = buildRevolvedGeometry({
      radialSegments: 96,
      profilePoints: generateLidCollarProfile(cavity),
      getPolygonScale: cavity.getPolygonScale,
      cupHeight: cavity.height
    });
    cached = { bodyGeometry, lidGeometry, cavity };
    CUP_GEO_CACHE.set(cupType, cached);
  }

  const { bodyGeometry, lidGeometry, cavity } = cached;
  const group = new THREE.Group();
  group.name = `CupRig_${cupType}`;

  const cupBackMesh = new THREE.Mesh(bodyGeometry, new THREE.MeshBasicMaterial());
  cupBackMesh.name = 'CupBack';
  cupBackMesh.layers.set(1);

  const cupFrontMesh = new THREE.Mesh(bodyGeometry, new THREE.MeshBasicMaterial());
  cupFrontMesh.name = 'CupFront';
  cupFrontMesh.layers.set(3);

  const lidRimMesh = new THREE.Mesh(lidGeometry, new THREE.MeshBasicMaterial());
  lidRimMesh.name = 'LidRim';
  lidRimMesh.layers.set(3);

  group.add(cupBackMesh, cupFrontMesh, lidRimMesh);

  return {
    group,
    cupBackMesh,
    cupFrontMesh,
    lidRimMesh,
    cavity,
    dispose() {
      // Geometries are shared in CUP_GEO_CACHE so cup swaps never re-upload GPU buffers
    }
  };
}
