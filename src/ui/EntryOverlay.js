import {
  renderActiveHaloSVG,
  renderBaseGouacheSwatch,
  renderEmptyGlassMiniIcon,
  renderEntryCtaBrushCanvas,
  renderPigmentStripCanvas,
  renderTitleWashCanvas,
  renderToolIconCanvas
} from './PaintedIcons.js';

const STARTERS = [
  { key: 'kiwi', ariaLabel: '以青柠薄荷冻开场', swatch: {
    id: 'mojito', swatch: '#7ae288', absorb: '#45b568', creaminess: 0.16, isCocktail: true
  } },
  { key: 'cherry', ariaLabel: '以樱桃云朵奶冻开场', swatch: {
    id: 'strawberry_milk', swatch: '#f6c8d5', absorb: '#dda4b5', creaminess: 0.90, isCocktail: false
  } },
  { key: 'sunset', ariaLabel: '以暮色微醺芭菲开场', swatch: {
    id: 'sunset_fizz', swatch: '#f2b37c', absorb: '#9869ca', creaminess: 0.18, isCocktail: true
  } },
  { key: 'empty', ariaLabel: '从空杯开始调制' }
];

export class EntryOverlay {
  constructor({ coverEl, reopenBtn, appEl, stage, onStarterChange, onEnter, initialOpen = false }) {
    this.coverEl = coverEl;
    this.reopenBtn = reopenBtn;
    this.appEl = appEl;
    this.stage = stage;
    this.onStarterChange = onStarterChange;
    this.onEnter = onEnter;

    this.isOpen = Boolean(initialOpen);
    this.selectedStarter = 'kiwi';
    this.starterButtons = new Map();

    this._build();
    this._bindEvents();

    if (!this.isOpen) {
      this.appEl?.classList.remove('is-entry');
      if (this.coverEl) {
        this.coverEl.setAttribute('aria-hidden', 'true');
        this.coverEl.hidden = true;
      }
      if (this.reopenBtn) {
        this.reopenBtn.hidden = true;
      }
    }
  }

  _build() {
    this.coverEl.innerHTML = '';

    // Clean art-gallery mark: 'Cloud' calligraphy + sunlit gouache wash + pigment test dabs
    const brandSection = document.createElement('div');
    brandSection.className = 'entry-brand';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'entry-title-wrap';

    const titleWash = document.createElement('canvas');
    titleWash.className = 'entry-title-wash';
    titleWash.setAttribute('aria-hidden', 'true');
    renderTitleWashCanvas(titleWash);

    const titleEl = document.createElement('h1');
    titleEl.className = 'entry-title';
    titleEl.textContent = 'Cloud';

    titleWrap.append(titleWash, titleEl);

    const pigmentStrip = document.createElement('canvas');
    pigmentStrip.className = 'entry-pigment-strip';
    pigmentStrip.setAttribute('aria-hidden', 'true');
    renderPigmentStripCanvas(pigmentStrip);

    brandSection.append(titleWrap, pigmentStrip);

    // Pure hand-painted starter icons + impasto enter brush button (Zero text)
    const controlsSection = document.createElement('div');
    controlsSection.className = 'entry-controls';

    const startersRow = document.createElement('div');
    startersRow.className = 'entry-starters';
    startersRow.setAttribute('role', 'radiogroup');
    startersRow.setAttribute('aria-label', '选择开场杯型');

    for (const item of STARTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-btn entry-starter';
      btn.dataset.starter = item.key;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', item.ariaLabel);
      btn.title = item.ariaLabel;

      const wrap = document.createElement('span');
      wrap.className = 'painted-swatch-wrap';

      const iconCanvas = document.createElement('canvas');
      iconCanvas.className = 'painted-swatch';
      if (item.swatch) renderBaseGouacheSwatch(iconCanvas, item.swatch);
      else renderEmptyGlassMiniIcon(iconCanvas);

      wrap.append(iconCanvas, renderActiveHaloSVG());
      btn.appendChild(wrap);
      btn.addEventListener('click', () => {
        this.stage.sound?.unlock();
        this._selectStarter(item.key);
      });

      startersRow.appendChild(btn);
      this.starterButtons.set(item.key, btn);
    }

    const ctaBtn = document.createElement('button');
    ctaBtn.type = 'button';
    ctaBtn.className = 'entry-cta';
    ctaBtn.setAttribute('aria-label', '进入调饮画室');
    ctaBtn.title = '进入调饮画室';

    const ctaBg = document.createElement('canvas');
    ctaBg.className = 'entry-cta-bg';
    ctaBg.setAttribute('aria-hidden', 'true');
    renderEntryCtaBrushCanvas(ctaBg, '#88dac3');

    const ctaIcon = document.createElement('canvas');
    ctaIcon.className = 'entry-cta-icon';
    ctaIcon.setAttribute('aria-hidden', 'true');
    renderToolIconCanvas(ctaIcon, 'entry_enter');

    ctaBtn.append(ctaBg, ctaIcon);
    ctaBtn.addEventListener('click', () => {
      this.stage.sound?.unlock();
      this.enter();
    });
    this.ctaBtn = ctaBtn;

    controlsSection.append(startersRow, ctaBtn);
    this.coverEl.append(brandSection, controlsSection);

    this._syncStarterHighlight();
  }

