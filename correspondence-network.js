/**
 * CorrespondenceNetwork draws the network of letters in the MELP corpus: one node per
 * correspondent, one line per pair of people who wrote to each other, with Maria Edgeworth
 * fixed at the centre.
 *
 *   import { CorrespondenceNetwork } from './correspondence-network.js';
 *   const graph = new CorrespondenceNetwork(document.getElementById('graph'), { nodeSizeMax: 80 });
 *   await graph.ready;
 *
 * The graph fills the target element, so the target needs a height. The class brings its own
 * styles (scoped to the element it creates), and loads vis-network and the MELP brand fonts
 * if the page has not already loaded them. See DEFAULTS for every config option.
 */

const DEFAULTS = {
  // Corpora REST endpoint for the MELP corpus.
  apiUrl: 'https://corpora.library.tamu.edu/api/corpus/62f554a9837071d8c49109de/',
  // Each letter in the side panel links to this URL followed by the letter's identifier.
  letterUrl: 'https://mariaedgeworth.org/letters/',

  // The person fixed at the centre of the graph. `image` resolves relative to the page.
  center: {
    xmlId: 'EdgeM1',
    label: 'Maria Edgeworth',
    image: 'edgeworth.png',
  },

  // Node radii in pixels. Each person's size, the centre's included, falls between these two
  // values, placed by the square root of how many letters they sent and received. The square
  // root keeps the centre, who is on nearly every letter, from compressing everyone else into
  // the bottom of the range.
  nodeSizeMin: 5,
  nodeSizeMax: 60,

  // The initial view centres on the central node and zooms it to a share of the space in the
  // target element, from 0 to 1. The most space the node can take is a circle as wide as the
  // target's shorter side: at 1 the node fills that circle (in a 900×300 target, 300px across),
  // and at 0.1 it covers a tenth of that circle's area. Correspondents far from the centre
  // start outside the view. Set to 0 to start zoomed out to fit the whole graph instead.
  centerNodeSpaceShare: 0.1,

  // XML ID of the correspondent the initial view centres on (e.g. 'EdgeM1'). The view zooms
  // to fit that person and everyone they exchanged letters with, keeping them in the middle,
  // and they start selected, so their node and lines are emphasised the way hovering over them
  // emphasises them. The layout itself is unchanged: `center` stays in the middle of the graph.
  // When null, the view centres on `center` at centerNodeSpaceShare with nothing emphasised.
  centralCorrespondent: null,

  // While true, the mouse wheel scrolls the page until the graph has focus (the reader clicks
  // into it), and only then zooms the graph. Clicking outside the graph gives the wheel back
  // to the page. Set to false to have the wheel always zoom the graph.
  wheelZoomRequiresFocus: true,

  // Text of the intro card. Set showIntro to false to hide the card, search box included.
  // While introCollapsed is true the card starts folded away behind a menu button.
  showIntro: true,
  introCollapsed: true,
  masthead: 'Maria Edgeworth\nLetters Project',
  title: 'Correspondence Network',

  // Palette and type follow the MELP WordPress theme (wordpress_theme/style.css).
  colors: {
    background: '#FEFCF7',
    text: '#464B4D',
    textMuted: '#596668',
    masthead: '#587385',
    panelHeader: '#E9E5DC',
    rule: '#D0D0CE',
    accent: '#CBBA69',
    accentDark: '#857217',
    node: '#587385',             // wrote to or from the centre
    nodeOuter: '#B8C9D5',        // wrote only to others in the corpus
    nodeOuterBorder: '#6F8596',
    edge: 'rgba(88, 115, 133, 0.35)',
    edgeOuter: 'rgba(195, 192, 184, 0.8)',
  },
  fonts: {
    serif: "'Libre Baskerville', Georgia, serif",
    sans: "'Public Sans', sans-serif",
  },
  // Set to false when the page already loads the fonts or uses others.
  loadFonts: true,
  fontsUrl: 'https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400' +
            '&family=Public+Sans:ital,wght@0,100..900;1,100..900&display=swap',
  // Loaded only when window.vis is not already on the page.
  visUrl: 'https://unpkg.com/vis-network@9.1.9/standalone/umd/vis-network.min.js',
};

