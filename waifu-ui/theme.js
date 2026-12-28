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
    if (el.closest('[data-wu="composer"], [data-wu="life"], [data-wu="zoom"], [data-wu="subtitle"], [data-wu="status"]')) return;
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

    const life = mark($('[data-testid="life-state-widget"]'), 'life');
    if (life) {
      const header = mark(life.firstElementChild, 'life-header');
      const detailed = $$(':scope > div', life).length > 2;
      flag(life, 'data-wu-detailed', detailed);
      const sig = (life.style.left || '') + ',' + (life.style.top || '');
      if (lifeInitial === null) lifeInitial = sig;
      // Default placement is always the approved top-left position.
      // Subsequent user dragging remains available.
      if (life.hasAttribute('data-wu-dragging')) lifeMoved = true;
      flag(life, 'data-wu-moved', lifeMoved && !!life.style.left);
      if (header) mark($('button', header), 'life-refresh');
    }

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

    // Theme secondary panels, including portalled dialogs and dynamically loaded content.
    for (const panel of $$('[data-wu="sidebar"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .chakra-popover__content, .chakra-tooltip__content, [id^="toast-group"], [data-wu="subtitle-wrap"] > :not([data-wu="subtitle"])')) {
      recolor(panel);
      for (const el of panel.querySelectorAll('*')) recolor(el);
    }

    const topEl = life && !(mobile && menuOpen) ? life.getBoundingClientRect() : null;
    let bottom = innerHeight - 8 - footerHeight;
    if (footer && box) bottom = footer.getBoundingClientRect().top;
    if (subWrap && subWrap.getBoundingClientRect().height > 0) bottom = Math.min(bottom, subWrap.getBoundingClientRect().top);
    const top = topEl && !lifeMoved ? topEl.bottom + 6 : 85;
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
