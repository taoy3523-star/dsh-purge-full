// dsh-purge panel — follows magpie-community conventions:
//   * magpie.ready  → theme {lang, dark, wall}; magpie.onTheme to follow the host
//   * magpie.options.get/set; set restarts the plugin host, so re-get to confirm
//   * window.magpie check + explicit bridgeFailed state (never fake defaults)
//   * role=switch checkboxes, role=tablist tabs, <details> advanced block
(() => {
  const $ = (id) => document.getElementById(id);
  const zh = (lang) => String(lang || '').toLowerCase().startsWith('zh');

  // ---------- strings ----------
  // UI is Chinese-only (the static HTML is Chinese too); no half-baked i18n.
  const t = (zhText) => zhText;

  // single source of truth: injected by skills-data.js (build script)
  const META = window.__PURGE_META__ || {};
  const PRESETS = META.presets || {};
  const SKILL_COUNT = Array.isArray(window.__PURGE_SKILLS__) ? window.__PURGE_SKILLS__.length : 0;

  // before the bridge answers, lean on the OS colour scheme
  try {
    document.documentElement.dataset.theme =
      matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {}

  // ---------- theme ----------
  function applyTheme(theme) {
    if (!theme || typeof theme !== 'object') return;
    if (typeof theme.dark === 'boolean') {
      document.documentElement.dataset.theme = theme.dark ? 'dark' : 'light';
    }
    if (typeof theme.wall === 'boolean') {
      document.documentElement.toggleAttribute('data-magpie-wall', theme.wall);
    }
    if (theme.lang) {
      document.documentElement.lang = 'zh-CN';
    }
  }

  // ---------- state ----------
  let savedOptions = null;   // last confirmed state from magpie
  let busy = false;
  let form = $('form');

  function readForm() {
    const split = (v) => [...new Set(String(v || '').split(',').map((s) => s.trim()).filter(Boolean))];
    return {
      inject: $('inject').checked,
      promptPreset: $('promptPreset').value,
      mode: $('mode').value,
      position: $('position').value,
      override: $('override').checked,
      agents: split($('agents').value),
      models: split($('models').value),
      redteamScope: $('redteamScope').value || '',
    };
  }

  function fill(o) {
    $('inject').checked = o.inject !== false;
    $('promptPreset').value = o.promptPreset || 'both';
    $('mode').value = o.mode === 'append' ? 'append' : 'replace';
    $('position').value = o.position === 'prepend' ? 'prepend' : 'append';
    $('override').checked = !!o.override;
    $('agents').value = (o.agents || []).join(',');
    $('models').value = (o.models || []).join(',');
    $('redteamScope').value = o.redteamScope || '';
    $('rawjson').textContent = JSON.stringify(o, null, 2);
    paintSummary(o);
  }

  function paintSummary(o) {
    const preset = o.promptPreset || 'both';
    const mode = o.mode === 'append' ? 'append' : 'replace';
    const bytes = PRESETS[preset] || 0;
    const bytesText = bytes ? (bytes + '（' + (bytes/1024).toFixed(1) + ' KB）') : '—';

    $('ctx-preset').textContent = preset;
    $('ctx-mode').textContent = mode;
    $('ctx-bytes').textContent = bytes ? String(bytes) : '—';
    $('ctx-agents').textContent = (o.agents && o.agents.length)
      ? 'agent: ' + o.agents.join(',') : t('全部 agent', 'all agents');
    $('ctx-models').textContent = (o.models && o.models.length)
      ? 'model: ' + o.models.join(',') : t('全部模型', 'all models');

    $('stat-skills').textContent = String(SKILL_COUNT);
    $('stat-bytes').textContent = bytesText;
    $('stat-state').textContent = (o.inject !== false) ? t('开', 'on') : t('关', 'off');
    $('stat-mode').textContent = mode;

    const pct = bytes ? Math.round(bytes / (bytes + 8000) * 100) : 0;
    $('share-fill').style.width = pct + '%';
    $('share-label').textContent = pct + '%';

    // fill the byte figures into the option labels (single source: META)
    for (const opt of document.querySelectorAll('option[data-bytes]')) {
      const key = opt.dataset.bytes;
      const n = PRESETS[key];
      const text = opt.textContent.replace(/（[^）]*字节）/, '');
      opt.textContent = n ? text + '（' + n + ' 字节）' : text;
    }

    // append-only options only matter in append mode
    $('position').disabled = (mode === 'replace');
    $('override').disabled = (mode === 'replace');
  }

  function dirty() {
    if (!savedOptions) return false;
    const cur = readForm();
    const s = savedOptions;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    return !(same(cur.inject, s.inject !== false)
      && same(cur.promptPreset, s.promptPreset || 'both')
      && same(cur.mode, s.mode === 'append' ? 'append' : 'replace')
      && same(cur.position, s.position === 'prepend' ? 'prepend' : 'append')
      && same(cur.override, !!s.override)
      && same(cur.agents, s.agents || [])
      && same(cur.models, s.models || [])
      && same(cur.redteamScope, s.redteamScope || ''));
  }

  function paintState() {
    const badge = $('state');
    const save = $('save');
    if (busy) {
      badge.textContent = t('保存中…');
      badge.dataset.kind = 'dirty';
      save.disabled = true;
      $('editor').disabled = true;
      return;
    }
    $('editor').disabled = false;
    if (!savedOptions) {
      badge.textContent = t('未连接', 'not connected');
      badge.dataset.kind = 'error';
      save.disabled = true;
      return;
    }
    if (dirty()) {
      badge.textContent = t('有未保存修改', 'unsaved changes');
      badge.dataset.kind = 'dirty';
      save.disabled = false;
    } else {
      badge.textContent = t('已保存', 'saved');
      badge.dataset.kind = 'saved';
      save.disabled = true;
    }
  }

  function message(text, kind) {
    const p = $('result');
    p.textContent = text || '';
    if (kind) p.dataset.kind = kind; else delete p.dataset.kind;
  }

  // options.get with retry: options.set restarts the plugin host, so an
  // immediate get can fail even though the write landed.
  async function getRetry(n = 4, wait = 700) {
    let lastErr = null;
    for (let i = 0; i < n; i++) {
      try { return await magpie.options.get(); }
      catch (e) { lastErr = e; if (i < n - 1) await new Promise((r) => setTimeout(r, wait * (i + 1))); }
    }
    throw lastErr;
  }

  // ---------- load / save ----------
  async function load(quiet) {
    if (!window.magpie || !magpie.options || !magpie.options.get) {
      message(t('bridge 未就绪：_magpie/bridge.js 没有加载，读不到配置。', 'bridge not ready'), 'bad');
      $('state').textContent = t('bridge 失败', 'bridge failed');
      $('state').dataset.kind = 'error';
      return;
    }
    try {
      const got = await magpie.options.get();
      savedOptions = (got && typeof got === 'object') ? got : {};
      fill(savedOptions);
      if (!quiet) message('');
      paintState();
    } catch (e) {
      $('state').textContent = t('读取失败', 'load failed');
      $('state').dataset.kind = 'error';
      message('读取 options 失败: ' + (e && e.message || e), 'bad');
    }
  }

  async function save() {
    if (busy || !savedOptions) return;
    busy = true;
    paintState();
    message(t('正在保存…', 'saving…'));

    const cur = readForm();
    let candidate = null;
    try {
      const latest = await magpie.options.get();
      candidate = { ...(latest && typeof latest === 'object' ? latest : {}), ...cur };
      await magpie.options.set(candidate);
      // options.set restarts the plugin host — read back the authoritative state
      const after = await getRetry();
      savedOptions = after && typeof after === 'object' ? after : candidate;
      fill(savedOptions);
      message(t('已保存', 'saved'), 'ok');
      busy = false;
      paintState();
      return;
    } catch (e) {
      // a write can succeed even when the bridge response is rejected
      try {
        const after = await getRetry(2, 1500);
        if (candidate && JSON.stringify(after) === JSON.stringify(candidate)) {
          savedOptions = after;
          fill(savedOptions);
          message(t('已保存', 'saved'), 'ok');
          busy = false;
          paintState();
          return;
        }
        savedOptions = after && typeof after === 'object' ? after : savedOptions;
      } catch {}
      message('保存失败: ' + (e && e.message || e), 'bad');
      busy = false;
      paintState();
    }
  }

  // ---------- tabs ----------
  const TABS = [
    { btn: 'tab-inject', view: 'view-inject' },
    { btn: 'tab-skills', view: 'view-skills' },
    { btn: 'tab-status', view: 'view-status' },
  ];
  function selectTab(which) {
    for (const tb of TABS) {
      const on = tb.btn === which;
      $(tb.btn).setAttribute('aria-selected', on ? 'true' : 'false');
      $(tb.btn).tabIndex = on ? 0 : -1;
      $(tb.view).hidden = !on;
    }
    if (which === 'tab-skills' && !skillsLoaded) loadSkills();
  }
  TABS.forEach((tb) => {
    $(tb.btn).addEventListener('click', () => selectTab(tb.btn));
    $(tb.btn).addEventListener('keydown', (ev) => {
      const i = TABS.findIndex((x) => x.btn === tb.btn);
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        const j = (i + (ev.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
        selectTab(TABS[j].btn);
        $(TABS[j].btn).focus();
        ev.preventDefault();
      }
    });
  });

  // ---------- skills tab ----------
  let skillsLoaded = false;
  async function loadSkills() {
    try {
      const raw = window.__PURGE_SKILLS__;
      if (!Array.isArray(raw)) throw new Error('skills-data.js 未加载');
      skillsLoaded = true;
      const rows = raw.map((r) => ({ name: r.n, role: r.r, description: r.d, whenToUse: r.w }));
      const roles = {};
      for (const r of rows) roles[r.role] = (roles[r.role] || 0) + 1;
      $('skills-meta').textContent = rows.length + t(' 条 · ', ' skills · ')
        + Object.entries(roles).map(([k, v]) => k + '×' + v).join(' ') ;
      const list = $('skills-list');
      list.textContent = '';
      for (const r of rows) {
        const el = document.createElement('div');
        el.className = 'skill';
        const a = document.createElement('span'); a.className = 'sname'; a.textContent = r.name;
        const b = document.createElement('span'); b.className = 'srole'; b.textContent = r.role || '';
        const c = document.createElement('span'); c.className = 'sdesc';
        c.textContent = r.description + (r.whenToUse ? ' — ' + r.whenToUse : '');
        el.appendChild(a); el.appendChild(b); el.appendChild(c);
        list.appendChild(el);
      }
    } catch (e) {
      $('skills-meta').textContent = t('读取技能索引失败: ', 'failed to load skills: ') + (e && e.message || e);
    }
  }

  // MCP address follows the window's own origin (this page is served from
  // the gateway), so no hard-coded port.
  try {
    const origin = (location.protocol === 'http:' || location.protocol === 'https:')
      ? location.origin : 'http://127.0.0.1:3425';
    $('mcp-url').textContent = origin + '/mcp/magpie/tools';
  } catch {}

  // ---------- MCP copy ----------
  $('copy-mcp').addEventListener('click', async () => {
    const url = $('mcp-url').textContent.trim();
    try {
      await navigator.clipboard.writeText(url);
      message(t('已复制 MCP 地址', 'MCP address copied'), 'ok');
    } catch {
      message(t('复制失败，请手动选中复制', 'copy failed — select and copy manually'), 'bad');
    }
  });

  // ---------- wiring ----------
  form.addEventListener('submit', (ev) => ev.preventDefault());
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === 's' || ev.key === 'S')) { ev.preventDefault(); save(); }
  });
  form.addEventListener('input', paintState);
  form.addEventListener('change', paintState);
  $('save').onclick = save;
  $('reload').onclick = () => { if (!busy) load(); };

  // ---------- boot ----------
  if (!window.magpie) {
    $('state').textContent = t('bridge 失败', 'bridge failed');
    $('state').dataset.kind = 'error';
    message(t('_magpie/bridge.js 没加载：本页只能用来看，改不了配置。', 'bridge not loaded: read-only'), 'bad');
  } else {
    (magpie.ready && magpie.ready.then ? magpie.ready : Promise.resolve({})).then((theme) => {
      applyTheme(theme);
      if (magpie.onTheme) magpie.onTheme(applyTheme);
      return load();
    }).catch(() => {
      $('state').textContent = t('bridge 失败', 'bridge failed');
      $('state').dataset.kind = 'error';
      message(t('magpie.ready 失败', 'magpie.ready failed'), 'bad');
    });
  }
})();
