import * as THREE from 'three';

export function pastelColor(hex) {
  return new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
}

export const DEFAULT_POSTFX = {
  styleStrength: 1.0,
  strokeLength: 16.0,
  colorSigma: 0.16,
  impastoStrength: 0.0,
  paperStrength: 0.0,
  speckleStrength: 1.05,
  frostStrength: 0.82,
  kuwaharaStrength: 0.58,
  motionBlurStrength: 0.85,
  deckleRoughness: 1.0,
  rawSplit: 0.0
};

// 共享材质默认值，每次生成独立对象。
function pudding(config) {
  return { fillBottom: 0.025, ...config };
}

function jelly({ fillBottom, fillTop = 0.66, ...config }) {
  return { fillBottom, fillTop, ...config };
}

function glass({ tint, rimHighlight = '#ffffff', iorOffset = 0.025, blurMip = 0.42 }) {
  return { tint, rimHighlight, iorOffset, blurMip };
}

export const PRESETS = {
  kiwi: {
    id: 'kiwi',
    label: '奇异果薄荷冻',
    cupType: 'bulky',
    primaryBaseId: 'mojito',
    initialLayers: [
      { liquidId: 'custard', amount: 0.27 },
      { liquidId: 'kiwi_jelly', amount: 0.34 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.62, 0.88, 0.42],
    table: { baseColor: '#4cc4b7', deepColor: '#3bb4a9', sunColor: '#e0e69a', topMistColor: '#cbd7c2', shadowColor: '#4295b2', causticColor: '#c9e89b' },
    pudding: pudding({ fillTop: 0.29, colorBottom: '#eed878', colorTop: '#faf094', shadowTint: '#d8be64' }),
    jelly: jelly({ fillBottom: 0.27, tintColor: '#7ae067', absorbColor: '#4ab652', opacity: 0.48, meniscusHeight: 0.05, iorOffset: 0.028, blurMip: 0.48 }),
    glass: glass({ tint: '#e9f9f7', iorOffset: 0.024, blurMip: 0.40 }),
    fruits: [
      { type: 'citrus', position: [-0.41, 0.56, 0.14], rotation: [0.22, -0.58, 1.32], scale: [0.98, 0.94, 0.96], lagOffset: 0.15 },
      { type: 'kiwi', position: [0.06, 0.54, 0.16], rotation: [-0.52, 0.25, -0.25], scale: [0.94, 0.94, 0.94], lagOffset: 0.0 },
      { type: 'kiwi', position: [0.18, 0.68, -0.10], rotation: [-0.88, -0.45, 0.36], scale: [0.76, 0.76, 0.76], lagOffset: 0.35 },
      { type: 'pineapple', position: [0.12, 0.71, 0.06], rotation: [0.35, 0.48, -0.24], scale: [0.80, 0.80, 0.80], lagOffset: 0.55 },
      { type: 'pineapple', position: [-0.15, 0.58, -0.05], rotation: [-0.28, -0.35, 0.42], scale: [0.74, 0.74, 0.74], lagOffset: 0.8 }
    ],
    sparkleColor: '#fafdf5'
  },

  cherry: {
    id: 'cherry',
    label: '樱桃云朵奶冻',
    cupType: 'deli',
    primaryBaseId: 'strawberry_milk',
    initialLayers: [
      { liquidId: 'strawberry_milk', amount: 0.26 },
      { liquidId: 'peach_oolong', amount: 0.36 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.58, 0.9, 0.44],
    table: { baseColor: '#a6d0f0', deepColor: '#8ebde8', sunColor: '#e3ecfc', topMistColor: '#cfe1f7', shadowColor: '#8d96ce', causticColor: '#f8cadb' },
    pudding: pudding({ fillTop: 0.28, colorBottom: '#f5cfd6', colorTop: '#fce4e8', shadowTint: '#dfb2bd' }),
    jelly: jelly({ fillBottom: 0.26, tintColor: '#f48aa8', absorbColor: '#cf5279', opacity: 0.58, meniscusHeight: 0.045, iorOffset: 0.026, blurMip: 0.48 }),
    glass: glass({ tint: '#eef5fc' }),
    fruits: [
      { type: 'cherry', position: [-0.26, 0.46, 0.16], rotation: [0.18, 0.25, -0.15], scale: [1.05, 1.05, 1.05], lagOffset: 0.1 },
      { type: 'cherry', position: [0.19, 0.49, -0.09], rotation: [-0.25, -0.4, 0.1], scale: [0.96, 0.96, 0.96], lagOffset: 0.4 },
      { type: 'shiratama', position: [-0.02, 0.42, 0.22], rotation: [0.1, 0.5, 0.1], scale: [1.04, 0.92, 1.04], lagOffset: 0.22 },
      { type: 'shiratama', position: [-0.14, 0.52, -0.16], rotation: [-0.15, -0.2, 0.2], scale: [0.95, 0.84, 0.95], lagOffset: 0.62 },
      { type: 'citrus', position: [0.34, 0.50, 0.08], rotation: [0.18, 0.9, -1.1], scale: [0.85, 0.85, 0.85], lagOffset: 0.78 }
    ],
    sparkleColor: '#fff9fb'
  },

  sunset: {
    id: 'sunset',
    label: '暮色微醺芭菲',
    cupType: 'tulip',
    primaryBaseId: 'rose_fizz',
    initialLayers: [
      { liquidId: 'plum_wine', amount: 0.26 },
      { liquidId: 'rose_fizz', amount: 0.35 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.60, 0.89, 0.43],
    table: { baseColor: '#ebb19b', deepColor: '#d9939e', sunColor: '#fae5b8', topMistColor: '#f1d4cf', shadowColor: '#8d78b5', causticColor: '#ffd99e' },
    pudding: pudding({ fillTop: 0.28, colorBottom: '#f2b87a', colorTop: '#f9d69b', shadowTint: '#d6976c' }),
    jelly: jelly({ fillBottom: 0.26, tintColor: '#cfa0f2', absorbColor: '#9869ca', opacity: 0.52, meniscusHeight: 0.048, iorOffset: 0.027, blurMip: 0.48 }),
    glass: glass({ tint: '#f8eef6', rimHighlight: '#fffbf7' }),
    fruits: [
      { type: 'ice', position: [-0.18, 1.04, 0.14], rotation: [0.22, -0.35, 0.18], scale: [0.92, 0.92, 0.92], lagOffset: 0.08 },
      { type: 'lemon', position: [0.15, 1.01, -0.06], rotation: [-0.62, 0.42, -0.35], scale: [0.90, 0.90, 0.90], lagOffset: 0.24 },
      { type: 'citrus', position: [0.22, 0.72, 0.10], rotation: [0.28, -0.68, 1.15], scale: [0.84, 0.84, 0.84], lagOffset: 0.44 },
      { type: 'jelly', position: [-0.20, 0.52, -0.08], rotation: [0.35, 0.4, -0.2], scale: [0.92, 0.92, 0.92], lagOffset: 0.60 },
      { type: 'jelly', position: [0.04, 0.58, 0.18], rotation: [-0.25, -0.5, 0.3], scale: [0.88, 0.88, 0.88], lagOffset: 0.76 },
      { type: 'cherry', position: [-0.08, 0.22, 0.06], rotation: [0.12, 0.35, -0.18], scale: [0.96, 0.96, 0.96], lagOffset: 0.90 }
    ],
    sparkleColor: '#fff9ed'
  },

  matcha: {
    id: 'matcha',
    label: '宇治抹茶布丁罐',
    cupType: 'jar',
    primaryBaseId: 'matcha_latte',
    initialLayers: [
      { liquidId: 'coffee_latte', amount: 0.25 },
      { liquidId: 'matcha_latte', amount: 0.37 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.62, 0.88, 0.42],
    table: { baseColor: '#b9cc9e', deepColor: '#98b489', sunColor: '#f6efd0', topMistColor: '#e4e5cf', shadowColor: '#6f8b7d', causticColor: '#e9ebb2' },
    pudding: pudding({ fillTop: 0.28, colorBottom: '#c99364', colorTop: '#deb084', shadowTint: '#a6744e' }),
    jelly: jelly({ fillBottom: 0.26, tintColor: '#9ad482', absorbColor: '#69a258', opacity: 0.62, meniscusHeight: 0.045, iorOffset: 0.024, blurMip: 0.52 }),
    glass: glass({ tint: '#f3f6ec', rimHighlight: '#fffef8', iorOffset: 0.024, blurMip: 0.44 }),
    fruits: [
      { type: 'pudding', position: [-0.14, 0.25, 0.14], rotation: [0.1, -0.35, 0.08], scale: [0.96, 0.96, 0.96], lagOffset: 0.08 },
      { type: 'boba', position: [0.18, 0.18, 0.16], rotation: [0.2, 0.5, -0.1], scale: [1.0, 1.0, 1.0], lagOffset: 0.24 },
      { type: 'boba', position: [0.06, 0.19, -0.18], rotation: [-0.1, 0.3, 0.2], scale: [1.0, 1.0, 1.0], lagOffset: 0.38 },
      { type: 'taro_paste', position: [0.22, 0.25, -0.04], rotation: [0.15, 0.4, -0.12], scale: [0.92, 0.84, 0.92], lagOffset: 0.54 },
      { type: 'shiratama', position: [-0.16, 0.34, -0.14], rotation: [-0.18, 0.6, 0.14], scale: [0.96, 0.84, 0.96], lagOffset: 0.72 },
      { type: 'mint', position: [0.02, 0.93, 0.05], rotation: [0.06, -0.45, -0.1], scale: [1.0, 1.0, 1.0], lagOffset: 0.90 }
    ],
    sparkleColor: '#fffdf4'
  },

  lagoon: {
    id: 'lagoon',
    label: '海盐冰蓝苏打',
    cupType: 'square',
    primaryBaseId: 'seasalt_soda',
    initialLayers: [
      { liquidId: 'mojito', amount: 0.20 },
      { liquidId: 'seasalt_soda', amount: 0.42 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.58, 0.91, 0.40],
    table: { baseColor: '#78cbe6', deepColor: '#58aedb', sunColor: '#e0f8f7', topMistColor: '#ccebf7', shadowColor: '#5a82c2', causticColor: '#c4f6ff' },
    pudding: pudding({ fillTop: 0.23, colorBottom: '#7be68b', colorTop: '#9bf0a6', shadowTint: '#4bb872' }),
    jelly: jelly({ fillBottom: 0.21, tintColor: '#7ae2e8', absorbColor: '#42b0c2', opacity: 0.46, meniscusHeight: 0.05, iorOffset: 0.028, blurMip: 0.46 }),
    glass: glass({ tint: '#eef9fd', iorOffset: 0.026, blurMip: 0.40 }),
    fruits: [
      { type: 'ice', position: [-0.16, 0.96, 0.12], rotation: [0.22, -0.4, 0.18], scale: [0.95, 0.95, 0.95], lagOffset: 0.05 },
      { type: 'ice', position: [0.20, 0.95, -0.10], rotation: [-0.18, 0.35, -0.22], scale: [0.92, 0.92, 0.92], lagOffset: 0.22 },
      { type: 'lemon', position: [-0.02, 0.92, -0.18], rotation: [-0.68, 0.28, 0.32], scale: [0.92, 0.92, 0.92], lagOffset: 0.40 },
      { type: 'nata_coco', position: [0.16, 0.24, 0.16], rotation: [0.25, 0.45, -0.15], scale: [0.96, 0.96, 0.96], lagOffset: 0.58 },
      { type: 'nata_coco', position: [-0.20, 0.22, -0.08], rotation: [-0.22, -0.35, 0.2], scale: [0.94, 0.94, 0.94], lagOffset: 0.72 },
      { type: 'popping_candy', position: [0.04, 0.99, 0.08], rotation: [0.4, 0.8, 0.2], scale: [1.0, 1.0, 1.0], lagOffset: 0.84 },
      { type: 'popping_candy', position: [-0.10, 0.98, -0.02], rotation: [-0.3, 1.2, 0.5], scale: [1.0, 1.0, 1.0], lagOffset: 0.92 },
      { type: 'popping_candy', position: [0.14, 1.00, 0.04], rotation: [0.2, -0.6, 0.9], scale: [1.0, 1.0, 1.0], lagOffset: 0.98 }
    ],
    sparkleColor: '#f7fdff'
  },

  amber: {
    id: 'amber',
    label: '琥珀柑橘气泡杯',
    cupType: 'coupe',
    primaryBaseId: 'plum_wine',
    initialLayers: [
      { liquidId: 'plum_wine', amount: 0.34 },
      { liquidId: 'peach_oolong', amount: 0.27 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.60, 0.90, 0.42],
    table: { baseColor: '#f2c78a', deepColor: '#e2a868', sunColor: '#fff3c9', topMistColor: '#f7e5c6', shadowColor: '#b38162', causticColor: '#ffe79e' },
    pudding: pudding({ fillTop: 0.35, colorBottom: '#eba850', colorTop: '#f5c678', shadowTint: '#c98038' }),
    jelly: jelly({ fillBottom: 0.33, tintColor: '#f5989d', absorbColor: '#d45a6e', opacity: 0.48, meniscusHeight: 0.048, iorOffset: 0.026, blurMip: 0.46 }),
    glass: glass({ tint: '#fcf4e8', rimHighlight: '#fffef8' }),
    fruits: [
      { type: 'citrus', position: [-0.36, 0.62, 0.18], rotation: [0.24, -0.52, 1.24], scale: [0.94, 0.92, 0.94], lagOffset: 0.08 },
      { type: 'citrus', position: [0.34, 0.58, -0.14], rotation: [-0.20, 0.75, -1.16], scale: [0.90, 0.90, 0.90], lagOffset: 0.24 },
      { type: 'ice', position: [-0.14, 0.82, -0.14], rotation: [0.18, -0.42, 0.16], scale: [0.94, 0.94, 0.94], lagOffset: 0.40 },
      { type: 'ice', position: [0.20, 0.81, 0.16], rotation: [-0.22, 0.34, -0.18], scale: [0.92, 0.92, 0.92], lagOffset: 0.56 },
      { type: 'lemon', position: [0.02, 0.79, 0.28], rotation: [-0.64, 0.26, 0.30], scale: [0.92, 0.92, 0.92], lagOffset: 0.72 },
      { type: 'mint', position: [-0.04, 0.88, -0.02], rotation: [0.08, -0.40, -0.12], scale: [1.0, 1.0, 1.0], lagOffset: 0.88 }
    ],
    sparkleColor: '#fffaf0'
  },

  tiramisu: {
    id: 'tiramisu',
    label: '焦糖厚乳布丁杯',
    cupType: 'ribbed',
    primaryBaseId: 'coffee_latte',
    initialLayers: [
      { liquidId: 'custard', amount: 0.23 },
      { liquidId: 'coffee_latte', amount: 0.39 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.60, 0.88, 0.44],
    table: { baseColor: '#d8bea4', deepColor: '#be9e82', sunColor: '#f7ebd8', topMistColor: '#ede2d4', shadowColor: '#8d756b', causticColor: '#f7dbb2' },
    pudding: pudding({ fillTop: 0.26, colorBottom: '#f2df8a', colorTop: '#faeeab', shadowTint: '#d4bd6a' }),
    jelly: jelly({ fillBottom: 0.24, tintColor: '#c99364', absorbColor: '#9c6842', opacity: 0.68, meniscusHeight: 0.046, iorOffset: 0.024, blurMip: 0.50 }),
    glass: glass({ tint: '#f7f1ea', rimHighlight: '#fffdf8', blurMip: 0.44 }),
    fruits: [
      { type: 'pudding', position: [-0.12, 0.26, 0.12], rotation: [0.10, -0.32, 0.08], scale: [0.96, 0.96, 0.96], lagOffset: 0.08 },
      { type: 'boba', position: [0.16, 0.19, 0.14], rotation: [0.22, 0.48, -0.10], scale: [1.0, 1.0, 1.0], lagOffset: 0.22 },
      { type: 'boba', position: [-0.18, 0.20, -0.14], rotation: [-0.14, 0.34, 0.18], scale: [1.0, 1.0, 1.0], lagOffset: 0.36 },
      { type: 'boba', position: [0.06, 0.21, -0.18], rotation: [0.12, -0.45, 0.22], scale: [1.0, 1.0, 1.0], lagOffset: 0.50 },
      { type: 'cream_puff', position: [0.14, 0.34, -0.08], rotation: [0.16, 0.38, -0.14], scale: [0.96, 0.88, 0.96], lagOffset: 0.64 },
      { type: 'ice', position: [-0.10, 1.01, 0.10], rotation: [0.20, -0.36, 0.16], scale: [0.92, 0.92, 0.92], lagOffset: 0.78 },
      { type: 'ice', position: [0.16, 0.99, -0.08], rotation: [-0.18, 0.42, -0.18], scale: [0.90, 0.90, 0.90], lagOffset: 0.92 }
    ],
    sparkleColor: '#fffbf2'
  },

  nebula: {
    id: 'nebula',
    label: '极光星云电紫汽',
    cupType: 'goblet',
    primaryBaseId: 'rose_fizz',
    initialLayers: [
      { liquidId: 'indigo_galaxy', amount: 0.21 },
      { liquidId: 'electric_orchid', amount: 0.21 },
      { liquidId: 'aurora_cyan', amount: 0.20 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.58, 0.90, 0.42],
    table: { baseColor: '#5664b8', deepColor: '#3a3d8c', sunColor: '#c9e8ff', topMistColor: '#b9c6f0', shadowColor: '#2a225c', causticColor: '#76fff5' },
    pudding: pudding({ fillTop: 0.24, colorBottom: '#3e42b8', colorTop: '#6c5ce7', shadowTint: '#231f78' }),
    jelly: jelly({ fillBottom: 0.22, tintColor: '#3cf2e6', absorbColor: '#12a8b8', opacity: 0.50, meniscusHeight: 0.05, iorOffset: 0.028, blurMip: 0.46 }),
    glass: glass({ tint: '#e4f0ff', iorOffset: 0.028, blurMip: 0.40 }),
    fruits: [
      { type: 'boba', position: [-0.12, 0.17, 0.10], rotation: [0.18, 0.42, -0.10], scale: [1.0, 1.0, 1.0], lagOffset: 0.06 },
      { type: 'boba', position: [0.14, 0.18, -0.08], rotation: [-0.14, 0.32, 0.20], scale: [1.0, 1.0, 1.0], lagOffset: 0.20 },
      { type: 'jelly', position: [-0.18, 0.78, 0.12], rotation: [0.30, 0.40, -0.22], scale: [0.92, 0.92, 0.92], lagOffset: 0.34 },
      { type: 'jelly', position: [0.22, 0.84, -0.14], rotation: [-0.24, -0.48, 0.28], scale: [0.88, 0.88, 0.88], lagOffset: 0.48 },
      { type: 'ice', position: [-0.22, 1.08, 0.14], rotation: [0.22, -0.36, 0.16], scale: [0.94, 0.94, 0.94], lagOffset: 0.62 },
      { type: 'ice', position: [0.24, 1.07, -0.10], rotation: [-0.18, 0.38, -0.20], scale: [0.92, 0.92, 0.92], lagOffset: 0.76 },
      { type: 'popping_candy', position: [0.02, 1.11, 0.04], rotation: [0.4, 0.8, 0.2], scale: [1.0, 1.0, 1.0], lagOffset: 0.86 },
      { type: 'popping_candy', position: [-0.10, 1.10, -0.06], rotation: [-0.3, 1.1, 0.5], scale: [1.0, 1.0, 1.0], lagOffset: 0.93 },
      { type: 'popping_candy', position: [0.12, 1.12, 0.06], rotation: [0.2, -0.7, 0.8], scale: [1.0, 1.0, 1.0], lagOffset: 0.98 }
    ],
    sparkleColor: '#e6ffff'
  },

  dragonfruit: {
    id: 'dragonfruit',
    label: '火龙果爆珠红丝绒',
    cupType: 'bubble',
    primaryBaseId: 'peach_oolong',
    initialLayers: [
      { liquidId: 'mango_nectar', amount: 0.21 },
      { liquidId: 'dragon_ruby', amount: 0.25 },
      { liquidId: 'coconut_cloud', amount: 0.15 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.60, 0.89, 0.43],
    table: { baseColor: '#f57c98', deepColor: '#d94c76', sunColor: '#ffe8a8', topMistColor: '#fad2dc', shadowColor: '#8c325e', causticColor: '#ffd46e' },
    pudding: pudding({ fillTop: 0.24, colorBottom: '#ffbe2e', colorTop: '#ffd659', shadowTint: '#e07814' }),
    jelly: jelly({ fillBottom: 0.22, fillTop: 0.65, tintColor: '#ff2f7a', absorbColor: '#b80d4e', opacity: 0.56, meniscusHeight: 0.048, iorOffset: 0.026, blurMip: 0.48 }),
    glass: glass({ tint: '#fff0f4', rimHighlight: '#fffefa' }),
    fruits: [
      { type: 'cherry', position: [-0.22, 0.24, 0.16], rotation: [0.14, 0.30, -0.15], scale: [1.0, 1.0, 1.0], lagOffset: 0.08 },
      { type: 'shiratama', position: [0.20, 0.23, -0.14], rotation: [-0.16, 0.42, 0.14], scale: [0.98, 0.86, 0.98], lagOffset: 0.22 },
      { type: 'nata_coco', position: [-0.14, 0.27, -0.18], rotation: [0.22, -0.35, 0.18], scale: [0.95, 0.95, 0.95], lagOffset: 0.36 },
      { type: 'kiwi', position: [0.18, 0.66, 0.14], rotation: [-0.46, 0.28, -0.24], scale: [0.92, 0.92, 0.92], lagOffset: 0.52 },
      { type: 'ice', position: [-0.18, 0.92, 0.12], rotation: [0.20, -0.38, 0.16], scale: [0.92, 0.92, 0.92], lagOffset: 0.68 },
      { type: 'mint', position: [0.06, 0.98, -0.04], rotation: [0.08, -0.44, -0.10], scale: [1.0, 1.0, 1.0], lagOffset: 0.82 },
      { type: 'popping_candy', position: [-0.04, 0.95, 0.08], rotation: [0.3, 0.9, 0.2], scale: [1.0, 1.0, 1.0], lagOffset: 0.91 },
      { type: 'popping_candy', position: [0.16, 0.95, -0.10], rotation: [-0.2, 0.6, 0.7], scale: [1.0, 1.0, 1.0], lagOffset: 0.97 }
    ],
    sparkleColor: '#fff6fa'
  },

  blood_orange: {
    id: 'blood_orange',
    label: '烈焰血橙鲜果碗',
    cupType: 'chalice',
    primaryBaseId: 'plum_wine',
    initialLayers: [
      { liquidId: 'blood_vermilion', amount: 0.21 },
      { liquidId: 'tangerine_pop', amount: 0.21 },
      { liquidId: 'yuzu_volt', amount: 0.18 }
    ],
    paperColor: '#f8f6f0',
    lightDir: [-0.60, 0.90, 0.42],
    table: { baseColor: '#ff8a5b', deepColor: '#e65a3e', sunColor: '#fff099', topMistColor: '#ffe0c2', shadowColor: '#9c363e', causticColor: '#ffee6e' },
    pudding: pudding({ fillTop: 0.24, colorBottom: '#ff482c', colorTop: '#ff7040', shadowTint: '#bf1c14' }),
    jelly: jelly({ fillBottom: 0.22, fillTop: 0.65, tintColor: '#ffe93b', absorbColor: '#db5b12', opacity: 0.46, meniscusHeight: 0.046, iorOffset: 0.027, blurMip: 0.46 }),
    glass: glass({ tint: '#fff6e8', rimHighlight: '#fffef5', iorOffset: 0.026, blurMip: 0.40 }),
    fruits: [
      { type: 'citrus', position: [-0.38, 0.52, 0.19], rotation: [0.24, -0.54, 1.22], scale: [0.96, 0.94, 0.96], lagOffset: 0.08 },
      { type: 'citrus', position: [0.36, 0.50, -0.16], rotation: [-0.22, 0.72, -1.14], scale: [0.92, 0.92, 0.92], lagOffset: 0.22 },
      { type: 'lemon', position: [0.02, 0.66, 0.30], rotation: [-0.62, 0.24, 0.28], scale: [0.94, 0.94, 0.94], lagOffset: 0.38 },
      { type: 'ice', position: [-0.22, 0.68, -0.15], rotation: [0.20, -0.40, 0.16], scale: [0.92, 0.92, 0.92], lagOffset: 0.54 },
      { type: 'ice', position: [0.24, 0.68, 0.16], rotation: [-0.18, 0.36, -0.18], scale: [0.90, 0.90, 0.90], lagOffset: 0.68 },
      { type: 'cherry', position: [-0.08, 0.20, 0.08], rotation: [0.12, 0.32, -0.16], scale: [0.96, 0.96, 0.96], lagOffset: 0.82 },
      { type: 'mint', position: [0.04, 0.74, -0.04], rotation: [0.08, -0.42, -0.12], scale: [1.0, 1.0, 1.0], lagOffset: 0.94 }
    ],
    sparkleColor: '#fffde6'
  }
};

export const PRESET_ORDER = [
  'cherry',
  'kiwi',
  'sunset',
  'matcha',
  'lagoon',
  'amber',
  'tiramisu',
  'nebula',
  'dragonfruit',
  'blood_orange'
];
