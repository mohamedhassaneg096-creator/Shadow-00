import { ICONS } from './icons';
import type {
  AccentTone,
  PaletteColors,
  ReelComposition,
  StoryboardScene,
  WordTiming,
} from '../types/mobda3';

const W = 720;
const H = 1280;
const CX = 360;
const CY = 467;
const SVG_NS = 'http://www.w3.org/2000/svg';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const seg = (t: number, t0: number, t1: number): number =>
  t1 <= t0 ? (t >= t0 ? 1 : 0) : clamp((t - t0) / (t1 - t0));

const E = {
  outCubic: (t: number): number => 1 - Math.pow(1 - t, 3),
  inCubic: (t: number): number => t * t * t,
  inOut: (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  outBack: (t: number): number =>
    1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2),
};

const an = (
  t: number,
  t0: number,
  dur: number,
  ease: (x: number) => number = E.outCubic
): number => ease(seg(t, t0, t0 + dur));

const hitK = (t: number, targetT: number): number =>
  E.outCubic(seg(t, targetT - 0.05, targetT + 0.19));

function S<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | undefined> = {},
  parent?: Element | null
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  parent?: Element | null,
  html?: string | null
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html != null) node.innerHTML = html;
  if (parent) parent.appendChild(node);
  return node;
}

function op(node: Element, v: number): void {
  const htmlNode = node as HTMLElement;
  if (v <= 0.002) {
    htmlNode.style.display = 'none';
    return;
  }
  htmlNode.style.display = '';
  htmlNode.style.opacity = v >= 0.999 ? '' : v.toFixed(3);
}

const P2 = (pts: number[][]): string =>
  pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

