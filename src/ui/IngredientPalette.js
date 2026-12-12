import { LIQUIDS, LIQUID_MAP, TOPPINGS, TOPPING_MAP } from '../config/ingredients.js';
import { MAX_TOPPINGS } from '../physics/ToppingSystem.js';
import {
  renderActiveHaloSVG,
  renderBaseGouacheSwatch,
  renderBrushDivider,
  renderToolIconCanvas,
  renderToppingMiniPainting
} from './PaintedIcons.js';

function getToppingStreamProfile(top) {
  if (top.id === 'popping_candy' || top.id === 'boba') {
    return { intervalMs: 135, tickCount: 2 };
  }
  if (['pudding', 'taro_paste', 'kiwi', 'citrus', 'lemon'].includes(top.id)) {
    return { intervalMs: 250, tickCount: 1 };
  }
  return { intervalMs: 185, tickCount: 1 };
}

export class IngredientPalette {
  constructor(mountEl, stage) {
    this.mountEl = mountEl;
    this.stage = stage;
    this.showAllToppings = false;
    this.liquidButtons = new Map();
    this.toppingButtons = new Map();

    this._activePourBtn = null;
    this._pourStartTime = 0;
    this._activePointerId = null;

    this._activeToppingBtn = null;
    this._activeToppingPointerId = null;
    this._toppingHoldTimeout = null;
    this._toppingStreamInterval = null;
    this._renderedCupType = null;

    this._build();
    this._bindStageListeners();
    this.syncFromState();
  }

  _buildToolButton(toolId, labelText, { halo = false } = {}) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-btn tool-btn';
    btn.dataset.tool = toolId;
    btn.setAttribute('aria-label', labelText);
    btn.title = labelText;

    const wrap = document.createElement('span');
    wrap.className = 'painted-tool-wrap';

    const canvas = document.createElement('canvas');
    canvas.className = 'painted-tool-icon';
    renderToolIconCanvas(canvas, toolId);
    wrap.appendChild(canvas);
    if (halo) {
      wrap.appendChild(renderActiveHaloSVG());
    }

