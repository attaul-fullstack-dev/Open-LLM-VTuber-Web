// Suspend only the Cubism Live2D render loop. React, audio and WebSockets keep running.
(() => {
  'use strict';
  if (window.__waifuRenderControl) return;
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativeCancel = window.cancelAnimationFrame.bind(window);
  const classify = new WeakMap();
  const pending = new Map();
  let nextId = -1;
  let frames = 0;

  let mode = 'citlali';
  try {
    const saved = localStorage.getItem('waifu_avatar_mode');
    if (saved === 'live2d' || saved === 'custom' || saved === 'citlali') mode = saved;
    if (mode === 'custom' && !localStorage.getItem('waifu_avatar_custom_url')) mode = 'citlali';
  } catch {}

  const paused = () => mode !== 'live2d' || document.hidden;
  function isLive2D(callback) {
    if (typeof callback !== 'function') return false;
    if (classify.has(callback)) return classify.get(callback);
    let result = false;
    try {
      const source = Function.prototype.toString.call(callback);
      result = source.length < 2000 &&
        source.includes('LAppPal.updateTime') &&
        source.includes('LAppPal.getDeltaTime') &&
        source.includes('requestAnimationFrame');
    } catch {}
    classify.set(callback, result);
    return result;
  }

  function schedule(id, entry) {
    if (paused()) {
      entry.native = null;
      return;
    }
    entry.native = nativeRaf((timestamp) => {
      if (!pending.has(id)) return;
      entry.native = null;
      if (paused()) return;
      pending.delete(id);
      frames++;
      entry.callback.call(window, timestamp);
    });
  }

  window.requestAnimationFrame = function (callback) {
    if (!isLive2D(callback)) return nativeRaf(callback);
    const id = nextId--;
    const entry = { callback, native: null };
    pending.set(id, entry);
    schedule(id, entry);
    return id;
  };
  window.cancelAnimationFrame = function (id) {
    if (pending.has(id)) {
      const entry = pending.get(id);
      if (entry.native !== null) nativeCancel(entry.native);
      pending.delete(id);
      return;
    }
    if (id < 0) return;
    nativeCancel(id);
  };

  const pixiPaused = new Set();
  function sync() {
    const stop = paused();
    for (const [id, entry] of pending) {
      if (stop && entry.native !== null) {
        nativeCancel(entry.native);
        entry.native = null;
      } else if (!stop && entry.native === null) {
        schedule(id, entry);
      }
    }
    const pixi = window.PIXI;
    if (pixi && pixi.Ticker) {
      const tickers = [pixi.Ticker.shared, pixi.Ticker.system].filter(Boolean);
      if (stop) {
        for (const ticker of tickers) {
          if (ticker.started) {
            ticker.stop();
            pixiPaused.add(ticker);
          }
        }
      }
    }
    if (!stop) {
      for (const ticker of pixiPaused) ticker.start();
      pixiPaused.clear();
    }
  }

  window.__waifuRenderControl = Object.freeze({
    setMode(next) {
      if (!['citlali', 'custom', 'live2d'].includes(next)) return;
      mode = next;
      sync();
    },
    getState() {
      let scheduled = 0;
      for (const entry of pending.values()) if (entry.native !== null) scheduled++;
      return { mode, live2dPaused: paused(), live2dFrames: frames,
        live2dScheduled: scheduled, live2dSuspended: pending.size - scheduled };
    },
  });
  window.addEventListener('waifu-avatar-change', (event) => {
    if (event.detail && event.detail.mode) window.__waifuRenderControl.setMode(event.detail.mode);
  });
  document.addEventListener('visibilitychange', sync);

  // If the 3D viewer cannot start, restore the original Live2D avatar.
  window.addEventListener('load', () => {
    setTimeout(() => {
      if (mode !== 'live2d' && !window.__citlaliAvatar) window.__waifuRenderControl.setMode('live2d');
    }, 15000);
  }, { once: true });
})();