const esc = (s: unknown): string =>
  String(s ?? '').replace(
    /[&<>"]/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] || ch
  );

const sanitizeSvg = (raw: string): string =>
  String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(href\s*=\s*")(?:javascript:|https?:)[^"]*"/gi, '$1#"');

function svgRoot(parent: Element, extraCls = ''): SVGSVGElement {
  return S('svg', {
    class: `fill${extraCls ? ` ${extraCls}` : ''}`,
    viewBox: `0 0 ${W} ${H}`,
  }, parent);
}

function drawIcon(
  parent: Element,
  name: string | undefined,
  cx: number,
  cy: number,
  size: number,
  extra: Record<string, string | number> = {}
): SVGUseElement {
  const resolved = name && ICONS[name] ? name : 'question';
  const attrs: Record<string, string | number> = {
    href: `#i-${resolved}`,
    x: cx - size / 2,
    y: cy - size / 2,
    width: size,
    height: size,
    ...extra,
  };
  return S('use', attrs, parent);
}

function badge(
  parent: Element,
  iconName: string | undefined,
  cx: number,
  cy: number,
  r: number,
  opts: { bg?: string; ring?: string; glow?: string; tone?: string } = {}
): SVGGElement {
  const g = S('g', {}, parent);
  S(
    'circle',
    {
      cx,
      cy,
      r,
      class: `${opts.bg || 'el'} ${opts.ring ? `s${opts.ring}` : 'stx2'}`,
      'stroke-width': opts.ring ? 3 : 1.6,
    },
    g
  );
  if (opts.glow) {
    S(
      'circle',
      {
        cx,
        cy,
        r: r * 0.8,
        class: opts.glow,
        opacity: 0.12,
        filter: 'url(#glow)',
      },
      g
    );
  }
  const resolved = iconName && ICONS[iconName] ? iconName : 'question';
  drawIcon(g, resolved, cx, cy, ICONS[resolved] ? r * 1.45 : r * 1.12);
  return g;
}

type CamKeyframe = [number, number, number, number, number]; // [t0, dur, cx, cy, zoom]

function camAt(t: number, start: number[], moves: CamKeyframe[]): number[] {
  const cur = start.slice();
  for (const m of moves) {
    if (t <= m[0]) break;
    const p = E.inOut(seg(t, m[0], m[0] + m[1]));
    cur[0] = lerp(cur[0], m[2], p);
    cur[1] = lerp(cur[1], m[3], p);
    cur[2] = Math.exp(lerp(Math.log(cur[2]), Math.log(m[4]), p));
  }
  return cur;
}

function setCam(node: Element, cam: number[]): void {
  node.setAttribute(
    'transform',
    `translate(${CX} ${CY}) scale(${cam[2].toFixed(5)}) translate(${(-cam[0]).toFixed(2)} ${(-cam[1]).toFixed(2)})`
  );
}

type AnchorMode = 'c' | 'r' | 'tr' | 'l';

interface AnchoredDiv extends HTMLDivElement {
  _anchorTransform?: string;
}

function textBox(
  parent: Element,
  cls: string,
  x: number,
  y: number,
  html: string,
  anchor: AnchorMode = 'c'
): AnchoredDiv {
  const d = el('div', `tx ${cls}`, parent, html) as AnchoredDiv;
  d.style.left = `${x}px`;
  d.style.top = `${y}px`;
  const tr = {
    c: 'translate(-50%,-50%)',
    r: 'translate(-100%,-50%)',
    tr: 'translate(-100%,0)',
    l: 'translate(0,-50%)',
  }[anchor];
  d.style.transform = tr;
  d._anchorTransform = tr;
  return d;
}

function stT(node: AnchoredDiv, v: number, dy = 0, scale = 1): void {
  op(node, v);
  if (v > 0.002) {
    node.style.transform = `${node._anchorTransform || ''} translateY(${dy.toFixed(2)}px) scale(${scale.toFixed(4)})`;
  }
}

interface PointerLabelObj {
  g: SVGGElement;
  ln: SVGPolylineElement;
  dot: SVGCircleElement;
  tx: SVGTextElement;
  L: number;
}

function createLabel(
  parent: Element,
  text: string,
  x: number,
  y: number,
  pts: number[][],
  opts: { cls?: string; sw?: number; dr?: number; fs?: number } = {}
): PointerLabelObj {
  const g = S('g', {}, parent);
  const cls = opts.cls || 'tx';
  const ln = S(
    'polyline',
    {
      points: P2(pts),
      fill: 'none',
      class: `s${cls}`,
      'stroke-width': opts.sw || 1.3,
      'stroke-linejoin': 'round',
    },
    g
  );
  const endPt = pts[pts.length - 1];
  const dot = S(
    'circle',
    {
      cx: endPt[0],
      cy: endPt[1],
      r: opts.dr || 3.2,
      class: cls,
    },
    g
  );
  const tx = S(
    'text',
    {
      x,
      y,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      'font-size': (opts.fs || 20).toFixed(2),
      class: `${cls} lbl`,
      direction: 'rtl',
    },
    g
  );
  tx.textContent = text;
  let L = 0;
  for (let i = 1; i < pts.length; i++) {
    L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  ln.setAttribute('stroke-dasharray', (L + 1).toFixed(1));
  return { g, ln, dot, tx, L: L + 1 };
}

function showLabel(
  obj: PointerLabelObj,
  t: number,
  tIn: number,
  tOut: number | null = null
): void {
  const p = hitK(t, tIn);
  const out = tOut != null ? an(t, tOut, 0.25) : 0;
  op(obj.g, p > 0 ? 1 - out : 0);
  obj.tx.style.opacity = p.toFixed(3);
  obj.ln.setAttribute(
    'stroke-dashoffset',
    (obj.L * (1 - an(t, tIn - 0.05, 0.4))).toFixed(1)
  );
  op(obj.dot, an(t, tIn + 0.2, 0.15));
}

function popIn(
  node: Element,
  t: number,
  tIn: number,
  tOut: number | null = null
): number {
  const p = hitK(t, tIn);
  const o = tOut != null ? 1 - an(t, tOut, 0.25) : 1;
  op(node, p * o);
  return p;
}

const ringCirc = (r: number): number => 2 * Math.PI * r;

function createIconBox(parent: Element, iconName: string | undefined): SVGGElement {
  const g = S('g', {}, parent);
  S(
    'rect',
    {
      x: 532,
      y: 108,
      width: 100,
      height: 100,
      rx: 4,
      class: 'card stx2',
      'stroke-width': 2,
    },
    g
  );
  drawIcon(g, iconName || 'question', 582, 158, 76);
  return g;
}

function foHtml(
  parent: Element,
  x: number,
  y: number,
  w: number,
  h: number,
  cls: string,
  text: string
): HTMLDivElement {
  const fo = S('foreignObject', { x, y, width: w, height: h }, parent);
  const div = el('div', `tx ${cls}`, fo, esc(text));
  div.setAttribute('xmlns', XHTML_NS);
  return div;
}

const safeTone = (t?: string): string =>
  t && ['a', 'b', 'o', 'g', 'tx', 'tx2'].includes(t) ? t : 'a';

const DIM_ALPHA = 0.22;
function revealNode(
  node: Element,
  t: number,
  targetT: number,
  dy = 14,
  baseAlpha = DIM_ALPHA
): number {
  const p = hitK(t, targetT);
  op(node, baseAlpha + (1 - baseAlpha) * p);
  (node as HTMLElement).style.transform = `translateY(${((1 - p) * dy).toFixed(1)}px)`;
  return p;
}

// Anatomical organ paths matching exact 720x1280 stage coordinates
const ORGANS: Record<string, { c: [number, number]; d: string; tone: string }> = {
  brain: {
    c: [360, 160],
    d: '<ellipse cx="360" cy="162" rx="40" ry="31"/><path d="M360 132v60M336 148c8 4 8 14 0 18M384 148c-8 4-8 14 0 18" fill="none" stroke-width="2.5"/>',
    tone: 'a',
  },
  lungs: {
    c: [360, 360],
    d: '<path d="M342 300c-30 6-46 50-46 96 0 14 12 22 26 16l20-10z"/><path d="M378 300c30 6 46 50 46 96 0 14-12 22-26 16l-20-10z"/>',
    tone: 'b',
  },
  heart: {
    c: [376, 392],
    d: '<path d="M376 420l-26-26a15 15 0 0 1 26-20 15 15 0 0 1 26 20z"/>',
    tone: 'o',
  },
  liver: {
    c: [332, 458],
    d: '<path d="M290 444q50-26 108-6-14 40-100 40z"/>',
    tone: 'a',
  },
  stomach: {
    c: [404, 470],
    d: '<path d="M398 440c20 0 32 14 30 34-2 20-22 28-38 22-10-4-6-14 2-16 10-2 12-14 4-20z"/>',
    tone: 'a',
  },
  kidneys: {
    c: [360, 522],
    d: '<path d="M318 500c-14 0-20 12-20 24s6 24 20 24c8 0 10-6 7-12-3-5-5-7-5-12s2-7 5-12c3-6 1-12-7-12z"/><path d="M402 500c14 0 20 12 20 24s-6 24-20 24c-8 0-10-6-7-12 3-5 5-7 5-12s-2-7-5-12c-3-6-1-12 7-12z"/>',
    tone: 'a',
  },
  intestines: {
    c: [360, 580],
    d: '<rect x="304" y="550" width="112" height="62" rx="22"/><path d="M318 566h84M318 582h84M318 598h84" fill="none" stroke-width="2.5"/>',
    tone: 'a',
  },
  bladder: {
    c: [360, 636],
    d: '<circle cx="360" cy="636" r="16"/>',
    tone: 'b',
  },
  pancreas: {
    c: [378, 500],
    d: '<path d="M336 500q40-14 78-4-4 10-20 12-34 4-58-8z"/>',
    tone: 'a',
  },
  thyroid: {
    c: [360, 250],
    d: '<path d="M346 244q14 14 28 0v12q-14 10-28 0z"/>',
    tone: 'a',
  },
};

const BONES_SVG =
  '<g class="bones" fill="none" stroke-linecap="round"><path d="M360 262V640" stroke-width="10" stroke-dasharray="14 5"/>' +
  [300, 330, 360, 390, 420]
    .map(
      (y) =>
        `<path d="M354 ${y}q-50 0-58 40M366 ${y}q50 0 58 40" stroke-width="5"/>`
    )
    .join('') +
  '<path d="M300 620q60 40 120 0" stroke-width="10"/><path d="M234 300l-40 170-12 150M486 300l40 170 12 150M318 660l-10 220M402 660l10 220" stroke-width="9"/></g>';

const TORSO_PATH =
  'M250 270Q360 248 470 270Q500 280 498 320L470 600Q460 650 440 660L280 660Q260 650 250 600L222 320Q220 280 250 270Z';

interface SceneRuntime {
  ts: (idx: number) => number;
  te: (idx: number) => number;
  words: WordTiming[];
  look: ReelComposition['look'];
  DUR: number;
}

interface SceneRenderer<TState = any> {
  init: (root: HTMLElement, sc: StoryboardScene & { t0: number; t1: number; wEnd: number }, rt: SceneRuntime) => TState;
  draw: (t: number, state: TState, sc: StoryboardScene & { t0: number; t1: number; wEnd: number }, rt: SceneRuntime) => void;
}

const REEL_SCENES: Record<string, SceneRenderer> = {
  intro: {
    init(root, sc, { look }) {
      const svg = svgRoot(root);
      const seriesTag = textBox(root, 'badge', 128, 160, esc(look.series || 'عارف ليه؟'));
      textBox(root, 'cat', 360, 363, esc(look.category || 'علوم'));
      S('line', { x1: 313, y1: 410, x2: 407, y2: 410, class: 'stx2', 'stroke-opacity': 0.6, 'stroke-width': 1.3 }, svg);
      S('line', { x1: 313, y1: 646, x2: 407, y2: 646, class: 'stx2', 'stroke-opacity': 0.6, 'stroke-width': 1.3 }, svg);

      const strip = S('g', {}, svg);
      S('rect', { x: 93, y: 680, width: 534, height: 253, class: 'film sel', 'stroke-width': 3 }, strip);
      const cp = S('clipPath', { id: `strip-${sc.at}` }, S('defs', {}, svg));
      S('rect', { x: 93, y: 680, width: 534, height: 253 }, cp);
      const inner = S('g', { 'clip-path': `url(#strip-${sc.at})` }, strip);

      if (sc.hero?.svg) {
        inner.innerHTML = sanitizeSvg(sc.hero.svg);
      } else {
        S('circle', { cx: 360, cy: 806, r: 95, class: 'a', opacity: 0.12, filter: 'url(#glow)' }, inner);
        const side = (sc.hero?.side || []).slice(0, 2);
        side.forEach((iconName, idx) => {
          badge(inner, iconName, idx ? 196 : 524, 806, 52);
          S(
            'path',
            {
              d: idx ? 'M252 806h40' : 'M468 806h-40',
              class: 'sa',
              'stroke-width': 3,
              'stroke-dasharray': '6 6',
            },
            inner
          );
        });
        drawIcon(inner, sc.hero?.icon || sc.icon || 'lamp', 360, 806, side.length ? 170 : 190);
      }

      const ringCfg = sc.ring;
      const ring = ringCfg
        ? S(
            'circle',
            {
              cx: ringCfg.x ?? 430,
              cy: ringCfg.y ?? 760,
              r: ringCfg.r ?? 30,
              fill: 'none',
              class: 'so',
              'stroke-width': 3.5,
            },
            svg
          )
        : null;
      if (ring && ringCfg) {
        ring.setAttribute('stroke-dasharray', String(ringCirc(ringCfg.r ?? 30)));
      }
      return { strip, ring, seriesTag };
    },
    draw(t, st, sc, { ts }) {
      op(st.strip, an(t, 0, 0.3));
      if (st.ring && sc.ring) {
        const wT = ts(sc.ring.word);
        const r = sc.ring.r ?? 30;
        op(st.ring, hitK(t, wT));
        st.ring.setAttribute(
          'stroke-dashoffset',
          (ringCirc(r) * (1 - an(t, wT - 0.05, 0.4))).toFixed(1)
        );
      }
    },
  },

  question: {
    init(root, sc) {
      const svg = svgRoot(root);
      const g = S('g', {}, svg);
      S('rect', { x: 351, y: 282, width: 18, height: 12, rx: 2, class: 'tx2' }, g);
      S('rect', { x: 357, y: 292, width: 6, height: 10, class: 'tx2' }, g);
      S('circle', { cx: 360, cy: 505, r: 200, fill: 'none', class: 'sel', 'stroke-width': 9 }, g);
      S('circle', { cx: 360, cy: 505, r: 190, class: 'film' }, g);
      S('circle', { cx: 360, cy: 505, r: 90, class: 'a', opacity: 0.1, filter: 'url(#glow)' }, g);
      const ic = sc.icon || 'question';
      drawIcon(g, ic, 360, 505, ICONS[ic] ? 230 : 190);
      const ring = S(
        'circle',
        {
          cx: 360,
          cy: 505,
          r: 200,
          fill: 'none',
          class: 'sa',
          'stroke-width': 5,
          transform: 'rotate(-90 360 505)',
          'stroke-linecap': 'round',
        },
        g
      );
      ring.setAttribute('stroke-dasharray', String(ringCirc(200)));
      return { g, ring };
    },
    draw(t, st, sc, { ts }) {
      st.g.style.transformOrigin = '360px 505px';
      st.g.style.transform = `scale(${lerp(0.94, 1, an(t, sc.t0, 0.6)).toFixed(4)})`;
      const wt = ts(sc.wEnd - 1);
      op(st.ring, hitK(t, wt));
      st.ring.setAttribute(
        'stroke-dashoffset',
        (ringCirc(200) * (1 - 0.999 * an(t, wt - 0.05, 0.9, E.inOut))).toFixed(1)
      );
    },
  },

  world: {
    init(root, sc, { ts }) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      world.innerHTML = sanitizeSvg(sc.svg || '');

      const items = [...world.querySelectorAll('[data-word],[data-until],[data-draw-word]')].map(
        (node) => {
          const item = {
            e: node,
            in: node.hasAttribute('data-word') ? Number(node.getAttribute('data-word')) : null,
            out: node.hasAttribute('data-until') ? Number(node.getAttribute('data-until')) : null,
            draw: node.hasAttribute('data-draw-word')
              ? Number(node.getAttribute('data-draw-word'))
              : null,
          };
          if (item.draw != null) {
            node.setAttribute('pathLength', '1');
            node.setAttribute('stroke-dasharray', '1');
          }
          return item;
        }
      );

      const cams = (sc.camera || [])
        .filter((c) => Number.isFinite(Number(c.word)))
        .sort((a, b) => a.word - b.word);

      const firstCam =
        cams.length && Number(cams[0].word) <= sc.at
          ? [Number(cams[0].cx) || CX, Number(cams[0].cy) || CY, Number(cams[0].zoom) || 1]
          : [CX, CY, 1];

      const moves: CamKeyframe[] = [
        [sc.t0, 0.8, firstCam[0], firstCam[1], firstCam[2]],
        ...cams
          .filter((c) => Number(c.word) > sc.at)
          .map(
            (c): CamKeyframe => [
              ts(Number(c.word)) - 0.3,
              0.75,
              Number(c.cx) || CX,
              Number(c.cy) || CY,
              clamp(Number(c.zoom) || 1, 0.5, 4),
            ]
          ),
      ];
      const start = [firstCam[0], firstCam[1], firstCam[2] * 1.06];
      const lblGroup = S('g', {}, world);
      const labels = (sc.labels || []).map((lb) => {
        const cam = camAt(ts(Number(lb.word)) + 0.5, start, moves);
        const to = Array.isArray(lb.to) ? lb.to : [lb.x, lb.y + 40];
        return {
          o: createLabel(
            lblGroup,
            lb.text,
            Number(lb.x),
            Number(lb.y),
            [
              [Number(lb.x), Number(lb.y) + 14 / cam[2]],
              [Number(to[0]), Number(to[1])],
            ],
            {
              fs: (lb.size || 20) / cam[2],
              cls: lb.color || 'tx2',
              sw: 1.3 / cam[2],
              dr: 3.2 / cam[2],
            }
          ),
          word: Number(lb.word),
          until: lb.until != null ? Number(lb.until) : null,
        };
      });

      const box = sc.iconBox ? createIconBox(S('g', {}, svg), sc.iconBox.name) : null;
      return { world, items, moves, start, labels, box };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.world, camAt(t, st.start, st.moves));
      for (const it of st.items) {
        let a = 1;
        if (it.in != null) a *= hitK(t, ts(it.in));
        if (it.out != null) a *= 1 - an(t, ts(it.out), 0.25);
        if (it.in != null || it.out != null) op(it.e, a);
        if (it.draw != null) {
          it.e.setAttribute(
            'stroke-dashoffset',
            (1 - an(t, ts(it.draw) - 0.05, 0.6, E.outCubic)).toFixed(4)
          );
        }
      }
      for (const lb of st.labels) {
        showLabel(lb.o, t, ts(lb.word), lb.until != null ? ts(lb.until) : null);
      }
      if (st.box && sc.iconBox) {
        popIn(st.box, t, ts(sc.iconBox.word));
      }
    },
  },

  concept: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      S('circle', { cx: 360, cy: 440, r: 175, class: 'card stx2', 'stroke-width': 2.5 }, world);
      S('circle', { cx: 360, cy: 440, r: 175, fill: 'url(#hatch)' }, world);
      S('circle', { cx: 360, cy: 440, r: 110, class: 'a', opacity: 0.1, filter: 'url(#glow)' }, world);
      const ic = sc.icon || 'question';
      drawIcon(world, ic, 360, 440, ICONS[ic] ? 250 : 210);

      const slots = [
        [150, 205, 250, 300],
        [570, 205, 470, 300],
        [360, 740, 360, 618],
      ];
      const items = (sc.items || []).slice(0, 3).map((it, idx) => {
        const [x, y, tx, ty] = slots[idx];
        const g = S('g', {}, world);
        if (it.icon) badge(g, it.icon, x, y - 34, 40);
        const l = createLabel(
          g,
          String(it.text || it.label || ''),
          x,
          y + (it.icon ? 30 : 0),
          [
            [x, y + (it.icon ? 46 : 16)],
            [tx, ty],
          ],
          { fs: 22, cls: it.color || 'tx' }
        );
        return { g, l, word: Number(it.word ?? sc.at) };
      });
      const box = sc.iconBox ? createIconBox(S('g', {}, svg), sc.iconBox.name) : null;
      return { world, items, box };
    },
    draw(t, st, sc, { ts }) {
      const z =
        lerp(1.04, 1, an(t, sc.t0, 0.9, E.outCubic)) *
        lerp(1, 1.05, seg(t, sc.t0 + 0.9, sc.t1));
      setCam(st.world, [360, 470, z]);
      for (const it of st.items) {
        const p = hitK(t, ts(it.word));
        op(it.g, p > 0 ? 1 : 0);
        showLabel(it.l, t, ts(it.word));
      }
      if (st.box && sc.iconBox) {
        popIn(st.box, t, ts(sc.iconBox.word));
      }
    },
  },

  process: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      const steps = (sc.steps || []).slice(0, 4);
      const n = Math.max(1, steps.length);
      const stepH = 600 / n;
      const startY = 140 + stepH / 2 - 50;

      const nodes = steps.map((step, idx) => {
        const y = startY + idx * stepH;
        const g = S('g', {}, world);
        const card = S(
          'rect',
          { x: 150, y: y - 52, width: 420, height: 104, rx: 14, class: 'card stx2', 'stroke-width': 2.5 },
          g
        );
        badge(g, step.icon || 'arrow', 508, y, 38);
        foHtml(g, 206, y - 46, 252, 92, 'steplbl', String(step.text || ''));
        const num = S(
          'text',
          {
            x: 182,
            y,
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
            'font-size': 22,
            'font-weight': 700,
            class: 'a',
          },
          g
        );
        num.textContent = String(idx + 1);
        const arrow = idx
          ? S(
              'path',
              {
                d: `M360 ${y - stepH + 54} V${y - 58}`,
                class: 'sa',
                'stroke-width': 3,
                'stroke-linecap': 'round',
                pathLength: 1,
                'stroke-dasharray': 1,
              },
              world
            )
          : null;
        return { g, card, arrow, y, word: Number(step.word ?? sc.at) };
      });
      return { world, nodes };
    },
    draw(t, st, _sc, { ts }) {
      let activeIdx = 0;
      st.nodes.forEach((nd: any, idx: number) => {
        const wt = ts(nd.word);
        const p = hitK(t, wt);
        op(nd.g, p);
        nd.g.style.transform = `translateY(${((1 - p) * 14).toFixed(1)}px)`;
        if (t >= wt - 0.05) activeIdx = idx;
        if (nd.arrow) {
          nd.arrow.setAttribute(
            'stroke-dashoffset',
            (1 - an(t, wt - 0.3, 0.35)).toFixed(3)
          );
        }
        const isCurrent =
          t >= wt - 0.05 &&
          (idx === st.nodes.length - 1 || t < ts(st.nodes[idx + 1].word) - 0.05);
        nd.card.setAttribute('class', isCurrent ? 'card sa' : 'card stx2');
      });
      const focusNd = st.nodes[activeIdx];
      setCam(st.world, [
        360,
        st.nodes.length > 3 && focusNd ? lerp(470, focusNd.y, 0.45) : 470,
        st.nodes.length > 3 ? 1.08 : 1,
      ]);
    },
  },

  compare: {
    init(root, sc) {
      const svg = svgRoot(root, 'compare');
      const makeCard = (side: 'left' | 'right', cx: number) => {
        const cfg = sc[side] || ({} as { icon?: string; text?: string; word?: number });
        const g = S('g', {}, svg);
        S('rect', { x: cx - 128, y: 220, width: 256, height: 470, rx: 14, class: 'card stx2', 'stroke-width': 2.5 }, g);
        badge(g, cfg.icon || 'question', cx, 380, 92);
        foHtml(g, cx - 118, 500, 236, 150, 'cmp', String(cfg.text || ''));
        return { g, word: Number(cfg.word ?? sc.at) };
      };
      const L = makeCard('left', 222);
      const R = makeCard('right', 498);
      const wrongCx = sc.wrong === 'left' ? 222 : sc.wrong === 'right' ? 498 : null;
      const xMark =
        wrongCx != null
          ? S(
              'path',
              {
                d: `M${wrongCx - 26} 254 l52 52 M${wrongCx + 26} 254 l-52 52`,
                class: 'so',
                'stroke-width': 7,
                'stroke-linecap': 'round',
                fill: 'none',
              },
              svg
            )
          : null;
      const rightCx = wrongCx != null ? (wrongCx === 222 ? 498 : 222) : null;
      const vMark =
        rightCx != null
          ? S(
              'path',
              {
                d: `M${rightCx - 28} 280 l18 18 l38 -40`,
                class: 'sg',
                'stroke-width': 7,
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
                fill: 'none',
              },
              svg
            )
          : null;
      return { L, R, xMark, vMark };
    },
    draw(t, st, sc, { ts }) {
      for (const side of [st.L, st.R]) {
        const p = hitK(t, ts(side.word));
        op(side.g, p);
        side.g.style.transform = `translateY(${((1 - p) * 16).toFixed(1)}px)`;
      }
      const verdictT = ts(sc.verdictWord ?? Math.max(st.L.word, st.R.word));
      if (st.xMark) {
        popIn(st.xMark, t, sc.wrongWord != null ? ts(sc.wrongWord) : verdictT);
      }
      if (st.vMark) {
        popIn(st.vMark, t, verdictT);
      }
    },
  },

  stat: {
    init(root, sc) {
      const svg = svgRoot(root, 'compare');
      const g = S('g', {}, svg);
      const kind = sc.kind || 'big';
      const cls = sc.color || (kind === 'waffle' ? 'o' : 'a');
      const state: any = { g, kind, cls, cells: null, bar: null };

      if (sc.icon) badge(g, sc.icon, 360, 230, 70);

      if (kind === 'waffle') {
        state.cells = [];
        for (let r = 0; r < 10; r++) {
          for (let c = 0; c < 10; c++) {
            state.cells.push(
              S('rect', { x: 250 + c * 22, y: 360 + r * 22, width: 19, height: 19, rx: 2, class: 'el' }, g)
            );
          }
        }
      }
      if (kind === 'bar') {
        S('rect', { x: 112, y: 500, width: 497, height: 34, class: 'el stx2', 'stroke-width': 2 }, g);
        state.bar = S('rect', { x: 113, y: 501, height: 32, class: cls }, g);
      }

      state.num = S(
        'text',
        {
          x: 360,
          y: kind === 'waffle' ? 650 : kind === 'bar' ? 610 : 470,
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
          'font-size': kind === 'big' || kind === 'counter' ? 120 : 76,
          'font-weight': 700,
          class: cls,
          direction: 'ltr',
        },
        g
      );

      if (sc.label) {
        foHtml(
          g,
          110,
          kind === 'waffle' ? 700 : kind === 'bar' ? 660 : 560,
          500,
          70,
          'statlbl',
          sc.label
        );
      }
      return state;
    },
    draw(t, st, sc, { ts }) {
      const wt = ts(sc.word ?? sc.at);
      const start = Math.min(sc.t0 + 0.3, wt - 0.6);
      const p = an(t, start, Math.max(0.3, wt - start), E.outCubic);
      const rawVal = Number(sc.value) || 0;
      const val = rawVal * (st.kind === 'big' ? 1 : p);
      const unit = sc.unit || '';
      op(st.g, an(t, sc.t0, 0.35));
      const dec = Number.isInteger(rawVal) ? 0 : 1;
      st.num.textContent =
        (st.kind === 'big' ? String(sc.value ?? '') : Number(val.toFixed(dec)).toLocaleString('en-US')) +
        unit;
      st.num.style.opacity = (st.kind === 'big' ? hitK(t, wt) : 1).toFixed(3);
      if (st.cells) {
        const filled = Math.round(clamp(rawVal, 0, 100) * p);
        st.cells.forEach((cell: SVGRectElement, idx: number) =>
          cell.setAttribute('class', idx < filled ? st.cls : 'el')
        );
      }
      if (st.bar) {
        st.bar.setAttribute('width', (495 * clamp(val / 100)).toFixed(1));
      }
    },
  },

  symbol: {
    init(root, sc) {
      const s = sc.symbol || '؟';
      const isLatin = /^[A-Za-z0-9%.,+-]+$/.test(s);
      const sym = textBox(root, `sym ${isLatin ? 'sym-l' : ''}`, 360, 430, esc(s));
      const sub = sc.sub ? textBox(root, 'symsub', 360, 600, esc(sc.sub)) : null;
      return { sym, sub };
    },
    draw(t, st, sc, { ts }) {
      const atT = ts(sc.at);
      const p = hitK(t, atT);
      stT(st.sym, p, 0, lerp(0.8, 1, an(t, atT - 0.05, 0.5, E.outBack)));
      if (st.sub) {
        const subP = hitK(t, ts(sc.subWord ?? sc.at));
        stT(st.sub, subP, (1 - subP) * 10);
      }
    },
  },

  recap: {
    init(root, sc, { words, look }) {
      const svg = svgRoot(root);
      const mark = S('g', {}, svg);
      S('circle', { cx: 200, cy: 166, r: 11, fill: 'none', class: 'sa', 'stroke-width': 2.4 }, mark);
      S('rect', { x: 196, y: 150, width: 8, height: 4, class: 'a' }, mark);
      S('circle', { cx: 200, cy: 166, r: 3.5, class: 'a' }, mark);

      const badgeNode = textBox(root, 'badge', 140, 166, esc(look.series || 'عارف ليه؟'));
      const titleBox = textBox(root, 'rc-title', 626, 222, '', 'tr');
      const fromIdx = sc.titleFrom ?? sc.at;
      const tws: Array<HTMLSpanElement & { _i?: number }> = [];
      for (let i = fromIdx; i < sc.wEnd; i++) {
        if (!words[i]) continue;
        const wSpan = el('span', 'w', titleBox, esc(words[i].w)) as HTMLSpanElement & { _i?: number };
        if (i < sc.wEnd - 1) wSpan.style.marginInlineEnd = '.26em';
        wSpan._i = i;
        tws.push(wSpan);
      }

      const strip = S('g', {}, svg);
      S('rect', { x: 94, y: 314, width: 532, height: 266, class: 'card sel', 'stroke-width': 2 }, strip);
      const icons = (sc.icons || []).slice(0, 4);
      const n = Math.max(1, icons.length);
      icons.forEach((iconName, idx) => {
        const cx = 94 + (532 * (idx + 0.5)) / n;
        badge(strip, iconName, cx, 430, 64);
        S('circle', { cx: cx + 48, cy: 380, r: 13, class: 'card stx2', 'stroke-width': 1.8 }, strip);
        const num = S(
          'text',
          { x: cx + 48, y: 381, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 14, class: 'tx' },
          strip
        );
        num.textContent = String(idx + 1);
        if (n > 1 && idx < n - 1) {
          S(
            'path',
            {
              d: `M${cx + 76} 430 h${532 / n - 152}`,
              class: 'sa',
              'stroke-width': 2.5,
              'stroke-dasharray': '6 6',
            },
            strip
          );
        }
      });

      const items: Array<HTMLElement | SVGElement> = [mark, badgeNode, strip];
      if (sc.stat?.big) {
        const bigBox = textBox(root, 'rc-99', 626, 690, esc(sc.stat.big), 'r');
        bigBox.style.direction = 'ltr';
        items.push(
          bigBox,
          textBox(root, 'rc-stat', 380, 690, esc(sc.stat.text || '').replace(/\n/g, '<br>'), 'r')
        );
      }
      S('line', { x1: 94, y1: 780, x2: 626, y2: 780, class: 'stx2', 'stroke-opacity': 0.5, 'stroke-width': 1.3 }, svg);
      items.push(
        textBox(
          root,
          'rc-list',
          626,
          800,
          (sc.points || [])
            .slice(0, 3)
            .map((p, i) => `<p>${i + 1}. ${esc(p)}</p>`)
            .join(''),
          'tr'
        )
      );
      if (sc.extra) {
        items.push(textBox(root, 'rc-extra', 626, 1010, `معلومة زيادة: ${esc(sc.extra)}`, 'tr'));
      }
      return { tws, items };
    },
    draw(t, st, sc, { ts }) {
      st.items.forEach((item: HTMLElement | SVGElement, idx: number) => {
        item.style.opacity = an(t, sc.t0 + 0.1 + Math.min(idx, 8) * 0.07, 0.4).toFixed(3);
      });
      for (const wSpan of st.tws) {
        const p = hitK(t, ts(wSpan._i));
        wSpan.style.opacity = p.toFixed(3);
        wSpan.style.transform = `translateY(${((1 - p) * 8).toFixed(1)}px)`;
      }
    },
  },

  body: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      const drawBody = (cls: string, strokeW: number) => {
        const g = S('g', { class: cls }, world);
        S('circle', { cx: 360, cy: 168, r: 58 + strokeW / 2 }, g);
        S('rect', { x: 338 - strokeW / 2, y: 222, width: 44 + strokeW, height: 50 }, g);
        S('path', { d: TORSO_PATH, 'stroke-width': strokeW || 0.01, 'stroke-linejoin': 'round' }, g);
        for (const arm of ['M236 292L194 470L182 620', 'M484 292L526 470L538 620']) {
          S(
            'path',
            { d: arm, fill: 'none', 'stroke-width': 44 + strokeW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
            g
          );
        }
        for (const leg of ['M314 650L304 900', 'M406 650L416 900']) {
          S('path', { d: leg, fill: 'none', 'stroke-width': 66 + strokeW, 'stroke-linecap': 'round' }, g);
        }
        return g;
      };
      drawBody('tx2 stx2', 7);
      const fill = drawBody('skin sskin', 0);

      const tint = S('g', { opacity: 0 }, world);
      const tintTone = safeTone(sc.tint?.tone);
      S('path', { d: TORSO_PATH, class: tintTone, opacity: 0.35 }, tint);
      S('circle', { cx: 360, cy: 168, r: 58, class: tintTone, opacity: 0.35 }, tint);

      const bones = S('g', { class: 'stx', opacity: 0 }, world);
      bones.innerHTML = BONES_SVG;

      const vessels = S('g', { opacity: 0 }, world);
      vessels.innerHTML =
        '<path d="M376 392C376 300 360 280 360 200M376 392C300 380 230 420 200 600M376 392C440 380 500 420 530 600M376 392C340 520 320 600 310 880M376 392C390 520 400 600 410 880" fill="none" class="so" stroke-width="5" stroke-linecap="round"/>';

      const organGroups: Record<string, SVGGElement> = {};
      for (const [name, cfg] of Object.entries(ORGANS)) {
        const og = S('g', { class: 'el stx2', 'stroke-width': 2, opacity: 0.28 }, world);
        og.innerHTML = cfg.d;
        organGroups[name] = og;
      }

      const items = (sc.organs || []).map((org) => {
        const cfg = ORGANS[org.name];
        const tone = safeTone(org.tone || cfg?.tone || 'a');
        const entry: any = {
          o: org,
          word: Number(org.word ?? sc.at),
          t: tone,
          g: cfg ? organGroups[org.name] : org.name === 'bones' ? bones : org.name === 'vessels' || org.name === 'blood' ? vessels : undefined,
          c: cfg?.c,
          l: null as PointerLabelObj | null,
        };
        if (org.label) {
          const center = entry.c || [360, 400];
          const isLeft = center[0] <= 360;
          const lx = isLeft ? 150 : 570;
          entry.l = createLabel(
            world,
            org.label,
            lx,
            center[1] - 70,
            [
              [lx, center[1] - 56],
              [center[0] + (isLeft ? -14 : 14), center[1]],
            ],
            { fs: 22, cls: tone }
          );
        }
        return entry;
      });

      const arrows = S('g', {}, world);
      if (sc.flow) {
        const pts: [number, number][] = [
          [150, 330],
          [570, 330],
          [130, 560],
          [590, 560],
          [250, 820],
          [470, 820],
        ];
        const flowTone = safeTone(sc.flow.tone || (sc.flow.what === 'heat' ? 'o' : 'b'));
        for (const [px, py] of pts) {
          const isOut = sc.flow.dir === 'out';
          const p0 = isOut ? [360 + (px - 360) * 0.45, 440 + (py - 440) * 0.45] : [px, py];
          const p1 = isOut ? [px, py] : [360 + (px - 360) * 0.5, 440 + (py - 440) * 0.5];
          S(
            'path',
            {
              d: `M${p0[0]} ${p0[1]}L${p1[0]} ${p1[1]}`,
              class: `s${flowTone}`,
              'stroke-width': 5,
              'stroke-linecap': 'round',
              'stroke-dasharray': '14 12',
              fill: 'none',
              'data-flow': 1,
            },
            arrows
          );
          const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
          S(
            'path',
            {
              d: `M${p1[0] - 16 * Math.cos(ang - 0.5)} ${p1[1] - 16 * Math.sin(ang - 0.5)}L${p1[0]} ${p1[1]}L${p1[0] - 16 * Math.cos(ang + 0.5)} ${p1[1] - 16 * Math.sin(ang + 0.5)}`,
              class: `s${flowTone}`,
              'stroke-width': 5,
              fill: 'none',
              'stroke-linecap': 'round',
            },
            arrows
          );
        }
      }
      const box = sc.iconBox ? createIconBox(S('g', {}, svg), sc.iconBox.name) : null;
      return { w: world, items, arrows, tint, fill, box };
    },
    draw(t, st, sc, { ts }) {
      const moves: CamKeyframe[] = [[sc.t0, 0.8, 360, 470, 1]];
      for (const it of st.items) {
        const wt = ts(it.word);
        const p = hitK(t, wt);
        if (it.g) {
          const isEl = it.g.getAttribute('class')?.includes('el');
          it.g.setAttribute('opacity', (isEl ? lerp(0.28, 1, p) : p).toFixed(3));
          if (it.c) {
            it.g.setAttribute('class', p > 0.5 ? `${it.t} stx` : 'el stx2');
            const pulse =
              p > 0.5
                ? 1 + 0.05 * Math.sin((t - wt) * 6) * Math.exp(-(t - wt) * 0.8)
                : 1;
            it.g.setAttribute(
              'transform',
              `translate(${it.c[0]} ${it.c[1]}) scale(${pulse.toFixed(4)}) translate(${-it.c[0]} ${-it.c[1]})`
            );
          }
        }
        if (it.l) showLabel(it.l, t, wt);
        if (it.c) moves.push([wt - 0.3, 0.7, it.c[0], it.c[1] + 20, 1.35]);
      }
      if (sc.flow) {
        moves.push([ts(sc.flow.word) - 0.3, 0.7, 360, 480, 1]);
      }
      moves.sort((a, b) => a[0] - b[0]);
      setCam(st.w, camAt(t, [360, 470, 1.06], moves));

      if (sc.flow) {
        const fOp = an(t, ts(sc.flow.word) - 0.05, 0.4);
        op(st.arrows, fOp);
        st.arrows.querySelectorAll('[data-flow]').forEach((node: Element) => {
          node.setAttribute('stroke-dashoffset', (-(t * 60) % 26).toFixed(1));
        });
        if (sc.flow.until != null) {
          op(st.arrows, fOp * (1 - an(t, ts(sc.flow.until), 0.3)));
        }
      }
      if (sc.tint) {
        st.tint.setAttribute('opacity', an(t, ts(sc.tint.word) - 0.05, 0.6).toFixed(3));
      }
      if (st.box && sc.iconBox) {
        popIn(st.box, t, ts(sc.iconBox.word));
      }
    },
  },

  zoom: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      const levels = (sc.levels || []).slice(0, 4);
      const lv: any[] = [];
      let center = [360, 440];
      let R = 230;

      levels.forEach((item, idx) => {
        const g = S('g', {}, world);
        const sw = (3 * R) / 230;
        S('circle', { cx: center[0], cy: center[1], r: R, class: idx % 2 ? 'el' : 'card', stroke: 'none' }, g);
        S('circle', { cx: center[0], cy: center[1], r: R, fill: 'url(#hatch)' }, g);
        S('circle', { cx: center[0], cy: center[1], r: R, fill: 'none', class: 'stx2', 'stroke-width': sw }, g);
        const icPos = [center[0] - R * 0.2, center[1] - R * 0.15];
        S('circle', { cx: icPos[0], cy: icPos[1], r: R * 0.42, class: 'a', opacity: 0.1, filter: 'url(#glow)' }, g);
        drawIcon(g, item.icon, icPos[0], icPos[1], R * 0.9);
        lv.push({ g, c: center.slice(), R, word: Number(item.word ?? sc.at), label: item.label || '' });

        const nextCenter = [center[0] + R * 0.5, center[1] + R * 0.5];
        const nextR = R / 3.2;
        if (idx < levels.length - 1) {
          lv[idx].ring = S(
            'circle',
            {
              cx: nextCenter[0],
              cy: nextCenter[1],
              r: nextR * 1.08,
              fill: 'none',
              class: 'sa',
              'stroke-width': sw * 1.4,
            },
            world
          );
        }
        center = nextCenter;
        R = nextR;
      });

      const cap = lv.map((l) => textBox(root, 'zoomlbl', 360, 128, esc(l.label)));
      return { w: world, lv, cap };
    },
    draw(t, st, sc, { ts }) {
      const first = st.lv[0] || { c: [360, 440], R: 230 };
      const moves: CamKeyframe[] = [[sc.t0, 0.8, first.c[0], first.c[1], 1]];
      st.lv.forEach((item: any, idx: number) => {
        if (idx) moves.push([ts(item.word) - 0.45, 0.9, item.c[0], item.c[1], 230 / item.R]);
      });
      setCam(st.w, camAt(t, [first.c[0], first.c[1], 1.06], moves));

      st.lv.forEach((item: any, idx: number) => {
        op(item.g, idx ? an(t, ts(item.word) - 0.6, 0.4) : 1);
        if (item.ring) {
          const next = st.lv[idx + 1];
          op(
            item.ring,
            next
              ? an(t, ts(next.word) - 1.1, 0.4) * (1 - an(t, ts(next.word) - 0.1, 0.3))
              : 0
          );
        }
      });

      let active = 0;
      st.lv.forEach((item: any, idx: number) => {
        if (t >= ts(item.word) - 0.05) active = idx;
      });
      st.cap.forEach((cNode: AnchoredDiv, idx: number) => {
        const activeOp = idx === active ? hitK(t, ts(st.lv[idx].word)) : 0;
        stT(cNode, idx === active ? Math.max(activeOp, idx === 0 ? an(t, sc.t0, 0.4) : 0) : 0);
      });
    },
  },

  flow: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      const A = [560, 470];
      const B = [160, 470];
      const C = [360, 300];
      const tone = safeTone(sc.tone || 'o');

      S(
        'path',
        { d: `M${A[0]} ${A[1]}Q${C[0]} ${C[1]} ${B[0]} ${B[1]}`, fill: 'none', class: 'stx2', 'stroke-width': 2, 'stroke-dasharray': '6 8', opacity: 0.5 },
        world
      );
      const fromB = badge(world, sc.from?.icon, A[0], A[1], 82, { ring: tone });
      const toB = badge(world, sc.to?.icon, B[0], B[1], 82);
      const fl = foHtml(world, A[0] - 110, A[1] + 92, 220, 70, 'tlbl', sc.from?.label || '');
      const tl = foHtml(world, B[0] - 110, B[1] + 92, 220, 70, 'tlbl', sc.to?.label || '');

      let bar: SVGGElement | null = null;
      if (sc.barrier) {
        bar = S('g', {}, world);
        S('rect', { x: 344, y: 250, width: 32, height: 330, rx: 10, class: 'el stx2', 'stroke-width': 2 }, bar);
        S('rect', { x: 344, y: 250, width: 32, height: 330, rx: 10, fill: 'url(#hatch)' }, bar);
        foHtml(bar, 250, 590, 220, 70, 'tlbl', sc.barrier.label || '');
      }
      const parts = Array.from({ length: 22 }, () => S('circle', { r: 7, class: tone }, world));
      return { w: world, from: fromB, to: toB, fl, tl, bar, parts, A, B, C };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.w, camAt(t, [360, 450, 1.05], [[sc.t0, 0.9, 360, 450, 1]]));
      const fW = ts(sc.from?.word ?? sc.at);
      const tW = ts(sc.to?.word ?? sc.at);
      revealNode(st.from, t, fW);
      op(st.fl, DIM_ALPHA + (1 - DIM_ALPHA) * hitK(t, fW));
      revealNode(st.to, t, tW);
      op(st.tl, DIM_ALPHA + (1 - DIM_ALPHA) * hitK(t, tW));
      if (st.bar) {
        revealNode(st.bar, t, ts(sc.barrier?.word ?? sc.at));
      }
      const startT = ts(sc.word ?? sc.at);
      const pass = sc.barrier ? clamp(Number(sc.barrier.pass ?? 0.3)) : 1;
      const spd = 0.45 * (sc.speed || 1);
      st.parts.forEach((dot: SVGCircleElement, idx: number) => {
        const age = t - startT - idx * 0.12;
        if (age < 0) {
          dot.style.display = 'none';
          return;
        }
        let u = (age * spd + (idx % 3) * 0.07) % 1;
        const blocked = sc.barrier && (idx % 10) / 10 >= pass;
        if (blocked && u > 0.5) u = 0.5 - (u - 0.5) * 0.1;
        const m = 1 - u;
        const px = m * m * st.A[0] + 2 * m * u * st.C[0] + u * u * st.B[0];
        const py = m * m * st.A[1] + 2 * m * u * st.C[1] + u * u * st.B[1];
        const jitter = Math.sin(idx * 12.9898) * 16;
        dot.style.display = '';
        dot.setAttribute('cx', px.toFixed(1));
        dot.setAttribute('cy', (py + jitter).toFixed(1));
        dot.setAttribute(
          'opacity',
          (Math.min(1, u * 8, (1 - u) * 8) * (blocked && u >= 0.45 ? 0.5 : 1)).toFixed(2)
        );
      });
    },
  },

  cycle: {
    init(root, sc) {
      const svg = svgRoot(root, 'compare');
      const world = S('g', {}, svg);
      const stages = (sc.stages || []).slice(0, 5);
      const n = Math.max(3, stages.length);
      const R = 230;
      const center = [360, 450];
      const pts = stages.map((_, idx) => {
        const ang = ((-90 + (idx * 360) / n) * Math.PI) / 180;
        return [center[0] + R * Math.cos(ang), center[1] + R * Math.sin(ang)];
      });
      if (sc.center) {
        badge(world, sc.center, center[0], center[1], 70, { glow: 'a' });
      }
      const arcs = pts.map((p, idx) => {
        const next = pts[(idx + 1) % pts.length];
        const a0 = Math.atan2(p[1] - center[1], p[0] - center[0]) + 0.38;
        const a1 =
          Math.atan2(next[1] - center[1], next[0] - center[0]) -
          0.38 +
          (idx === pts.length - 1 ? 2 * Math.PI : 0);
        const ptOn = (a: number) => [center[0] + R * Math.cos(a), center[1] + R * Math.sin(a)];
        const startPt = ptOn(a0);
        const endPt = ptOn(a1);
        const headA = [
          endPt[0] - 18 * Math.cos(a1 + Math.PI / 2 - 0.5),
          endPt[1] - 18 * Math.sin(a1 + Math.PI / 2 - 0.5),
        ];
        const headB = [
          endPt[0] - 18 * Math.cos(a1 + Math.PI / 2 + 0.5),
          endPt[1] - 18 * Math.sin(a1 + Math.PI / 2 + 0.5),
        ];
        const g = S('g', {}, world);
        S(
          'path',
          {
            d: `M${startPt[0].toFixed(1)} ${startPt[1].toFixed(1)}A${R} ${R} 0 0 1 ${endPt[0].toFixed(1)} ${endPt[1].toFixed(1)}`,
            fill: 'none',
            class: 'sa',
            'stroke-width': 4,
            pathLength: 1,
            'stroke-dasharray': 1,
            'stroke-linecap': 'round',
          },
          g
        );
        S(
          'path',
          {
            d: `M${headA.join(' ')}L${endPt.join(' ')}L${headB.join(' ')}`,
            fill: 'none',
            class: 'sa',
            'stroke-width': 4,
            'stroke-linecap': 'round',
          },
          g
        );
        return g;
      });

      const nodes = stages.map((stItem, idx) => {
        const pos = pts[idx];
        const bg = badge(world, stItem.icon, pos[0], pos[1], 62);
        foHtml(bg, pos[0] - 100, pos[1] + 66, 200, 60, 'tlbl', stItem.label || '');
        return { g: bg, word: Number(stItem.word ?? sc.at) };
      });
      return { w: world, arcs, nodes };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.w, camAt(t, [360, 450, 1.06], [[sc.t0, 0.8, 360, 450, 1]]));
      st.nodes.forEach((nd: any, idx: number) => {
        revealNode(nd.g, t, ts(nd.word), 10);
        const next = st.nodes[(idx + 1) % st.nodes.length];
        const arc = st.arcs[idx];
        if (arc) {
          const arcT =
            idx === st.nodes.length - 1 ? ts(nd.word) + 0.6 : ts(next.word) - 0.45;
          const p = an(t, arcT, 0.45, E.inOut);
          (arc.firstChild as Element).setAttribute('stroke-dashoffset', (1 - p).toFixed(3));
          if (arc.lastChild) op(arc.lastChild as Element, p > 0.95 ? 1 : 0);
        }
      });
    },
  },

  timeline: {
    init(root, sc) {
      const svg = svgRoot(root, 'compare');
      const world = S('g', {}, svg);
      const events = (sc.events || []).slice(0, 5);
      const n = Math.max(1, events.length);
      const span = Math.min(610, (n - 1) * 230);
      S('line', { x1: 540, y1: 470 - span / 2 - 60, x2: 540, y2: 470 + span / 2 + 60, class: 'stx2', 'stroke-width': 3, opacity: 0.5 }, world);

      const items = events.map((ev, idx) => {
        const y0 = 470 - span / 2;
        const y = n === 1 ? 470 : y0 + (span * idx) / (n - 1);
        const g = S('g', {}, world);
        S('circle', { cx: 540, cy: y, r: 14, class: 'a' }, g);
        S('circle', { cx: 540, cy: y, r: 24, fill: 'none', class: 'sa', 'stroke-width': 2, opacity: 0.5 }, g);
        const yr = S(
          'text',
          { x: 586, y: y + 2, 'text-anchor': 'start', 'dominant-baseline': 'middle', 'font-size': 26, 'font-weight': 700, class: 'a', direction: 'ltr' },
          g
        );
        yr.textContent = ev.year ?? '';
        if (ev.icon) badge(g, ev.icon, 160, y, 44);
        foHtml(g, 210, y - 40, 300, 80, 'evlbl', ev.text || '');
        return { g, word: Number(ev.word ?? sc.at), y };
      });
      return { w: world, items };
    },
    draw(t, st, sc, { ts }) {
      for (const it of st.items) {
        revealNode(it.g, t, ts(it.word), 12);
      }
      setCam(
        st.w,
        camAt(t, [360, 470, 1.04], [
          [sc.t0, 0.8, 360, 470, 1],
          ...(st.items.length > 3
            ? st.items.map((it: any): CamKeyframe => [
                ts(it.word) - 0.3,
                0.7,
                360,
                clamp(it.y, 380, 580),
                1.08,
              ])
            : []),
        ])
      );
    },
  },

  chart: {
    init(root, sc) {
      const svg = svgRoot(root, 'compare');
      const world = S('g', {}, svg);
      const bars = (sc.bars || []).slice(0, 5);
      const n = Math.max(1, bars.length);
      const baseLine = 740;
      const rightX = 590;
      const leftX = 130;
      const barW = Math.min(110, ((rightX - leftX) / n) * 0.62);
      const maxVal = Math.max(...bars.map((b) => Number(b.value) || 0), 1);
      const maxIdx = bars.reduce(
        (best, item, idx) => (Number(item.value) > Number(bars[best].value) ? idx : best),
        0
      );

      S('line', { x1: 110, y1: baseLine, x2: 610, y2: baseLine, class: 'stx2', 'stroke-width': 2 }, world);
      const items = bars.map((b, idx) => {
        const cx = rightX - ((rightX - leftX) * (idx + 0.5)) / n;
        const g = S('g', {}, world);
        const cls = safeTone(b.tone || (idx === maxIdx ? 'a' : 'tx2'));
        const r = S('rect', { x: cx - barW / 2, y: baseLine, width: barW, height: 0, rx: 6, class: cls }, g);
        const v = S('text', { x: cx, y: baseLine - 14, 'text-anchor': 'middle', 'font-size': 30, 'font-weight': 700, class: cls, direction: 'ltr' }, g);
        foHtml(g, cx - 70, baseLine + 10, 140, 70, 'tlbl', b.label || '');
        if (b.icon) badge(g, b.icon, cx, baseLine + 110, 34);
        const val = Number(b.value) || 0;
        return { g, r, v, val, h: (440 * val) / maxVal, word: Number(b.word ?? sc.at) };
      });
      return { w: world, items };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.w, camAt(t, [360, 470, 1.04], [[sc.t0, 0.8, 360, 470, 1]]));
      for (const it of st.items) {
        const wt = ts(it.word);
        const p = an(t, wt - 0.25, 0.55, E.outBack);
        op(it.g, DIM_ALPHA + (1 - DIM_ALPHA) * an(t, wt - 0.3, 0.2));
        it.r.setAttribute('y', (740 - it.h * p).toFixed(1));
        it.r.setAttribute('height', Math.max(0, it.h * p).toFixed(1));
        it.v.setAttribute('y', (740 - it.h * p - 14).toFixed(1));
        const cur = it.val * p;
        it.v.textContent =
          (Number.isInteger(it.val) ? Math.round(cur).toLocaleString('en-US') : cur.toFixed(1)) +
          (sc.unit || '');
      }
    },
  },

  layers: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      const layers = (sc.layers || []).slice(0, 5);
      const n = Math.max(1, layers.length);
      const y0 = 170;
      const h = 600 / n;
      const baseClasses = ['card', 'el', 'film', 'el', 'card'];

      const items = layers.map((ly, idx) => {
        const y = y0 + idx * h;
        const g = S('g', {}, world);
        const base = `${baseClasses[idx % 5]} stx2`;
        const r = S('rect', { x: 150, y, width: 420, height: h - 6, rx: 10, class: base, 'stroke-width': 2 }, g);
        S('rect', { x: 150, y, width: 420, height: h - 6, rx: 10, fill: 'url(#hatch)' }, g);
        if (ly.icon) badge(g, ly.icon, 515, y + h / 2 - 3, Math.min(36, h / 3));
        foHtml(g, 170, y + h / 2 - 32, 300, 60, 'lylbl', ly.label || '');
        return { g, r, word: Number(ly.word ?? sc.at), t: safeTone(ly.tone || 'a'), base };
      });

      let probe: SVGGElement | null = null;
      if (sc.probe) {
        const d = clamp(Number(sc.probe.depth) || 0, 0, n - 1);
        const py = y0 + d * h + h / 2;
        const tone = safeTone(sc.probe.tone || 'o');
        probe = S('g', {}, world);
        S('path', { d: `M300 90V${py}`, class: `s${tone}`, 'stroke-width': 6, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': 1 }, probe);
        S('circle', { cx: 300, cy: py, r: 10, class: tone }, probe);
      }
      return { w: world, items, probe };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.w, camAt(t, [360, 470, 1.04], [[sc.t0, 0.8, 360, 470, 1]]));
      let activeIdx = -1;
      st.items.forEach((it: any, idx: number) => {
        revealNode(it.g, t, ts(it.word), 10);
        if (t >= ts(it.word) - 0.05) activeIdx = idx;
      });
      st.items.forEach((it: any, idx: number) => {
        it.r.setAttribute('class', idx === activeIdx ? `${it.t} stx` : it.base);
        it.r.setAttribute('fill-opacity', idx === activeIdx ? '.55' : '1');
      });
      if (st.probe && sc.probe) {
        const pw = ts(sc.probe.word);
        op(st.probe, an(t, pw - 0.1, 0.2));
        (st.probe.firstChild as Element).setAttribute(
          'stroke-dashoffset',
          (1 - an(t, pw - 0.05, 0.7, E.inOut)).toFixed(3)
        );
      }
    },
  },

  cards: {
    init(root, sc) {
      const svg = svgRoot(root, 'compare');
      const world = S('g', {}, svg);
      const list = (sc.items || []).slice(0, 4);
      const n = list.length;
      const coords =
        n <= 2
          ? [
              [480, 470],
              [240, 470],
            ]
          : n === 3
            ? [
                [480, 300],
                [240, 300],
                [360, 620],
              ]
            : [
                [480, 300],
                [240, 300],
                [480, 620],
                [240, 620],
              ];
      const items = list.map((it, idx) => {
        const [cx, cy] = coords[idx];
        const g = S('g', {}, world);
        S('rect', { x: cx - 108, y: cy - 140, width: 216, height: 280, rx: 16, class: 'card stx2', 'stroke-width': 2 }, g);
        badge(g, it.icon, cx, cy - 50, 62);
        foHtml(g, cx - 100, cy + 30, 200, 100, 'cardlbl', String(it.text || ''));
        return { g, word: Number(it.word ?? sc.at) };
      });
      return { w: world, items };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.w, camAt(t, [360, 460, 1.04], [[sc.t0, 0.8, 360, 460, 1]]));
      for (const it of st.items) {
        revealNode(it.g, t, ts(it.word), 18);
      }
    },
  },

  meter: {
    init(root, sc) {
      const svg = svgRoot(root, 'art');
      const world = S('g', {}, svg);
      const C = [360, 560];
      const R = 230;
      const drawArc = (a0: number, a1: number, cls: string) => {
        const pt = (a: number) => [C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)];
        const p0 = pt(a0);
        const p1 = pt(a1);
        S(
          'path',
          {
            d: `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}A${R} ${R} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`,
            fill: 'none',
            class: cls,
            'stroke-width': 30,
          },
          world
        );
      };
      drawArc(Math.PI, Math.PI * 1.36, 'sb');
      drawArc(Math.PI * 1.36, Math.PI * 1.64, 'sa');
      drawArc(Math.PI * 1.64, Math.PI * 2, 'so');

      const needle = S('g', {}, world);
      S('path', { d: `M${C[0] - 8} ${C[1]}L${C[0]} ${C[1] - R + 40}L${C[0] + 8} ${C[1]}Z`, class: 'tx' }, needle);
      S('circle', { cx: C[0], cy: C[1], r: 16, class: 'tx' }, world);

      const minT = S('text', { x: C[0] - R, y: C[1] + 50, 'text-anchor': 'middle', 'font-size': 24, class: 'tx2', direction: 'ltr' }, world);
      minT.textContent = `${sc.min ?? 0}${sc.unit || ''}`;
      const maxT = S('text', { x: C[0] + R, y: C[1] + 50, 'text-anchor': 'middle', 'font-size': 24, class: 'tx2', direction: 'ltr' }, world);
      maxT.textContent = `${sc.max ?? 100}${sc.unit || ''}`;
      const val = S('text', { x: C[0], y: C[1] + 110, 'text-anchor': 'middle', 'font-size': 70, 'font-weight': 700, class: 'a', direction: 'ltr' }, world);
      if (sc.icon) badge(world, sc.icon, C[0], 230, 60);
      if (sc.label) foHtml(world, 160, C[1] + 150, 400, 70, 'tlbl', sc.label);
      return { w: world, needle, val, C };
    },
    draw(t, st, sc, { ts }) {
      setCam(st.w, camAt(t, [360, 500, 1.04], [[sc.t0, 0.8, 360, 500, 1]]));
      const minV = Number(sc.min ?? 0);
      const maxV = Number(sc.max ?? 100);
      const targetVal = Number(sc.value ?? 50);
      const ratio = clamp((targetVal - minV) / (maxV - minV || 1));
      const p = an(t, ts(sc.word ?? sc.at) - 0.6, 0.9, E.outBack);
      const deg = -90 + 180 * ratio * p;
      st.needle.setAttribute('transform', `rotate(${deg.toFixed(2)} ${st.C[0]} ${st.C[1]})`);
      const shown = targetVal * Math.min(1, p);
      st.val.textContent = `${shown.toFixed(Number.isInteger(targetVal) ? 0 : 1)}${sc.unit || ''}`;
      st.val.style.opacity = hitK(t, ts(sc.word ?? sc.at)).toFixed(3);
    },
  },

  stock: {
    init(root, sc) {
      const box = el('div', 'stockbox', root);
      const svg = svgRoot(box);
      badge(svg, sc.icon || 'question', 360, 440, 150);
      el('div', 'stockshade', box);
      return { media: null };
    },
    draw() {},
  },
};