    btn.appendChild(wrap);
    return { btn, canvas };
  }

  _build() {
    this.mountEl.innerHTML = '';

    // 1. Base Liquid Swatches (Textless)
    const baseSection = document.createElement('section');
    baseSection.className = 'palette-section';

    const liquidGrid = document.createElement('div');
    liquidGrid.className = 'palette-liquid-grid';

    for (const liq of LIQUIDS) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'palette-btn liquid-swatch-btn';
      item.dataset.liquid = liq.id;
      const tipText = liq.tag
        ? `${liq.name} (${liq.tag}) · 轻点少量，按住持续倒入`
        : `${liq.name} · 轻点少量，按住持续倒入`;
      item.setAttribute('aria-label', tipText);
      item.title = tipText;

      const wrap = document.createElement('span');
      wrap.className = 'painted-swatch-wrap';

      const swatchCanvas = document.createElement('canvas');
      swatchCanvas.className = 'painted-swatch';
      renderBaseGouacheSwatch(swatchCanvas, liq);

      wrap.append(swatchCanvas, renderActiveHaloSVG());
      item.appendChild(wrap);

      item.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        this.stage.sound?.unlock();
        this._stopToppingStream();
        this._pourStartTime = performance.now();
        this._activePointerId = e.pointerId;
        this._activePourBtn = item;
        item.classList.add('is-pouring');
        this.stage.startPour(liq.id);
      });

      item.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        this.stage.sound?.unlock();
        this.stage.quickSplash(liq.id);
      });

      liquidGrid.appendChild(item);
      this.liquidButtons.set(liq.id, item);
    }

    baseSection.appendChild(liquidGrid);

    const div1 = document.createElement('canvas');
    div1.className = 'brush-divider';
    renderBrushDivider(div1);

    // 2. Contextual Toppings + Painted Expand/Collapse Toggle (Textless)
    const topSection = document.createElement('section');
    topSection.className = 'palette-section';

    this.toppingGridEl = document.createElement('div');
    this.toppingGridEl.className = 'palette-topping-grid';
    topSection.appendChild(this.toppingGridEl);

    const div2 = document.createElement('canvas');
    div2.className = 'brush-divider';
    renderBrushDivider(div2);

    // 3. Hand-Painted Atelier Tool Strip (Cup Type, Stir Rod, Shake, Clear Swap)
    const actionRow = document.createElement('div');
    actionRow.className = 'palette-tools';

    const tools = [
      ['cup', 'cup_bulky', '切换杯型（保留当前饮品）', () => this.stage.toggleCupType()],
      ['stir', 'stir', '玻璃搅拌棒（点击拿起，在杯上划圈搅拌）', () => {
        this.stage.toggleStirMode();
        this._syncToolStates();
      }],
      ['shake', 'shake', '晃杯融色（快捷键 S）', () => this.stage.shakeCup(), 'shake'],
      ['clear', 'clear', '清空换新杯（快捷键 R）', () => {
        this._stopToppingStream();
        this.stage.emptyCup();
      }, 'empty']
    ];
    for (const [name, icon, label, action, dataAction] of tools) {
      const { btn, canvas } = this._buildToolButton(icon, label, { halo: name === 'stir' });
      this[`${name}Btn`] = btn;
      if (name === 'cup') this.cupIconCanvas = canvas;
      if (dataAction) btn.dataset.action = dataAction;
      btn.addEventListener('click', () => {
        this.stage.sound?.unlock();
        action();
      });
      actionRow.appendChild(btn);
    }

    this.mountEl.append(baseSection, div1, topSection, div2, actionRow);

    this._handleWindowPointerUp = (e) => {
      if (this._activePointerId !== null && (e.pointerId === undefined || e.pointerId === this._activePointerId)) {
        const btn = this._activePourBtn;
        const liquidId = btn?.dataset.liquid;
        const heldMs = performance.now() - this._pourStartTime;

        this._activePointerId = null;
        this._activePourBtn = null;
        btn?.classList.remove('is-pouring');
        this.stage.stopPour();

        if (liquidId && heldMs < 180) {
          this.stage.quickSplash(liquidId);
        }
      }

      if (
        this._activeToppingPointerId !== null &&
        (e.pointerId === undefined || e.pointerId === this._activeToppingPointerId)
      ) {
        this._stopToppingStream();
      }
    };

    this._handleWindowBlur = () => {
      if (this._activePointerId !== null) {
        this._activePointerId = null;
        this._activePourBtn?.classList.remove('is-pouring');
        this._activePourBtn = null;
        this.stage.stopPour();
      }
      this._stopToppingStream();
    };

    window.addEventListener('pointerup', this._handleWindowPointerUp);
    window.addEventListener('pointercancel', this._handleWindowPointerUp);
    window.addEventListener('blur', this._handleWindowBlur);

    this._renderToppings();
  }

  _triggerToppingDrop(btn, top, countOverride) {
    if (this.stage.toppingSystem.getCount() >= MAX_TOPPINGS) {
      this._stopToppingStream();
      this.toppingGridEl?.classList.add('is-full');
      return { added: 0, full: true };
    }
    btn.classList.remove('is-popping');
    void btn.offsetWidth;
    btn.classList.add('is-popping');

    const res = this.stage.dropTopping(top.id, countOverride);
    if (res?.full) {
      this._stopToppingStream();
      this.toppingGridEl?.classList.add('is-full');
    }
    return res;
  }

  _stopToppingStream() {
    clearTimeout(this._toppingHoldTimeout);
    clearInterval(this._toppingStreamInterval);
    this._toppingHoldTimeout = null;
    this._toppingStreamInterval = null;
    this._activeToppingPointerId = null;
    if (this._activeToppingBtn) {
      this._activeToppingBtn.classList.remove('is-pouring');
      this._activeToppingBtn = null;
    }
  }

  _renderToppings() {
    const base = LIQUID_MAP[this.stage.drinkState.activeBaseId] ?? LIQUID_MAP.mojito;
    this.toppingGridEl.classList.toggle('is-expanded', this.showAllToppings);
    this.toppingGridEl.classList.toggle('is-full', this.stage.toppingSystem.getCount() >= MAX_TOPPINGS);

    const list = this.showAllToppings
      ? TOPPINGS
      : (base.recommendedToppings ?? []).map((id) => TOPPING_MAP[id]).filter(Boolean);

    this.toppingGridEl.innerHTML = '';
    this.toppingButtons.clear();

    for (const top of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-btn topping-btn';
      btn.dataset.topping = top.id;
      btn.setAttribute('aria-label', `${top.name}（轻点少量，按住连续）`);
      btn.title = `${top.name} · 轻点少量，按住连续`;

      const wrap = document.createElement('span');
      wrap.className = 'painted-topping-wrap';

      const topCanvas = document.createElement('canvas');
      topCanvas.className = 'painted-topping';
      renderToppingMiniPainting(topCanvas, top.id);
      wrap.appendChild(topCanvas);
      btn.appendChild(wrap);

      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        this.stage.sound?.unlock();
        this._stopToppingStream();

        if (this.stage.toppingSystem.getCount() >= MAX_TOPPINGS) {
          this.toppingGridEl?.classList.add('is-full');
          return;
        }

        this._activeToppingPointerId = e.pointerId;
        this._activeToppingBtn = btn;

        const firstRes = this._triggerToppingDrop(btn, top);
        if (firstRes?.full) return;

        const profile = getToppingStreamProfile(top);
        this._toppingHoldTimeout = setTimeout(() => {
          if (this._activeToppingBtn !== btn) return;
          btn.classList.add('is-pouring');
          this._toppingStreamInterval = setInterval(() => {
            if (this._activeToppingBtn !== btn) {
              this._stopToppingStream();
              return;
            }
            const tickRes = this._triggerToppingDrop(btn, top, profile.tickCount);
            if (tickRes?.full) {
              this._stopToppingStream();
            }
          }, profile.intervalMs);
        }, 230);
      });

      btn.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        this.stage.sound?.unlock();
        this._triggerToppingDrop(btn, top);
      });

      this.toppingGridEl.appendChild(btn);
      this.toppingButtons.set(top.id, btn);
    }

    // End grid slot: hand-painted Expand (•••) or Collapse (︿) icon
    const toggleId = this.showAllToppings ? 'collapse' : 'expand';
    const toggleLabel = this.showAllToppings ? '收起至推荐配料' : '展开全部 14 种配料';
    const { btn: toggleBtn } = this._buildToolButton(toggleId, toggleLabel);
    toggleBtn.classList.add('palette-toggle-icon');
    toggleBtn.dataset.action = 'toggle-toppings';
    toggleBtn.addEventListener('click', () => {
      this._stopToppingStream();
      this.showAllToppings = !this.showAllToppings;
      this._renderToppings();
    });
    this.toppingGridEl.appendChild(toggleBtn);
  }

  _bindStageListeners() {
    this._lastRenderedBaseId = null;
    this.stage.drinkState.onChange = () => {
      this.syncFromState();
    };
    this.stage.onStirModeChange(() => {
      this._syncToolStates();
    });
  }

  _syncToolStates() {
    const cupType = this.stage.drinkState.cupType;
    if (cupType !== this._renderedCupType && this.cupIconCanvas) {
      this._renderedCupType = cupType;
      const knownCups = ['deli', 'tulip', 'jar', 'square', 'coupe', 'ribbed', 'goblet', 'bubble', 'chalice', 'bulky'];
      const iconId = `cup_${knownCups.includes(cupType) ? cupType : 'bulky'}`;
      renderToolIconCanvas(this.cupIconCanvas, iconId);
    }
    this.stirBtn?.classList.toggle('is-active-tool', this.stage.isStirMode());
  }

  syncFromState() {
    const state = this.stage.drinkState;
    const activeBaseId = state.activeBaseId;

    for (const [id, btn] of this.liquidButtons.entries()) {
      btn.classList.toggle('is-active-base', id === activeBaseId);
    }

    if (this._lastRenderedBaseId !== activeBaseId) {
      this._lastRenderedBaseId = activeBaseId;
      this._renderToppings();
    }

    const isFull = this.stage.toppingSystem.getCount() >= MAX_TOPPINGS;
    this.toppingGridEl?.classList.toggle('is-full', isFull);

    this._syncToolStates();
  }

  dispose() {
    this._stopToppingStream();
    window.removeEventListener('pointerup', this._handleWindowPointerUp);
    window.removeEventListener('pointercancel', this._handleWindowPointerUp);
    window.removeEventListener('blur', this._handleWindowBlur);
  }
}