(() => {
  'use strict';
  const root = document.documentElement;
  root.classList.add('waifu-ui');
  const $ = (s, p = document) => p.querySelector(s);
  const $$ = (s, p = document) => [...p.querySelectorAll(s)];
  const mark = (el, name) => {
    if (el && el.getAttribute('data-wu') !== name) el.setAttribute('data-wu', name);
    return el;
  };
  const flag = (el, name, on) => {
    if (!el) return;
    if (on) { if (!el.hasAttribute(name)) el.setAttribute(name, ''); }
    else if (el.hasAttribute(name)) el.removeAttribute(name);
  };
  const vars = {};
  const setVar = (k, v) => {
    v = Math.round(v * 100) / 100 + 'px';
    if (vars[k] !== v) { vars[k] = v; root.style.setProperty(k, v); }
  };
  let scheduled = false;
  let lastLayout = '';
  const observed = new Set();
  const ro = new ResizeObserver(() => schedule());
  function observe(el) { if (el && !observed.has(el)) { observed.add(el); ro.observe(el); } }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let fontFamily = '';

  // React may clear controlled textareas without firing an input event.
  const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  if (desc && desc.configurable && desc.set) {
    Object.defineProperty(HTMLTextAreaElement.prototype, 'value', {
      ...desc,
      set(v) {
        desc.set.call(this, v);
        if (this.parentElement && this.parentElement.getAttribute('data-wu') === 'composer') schedule();
      }
    });
  }

  function updateComposer(box) {
    const text = $('textarea', box);
    if (!text) return;
    const value = text.value;
    if (!fontFamily) fontFamily = getComputedStyle(document.body).fontFamily || 'Inter, Roboto, sans-serif';
    ctx.font = '13px ' + fontFamily;
    const cs = getComputedStyle(box);
    const buttons = $$(':scope > button', box);
    const controls = buttons.reduce((sum, b) => sum + 28, 0);
    const available = box.clientWidth
      - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)
      - controls - 4 * buttons.length - 6;
    const expanded = value.includes('\n') || (value.length > 0 && ctx.measureText(value).width > available);
    const was = box.hasAttribute('data-wu-expanded');
    flag(box, 'data-wu-expanded', expanded);
    let height = 28;
    if (expanded) {
      // Measure without changing the textarea's React-managed inline height.
      text.style.setProperty('--wu-text-height', 'auto');
      height = Math.min(Math.max(text.scrollHeight, 19), 126, Math.max(57, Math.floor(innerHeight * .28)));
    }
    const hv = height + 'px';
    if (text.style.getPropertyValue('--wu-text-height') !== hv) text.style.setProperty('--wu-text-height', hv);
    if (was !== expanded) schedule();
  }

  function recolor(el) {
    if (!(el instanceof HTMLElement)) return;
    if (el.closest('#waifu-avatar-switcher, [data-wu="composer"], [data-wu="life"], [data-wu="zoom"], [data-wu="subtitle"], [data-wu="status"]')) return;
    if (el.matches('canvas, img, video, svg, script, style')) return;
    const cls = el.getAttribute('class') || '';
    const inline = el.getAttribute('style') || '';
    const key = cls + '|' + inline.replace(/--wu-[^;]+;?/g, '');
    if (colorCache.get(el) === key) return;
    colorCache.set(el, key);
    for (const a of ['data-wu-bg', 'data-wu-color', 'data-wu-border']) el.removeAttribute(a);
    const cs = getComputedStyle(el);
    const bg = parse(cs.backgroundColor);
    const fg = parse(cs.color);
    const border = parse(cs.borderTopColor);
    if (bg && bg.a > .03) {
      const t = bgType(bg);
      if (t) el.setAttribute('data-wu-bg', t);
    }
    if (fg && fg.a > .03) {
      const t = fgType(fg);
      if (t) el.setAttribute('data-wu-color', t);
    }
    if (border && border.a > .03 && parseFloat(cs.borderTopWidth) > 0) {
      el.setAttribute('data-wu-border', '');
    }
  }
  const colorCache = new WeakMap();
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const parsed = new Map();
  function parse(c) {
    if (!c || c === 'transparent') return null;
    if (parsed.has(c)) return parsed.get(c);
    let out = null;
    const m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const a = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      out = { r:a[0], g:a[1], b:a[2], a:a.length > 3 ? a[3] : 1 };
    } else {
      probe.clearRect(0,0,1,1);
      probe.fillStyle = c;
      probe.fillRect(0,0,1,1);
      const d = probe.getImageData(0,0,1,1).data;
      out = {r:d[0],g:d[1],b:d[2],a:d[3]/255};
    }
    if (parsed.size > 1000) parsed.clear();
    parsed.set(c,out);
    return out;
  }
  function hue(c) {
    const r=c.r/255,g=c.g/255,b=c.b/255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    let h=0;
    if(d){
      if(max===r)h=((g-b)/d)%6;
      else if(max===g)h=(b-r)/d+2;
      else h=(r-g)/d+4;
      h*=60;if(h<0)h+=360;
    }
    return {h,d:d*255};
  }
  function bgType(c) {
    const {h,d}=hue(c);
    const lum=(c.r*.2126+c.g*.7152+c.b*.0722);
    if(d>65){
      if(h<18 || h>340) return null; // preserve danger indicators
      if(h>=80 && h<165) return null; // preserve success indicators
      if(h>=35 && h<80) return null; // preserve warnings
      return c.a<.35 ? 'soft' : 'accent';
    }
    if(lum>175 && c.a>.5) return 'light';
    if(lum<35) return 'dark';
    if(c.a<.4) return 'soft';
    return 'surface';
  }
  function fgType(c) {
    const {h,d}=hue(c);
    const lum=c.r*.2126+c.g*.7152+c.b*.0722;
    if(d>55){
      if(h<18 || h>340) return 'danger';
      if(h>=80 && h<165) return 'success';
      if(h>=35 && h<80) return 'warning';
      return 'normal';
    }
    if(lum<150) return lum<85 ? 'normal' : 'muted';
    if(c.a<.8 || lum<205) return 'muted';
    return 'normal';
  }

  let lifeInitial = null;
  let lifeMoved = false;

  // Avatar switcher lives only inside Settings -> General -> Character.
  let avatarUI = null;
  let avatarCustomOpen = false;
  let avatarLocalError = '';
  const presetLabels = new Set(['Preset karakter', 'Character Preset', '角色预设']);

  function createAvatarUI() {
    const el = document.createElement('div');
    el.id = 'waifu-avatar-switcher';
    el.innerHTML = `
      <div class="wu-avatar-label" id="wu-avatar-label">Mode Avatar</div>
      <div class="wu-avatar-options" role="group" aria-labelledby="wu-avatar-label">
        <button type="button" data-avatar-mode="citlali" aria-pressed="false">Citlali 3D</button>
        <button type="button" data-avatar-mode="live2d" aria-pressed="false">Live2D (Mili)</button>
        <button type="button" data-avatar-mode="custom" aria-pressed="false">3D Custom (.glb)</button>
      </div>
      <div class="wu-avatar-custom" hidden>
        <button type="button" class="wu-avatar-file">Pilih file .glb</button>
        <input type="file" class="wu-avatar-input-file" accept=".glb,.gltf" hidden>
        <div class="wu-avatar-url-row">
          <input type="text" inputmode="url" class="wu-avatar-url" placeholder="URL model .glb" aria-label="URL model 3D custom" autocomplete="off" spellcheck="false">
          <button type="button" class="wu-avatar-load">Muat</button>
        </div>
      </div>
      <div class="wu-avatar-status" role="status" aria-live="polite"></div>`;

    const file = $('.wu-avatar-input-file', el);
    const url = $('.wu-avatar-url', el);
    const controller = () => window.__citlaliAvatar;

    for (const button of $$('[data-avatar-mode]', el)) {
      button.addEventListener('click', () => {
        const c = controller();
        if (!c) {
          // Satu tempat: simpan mode, muat ulang halaman yang sama.
          // Renderer lama dibuang browser, yang baru saja yang dimuat.
          try { localStorage.setItem('waifu_avatar_mode', button.dataset.avatarMode); } catch (e) {}
          location.reload();
          return;
        }
        avatarLocalError = '';
        const mode = button.dataset.avatarMode;
        if (mode === 'custom') {
          avatarCustomOpen = true;
          const state = c.getState();
          if (state.hasCustom && c.getMode() !== 'custom') c.setMode('custom');
        } else {
          avatarCustomOpen = false;
          c.setMode(mode);
        }
        updateAvatarUI();
      });
    }
    $('.wu-avatar-file', el).addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const selected = file.files && file.files[0];
      file.value = '';
      if (!selected) return;
      avatarLocalError = '';
      if (!/\.(glb|gltf)$/i.test(selected.name)) {
        avatarLocalError = 'Pilih file dengan ekstensi .glb atau .gltf.';
        updateAvatarUI();
        return;
      }
      const c = controller();
      if (!c) return;
      url.value = '';
      c.setMode('custom', { url: URL.createObjectURL(selected), name: selected.name, ownedBlob: true });
      updateAvatarUI();
    });
    const loadURL = () => {
      const c = controller();
      if (!c) return;
      const value = url.value.trim();
      avatarLocalError = '';
      if (!value) {
        avatarLocalError = 'Masukkan URL model 3D terlebih dahulu.';
        updateAvatarUI();
        return;
      }
      c.setMode('custom', { url: value });
      updateAvatarUI();
    };
    $('.wu-avatar-load', el).addEventListener('click', loadURL);
    url.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        loadURL();
      }
    });
    if (window.__citlaliAvatar) url.value = window.__citlaliAvatar.getState().customUrl;
    return el;
  }

  function updateAvatarUI() {
    if (!avatarUI) return;
    const c = window.__citlaliAvatar;
    const state = c ? c.getState() : null;
    const mode = state ? (state.pendingMode || state.mode) : 'live2d';
    const selected = avatarCustomOpen ? 'custom' : mode;
    for (const b of $$('[data-avatar-mode]', avatarUI)) {
      const pressed = String(b.dataset.avatarMode === selected);
      if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed);
      if (b.disabled) b.disabled = false;
    }
    const custom = $('.wu-avatar-custom', avatarUI);
    const hide = selected !== 'custom';
    if (custom.hidden !== hide) custom.hidden = hide;

    let text = c ? 'Avatar belum siap.' : 'Aktif: Live2D (Mili)';
    const error = avatarLocalError || (state && state.error);
    if (error) text = error;
    else if (state && state.loading) text = 'Memuat model 3D…';
    else if (state && selected === 'custom' && state.mode !== 'custom') text = 'Pilih file .glb/.gltf atau masukkan URL model.';
    else if (state) text = 'Aktif: ' + (state.name || 'Citlali 3D');
    const status = $('.wu-avatar-status', avatarUI);
    if (status.textContent !== text) status.textContent = text;
    if (status.title !== text) status.title = text;
    flag(status, 'data-error', Boolean(error));
  }

  function syncAvatarUI() {
    let target = null;
    for (const label of $$('[role="dialog"] label.chakra-field__label, .chakra-drawer__body label.chakra-field__label')) {
      if (!presetLabels.has(label.textContent.trim())) continue;
      const panel = label.closest('.chakra-tabs__content');
      if (!panel || panel.hidden || panel.getAttribute('data-state') === 'closed') continue;
      const tabs = panel.closest('.chakra-tabs__root');
      const active = tabs && $('.chakra-tabs__trigger[aria-selected="true"]', tabs);
      if (active && !['Umum', 'General', '通用', '常规', '一般'].includes(active.textContent.trim())) continue;
      target = label.closest('.chakra-field__root');
      if (target && target.parentElement) break;
      target = null;
    }
    if (!target) {
      for (const old of $$('#waifu-avatar-switcher')) old.remove();
      return;
    }
    if (!avatarUI) avatarUI = createAvatarUI();
    for (const old of $$('#waifu-avatar-switcher')) {
      if (old !== avatarUI) old.remove();
    }
    if (target.nextElementSibling !== avatarUI) target.after(avatarUI);

    const source = $('label p', target) || $('label', target);
    const ownLabel = $('.wu-avatar-label', avatarUI);
    if (source) {
      const cs = getComputedStyle(source);
      for (const [prop, value] of [['font-size', cs.fontSize], ['font-weight', cs.fontWeight], ['color', cs.color]]) {
        if (ownLabel.style.getPropertyValue(prop) !== value) ownLabel.style.setProperty(prop, value);
      }
    }
    updateAvatarUI();
  }

  window.addEventListener('waifu-avatar-change', (e) => {
    const d = e.detail || {};
    if (d.loading) avatarLocalError = '';
    if (avatarUI && d.customUrl) {
      const url = $('.wu-avatar-url', avatarUI);
      if (document.activeElement !== url && !url.value) url.value = d.customUrl;
    }
    updateAvatarUI();
  });

  // Keep the life-state card compact and anchored, and make dismissal persistent.
  const lifeLabels = new Set(['Status Hidup Mili', 'Mili Life State', 'Mili 生活状态']);
  let lifeHidden = false;
  try { lifeHidden = localStorage.getItem('waifu_life_hidden') === '1'; } catch {}
  let lifeCloseButton = null;

  function lifeContext(el) {
    if (!el) return null;
    try {
      const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
      let fiber = key && el[key];
      for (let n = 0; fiber && n < 200; n++, fiber = fiber.return) {
        const value = fiber.memoizedProps && fiber.memoizedProps.value;
        if (value && typeof value === 'object' && typeof value.setEnabled === 'function' &&
            'snapshot' in value && 'enabled' in value && 'setPosition' in value) return value;
      }
    } catch {}
    return null;
  }

  function setLifeHidden(hidden, el) {
    lifeHidden = hidden;
    try {
      localStorage.setItem('waifu_life_hidden', hidden ? '1' : '0');
    } catch {}
    flag(root, 'data-wu-life-hidden', hidden);
    const context = lifeContext(el);
    if (context) {
      if (context.enabled === hidden) context.setEnabled(!hidden);
    } else {
      try {
        const prefs = JSON.parse(localStorage.getItem('miliLifeStateWidget') || '{}') || {};
        localStorage.setItem('miliLifeStateWidget', JSON.stringify({
          enabled: !hidden, position: prefs.position || null, size: prefs.size || null
        }));
      } catch {}
    }
    schedule();
  }

  function findLifeSwitch() {
    for (const label of $$('[role="dialog"] p, .chakra-drawer__body p')) {
      if (label.children.length || !lifeLabels.has(label.textContent.trim())) continue;
      const row = label.parentElement && label.parentElement.parentElement;
      const input = row && $('input[type="checkbox"]', row);
      if (input) return input;
    }
    return null;
  }

  function syncLifeVisibility() {
    // The native switch is authoritative when it changes, including after a rerender.
    const input = findLifeSwitch();
    if (input) {
      const state = input.closest('.chakra-switch__root')?.getAttribute('data-state');
      const checked = state === 'checked' ? true : state === 'unchecked' ? false : input.checked;
      const previous = lifeSwitchStates.get(input);
      if (previous !== undefined && previous !== checked) {
        lifeHidden = !checked;
        try { localStorage.setItem('waifu_life_hidden', lifeHidden ? '1' : '0'); } catch {}
      } else if (previous === undefined && lifeHidden && checked) {
        // A previously dismissed card must also appear disabled in Settings.
        const context = lifeContext(input);
        if (context && context.enabled) context.setEnabled(false);
      }
      lifeSwitchStates.set(input, checked);
    }
    flag(root, 'data-wu-life-hidden', lifeHidden);
  }
  const lifeSwitchStates = new WeakMap();

  function syncLifeCard() {
    let life = $('[data-testid="life-state-widget"]');
    if (!life) {
      const title = $$('#root p').find(p => p.textContent.trim() === 'MILI LIFE STATE');
      life = title && title.parentElement && title.parentElement.parentElement && title.parentElement.parentElement.parentElement;
    }
    if (life) mark(life, 'life');
    syncLifeVisibility();
    if (!life) return null;

    const header = mark(life.firstElementChild, 'life-header');
    const detailed = $$(':scope > div:not([data-testid="life-state-resize-handle"])', life).length > 1;
    flag(life, 'data-wu-detailed', detailed);
    if (header) {
      mark($('button[aria-label="Refresh life state"]', header), 'life-refresh');
      if (!lifeCloseButton) {
        lifeCloseButton = document.createElement('button');
        lifeCloseButton.type = 'button';
        lifeCloseButton.className = 'wu-life-close';
        lifeCloseButton.setAttribute('aria-label', 'Sembunyikan Status Hidup Mili');
        lifeCloseButton.title = 'Sembunyikan Status Hidup Mili';
        lifeCloseButton.textContent = '×';
        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart']) {
          lifeCloseButton.addEventListener(type, e => e.stopPropagation());
        }
        lifeCloseButton.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          setLifeHidden(true, lifeCloseButton.closest('[data-wu="life"]'));
        });
      }
      if (lifeCloseButton.parentElement !== header) header.appendChild(lifeCloseButton);
    }
    const status = $('[data-wu="status-wrap"]');
    const mainEl = $('[data-wu="main"]');
    if (status) {
      const bottom = status.getBoundingClientRect().bottom;
      if (bottom > 0) setVar('--wu-life-top', bottom + 6);
    }
    if (mainEl) setVar('--wu-life-left', mainEl.getBoundingClientRect().left + 8);
    return life;
  }

  document.addEventListener('change', e => {
    const input = findLifeSwitch();
    if (input && e.target === input) {
      const checked = input.checked;
      setTimeout(() => {
        const current = findLifeSwitch() || input;
        const state = current.closest('.chakra-switch__root')?.getAttribute('data-state');
        const enabled = state === 'checked' ? true : state === 'unchecked' ? false : checked;
        setLifeHidden(!enabled, current);
      }, 0);
    }
  }, true);

  function sync() {
    scheduled = false;
    const appRoot = document.getElementById('root');
    if (!appRoot) return;
    const menu = $('[aria-label="Open menu"], [aria-label="Close menu"]');
    const main = menu ? menu.parentElement : null;
    const mobile = innerWidth < 1024;
    const menuOpen = !!menu && menu.getAttribute('aria-label') === 'Close menu';
    flag(root, 'data-wu-mobile-menu', mobile && menuOpen);

    if (main) {
      mark(main, 'main');
      const app = mark(main.parentElement, 'app');
      const bgImg = $('img[alt="background"], video', main);
      const bg = bgImg ? bgImg.parentElement : null;
      if (bg && bg.parentElement === main) {
        mark(bg, 'background');
        const src = bgImg.getAttribute('src') || '';
        flag(bgImg, 'data-wu-default-bg', bgImg.tagName === 'IMG' && /\/bg\/ceiling-window-room-night\.jpe?g(?:$|[?#])/.test(src));
      }
      mark(menu, 'menu');
      for (const child of [...app.children]) {
        if (child === main) continue;
        const cs = getComputedStyle(child);
        if (cs.zIndex === '25') mark(child, 'backdrop');
        else mark(child, 'sidebar');
      }
    }
    const sidebar = $('[data-wu="sidebar"]');
    if (sidebar) {
      const inner = sidebar.firstElementChild;
      mark(inner, 'sidebar-inner');
      const mode = $('[aria-label="Mode Menu"]', sidebar);
      if (mode) {
        const buttons = mark(mode.parentElement, 'sidebar-buttons');
        const header = mark(buttons.parentElement, 'sidebar-header');
        mark(header.parentElement, 'sidebar-content');
      }
      flag(sidebar, 'data-wu-collapsed', sidebar.getBoundingClientRect().width < 60);
    }

    if (main) {
      for (const child of [...main.children]) {
        if (child.tagName !== 'DIV') continue;
        const first = child.firstElementChild;
        if (child === $('[data-wu="background"]', main)) continue;
        if (child.matches('[data-testid="life-state-widget"]')) continue;
        if (first && first.firstElementChild && first.firstElementChild.tagName === 'SPAN' && child.children.length === 1 && !child.querySelector('button,textarea') && getComputedStyle(child).position === 'absolute' && first.textContent.trim().length < 80 && !child.querySelector('p')) {
          mark(child, 'status-wrap');
          mark(first, 'status');
        }
      }
    }

    const life = syncLifeCard();

    const zoomIn = $('[aria-label="Zoom in avatar"]');
    const zoom = zoomIn ? mark(zoomIn.parentElement, 'zoom') : null;
    const live = document.getElementById('live2d-internal-wrapper');
    if (live && live.parentElement) mark(live.parentElement, 'avatar-layer');

    const send = $('[aria-label="Send message"]');
    const box = send ? mark(send.parentElement, 'composer') : null;
    let footer = null;
    if (box) {
      const wrap = mark(box.parentElement, 'composer-wrap');
      const inner = mark(wrap.parentElement, 'footer-inner');
      footer = mark(inner.parentElement, 'footer');
      const buttons = $$(':scope > button', box);
      buttons.forEach((b, i) => {
        let role = 'other';
        if (b === send) role = 'send';
        else if (i === 0) role = 'attach';
        else if (i === buttons.length - 2) role = 'mic';
        else role = 'speaker';
        if (b.getAttribute('data-wu-role') !== role) b.setAttribute('data-wu-role', role);
      });
      for (const ch of [...box.children]) {
        if (ch.tagName === 'DIV') mark(ch, 'divider');
      }
      for (const ch of [...wrap.children]) {
        if (ch === box) continue;
        if (ch.getAttribute('aria-hidden') === 'true') mark(ch, 'measure');
        else mark(ch, 'attachments');
      }
      updateComposer(box);
    } else if (main) {
      footer = [...main.children].find(c => c.getAttribute('data-wu') === 'footer') || main.lastElementChild;
      if (footer && footer.tagName === 'DIV') {
        mark(footer, 'footer');
        mark(footer.firstElementChild, 'footer-inner');
      }
    }
    flag(root, 'data-wu-collapsed', !!footer && !box);

    let subWrap = null;
    if (main) {
      const hide = $('[aria-label="Hide subtitles"]', main);
      if (hide) {
        const sub = mark(hide.parentElement, 'subtitle');
        subWrap = mark(sub.parentElement, 'subtitle-wrap');
      } else {
        subWrap = $('[data-wu="subtitle-wrap"]', main);
        if (!subWrap) {
          const children = [...main.children];
          const f = children.indexOf(footer);
          if (f > 0 && children[f-1].tagName === 'DIV' && children[f-1].getAttribute('data-wu') !== 'life') {
            subWrap = mark(children[f-1], 'subtitle-wrap');
          }
        }
      }
    }

    if (main) {
      const mr = main.getBoundingClientRect();
      setVar('--wu-main-left', mr.left);
      setVar('--wu-main-width', mr.width);
      setVar('--wu-main-right', Math.max(0, innerWidth - mr.right));
    }
    let footerHeight = 38;
    if (footer) {
      observe(footer);
      if (box) footerHeight = footer.getBoundingClientRect().height;
      else footerHeight = 24;
    }
    setVar('--wu-footer-height', footerHeight);
    if (subWrap) observe(subWrap);
    if (life) observe(life);

    for (const footer of $$('.chakra-drawer__footer')) {
      if ($('.chakra-tabs__root', footer.parentElement)) {
        const bs = $$('button', footer);
        if (bs.length === 2) flag(bs[1], 'data-wu-primary', true);
      }
    }
    for (const b of $$('[role="dialog"] button.chakra-button')) {
      if (b.children.length === 2 && b.firstElementChild.children.length === 2 &&
          b.lastElementChild.querySelector('svg') && b.firstElementChild.querySelector('p')) {
        flag(b, 'data-wu-list-button', true);
      }
    }
    for (const list of $$('.cs-message-list__scroll-wrapper')) {
      const first = list.firstElementChild;
      if (first && first.tagName === 'DIV' && !first.children.length && !first.classList.contains('cs-message-list__scroll-to')) {
        flag(first, 'data-wu-empty', true);
      }
    }

    syncAvatarUI();

    // Theme secondary panels, including portalled dialogs and dynamically loaded content.
    for (const panel of $$('[data-wu="sidebar"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .chakra-popover__content, .chakra-tooltip__content, [id^="toast-group"], [data-wu="subtitle-wrap"] > :not([data-wu="subtitle"])')) {
      recolor(panel);
      for (const el of panel.querySelectorAll('*')) recolor(el);
    }

    const topEl = life && !lifeHidden && !(mobile && menuOpen) ? life.getBoundingClientRect() : null;
    let bottom = innerHeight - 8 - footerHeight;
    if (footer && box) bottom = footer.getBoundingClientRect().top;
    if (subWrap && subWrap.getBoundingClientRect().height > 0) bottom = Math.min(bottom, subWrap.getBoundingClientRect().top);
    const statusRect = $('[data-wu="status-wrap"]')?.getBoundingClientRect();
    const top = topEl ? topEl.bottom + 6 : (statusRect && statusRect.bottom > 0 ? statusRect.bottom + 6 : 44);
    const layout = {
      top: Math.max(44, top),
      bottom: Math.max(120, bottom - 6),
      left: main ? main.getBoundingClientRect().left : 0,
      width: main ? main.getBoundingClientRect().width : innerWidth
    };
    const key = JSON.stringify([Math.round(layout.top),Math.round(layout.bottom),Math.round(layout.left),Math.round(layout.width),innerWidth,innerHeight]);
    window.__waifuLayout = layout;
    if (key !== lastLayout) {
      lastLayout = key;
      window.dispatchEvent(new CustomEvent('waifu-layout', {detail:layout}));
    }
  }

  function schedule() {
    if (!scheduled) { scheduled = true; requestAnimationFrame(sync); }
  }

  function start() {
    const mo = new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'attributes') {
          const t = r.target;
          if (r.attributeName === 'style' && t === root) continue;
          if (r.attributeName === 'style' && t instanceof HTMLElement && t.parentElement && t.parentElement.getAttribute('data-wu') === 'composer' && t.tagName === 'TEXTAREA') continue;
        }
        schedule();
        break;
      }
    });
    mo.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['class','style','aria-label','hidden','data-state','src','disabled']});
    document.addEventListener('input', e => {
      if (e.target instanceof HTMLTextAreaElement && e.target.parentElement?.getAttribute('data-wu') === 'composer') {
        updateComposer(e.target.parentElement);
        schedule();
      }
    }, true);
    document.addEventListener('pointermove', e => {
      const life = $('[data-wu="life"]');
      if (life && life.contains(e.target) && life.style.left && e.buttons) {
        lifeMoved = true;
        schedule();
      }
    }, true);
    document.addEventListener('pointerdown', e => {
      const life = $('[data-wu="life"]');
      if (!life || !life.contains(e.target)) return;
      const initial = life.style.left + ',' + life.style.top;
      const check = () => {
        if (life.style.left && life.style.left + ',' + life.style.top !== initial) {
          lifeMoved = true; schedule();
        }
      };
      document.addEventListener('pointerup', () => setTimeout(check, 0), {once:true});
    }, true);
    window.addEventListener('resize', schedule);
    document.addEventListener('transitionend', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    document.addEventListener('reset', schedule, true);
    let previous = '';
    setInterval(() => {
      const box = $('[data-wu="composer"]');
      const text = box && $('textarea', box);
      const value = text ? text.value : '';
      if (value !== previous) { previous = value; schedule(); }
    }, 100);
    sync();
    if (document.fonts) document.fonts.ready.then(() => { fontFamily=''; schedule(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
