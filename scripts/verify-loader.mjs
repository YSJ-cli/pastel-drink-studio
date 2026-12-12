import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// 用实际页面中的加载器脚本复现：预热超时后成功，不应永久挡住画室。
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
function createLoader() {
  const nodes = new Map(), timers = new Map();
  let nextId = 0;
  const element = id => {
    if (!nodes.has(id)) {
      const classes = new Set(), attrs = new Map();
      nodes.set(id, { hidden: id === 'loader-retry', style: {}, innerHTML: '',
        classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
        setAttribute: (key, value) => attrs.set(key, value), getAttribute: key => attrs.get(key),
        getTotalLength: () => 120, getPointAtLength: value => ({ x: 26 + value / 3, y: 20 + value / 2 }),
        addEventListener() {} });
    }
    return nodes.get(id);
  };
  const context = { document: { getElementById: element }, window: { addEventListener() {}, matchMedia: () => ({ matches: true }) },
    setTimeout: (callback, delay) => { const id = ++nextId; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id), setInterval: () => ++nextId, clearInterval() {} };
  vm.runInNewContext(source, context);
  return { api: context.window.__atelierLoader, loader: element('atelier-loader'), retry: element('loader-retry'),
    fire(delay) { const entry = [...timers].find(([, timer]) => timer.delay === delay); assert(entry, `缺少 ${delay}ms 定时器`); timers.delete(entry[0]); entry[1].callback(); } };
}
const slow = createLoader();
slow.fire(22000);
assert.equal(slow.loader.hidden, false);
assert.equal(slow.retry.hidden, false);
slow.api.done();
assert(slow.loader.classList.contains('is-loaded'), '超时后成功必须退出失败加载屏');
slow.fire(460);
assert.equal(slow.loader.hidden, true);
assert.equal(slow.retry.hidden, true);
const fast = createLoader();
fast.api.done(); fast.fire(460);
assert.equal(fast.loader.hidden, true);
const failed = createLoader();
failed.api.fail();
assert.equal(failed.loader.hidden, false);
assert.equal(failed.retry.hidden, false);
console.log('PASS 加载器：正常完成、失败重试、超时后成功恢复');
