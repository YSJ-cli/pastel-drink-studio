const MINT_TOPPINGS = ['ice', 'mint', 'lemon', 'kiwi', 'popping_candy'];
const FIZZ_TOPPINGS = ['popping_candy', 'ice', 'nata_coco', 'cherry', 'mint'];
const FRUIT_TEA_TOPPINGS = ['jelly', 'nata_coco', 'ice', 'cherry', 'popping_candy'];
const CITRUS_TOPPINGS = ['ice', 'citrus', 'jelly', 'cherry', 'popping_candy'];

// 每种基液各自持有独立的推荐配料数组，兼容预设专用基液。
function liquid({ recommendedToppings, ...config }) {
  return { ...config, recommendedToppings: [...recommendedToppings] };
}

export const LIQUIDS = [
  liquid({
    id: 'strawberry_milk', name: '草莓云朵奶', short: '草莓奶',
    density: 1.26, creaminess: 0.88,
    color: '#f8d2dc', absorb: '#dda4b5', caustic: '#f9cad9', shadowTint: '#8b8ec2', sunTint: '#f5dce6', swatch: '#f6c8d5',
    recommendedToppings: ['pudding', 'taro_paste', 'cherry', 'nata_coco', 'popping_candy']
  }),
  liquid({
    id: 'coffee_latte', name: '焦糖拿铁', short: '拿铁',
    density: 1.20, creaminess: 0.62,
    color: '#c99364', absorb: '#9c6842', caustic: '#edd0a4', shadowTint: '#7a8a9e', sunTint: '#eee0be', swatch: '#c58f61',
    recommendedToppings: ['pudding', 'ice', 'boba', 'nata_coco', 'cream_puff']
  }),
  liquid({
    id: 'matcha_latte', name: '宇治抹茶', short: '抹茶',
    density: 1.14, creaminess: 0.78,
    color: '#9ad482', absorb: '#69a258', caustic: '#d1ebb0', shadowTint: '#55969c', sunTint: '#dce8a8', swatch: '#97d280',
    recommendedToppings: ['pudding', 'taro_paste', 'shiratama', 'boba', 'jelly']
  }),
  liquid({
    id: 'plum_wine', name: '琥珀梅子酒', short: '梅子酒', tag: '微醺 5%', isCocktail: true, fizzRate: 0.30,
    density: 1.08, creaminess: 0.05,
    color: '#f2b35e', absorb: '#d17c34', caustic: '#ffe0a3', shadowTint: '#7e93ab', sunTint: '#f5e1ae', swatch: '#f0af5b',
    recommendedToppings: CITRUS_TOPPINGS
  }),
  liquid({
    id: 'peach_oolong', name: '白桃乌龙', short: '白桃茶',
    density: 1.02, creaminess: 0.06,
    color: '#f590aa', absorb: '#d45178', caustic: '#f9bfd3', shadowTint: '#7d88ba', sunTint: '#f3d8d2', swatch: '#f48fa9',
    recommendedToppings: FRUIT_TEA_TOPPINGS
  }),
  liquid({
    id: 'mojito', name: '青柠莫吉托', short: '莫吉托', tag: '微醺 3%', isCocktail: true, fizzRate: 0.78,
    density: 0.96, creaminess: 0.04,
    color: '#7be68b', absorb: '#45b568', caustic: '#c7f4a8', shadowTint: '#4295b2', sunTint: '#e0e69a', swatch: '#7ae288',
    recommendedToppings: MINT_TOPPINGS
  }),
  liquid({
    id: 'seasalt_soda', name: '海盐苏打', short: '海盐汽', fizzRate: 1.0,
    density: 0.90, creaminess: 0.03,
    color: '#7ae2e8', absorb: '#42b0c2', caustic: '#b4f2f5', shadowTint: '#499dc0', sunTint: '#d6f0ea', swatch: '#7fdde4',
    recommendedToppings: ['popping_candy', 'jelly', 'ice', 'lemon', 'nata_coco']
  }),
  liquid({
    id: 'rose_fizz', name: '紫罗兰微醺酒', short: '微醺汽', tag: '微醺 4%', isCocktail: true, fizzRate: 0.92,
    density: 0.84, creaminess: 0.04,
    color: '#cfa0f2', absorb: '#9363c7', caustic: '#ebd6ff', shadowTint: '#7b82bf', sunTint: '#e7dbf7', swatch: '#cca0f0',
    recommendedToppings: FIZZ_TOPPINGS
  })
];