interface CaptionEntry {
  style: 'hero' | 'dial' | 'sub' | 'cap';
  lines: number[][];
  ids: number[];
  t0: number;
  t1: number;
}

function buildCaptions(
  words: WordTiming[],
  scenes: Array<StoryboardScene & { t0: number; t1: number; wEnd: number }>
): CaptionEntry[] {
  const endRe = /[.!؟?…]$|\.\.\.$/;
  const commaRe = /[،,:]$/;
  const out: Array<Omit<CaptionEntry, 't0' | 't1'>> = [];

  const splitTwo = (ids: number[], maxPerLine: number): number[][] => {
    if (ids.length <= maxPerLine) return [ids];
    let bestDiff = 1e9;
    let splitAt = 1;
    for (let i = 1; i < ids.length; i++) {
      const lLen = ids.slice(0, i).reduce((acc, idx) => acc + (words[idx]?.w.length || 0), 0);
      const rLen = ids.slice(i).reduce((acc, idx) => acc + (words[idx]?.w.length || 0), 0);
      const bonus = commaRe.test(words[ids[i - 1]]?.w || '') ? 6 : 0;
      const diff = Math.abs(lLen - rLen) - bonus;
      if (diff < bestDiff) {
        bestDiff = diff;
        splitAt = i;
      }
    }
    return [ids.slice(0, splitAt), ids.slice(splitAt)];
  };

  const chunkIds = (ids: number[], maxChunk: number): number[][] => {
    const chunks: number[][] = [];
    let cur: number[] = [];
    ids.forEach((id, idx) => {
      cur.push(id);
      const rem = ids.length - idx - 1;
      const w = words[id]?.w || '';
      if (
        (endRe.test(w) && cur.length >= 2) ||
        cur.length >= maxChunk ||
        (commaRe.test(w) && cur.length >= 3 && rem >= 2)
      ) {
        chunks.push(cur);
        cur = [];
      }
    });
    if (cur.length) {
      if (chunks.length && cur.length === 1 && chunks[chunks.length - 1].length < maxChunk) {
        chunks[chunks.length - 1].push(...cur);
      } else {
        chunks.push(cur);
      }
    }
    return chunks;
  };

  for (const sc of scenes) {
    const ids: number[] = [];
    for (let i = sc.at; i < sc.wEnd; i++) {
      if (words[i]) ids.push(i);
    }
    if (!ids.length || sc.type === 'recap') continue;

    if (sc.type === 'intro') {
      chunkIds(ids, 7).forEach((ch) =>
        out.push({ style: 'hero', lines: splitTwo(ch, 4), ids: ch })
      );
      continue;
    }

    if (sc.type === 'question') {
      const dialIds: number[] = [];
      for (const id of ids) {
        dialIds.push(id);
        if (endRe.test(words[id]?.w || '')) break;
      }
      const rest = ids.slice(dialIds.length);
      out.push({
        style: 'dial',
        lines: dialIds.length > 3 ? splitTwo(dialIds, 2) : [dialIds],
        ids: dialIds,
      });
      if (rest.length) {
        chunkIds(rest, 6).forEach((ch) =>
          out.push({ style: 'sub', lines: [ch], ids: ch })
        );
      }
      continue;
    }

    chunkIds(ids, 7).forEach((ch) =>
      out.push({ style: 'cap', lines: splitTwo(ch, 3), ids: ch })
    );
  }

  const ts = (idx: number) => words[idx]?.s ?? 0;
  const finalCaps: CaptionEntry[] = out.map((c) => ({
    ...c,
    t0: ts(c.ids[0]),
    t1: 0,
  }));

  finalCaps.forEach((c, idx) => {
    const nextMain = finalCaps
      .slice(idx + 1)
      .find(
        (nx) => !(c.style === 'dial' && nx.style === 'sub')
      );
    let t1 = nextMain ? nextMain.t0 - 0.03 : 1e9;
    if (c.style === 'dial' || c.style === 'sub') {
      const afterQuestion = finalCaps
        .slice(idx + 1)
        .find((nx) => nx.style !== 'sub' && nx.style !== 'dial');
      t1 = afterQuestion ? afterQuestion.t0 - 0.03 : 1e9;
    }
    const parentScene = scenes.find((sc) => c.ids[0] >= sc.at && c.ids[0] < sc.wEnd);
    if (parentScene) t1 = Math.min(t1, parentScene.t1 + 0.05);
    c.t1 = Math.max(t1, ts(c.ids[c.ids.length - 1]) + 0.45);
  });

  return finalCaps;
}