const STYLE_ID = 'correspondence-network-styles';

const STYLES = `
.cn {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  container-type: size;
  background: var(--cn-background);
  color: var(--cn-text);
  font: 15px/1.5 var(--cn-sans);
}
.cn *, .cn *::before, .cn *::after { box-sizing: border-box; }
.cn:focus { outline: none; }
.cn.cn-active::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  box-shadow: inset 0 0 0 2px var(--cn-accent);
}
.cn-hint {
  position: absolute;
  left: 50%; bottom: 16px;
  z-index: 4;
  transform: translateX(-50%);
  padding: 6px 12px;
  border-radius: 4px;
  background: var(--cn-masthead);
  color: var(--cn-background);
  font: 13px var(--cn-sans);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s;
}
.cn-hint.cn-show { opacity: 0.95; }
.cn-canvas { position: absolute; inset: 0; }

.cn-card {
  background: var(--cn-background);
  border: 1px solid var(--cn-rule);
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}
.cn-eyebrow {
  font: 700 11px/1.3 var(--cn-sans);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--cn-text-muted);
}

.cn-intro { position: absolute; top: 16px; left: 16px; z-index: 2; }
.cn-menu, .cn-collapse {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 4px;
  cursor: pointer;
}
.cn-menu svg, .cn-collapse svg {
  width: 20px; height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
}
.cn-menu {
  width: 40px; height: 40px;
  color: var(--cn-background);
  background: var(--cn-masthead);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}
.cn-menu:hover, .cn-collapse:hover { background: var(--cn-accent); color: var(--cn-text); }
.cn-menu[hidden] { display: none; }
.cn-intro-panel {
  display: flex;
  flex-direction: column;
  width: 340px;
  max-width: calc(100cqw - 32px);
  max-height: calc(100cqh - 32px);
}
.cn-intro-panel[hidden] { display: none; }
.cn-masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: var(--cn-masthead);
  color: var(--cn-background);
  padding: 8px 8px 8px 16px;
  font: 12px/1.25 var(--cn-serif);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: pre-line;
}
.cn-collapse {
  flex: none;
  width: 30px; height: 30px;
  color: var(--cn-background);
  background: none;
}
.cn-intro-body { overflow-y: auto; }
.cn-intro-body { padding: 14px 16px 16px; }
.cn-title { margin: 0 0 6px; font: 400 22px/1.25 var(--cn-serif); color: var(--cn-text); }
.cn-summary { margin: 0 0 12px; color: var(--cn-text-muted); font-size: 13px; }
.cn-search { display: flex; margin: 0; }
.cn-search input {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  font: 13px var(--cn-sans);
  color: var(--cn-text);
  background: #fff;
  border: 1px solid var(--cn-rule);
  border-right: 0;
  border-radius: 4px 0 0 4px;
}
.cn-search input::placeholder { color: #767676; font-style: italic; }
.cn-search input:focus { outline: 2px solid var(--cn-accent); outline-offset: -1px; }
.cn-search button {
  padding: 0 14px;
  font: 700 11px var(--cn-sans);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--cn-text);
  background: var(--cn-accent);
  border: 0;
  border-radius: 0 4px 4px 0;
  cursor: pointer;
}
.cn-search button:hover { background: var(--cn-accent-dark); color: var(--cn-background); }
.cn-legend { display: flex; gap: 16px; margin-top: 14px; font-size: 12px; color: var(--cn-text-muted); flex-wrap: wrap; }
.cn-legend span::before {
  content: "";
  display: inline-block;
  width: 10px; height: 10px;
  border-radius: 50%;
  margin-right: 6px;
  vertical-align: -1px;
  background: var(--swatch);
  border: 1px solid var(--swatch-border, var(--swatch));
}

.cn-details {
  position: absolute;
  z-index: 3;
  top: 16px; right: 16px; bottom: 16px;
  width: 380px;
  max-width: calc(100% - 32px);
  display: none;
  flex-direction: column;
}
.cn-details.cn-open { display: flex; }
.cn-details header {
  position: relative;
  padding: 16px 44px 14px 18px;
  background: var(--cn-panel-header);
  border-bottom: 1px solid var(--cn-rule);
}
.cn-details h2 { margin: 4px 0 2px; font: 400 19px/1.3 var(--cn-serif); color: var(--cn-text); }
.cn-details-sub { color: var(--cn-text-muted); font-size: 13px; }
.cn-close {
  position: absolute; top: 12px; right: 12px;
  width: 28px; height: 28px;
  border: 0; border-radius: 4px;
  background: none; color: var(--cn-text-muted);
  font-size: 22px; line-height: 1; cursor: pointer;
}
.cn-close:hover { background: var(--cn-rule); color: var(--cn-text); }
.cn-letters { list-style: none; margin: 0; padding: 4px 18px; overflow-y: auto; flex: 1; }
.cn-letters li { padding: 12px 0; border-bottom: 1px solid var(--cn-rule); }
.cn-letters li:last-child { border-bottom: 0; }
.cn-letters a {
  display: block;
  margin-top: 3px;
  font: italic 15px/1.4 var(--cn-serif);
  color: var(--cn-text);
  text-decoration: none;
}
.cn-letters a:hover { color: var(--cn-masthead); text-decoration: underline; text-underline-offset: 3px; }

.cn div.vis-tooltip {
  padding: 8px 10px;
  font: 13px/1.45 var(--cn-sans);
  color: var(--cn-text);
  background: var(--cn-background);
  border: 1px solid var(--cn-rule);
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  white-space: pre-line;
}

.cn-status {
  position: absolute; top: 50%; left: 50%;
  transform: translate(-50%, -50%);
  max-width: 80%;
  text-align: center;
  font: italic 16px var(--cn-serif);
  color: var(--cn-text-muted);
}

@container (max-width: 700px) {
  .cn-details { top: auto; left: 16px; right: 16px; width: auto; max-width: none; height: 50%; min-height: min(240px, calc(100% - 32px)); }
}
`;