// Internal legacy bases kept in LIQUID_MAP so Round 1 flagship study card renders identically
const PRESET_ONLY_BASES = [
  liquid({
    id: 'custard', name: '香草布丁层', short: '莫吉托',
    density: 1.38, creaminess: 0.94,
    color: '#f8ea86', absorb: '#d8be64', caustic: '#f5e487', shadowTint: '#6fa0a8', sunTint: '#e8e89e', swatch: '#f6e37d',
    recommendedToppings: MINT_TOPPINGS
  }),
  liquid({
    id: 'kiwi_jelly', name: '青柠果冻层', short: '莫吉托', fizzRate: 0.18,
    density: 1.04, creaminess: 0.06,
    color: '#78de65', absorb: '#46b04d', caustic: '#c8ec98', shadowTint: '#4295b2', sunTint: '#e0e69a', swatch: '#79db69',
    recommendedToppings: MINT_TOPPINGS
  }),
  liquid({
    id: 'indigo_galaxy', name: '星云靛蓝底', short: '微醺汽',
    density: 1.28, creaminess: 0.08,
    color: '#3e42b8', absorb: '#231f78', caustic: '#8ea8ff', shadowTint: '#2a225c', sunTint: '#c9e8ff', swatch: '#3e42b8',
    recommendedToppings: FIZZ_TOPPINGS
  }),
  liquid({
    id: 'electric_orchid', name: '电光兰紫汽', short: '微醺汽', fizzRate: 0.55,
    density: 1.06, creaminess: 0.06,
    color: '#e048b8', absorb: '#a81d82', caustic: '#ff9ee8', shadowTint: '#5b287c', sunTint: '#ffd4f5', swatch: '#e048b8',
    recommendedToppings: FIZZ_TOPPINGS
  }),
  liquid({
    id: 'aurora_cyan', name: '极光青汽水', short: '微醺汽', fizzRate: 1.0,
    density: 0.86, creaminess: 0.03,
    color: '#3cf2e6', absorb: '#12a8b8', caustic: '#94fff6', shadowTint: '#2c5c8a', sunTint: '#d4fffc', swatch: '#3cf2e6',
    recommendedToppings: FIZZ_TOPPINGS
  }),
  liquid({
    id: 'mango_nectar', name: '鲜芒浓浆', short: '白桃茶',
    density: 1.28, creaminess: 0.68,
    color: '#ffbe2e', absorb: '#e07814', caustic: '#ffe680', shadowTint: '#a65446', sunTint: '#fff0b8', swatch: '#ffbe2e',
    recommendedToppings: FRUIT_TEA_TOPPINGS
  }),
  liquid({
    id: 'dragon_ruby', name: '红心火龙果', short: '白桃茶', fizzRate: 0.35,
    density: 1.04, creaminess: 0.10,
    color: '#ff2f7a', absorb: '#b80d4e', caustic: '#ff96bd', shadowTint: '#8c325e', sunTint: '#ffd6e6', swatch: '#ff2f7a',
    recommendedToppings: FRUIT_TEA_TOPPINGS
  }),
  liquid({
    id: 'coconut_cloud', name: '厚椰雪顶奶盖', short: '白桃茶',
    density: 0.85, creaminess: 0.90,
    color: '#fff8f0', absorb: '#ebd7be', caustic: '#fffdf7', shadowTint: '#9c6e7c', sunTint: '#fff8eb', swatch: '#fff8f0',
    recommendedToppings: FRUIT_TEA_TOPPINGS
  }),
  liquid({
    id: 'blood_vermilion', name: '烈焰血橙汁', short: '梅子酒',
    density: 1.24, creaminess: 0.08,
    color: '#ff482c', absorb: '#bf1c14', caustic: '#ff9b6b', shadowTint: '#9e3b3b', sunTint: '#ffe3b3', swatch: '#ff482c',
    recommendedToppings: CITRUS_TOPPINGS
  }),
  liquid({
    id: 'tangerine_pop', name: '阳光蜜橘汽', short: '梅子酒', fizzRate: 0.55,
    density: 1.02, creaminess: 0.06,
    color: '#ff9c24', absorb: '#db5b12', caustic: '#ffd573', shadowTint: '#a35d42', sunTint: '#fff1b5', swatch: '#ff9c24',
    recommendedToppings: CITRUS_TOPPINGS
  }),
  liquid({
    id: 'yuzu_volt', name: '电光柚子汽', short: '梅子酒', fizzRate: 0.92,
    density: 0.84, creaminess: 0.04,
    color: '#ffe93b', absorb: '#d9a80e', caustic: '#fff89c', shadowTint: '#9c783c', sunTint: '#fffbd1', swatch: '#ffe93b',
    recommendedToppings: CITRUS_TOPPINGS
  })
];