function injectStageDefs(stageEl: HTMLElement): string {
  const svg = S('svg', {
    width: 0,
    height: 0,
    style: 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;',
  }, stageEl);
  const defs = S('defs', {}, svg);
  for (const [name, content] of Object.entries(ICONS)) {
    const sym = S('symbol', { id: `i-${name}`, viewBox: '0 0 100 100' }, defs);
    sym.innerHTML = content;
  }
  const glow = S('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  S('feGaussianBlur', { stdDeviation: 6 }, glow);

  const hatch = S(
    'pattern',
    { id: 'hatch', width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
    defs
  );
  S('line', { x1: 0, y1: 0, x2: 0, y2: 9, class: 'stx2', 'stroke-opacity': 0.13, 'stroke-width': 2 }, hatch);

  const grid = S('pattern', { id: 'grid', width: 50, height: 50, patternUnits: 'userSpaceOnUse', x: 70, y: 70 }, defs);
  S('path', { d: 'M50 0 H0 V50', fill: 'none', class: 'stx2', 'stroke-opacity': 0.075, 'stroke-width': 1.2 }, grid);

  return svg.outerHTML;
}

function applyPaletteVars(elTarget: HTMLElement, palette: PaletteColors): void {
  for (const [k, v] of Object.entries(palette)) {
    elTarget.style.setProperty(`--c-${k}`, v);
  }
}

export interface BootedReel {
  duration: number;
  drawFrame: (t: number) => void;
  destroy: () => void;
}

export function bootReel(stageEl: HTMLElement, comp: ReelComposition): BootedReel {
  stageEl.innerHTML = '';
  const look = comp.look;
  applyPaletteVars(stageEl, look.palette);
  stageEl.style.fontFamily = `'${look.font?.family || 'IBM Plex Sans Arabic'}', 'IBM Plex Sans Arabic', Tahoma, sans-serif`;

  injectStageDefs(stageEl);

  const words = comp.words || [];
  const totalWords = Math.max(1, words.length);
  const ts = (idx: number) => words[clamp(Math.round(idx), 0, totalWords - 1)]?.s ?? 0;
  const te = (idx: number) => words[clamp(Math.round(idx), 0, totalWords - 1)]?.e ?? comp.duration;
  const DUR = Math.max(1, comp.duration || 10);

  const accentMap = new Map<number, AccentTone>(
    (comp.storyboard?.accents || []).map(([idx, tone]) => [idx, tone])
  );

  const rawScenes = (comp.storyboard?.scenes || []).slice().sort((a, b) => a.at - b.at);
  const scenes = rawScenes.map((sc, idx) => ({
    ...sc,
    t0: idx ? ts(sc.at) - 0.33 : 0,
    wEnd: idx < rawScenes.length - 1 ? rawScenes[idx + 1].at : words.length,
    t1: 0,
  }));
  scenes.forEach((sc, idx) => {
    sc.t1 = idx < scenes.length - 1 ? scenes[idx + 1].t0 : DUR + 1;
  });

  const isGridScene = (type: string) => !['intro', 'question', 'recap'].includes(type);
  const layers: Array<{
    root: HTMLDivElement;
    t0: number;
    t1: number;
    state: any;
    draw: (t: number, st: any, root: HTMLDivElement) => void;
  }> = [];

  const addLayer = (
    zIndex: number,
    t0: number,
    t1: number,
    initFn: (root: HTMLDivElement) => any,
    drawFn: (t: number, st: any, root: HTMLDivElement) => void
  ) => {
    const root = el('div', 'layer', stageEl);
    root.style.zIndex = String(zIndex);
    const state = initFn(root) || {};
    layers.push({ root, t0, t1, state, draw: drawFn });
  };

  const sceneOp = (t: number, sc: { t0: number; t1: number }) =>
    Math.min(
      sc.t0 <= 0 ? 1 : an(t, sc.t0, 0.35, E.inOut),
      1 - an(t, sc.t1, 0.35, E.inOut)
    );

  // Layer 1: Background frame, grid & divider rule
  addLayer(
    1,
    -1,
    DUR + 2,
    (root) => {
      const svg = svgRoot(root);
      const grid = S('rect', { x: 72, y: 72, width: 576, height: 1134, fill: 'url(#grid)' }, svg);
      S('rect', { x: 70, y: 70, width: 580, height: 1138, fill: 'none', class: 'stx2', 'stroke-opacity': 0.6, 'stroke-width': 2.4 }, svg);
      const dbl = S('g', {}, svg);
      S('rect', { x: 78, y: 78, width: 564, height: 1122, fill: 'none', class: 'stx2', 'stroke-opacity': 0.4, 'stroke-width': 1.2 }, dbl);
      [
        [48, 48, 1, 1],
        [672, 48, -1, 1],
        [48, 1232, 1, -1],
        [672, 1232, -1, -1],
      ].forEach(([cx, cy, sx, sy]) =>
        S(
          'path',
          {
            d: `M${cx} ${cy + sy * 20} V${cy} H${cx + sx * 20}`,
            fill: 'none',
            class: 'stx2',
            'stroke-opacity': 0.6,
            'stroke-width': 1.6,
          },
          dbl
        )
      );
      const rule = S('line', { x1: 93, y1: 863, x2: 627, y2: 863, class: 'stx2', 'stroke-opacity': 0.5, 'stroke-width': 1.3 }, svg);
      return { grid, dbl, rule };
    },
    (t, st) => {
      let dblOp = 0;
      let gridOp = 0;
      for (const sc of scenes) {
        const sOp = sceneOp(t, sc);
        if (sc.type === 'intro' || sc.type === 'recap') dblOp = Math.max(dblOp, sOp);
        if (isGridScene(sc.type)) gridOp = Math.max(gridOp, sOp);
      }
      op(st.dbl, dblOp);
      op(st.grid, gridOp);
      op(st.rule, gridOp);
    }
  );

  // Layer 10: Scene illustrations
  const rt: SceneRuntime = { ts, te, words, look, DUR };
  for (const sc of scenes) {
    const renderer = REEL_SCENES[sc.type] || REEL_SCENES.concept;
    addLayer(
      10,
      sc.t0,
      sc.t1 + 0.4,
      (root) => renderer.init(root, sc, rt),
      (t, state, root) => {
        op(root, sceneOp(t, sc));
        renderer.draw(t, state, sc, rt);
      }
    );
  }

  // Layer 60: Synchronized Captions
  const captions = buildCaptions(words, scenes);
  addLayer(
    60,
    -1,
    DUR + 2,
    (root) =>
      captions.map((cap) => {
        const g = el('div', 'card', root);
        const ys =
          cap.style === 'cap'
            ? cap.lines.length > 1
              ? [903, 950]
              : [950]
            : cap.style === 'hero'
              ? cap.lines.length > 1
                ? [483, 570]
                : [483]
              : cap.style === 'dial'
                ? cap.lines.length > 1
                  ? [760, 840]
                  : [790]
                : [955];

        const ws: Array<HTMLSpanElement & { _t?: number; _ul?: HTMLElement }> = [];
        cap.lines.forEach((lineIds, lIdx) => {
          const lineBox = textBox(g, `cl cl-${cap.style}`, 360, ys[lIdx] ?? ys[0], '');
          const basePx = { cap: 32, hero: 44, dial: 58, sub: 28 }[cap.style] || 32;
          const charLen = lineIds.reduce((acc, wid) => acc + (words[wid]?.w.length || 0) + 1, 0);
          if (charLen * 0.5 * basePx > 640) {
            lineBox.style.fontSize = `${Math.max(20, Math.floor(640 / (charLen * 0.5)))}px`;
          }
          lineIds.forEach((wid, wIdx) => {
            const tone = accentMap.get(wid);
            const span = el(
              'span',
              `w${tone && tone !== 'u' ? ` k-${tone}` : ''}`,
              lineBox,
              esc(words[wid]?.w || '')
            ) as HTMLSpanElement & { _t?: number; _ul?: HTMLElement };
            if (wIdx < lineIds.length - 1) span.style.marginInlineEnd = '.26em';
            span._t = ts(wid);
            if (tone === 'u') {
              span.style.position = 'relative';
              span._ul = el('i', 'ul', span);
            }
            ws.push(span);
          });
        });
        return { g, ws, t0: cap.t0, t1: cap.t1 };
      }),
    (t, capStates) => {
      for (const item of capStates) {
        if (t < item.t0 - 0.1 || t >= item.t1 + 0.01) {
          item.g.style.display = 'none';
          continue;
        }
        item.g.style.display = '';
        item.g.style.opacity = (1 - an(t, item.t1 - 0.2, 0.2, E.inOut)).toFixed(3);
        for (const wSpan of item.ws) {
          const p = hitK(t, wSpan._t);
          wSpan.style.opacity = p.toFixed(3);
          wSpan.style.transform = `translateY(${((1 - p) * 7).toFixed(2)}px)`;
          wSpan.style.filter = p < 0.98 ? `blur(${((1 - p) * 4).toFixed(2)}px)` : '';
          if (wSpan._ul) {
            wSpan._ul.style.transform = `scaleX(${an(t, wSpan._t, 0.35).toFixed(3)})`;
          }
        }
      }
    }
  );

  const drawFrame = (t: number) => {
    const safeT = clamp(t, 0, DUR);
    for (const ly of layers) {
      const visible = safeT >= ly.t0 - 1e-6 && safeT < ly.t1;
      ly.root.style.display = visible ? '' : 'none';
      if (visible) ly.draw(safeT, ly.state, ly.root);
    }
    const fadeOut = an(safeT, DUR - 0.6, 0.6, E.inCubic);
    stageEl.style.filter = fadeOut > 0 ? `brightness(${(1 - fadeOut).toFixed(3)})` : '';
  };

  drawFrame(0);

  return {
    duration: DUR,
    drawFrame,
    destroy: () => {
      stageEl.innerHTML = '';
    },
  };
}

// Self-contained stylesheet for offscreen foreignObject video rendering
const STAGE_INLINE_CSS = `
*{box-sizing:border-box;margin:0;padding:0;}
.reel-stage{position:relative;width:720px;height:1280px;overflow:hidden;background:var(--c-bg);color:var(--c-tx);direction:rtl;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;line-height:1.25;}
.reel-stage .layer,.reel-stage svg.fill{position:absolute;inset:0;}
.reel-stage svg.fill{width:100%;height:100%;overflow:visible;}
.reel-stage .art{clip-path:inset(72px 72px 417px 72px);}
.reel-stage .tx{position:absolute;direction:rtl;unicode-bidi:isolate;white-space:nowrap;text-align:right;}
.reel-stage .w{display:inline-block;white-space:pre;unicode-bidi:plaintext;}
.reel-stage .cl{line-height:1.25;}
.reel-stage .cl-cap{font-size:32px;font-weight:500;color:var(--c-tx);}
.reel-stage .cl-hero{font-size:44px;font-weight:700;color:var(--c-tx);}
.reel-stage .cl-dial{font-size:58px;font-weight:700;color:var(--c-tx);}
.reel-stage .cl-sub{font-size:28px;font-weight:400;color:var(--c-tx2);}
.reel-stage .k-a{color:var(--c-a);}
.reel-stage .k-b{color:var(--c-b);}
.reel-stage .k-o{color:var(--c-o);}
.reel-stage .k-g{color:var(--c-g);}
.reel-stage .ul{position:absolute;left:0;right:0;bottom:-.02em;height:2px;background:var(--c-tx);transform-origin:100% 50%;display:block;}
.reel-stage .badge{font-size:19px;font-weight:400;color:var(--c-tx2);}
.reel-stage .cat{font-size:21px;font-weight:500;color:var(--c-a);}
.reel-stage .lbl{font-weight:500;}
.reel-stage .cmp{position:static;width:100%;white-space:normal;text-align:center;font-size:26px;font-weight:500;color:var(--c-tx);line-height:1.3;}
.reel-stage .statlbl{position:static;width:100%;white-space:normal;text-align:center;font-size:28px;font-weight:500;color:var(--c-tx2);}
.reel-stage .sym{font-size:190px;font-weight:700;line-height:1.15;color:var(--c-tx);}
.reel-stage .sym-l{direction:ltr;font-weight:900;color:var(--c-a);}
.reel-stage .symsub{font-size:34px;font-weight:700;color:var(--c-tx2);}
.reel-stage .rc-title{font-size:34px;font-weight:700;line-height:1.3;color:var(--c-tx);white-space:normal;width:540px;}
.reel-stage .rc-99{font-size:92px;font-weight:700;line-height:1.15;color:var(--c-o);}
.reel-stage .rc-stat{font-size:19px;font-weight:700;line-height:1.3;color:var(--c-tx);text-align:right;}
.reel-stage .rc-list{font-size:17px;font-weight:400;line-height:1.35;color:var(--c-tx);white-space:normal;width:532px;}
.reel-stage .rc-list p{margin:0 0 8px;}
.reel-stage .rc-extra{font-size:15px;font-weight:400;line-height:1.3;color:var(--c-tx2);white-space:normal;width:532px;}
.reel-stage .steplbl,.reel-stage .tlbl,.reel-stage .evlbl,.reel-stage .lylbl,.reel-stage .cardlbl,.reel-stage .zoomlbl{position:static;white-space:normal;line-height:1.3;}
.reel-stage .steplbl{width:100%;height:100%;display:flex;align-items:center;font-size:25px;font-weight:500;color:var(--c-tx);}
.reel-stage .tlbl{width:100%;text-align:center;font-size:24px;font-weight:500;color:var(--c-tx);}
.reel-stage .evlbl{width:100%;height:100%;display:flex;align-items:center;font-size:24px;font-weight:500;color:var(--c-tx);}
.reel-stage .lylbl{width:100%;height:100%;display:flex;align-items:center;font-size:26px;font-weight:700;color:var(--c-tx);}
.reel-stage .cardlbl{width:100%;text-align:center;font-size:25px;font-weight:500;color:var(--c-tx);}
.reel-stage .zoomlbl{position:absolute;font-size:26px;font-weight:700;color:var(--c-a);white-space:nowrap;}
.reel-stage .a{fill:var(--c-a);}.reel-stage .b{fill:var(--c-b);}.reel-stage .o{fill:var(--c-o);}.reel-stage .g{fill:var(--c-g);}
.reel-stage .tx{fill:var(--c-tx);}.reel-stage .tx2{fill:var(--c-tx2);}.reel-stage .el{fill:var(--c-el);}.reel-stage .card{fill:var(--c-card);}
.reel-stage .film{fill:var(--c-film);}.reel-stage .bg{fill:var(--c-bg);}.reel-stage .skin{fill:var(--c-skin);}
.reel-stage .sa{stroke:var(--c-a);}.reel-stage .sb{stroke:var(--c-b);}.reel-stage .so{stroke:var(--c-o);}.reel-stage .sg{stroke:var(--c-g);}
.reel-stage .stx{stroke:var(--c-tx);}.reel-stage .stx2{stroke:var(--c-tx2);}.reel-stage .sel{stroke:var(--c-el);}.reel-stage .sbg{stroke:var(--c-bg);}
.reel-stage .scard{stroke:var(--c-card);}.reel-stage .sfilm{stroke:var(--c-film);}.reel-stage .sskin{stroke:var(--c-skin);}
`;

async function paintStageToCanvas(
  stageEl: HTMLElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  palette: PaletteColors
): Promise<void> {
  const varsCss = Object.entries(palette)
    .map(([k, v]) => `--c-${k}:${v};`)
    .join('');

  // Serialize DOM with XHTML compliance for SVG foreignObject
  const serializer = new XMLSerializer();
  const clone = stageEl.cloneNode(true) as HTMLElement;
  clone.style.transform = '';

  // Ensure SVG <defs> (#glow, #hatch, #grid) and <use href="#i-..."> work inside isolated foreignObject
  const defsEl = clone.querySelector('defs');
  if (defsEl) {
    clone.querySelectorAll('svg.fill').forEach((svgEl) => {
      const parentLayer = svgEl.closest('.layer') as HTMLElement | null;
      if (parentLayer && parentLayer.style.display === 'none') return;
      svgEl.insertBefore(defsEl.cloneNode(true), svgEl.firstChild);
    });
  }

  const bodyXml = serializer.serializeToString(clone);

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <foreignObject width="100%" height="100%">
      <div xmlns="http://www.w3.org/1999/xhtml" style="${varsCss}">
        <style>${STAGE_INLINE_CSS}</style>
        ${bodyXml}
      </div>
    </foreignObject>
  </svg>`;

  const img = new Image();
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });

  ctx.fillStyle = palette.bg || '#0C1014';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
}

export interface RenderVideoOptions {
  fps?: number;
  scale?: number;
  onProgress?: (pct: number, currentSec: number, totalSec: number) => void;
  onFramePreview?: (dataUrl: string) => void;
  signal?: AbortSignal;
}

export async function renderReelToVideoBlob(
  comp: ReelComposition,
  audioBlob: Blob | null,
  options: RenderVideoOptions = {}
): Promise<Blob> {
  const fps = Math.max(24, Math.min(60, options.fps || 30));
  const scale = options.scale === 1.5 ? 1.5 : 1;

  const holder = document.createElement('div');
  holder.style.position = 'fixed';
  holder.style.left = '-99999px';
  holder.style.top = '0';
  holder.style.width = `${W}px`;
  holder.style.height = `${H}px`;
  holder.style.pointerEvents = 'none';
  holder.style.opacity = '0';
  document.body.appendChild(holder);

  const stageEl = document.createElement('div');
  stageEl.className = 'reel-stage';
  holder.appendChild(stageEl);

  const booted = bootReel(stageEl, comp);
  const totalDur = Math.max(1, booted.duration);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    booted.destroy();
    holder.remove();
    throw new Error('تعذر تهيئة سياق الرسم ثنائي الأبعاد في المتصفح.');
  }

  let audioCtx: AudioContext | null = null;
  let audioSrc: AudioBufferSourceNode | null = null;
  const videoStream = canvas.captureStream(fps);
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  try {
    if (audioBlob) {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const arrBuf = await audioBlob.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(arrBuf);
      const dest = audioCtx.createMediaStreamDestination();
      audioSrc = audioCtx.createBufferSource();
      audioSrc.buffer = decoded;
      audioSrc.connect(dest);
      const audioTrack = dest.stream.getAudioTracks()[0];
      if (audioTrack) combinedTracks.push(audioTrack);
    }

    const combinedStream = new MediaStream(combinedTracks);
    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm',
    ];
    const mimeType =
      mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ||
      'video/webm';

    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: scale > 1 ? 5_500_000 : 3_200_000,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(new Error('تعذر تسجيل الفيديو من المتصفح.'));
    });

    // Draw initial frame before starting recorder
    booted.drawFrame(0);
    await paintStageToCanvas(stageEl, canvas, ctx, comp.look.palette);
    options.onFramePreview?.(canvas.toDataURL('image/jpeg', 0.65));

    recorder.start(250);
    if (audioSrc && audioCtx) {
      audioSrc.start(0);
    }

    const startPerf = performance.now();
    const frameInterval = 1000 / fps;
    let lastPreviewPerf = 0;

    while (true) {
      if (options.signal?.aborted) {
        if (recorder.state !== 'inactive') recorder.stop();
        throw new DOMException('تم إلغاء الرندر', 'AbortError');
      }

      const elapsedSec = (performance.now() - startPerf) / 1000;
      const clampedT = Math.min(totalDur, elapsedSec);

      booted.drawFrame(clampedT);
      await paintStageToCanvas(stageEl, canvas, ctx, comp.look.palette);

      const now = performance.now();
      if (now - lastPreviewPerf >= 320) {
        lastPreviewPerf = now;
        try {
          options.onFramePreview?.(canvas.toDataURL('image/jpeg', 0.6));
        } catch {
          // Ignore preview thumbnail error if any
        }
      }

      const pct = Math.min(99, Math.round((clampedT / totalDur) * 100));
      options.onProgress?.(pct, Number(clampedT.toFixed(1)), Number(totalDur.toFixed(1)));

      if (elapsedSec >= totalDur) break;
      const waitMs = Math.max(8, frameInterval - (performance.now() - now));
      await new Promise((r) => setTimeout(r, waitMs));
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const videoBlob = await donePromise;
    options.onProgress?.(100, Number(totalDur.toFixed(1)), Number(totalDur.toFixed(1)));
    return videoBlob;
  } finally {
    try {
      audioSrc?.stop();
    } catch {
      // ignore
    }
    try {
      await audioCtx?.close();
    } catch {
      // ignore
    }
    combinedTracks.forEach((t) => t.stop());
    booted.destroy();
    holder.remove();
  }
}