const TEMPLATE = `
<div class="cn-canvas"></div>
<div class="cn-status">Loading letters…</div>
<div class="cn-hint" aria-hidden="true">Click the graph to zoom with the scroll wheel</div>
<section class="cn-intro">
  <button class="cn-menu" type="button" aria-expanded="false" aria-label="Show correspondent search">
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>
  </button>
  <div class="cn-card cn-intro-panel">
  <div class="cn-masthead">
    <span class="cn-masthead-text"></span>
    <button class="cn-collapse" type="button" aria-label="Hide correspondent search">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>
    </button>
  </div>
  <div class="cn-intro-body">
    <h1 class="cn-title"></h1>
    <p class="cn-summary"></p>
    <form class="cn-search">
      <input type="search" placeholder="Find a correspondent…" autocomplete="off" aria-label="Find a correspondent">
      <button type="submit">Find</button>
    </form>
    <datalist></datalist>
    <div class="cn-legend">
      <span style="--swatch: var(--cn-node)"></span>
      <span style="--swatch: var(--cn-node-outer); --swatch-border: var(--cn-node-outer-border)">Wider circle</span>
    </div>
  </div>
  </div>
</section>
<aside class="cn-card cn-details">
  <header>
    <div class="cn-eyebrow cn-details-kind"></div>
    <h2 class="cn-details-title"></h2>
    <div class="cn-details-sub"></div>
    <button class="cn-close" type="button" aria-label="Close">×</button>
  </header>
  <ul class="cn-letters"></ul>
</aside>
`;

let instanceCount = 0;
let visPromise = null;
const letterRequests = new Map();   // apiUrl -> Promise of every letter from that API