export const LIQUID_MAP = Object.fromEntries(
  [...LIQUIDS, ...PRESET_ONLY_BASES].map((l) => [l.id, l])
);

export const TOPPINGS = [
  {
    id: 'pudding', name: '布丁', buoyancyMode: 'sink', density: 1.10, buoyancy: 0.0, sinkAccel: 6.4,
    squishiness: 1.0, restitution: 0.36, radius: 0.175, scale: [1.0, 1.0, 1.0], spawnCount: 1
  },
  {
    id: 'jelly', name: '果冻', buoyancyMode: 'suspend', density: 1.02, buoyancy: 0.36, suspendFrac: 0.36,
    squishiness: 0.95, restitution: 0.38, radius: 0.14, scale: [0.96, 0.96, 0.96], spawnCount: 2
  },
  {
    id: 'taro_paste', name: '芋泥', buoyancyMode: 'sink', density: 1.18, buoyancy: 0.0, sinkAccel: 8.2,
    squishiness: 0.62, restitution: 0.18, radius: 0.165, scale: [1.04, 0.92, 1.04], spawnCount: 1
  },
  {
    id: 'nata_coco', name: '椰果', buoyancyMode: 'sink', density: 1.06, buoyancy: 0.0, sinkAccel: 4.8,
    squishiness: 0.60, restitution: 0.28, radius: 0.115, scale: [0.95, 0.95, 0.95], spawnCount: 3
  },
  {
    id: 'popping_candy', name: '跳跳糖', buoyancyMode: 'fizz', density: 1.30, buoyancy: 0.88, sinkAccel: 3.4,
    squishiness: 0.28, restitution: 0.30, radius: 0.055, scale: [1.0, 1.0, 1.0], spawnCount: 6, isPopping: true
  },
  {
    id: 'ice', name: '冰块', buoyancyMode: 'float', density: 0.917, buoyancy: 0.94, waterlineOffset: -0.048,
    squishiness: 0.14, restitution: 0.18, radius: 0.16, scale: [0.96, 0.96, 0.96], spawnCount: 1
  },
  {
    id: 'mint', name: '薄荷叶', buoyancyMode: 'float', density: 0.72, buoyancy: 0.99, waterlineOffset: 0.012,
    squishiness: 0.42, restitution: 0.14, radius: 0.15, scale: [1.0, 1.0, 1.0], spawnCount: 1
  },
  {
    id: 'lemon', name: '柠檬片', buoyancyMode: 'float', density: 0.94, buoyancy: 0.88, waterlineOffset: -0.065,
    squishiness: 0.36, restitution: 0.20, radius: 0.18, scale: [0.94, 0.94, 0.94], spawnCount: 1
  },
  {
    id: 'kiwi', name: '奇异果', buoyancyMode: 'suspend', density: 1.01, buoyancy: 0.54, suspendFrac: 0.54,
    squishiness: 0.48, restitution: 0.22, radius: 0.18, scale: [0.92, 0.92, 0.92], spawnCount: 1
  },
  {
    id: 'citrus', name: '甜橙瓣', buoyancyMode: 'suspend', density: 1.00, buoyancy: 0.64, suspendFrac: 0.64,
    squishiness: 0.52, restitution: 0.24, radius: 0.18, scale: [0.94, 0.92, 0.94], spawnCount: 1
  },
  {
    id: 'cherry', name: '樱桃', buoyancyMode: 'sink', density: 1.07, buoyancy: 0.0, sinkAccel: 5.6,
    squishiness: 0.44, restitution: 0.26, radius: 0.14, scale: [0.98, 0.98, 0.98], spawnCount: 1
  },
  {
    id: 'cream_puff', name: '芋圆', buoyancyMode: 'sink', density: 1.13, buoyancy: 0.0, sinkAccel: 7.2,
    squishiness: 0.84, restitution: 0.34, radius: 0.12, scale: [1.0, 0.88, 1.0], spawnCount: 2
  },
  {
    id: 'shiratama', name: '白玉', buoyancyMode: 'sink', density: 1.14, buoyancy: 0.0, sinkAccel: 7.4,
    squishiness: 0.88, restitution: 0.35, radius: 0.135, scale: [1.02, 0.88, 1.02], spawnCount: 1
  },
  {
    id: 'boba', name: '珍珠', buoyancyMode: 'sink', density: 1.15, buoyancy: 0.0, sinkAccel: 7.8,
    squishiness: 0.80, restitution: 0.34, radius: 0.078, scale: [1.0, 1.0, 1.0], spawnCount: 3
  }
];

export const TOPPING_MAP = Object.fromEntries(TOPPINGS.map((t) => [t.id, t]));