  _bindEvents() {
    this._onReopenClick = () => {
      this.stage.sound?.unlock();
      this.open();
    };
    this.reopenBtn?.addEventListener('click', this._onReopenClick);

    this._onKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'Enter') {
        if (document.activeElement?.classList?.contains('entry-starter')) return;
        e.preventDefault();
        this.stage.sound?.unlock();
        this.enter();
      } else if (e.key === ' ') {
        if (document.activeElement?.closest?.('.entry-starter, .entry-cta')) return;
        e.preventDefault();
        this.stage.sound?.unlock();
        this.enter();
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  _syncStarterHighlight() {
    for (const [key, btn] of this.starterButtons.entries()) {
      const selected = key === this.selectedStarter;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    }
  }

  _selectStarter(key) {
    this.selectedStarter = key;
    this._syncStarterHighlight();

    if (key === 'empty') {
      this.stage.emptyCup({ animate: true });
    } else {
      this.stage.loadPreset(key, { animate: true });
    }
    this.onStarterChange?.(key);
  }

  syncBounds(boundsCSS) {
    if (!boundsCSS || !this.appEl) return;
    const left = Math.round(boundsCSS.left);
    const top = Math.round(boundsCSS.top);
    const size = Math.round(boundsCSS.size);
    const right = left + size;
    const bottom = top + size;

    const s = this.appEl.style;
    s.setProperty('--frame-left', `${left}px`);
    s.setProperty('--frame-top', `${top}px`);
    s.setProperty('--frame-size', `${size}px`);
    s.setProperty('--frame-right', `${right}px`);
    s.setProperty('--frame-bottom', `${bottom}px`);

    const mode = this.stage.isStackedLayout() ? 'stacked' : 'wide';
    this.appEl.dataset.layout = mode;
    this.coverEl.dataset.layout = mode;
    this.coverEl.dataset.tightTop = top < 92 ? 'true' : 'false';
  }

  enter() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.appEl.classList.remove('is-entry');
    this.coverEl.setAttribute('aria-hidden', 'true');
    this.stage.wobble.shake(0.42, false);
    this.stage.sound?.playChime('save');
    this.onEnter?.(this.selectedStarter);
  }

  open() {
    this.isOpen = true;
    this.appEl.classList.add('is-entry');
    if (this.coverEl) {
      this.coverEl.hidden = false;
      this.coverEl.removeAttribute('aria-hidden');
    }
  }

  dispose() {
    this.reopenBtn?.removeEventListener('click', this._onReopenClick);
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