async function fetchAllLetters(apiUrl) {
  const fields = 'identifier,title,date_composed,author,recipient';
  const letters = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${apiUrl}Letter/?page-size=500&page=${page}&only=${fields}`);
    if (!res.ok) throw new Error(`Corpora API returned ${res.status}`);
    const data = await res.json();
    letters.push(...data.records);
    if (!data.meta.has_next_page) return letters;
  }
}

function loadVis(url) {
  if (window.vis && window.vis.Network) return Promise.resolve(window.vis);
  if (!visPromise) {
    visPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = () => resolve(window.vis);
      script.onerror = () => {
        visPromise = null;
        reject(new Error(`Could not load vis-network from ${url}`));
      };
      document.head.append(script);
    });
  }
  return visPromise;
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  document.head.append(style);
}

function injectFonts(url) {
  if (document.querySelector(`link[rel="stylesheet"][href="${CSS.escape(url)}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  document.head.append(link);
}

const kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const clean = s => (s || '').replace(/\s+/g, ' ').trim();
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// vis-network renders a string tooltip on one line, so multi-line tooltips go in an element.
function tip(text) {
  const div = document.createElement('div');
  div.style.whiteSpace = 'pre-line';
  div.textContent = text;
  return div;
}

// Entity names look like "Surname, Given, Title, 1768-1849". The label keeps the surname and
// given name, and puts the life dates on a second line so that people sharing a name (e.g. the
// two Walter Scotts) stay distinguishable.
function labelFor(name) {
  const parts = name.split(',').map(s => s.trim()).filter(Boolean);
  const dateIdx = parts.findIndex(p => /\d{3,4}/.test(p));
  const dates = dateIdx >= 0 ? parts.splice(dateIdx, 1)[0] : '';
  const main = parts.slice(0, 2).join(', ').replace(/\s*\(.*?\)/g, '');
  return dates ? `${main}\n${dates}` : main;
}

// Dates outside Edgeworth's lifetime are placeholders in the corpus, so they sort as undated.
function yearOf(letter) {
  const y = parseInt((letter.date_composed || '').slice(0, 4), 10);
  return y >= 1740 && y <= 1870 ? y : null;
}

export class CorrespondenceNetwork {
  /**
   * @param {HTMLElement} target  Element the graph is drawn into; it fills the element.
   * @param {object} [config]     Overrides for DEFAULTS. `center`, `colors` and `fonts` merge
   *                              key by key, so passing one color keeps the others.
   */
  constructor(target, config = {}) {
    if (!(target instanceof HTMLElement)) {
      throw new TypeError('CorrespondenceNetwork needs a target HTMLElement');
    }
    this.target = target;
    this.config = {
      ...DEFAULTS,
      ...config,
      center: { ...DEFAULTS.center, ...config.center },
      colors: { ...DEFAULTS.colors, ...config.colors },
      fonts: { ...DEFAULTS.fonts, ...config.fonts },
    };
    this.network = null;
    this.graph = null;
    this.letters = [];

    this.#buildDom();
    // Resolves once the graph is drawn; rejects if the letters or vis-network fail to load.
    this.ready = this.#render();
  }

  /**
   * Selects and zooms to the first correspondent whose name matches `query` (case-insensitive,
   * partial matches allowed) and opens their letters. Returns false when nobody matches.
   */
  focus(query) {
    if (!this.network || !query) return false;
    const q = query.trim().toLowerCase();
    const id = this.searchIndex.get(query) ??
      [...this.searchIndex].find(([text]) => text.toLowerCase().includes(q))?.[1];
    if (!id) return false;
    this.network.selectNodes([id]);
    this.network.focus(id, { scale: 1.4, animation: { duration: 500 } });
    this.#showPerson(id);
    return true;
  }

  /** Expands (true) or collapses (false) the intro card behind its menu button. */
  setIntroOpen(open) {
    this.el.introPanel.hidden = !open;
    this.el.menu.hidden = open;
    this.el.menu.setAttribute('aria-expanded', String(open));
  }

  /** Removes the graph and everything it added to the target element. */
  destroy() {
    if (this.network) this.network.destroy();
    this.network = null;
    this.root.remove();
  }

  #buildDom() {
    const { config } = this;
    injectStyles();
    if (config.loadFonts) injectFonts(config.fontsUrl);

    const root = document.createElement('div');
    root.className = 'cn';
    root.innerHTML = TEMPLATE;
    for (const [key, value] of Object.entries(config.colors)) {
      root.style.setProperty(`--cn-${kebab(key)}`, value);
    }
    root.style.setProperty('--cn-serif', config.fonts.serif);
    root.style.setProperty('--cn-sans', config.fonts.sans);

    const $ = selector => root.querySelector(selector);
    this.root = root;
    this.el = {
      canvas: $('.cn-canvas'),
      status: $('.cn-status'),
      intro: $('.cn-intro'),
      menu: $('.cn-menu'),
      introPanel: $('.cn-intro-panel'),
      summary: $('.cn-summary'),
      form: $('.cn-search'),
      search: $('.cn-search input'),
      datalist: $('datalist'),
      details: $('.cn-details'),
      kind: $('.cn-details-kind'),
      title: $('.cn-details-title'),
      sub: $('.cn-details-sub'),
      letters: $('.cn-letters'),
    };

    $('.cn-masthead-text').textContent = config.masthead;
    $('.cn-title').textContent = config.title;
    $('.cn-legend span').textContent = `Wrote to or from ${config.center.label.split(' ')[0]}`;
    this.el.intro.hidden = !config.showIntro;
    this.setIntroOpen(!config.introCollapsed);

    this.el.menu.addEventListener('click', () => {
      this.setIntroOpen(true);
      this.el.search.focus();
    });
    $('.cn-collapse').addEventListener('click', () => {
      this.setIntroOpen(false);
      this.el.menu.focus();
    });
    this.el.introPanel.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      this.setIntroOpen(false);
      this.el.menu.focus();
    });

    // A datalist is tied to its input by id, so each instance gets its own.
    const listId = `cn-people-${++instanceCount}`;
    this.el.datalist.id = listId;
    this.el.search.setAttribute('list', listId);

    this.el.search.addEventListener('change', () => this.focus(this.el.search.value));
    this.el.form.addEventListener('submit', e => {
      e.preventDefault();
      this.focus(this.el.search.value);
    });
    $('.cn-close').addEventListener('click', () => {
      if (this.network) this.network.unselectAll();
      this.#hideLetters();
    });

    if (config.wheelZoomRequiresFocus) this.#gateWheelZoom();

    this.target.append(root);
  }

  // Lets the wheel scroll the page until the graph has focus. A capture-phase listener on the
  // root stops wheel events before they reach vis-network's canvas, which leaves the browser's
  // own scrolling untouched.
  #gateWheelZoom() {
    const root = this.root;
    const hint = root.querySelector('.cn-hint');
    let hintTimer;
    root.tabIndex = -1;

    root.addEventListener('wheel', e => {
      if (root.classList.contains('cn-active')) return;
      e.stopPropagation();
      if (!this.el.canvas.contains(e.target)) return;
      hint.classList.add('cn-show');
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => hint.classList.remove('cn-show'), 1500);
    }, { capture: true });

    // vis-network's pointer handling keeps the canvas from taking focus on its own.
    root.addEventListener('pointerdown', () => {
      if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
    }, { capture: true });

    root.addEventListener('focusin', () => {
      root.classList.add('cn-active');
      hint.classList.remove('cn-show');
    });
    root.addEventListener('focusout', e => {
      if (!root.contains(e.relatedTarget)) root.classList.remove('cn-active');
    });
  }

  async #render() {
    const { config, el } = this;
    let vis;
    try {
      [vis, this.letters] = await Promise.all([loadVis(config.visUrl), this.#fetchLetters()]);
    } catch (err) {
      el.status.textContent = `Could not load the correspondence: ${err.message}`;
      throw err;
    }

    // The canvas draws labels with whatever font is loaded at the time, so wait for the
    // configured fonts first.
    await Promise.all([
      document.fonts.load(`11px ${config.fonts.sans}`),
      document.fonts.load(`17px ${config.fonts.serif}`),
    ]).catch(() => {});

    const graph = this.graph = this.#buildGraph(this.letters);
    el.summary.textContent =
      `${plural(this.letters.length, 'letter')} among ${graph.nodes.length} correspondents. ` +
      `${plural(graph.unattributed, 'letter')} with an unidentified sender or recipient appear ` +
      `only in the letter lists. Click a person or a line to see the letters.`;

    this.searchIndex = new Map();
    for (const node of graph.nodes) {
      const text = node.id === graph.centerId ? config.center.label : node.label.replace('\n', ', ');
      this.searchIndex.set(text, node.id);
      const option = document.createElement('option');
      option.value = text;
      el.datalist.append(option);
    }

    const colors = config.colors;
    this.network = new vis.Network(
      el.canvas,
      { nodes: new vis.DataSet(graph.nodes), edges: new vis.DataSet(graph.edges) },
      {
        nodes: {
          shape: 'dot',
          font: { size: 11, face: config.fonts.sans, color: colors.text, strokeWidth: 3, strokeColor: colors.background },
          borderWidth: 1.5,
        },
        edges: {
          scaling: { min: 1, max: 10 },
          smooth: { type: 'continuous' },
          selectionWidth: 1.5,
        },
        // A fixed seed gives every instance, and every page load, the same layout.
        layout: { randomSeed: 1 },
        physics: {
          solver: 'forceAtlas2Based',
          forceAtlas2Based: { gravitationalConstant: -60, springConstant: 0.06, damping: 0.6, avoidOverlap: 0.6 },
          // fit: false leaves the initial view to #initialView.
          stabilization: { iterations: 600, fit: false },
        },
        interaction: { hover: true, tooltipDelay: 120, keyboard: false },
      }
    );

    this.network.on('click', params => {
      if (params.nodes.length) {
        this.#showPerson(params.nodes[0]);
      } else if (params.edges.length) {
        this.#showPair(params.edges[0]);
      } else {
        this.#hideLetters();
      }
    });

    // Freeze the layout once it settles so dragging a node moves only that node.
    await new Promise(resolve => {
      this.network.once('stabilizationIterationsDone', () => {
        this.network.setOptions({ physics: false });
        el.status.remove();
        this.#initialView();
        // vis-network skips drawing nodes whose last-drawn bounding box lies off-screen, and only
        // refreshes those boxes while drawing, so nodes that move into view with the initial
        // view appear on the second draw.
        this.network.once('afterDrawing', () => this.network.redraw());
        resolve();
      });
    });
    return this;
  }

  // With a central correspondent, centres on them, zoomed to fit their sub-network, and selects
  // them so their lines stand out. Otherwise centres on the graph's centre, zoomed so its node
  // covers centerNodeSpaceShare of the area of a circle as wide as the target's shorter side.
  #initialView() {
    const { centralCorrespondent } = this.config;
    if (centralCorrespondent) {
      const id = this.graph.idByXmlId.get(centralCorrespondent);
      if (id) {
        this.#fitSubNetwork(id);
        this.network.selectNodes([id]);
        return;
      }
      console.warn(`CorrespondenceNetwork: no correspondent in the graph has XML ID "${centralCorrespondent}"`);
    }

    const share = Math.min(Math.max(this.config.centerNodeSpaceShare || 0, 0), 1);
    const node = this.graph.nodes.find(n => n.id === this.graph.centerId);
    if (!share || !node) {
      this.#fitAll();
      return;
    }
    const maxDiameter = Math.min(this.target.clientWidth, this.target.clientHeight);
    const screenRadius = Math.sqrt(share) * maxDiameter / 2;
    const graphRadius = node.size + node.borderWidth / 2;
    this.network.moveTo({
      position: this.network.getPosition(node.id),
      scale: screenRadius / graphRadius,
    });
  }

  // Zooms to fit every node, labels included. vis-network's own fit() measures labels with
  // the same stale boxes #nodeBox avoids.
  #fitAll() {
    const padding = 24;
    const boxes = this.graph.nodes.map(n => this.#nodeBox(n.id));
    const left = Math.min(...boxes.map(b => b.left));
    const right = Math.max(...boxes.map(b => b.right));
    const top = Math.min(...boxes.map(b => b.top));
    const bottom = Math.max(...boxes.map(b => b.bottom));
    const width = Math.max(this.target.clientWidth - 2 * padding, 1);
    const height = Math.max(this.target.clientHeight - 2 * padding, 1);
    this.network.moveTo({
      position: { x: (left + right) / 2, y: (top + bottom) / 2 },
      scale: Math.min(width / (right - left), height / (bottom - top)),
    });
  }

  // Centres on `id` at the largest zoom that keeps it and all its correspondents, labels
  // included, inside the target element.
  #fitSubNetwork(id) {
    const padding = 24;
    const origin = this.network.getPosition(id);
    let reachX = 0;
    let reachY = 0;
    for (const nodeId of [id, ...this.network.getConnectedNodes(id)]) {
      const box = this.#nodeBox(nodeId);
      reachX = Math.max(reachX, Math.abs(box.left - origin.x), Math.abs(box.right - origin.x));
      reachY = Math.max(reachY, Math.abs(box.top - origin.y), Math.abs(box.bottom - origin.y));
    }
    const halfWidth = Math.max(this.target.clientWidth / 2 - padding, 1);
    const halfHeight = Math.max(this.target.clientHeight / 2 - padding, 1);
    this.network.moveTo({
      position: origin,
      scale: Math.min(halfWidth / reachX, halfHeight / reachY),
    });
  }

  // The box, in graph coordinates, around a node and the label vis-network centres below it.
  // vis-network's own getBoundingBox only moves a label's box when it draws the label, which it
  // skips for labels off-screen or too small to read, so this measures the label directly.
  #nodeBox(id) {
    const node = this.graph.nodes.find(n => n.id === id);
    const { x, y } = this.network.getPosition(id);
    const radius = node.size + node.borderWidth / 2;
    const fontSize = node.font ? node.font.size : 11;
    const fontFace = node.font ? node.font.face : this.config.fonts.sans;

    this.measureContext ??= document.createElement('canvas').getContext('2d');
    this.measureContext.font = `${fontSize}px ${fontFace}`;
    const lines = node.label.split('\n');
    const labelWidth = Math.max(...lines.map(line => this.measureContext.measureText(line).width));
    const labelHeight = lines.length * fontSize * 1.25;

    return {
      left: x - Math.max(radius, labelWidth / 2),
      right: x + Math.max(radius, labelWidth / 2),
      top: y - radius,
      bottom: y + radius + 2 + labelHeight,
    };
  }

  // Instances on the same page that read from the same API share one request.
  #fetchLetters() {
    const url = this.config.apiUrl;
    if (!letterRequests.has(url)) {
      letterRequests.set(url, fetchAllLetters(url).catch(err => {
        letterRequests.delete(url);
        throw err;
      }));
    }
    return letterRequests.get(url);
  }

  #buildGraph(letters) {
    const { center, colors, fonts, nodeSizeMin, nodeSizeMax } = this.config;
    const people = new Map();   // entity id -> { entity, sent, received, letters[] }
    const pairs = new Map();    // "idA|idB" (sorted) -> { a, b, ab, ba, letters[] }
    let unattributed = 0;

    const person = entity => {
      if (!people.has(entity.id)) people.set(entity.id, { entity, sent: 0, received: 0, letters: [] });
      return people.get(entity.id);
    };

    for (const letter of letters) {
      const { author, recipient } = letter;
      if (author) { const p = person(author); p.sent++; p.letters.push(letter); }
      if (recipient) { const p = person(recipient); p.received++; p.letters.push(letter); }
      if (!author || !recipient) { unattributed++; continue; }

      const [a, b] = [author.id, recipient.id].sort();
      const key = `${a}|${b}`;
      if (!pairs.has(key)) pairs.set(key, { a, b, ab: 0, ba: 0, letters: [] });
      const pair = pairs.get(key);
      author.id === a ? pair.ab++ : pair.ba++;
      pair.letters.push(letter);
    }

    const centerPerson = [...people.values()].find(p => p.entity.xml_id === center.xmlId);
    const centerId = centerPerson && centerPerson.entity.id;
    const linkedToCenter = new Set();
    for (const pair of pairs.values()) {
      if (pair.a === centerId) linkedToCenter.add(pair.b);
      if (pair.b === centerId) linkedToCenter.add(pair.a);
    }

    // People who appear only on letters with no identified counterpart have no edges, so they
    // are left out of the graph.
    const connected = new Set([...pairs.values()].flatMap(pair => [pair.a, pair.b]));
    const totals = [...connected].map(id => people.get(id).sent + people.get(id).received);
    const fewest = Math.sqrt(Math.min(...totals));
    const most = Math.sqrt(Math.max(...totals));
    const sizeFor = total => most === fewest ? nodeSizeMin :
      nodeSizeMin + (Math.sqrt(total) - fewest) / (most - fewest) * (nodeSizeMax - nodeSizeMin);

    const active = { background: colors.accent, border: colors.accentDark };
    const nodes = [];
    for (const [id, p] of people) {
      if (!connected.has(id)) continue;
      const total = p.sent + p.received;
      const tooltip = tip(`${p.entity.name}\n${p.sent} sent · ${p.received} received`);
      if (id === centerId) {
        nodes.push({
          id, x: 0, y: 0, fixed: true,
          shape: 'circularImage', image: center.image, size: sizeFor(total),
          label: center.label,
          title: tooltip,
          borderWidth: 4,
          color: { border: colors.accent, highlight: { border: colors.accentDark }, hover: { border: colors.accentDark } },
          font: { size: 17, color: colors.text, face: fonts.serif, strokeWidth: 5, strokeColor: colors.background },
        });
      } else {
        const inner = linkedToCenter.has(id);
        nodes.push({
          id, size: sizeFor(total), borderWidth: 1.5,
          label: labelFor(p.entity.name),
          title: tooltip,
          color: {
            background: inner ? colors.node : colors.nodeOuter,
            border: inner ? colors.node : colors.nodeOuterBorder,
            highlight: active,
            hover: active,
          },
        });
      }
    }

    const nameOf = id => people.get(id).entity.name;
    const edges = [...pairs.entries()].map(([key, pair]) => {
      const total = pair.ab + pair.ba;
      const touchesCenter = pair.a === centerId || pair.b === centerId;
      return {
        id: key, from: pair.a, to: pair.b, value: total,
        // Heavier correspondence pulls a correspondent closer to the centre.
        length: touchesCenter ? 140 + 320 / Math.sqrt(total) : 160,
        color: { color: touchesCenter ? colors.edge : colors.edgeOuter, highlight: colors.accentDark, hover: colors.accentDark },
        title: tip(`${plural(total, 'letter')}\n` +
                   `${nameOf(pair.a)} → ${nameOf(pair.b)}: ${pair.ab}\n` +
                   `${nameOf(pair.b)} → ${nameOf(pair.a)}: ${pair.ba}`),
      };
    });

    const idByXmlId = new Map(nodes.map(n => [people.get(n.id).entity.xml_id, n.id]));
    return { people, pairs, nodes, edges, centerId, idByXmlId, unattributed };
  }

  #showPerson(id) {
    const p = this.graph.people.get(id);
    const name = id === this.graph.centerId ? this.config.center.label : labelFor(p.entity.name).replace('\n', ', ');
    this.#showLetters('Correspondent', name, `${p.sent} sent · ${p.received} received`, p.letters, id);
  }

  #showPair(key) {
    const pair = this.graph.pairs.get(key);
    const short = id => id === this.graph.centerId
      ? this.config.center.label
      : labelFor(this.graph.people.get(id).entity.name).split('\n')[0];
    this.#showLetters('Correspondence', `${short(pair.a)} & ${short(pair.b)}`,
                      plural(pair.letters.length, 'letter'), pair.letters);
  }

  #showLetters(kind, heading, sub, letters, perspectiveId) {
    const { el } = this;
    el.kind.textContent = kind;
    el.title.textContent = heading;
    el.sub.textContent = sub;
    el.letters.replaceChildren();

    const sorted = [...letters].sort((x, y) => (yearOf(x) ?? 9999) - (yearOf(y) ?? 9999) ||
                                               (x.date_composed || '').localeCompare(y.date_composed || ''));
    for (const letter of sorted) {
      const li = document.createElement('li');
      if (perspectiveId) {
        const dir = document.createElement('span');
        dir.className = 'cn-eyebrow';
        dir.textContent = letter.author && letter.author.id === perspectiveId ? 'Sent' : 'Received';
        li.append(dir);
      }
      const a = document.createElement('a');
      a.href = this.config.letterUrl + encodeURIComponent(letter.identifier) + '/';
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = clean(letter.title) || letter.identifier;
      li.append(a);
      el.letters.append(li);
    }
    el.details.classList.add('cn-open');
    el.letters.scrollTop = 0;

    // In small containers the letters panel lands on top of the intro card, so fold the card
    // away behind its menu button.
    if (!el.introPanel.hidden) {
      const a = el.introPanel.getBoundingClientRect();
      const b = el.details.getBoundingClientRect();
      const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      if (overlap) this.setIntroOpen(false);
    }
  }

  #hideLetters() {
    this.el.details.classList.remove('cn-open');
  }
}

export default CorrespondenceNetwork;
