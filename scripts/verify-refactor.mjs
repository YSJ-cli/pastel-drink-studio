import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

// 从原始提交加载对照模块，验证精简没有改变数据、状态与绘制指令。
const root = fileURLToPath(new URL('../', import.meta.url));
const git = process.env.GIT_EXECUTABLE || 'git';
const baselineRoot = process.env.REFACTOR_BASELINE || root;
const revision = '87f6c8b';
const threeURL = pathToFileURL(path.join(root, 'node_modules/three/build/three.module.js')).href;
const originals = new Map();
async function baseline(file) {
  if (originals.has(file)) return originals.get(file);
  let code = execFileSync(git, ['-C', baselineRoot, 'show', `${revision}:${file}`], { encoding: 'utf8' });
  for (const [, spec] of [...code.matchAll(/from ['"]([^'"]+)['"]/g)]) {
    const url = spec === 'three' ? threeURL : spec.startsWith('.')
      ? await baseline(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec))) : spec;
    code = code.replaceAll(`'${spec}'`, `'${url}'`).replaceAll(`"${spec}"`, `'${url}'`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  originals.set(file, url);
  return url;
}
const current = file => import(pathToFileURL(path.join(root, file)));
const old = async file => import(await baseline(file));

for (const file of ['src/config/ingredients.js', 'src/config/presets.js']) {
  const [a, b] = await Promise.all([old(file), current(file)]);
  assert.deepEqual(Object.keys(b), Object.keys(a));
  for (const key of Object.keys(a)) {
    if (typeof a[key] !== 'function') assert.deepEqual(b[key], a[key], `${file} ${key}`);
  }
  console.log(`PASS ${file}: 所有导出数据完全一致`);
}
const [{ DrinkState: OldState }, { DrinkState: State }, { PRESETS }, { LIQUIDS, TOPPINGS }] = await Promise.all([
  old('src/state/DrinkState.js'), current('src/state/DrinkState.js'),
  current('src/config/presets.js'), current('src/config/ingredients.js')
]);
for (const preset of Object.values(PRESETS)) {
  const states = [new OldState(), new State()];
  const compare = () => {
    const outputs = states.map(s => ({
      snapshot: s.cloneSnapshot(), optics: s.getOpticalSummary(),
      layers: s.getShaderLayers(0.01), fizz: s.getFizzProfile()
    }));
    assert.deepEqual(outputs[1], outputs[0], preset.id);
  };
  const call = (name, ...args) => {
    const values = states.map(s => s[name](...args));
    assert.deepEqual(values[1], values[0], name);
    compare();
  };
  call('loadFromPreset', preset);
  for (const [index, liquid] of LIQUIDS.entries()) {
    call('empty'); call('startPour', liquid.id);
    for (let i = 0; i < 12; i++) call('update', 1 / 60);
    call('stopPour'); call('triggerQuickSplash', LIQUIDS[(index + 1) % LIQUIDS.length].id);
    for (let i = 0; i < 16; i++) call('update', 1 / 30);
    call('addShakeImpulse', 0.4); call('addStirImpulse', -5, 0.03); call('addMotionMixing', 3, 0.03);
    for (let i = 0; i < 12; i++) call('update', 0.04);
    const snapshot = states[0].cloneSnapshot();
    call('empty'); call('restoreSnapshot', snapshot);
  }
}
console.log('PASS DrinkState: 10 预设 × 8 基液 × 逐帧倒入/混合/清空/快照');

// 检查实际 Canvas 坐标、样式和随机顺序；不替代 GPU 视觉回归。
function recordingCanvas() {
  const calls = [], stack = [], state = {};
  const canvas = { width: 0, height: 0 };
  const context = new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'getImageData') return (x, y, w, h) => {
        calls.push([key, x, y, w, h]);
        return { data: new Uint8ClampedArray(w * h * 4) };
      };
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return (...args) => {
        calls.push([key, ...args]);
        return { addColorStop: (...values) => calls.push(['addColorStop', ...values]) };
      };
      if (key === 'save') return () => stack.push({ ...target });
      if (key === 'restore') return () => {
        const saved = stack.pop();
        for (const name of Object.keys(target)) delete target[name];
        Object.assign(target, saved);
      };
      return (...args) => { if (key !== 'putImageData') calls.push([key, ...args, { ...target }]); };
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  canvas.getContext = () => context;
  return { canvas, calls };
}
const [beforeIcons, afterIcons] = await Promise.all([
  old('src/ui/PaintedIcons.js'), current('src/ui/PaintedIcons.js')
]);
const cases = [
  ...['bulky', 'deli', 'tulip', 'jar', 'square', 'coupe', 'ribbed', 'goblet', 'bubble', 'chalice']
    .map(id => ['renderToolIconCanvas', `cup_${id}`]),
  ...['stir', 'shake', 'clear', 'expand', 'collapse', 'sound_on', 'sound_off', 'export', 'cover',
    'save_plus', 'entry_enter', 'unknown', 'toString', '__proto__', 'constructor']
    .map(id => ['renderToolIconCanvas', id]),
  ...TOPPINGS.map(t => ['renderToppingMiniPainting', t.id]),
  ...LIQUIDS.map(l => ['renderBaseGouacheSwatch', l]),
  ...['renderTitleWashCanvas', 'renderPigmentStripCanvas', 'renderEmptyGlassMiniIcon',
    'renderEntryCtaBrushCanvas', 'renderBrushDivider', 'renderBrushPillCanvas', 'renderCustomPaletteStripCanvas']
    .map(name => [name])
];
for (const [name, ...args] of cases) {
  const a = recordingCanvas(), b = recordingCanvas();
  beforeIcons[name](a.canvas, ...args); afterIcons[name](b.canvas, ...args);
  assert.equal(b.canvas.width, a.canvas.width);
  assert.equal(b.canvas.height, a.canvas.height);
  assert.deepEqual(JSON.parse(JSON.stringify(b.calls)), JSON.parse(JSON.stringify(a.calls)), name);
}
console.log(`PASS PaintedIcons: ${cases.length} 个绘制命令轨迹完全一致`);

// 统计范围固定，统一 LF，避免 Windows 换行符造成虚假的字节节省。
const files = execFileSync(git, ['-C', baselineRoot, 'ls-tree', '-r', '--name-only', revision, 'src', 'index.html', 'vite.config.js'], {
  encoding: 'utf8'
}).trim().split('\n');
const totals = { beforeLines: 0, afterLines: 0, beforeBytes: 0, afterBytes: 0 };
for (const file of files) {
  const before = execFileSync(git, ['-C', baselineRoot, 'show', `${revision}:${file}`], { encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const after = fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
  totals.beforeLines += before.trimEnd().split('\n').length;
  totals.afterLines += after.trimEnd().split('\n').length;
  totals.beforeBytes += Buffer.byteLength(before);
  totals.afterBytes += Buffer.byteLength(after);
}
console.log('源码统计：', totals);
console.log(`行数减少 ${((1 - totals.afterLines / totals.beforeLines) * 100).toFixed(2)}%，字节减少 ${((1 - totals.afterBytes / totals.beforeBytes) * 100).toFixed(2)}%`);
