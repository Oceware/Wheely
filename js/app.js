/* =========================================================
   app.js – application logic and user interface

   Data model (saved in localStorage via AppStorage):
   {
     lists:    [{ id, title, names: [{ id, text }], createdAt, updatedAt, lastUsed }],
     currentId: id of the list shown on the wheel,
     winners:  [{ name, list, time }]   (newest first)
     settings: { removeWinner, sound, duration, scheme, customColors }
   }

   Colour schemes are defined in themes.js; `settings.scheme` is the
   selected scheme id ('custom' = the user's own colours).

   "Drawn" names (already picked during this visit) are kept in
   sessionStorage as { [listId]: [nameId, ...] }. They disappear
   from the wheel but stay in the saved list, so the full list is
   available again next time (or immediately with "Restore all").
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- Constants ---------------- */
  const MAX_NAMES = 1000;
  const MAX_NAME_LENGTH = 80;
  const MAX_WINNERS = 200;

  const DEFAULT_NAMES = ['Alice', 'Bob', 'Charlie', 'Diana', 'Ethan', 'Fatima', 'George', 'Hana'];

  const ICONS = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    restore: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    merge: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    rename: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg>',
  };

  /* ---------------- DOM references ---------------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    canvas: $('wheelCanvas'), spinBtn: $('spinBtn'), pointer: $('pointer'), hint: $('hint'),
    lastWinner: $('lastWinner'), lastWinnerName: $('lastWinnerName'),
    panel: document.querySelector('.panel'),
    tabs: document.querySelectorAll('.tab'),
    listTitle: $('listTitle'), addForm: $('addForm'), addInput: $('addInput'),
    nameList: $('nameList'), namesEmpty: $('namesEmpty'), namesCount: $('namesCount'),
    shuffleBtn: $('shuffleBtn'), sortBtn: $('sortBtn'), bulkBtn: $('bulkBtn'),
    restoreBtn: $('restoreBtn'), clearBtn: $('clearBtn'),
    removeWinnerToggle: $('removeWinnerToggle'), durationSelect: $('durationSelect'),
    savedLists: $('savedLists'), newListBtn: $('newListBtn'), dupListBtn: $('dupListBtn'),
    winnerList: $('winnerList'), winnersEmpty: $('winnersEmpty'),
    copyWinnersBtn: $('copyWinnersBtn'), clearWinnersBtn: $('clearWinnersBtn'),
    namesBadge: $('namesBadge'), listsBadge: $('listsBadge'), winnersBadge: $('winnersBadge'),
    winnerDialog: $('winnerDialog'), winnerTitle: $('winnerTitle'), winnerSub: $('winnerSub'),
    keepBtn: $('keepBtn'), continueBtn: $('continueBtn'),
    bulkDialog: $('bulkDialog'), bulkText: $('bulkText'), bulkSave: $('bulkSave'), bulkCancel: $('bulkCancel'),
    shareBtn: $('shareBtn'), soundBtn: $('soundBtn'),
    historyBtn: $('historyBtn'), historyDialog: $('historyDialog'), historyClose: $('historyClose'),
    schemeGroups: $('schemeGroups'), customSwatches: $('customSwatches'),
    addColorBtn: $('addColorBtn'), copySchemeBtn: $('copySchemeBtn'),
    colorsSwatch: $('colorsSwatch'), brandLogo: $('brandLogo'),
    confetti: $('confettiCanvas'), toast: $('toast'),
  };

  /* ---------------- Helpers ---------------- */
  const uid = () => Date.now().toString(36) + '-' + SecureRandom.int(0x7fffffff).toString(36);
  const now = () => Date.now();
  const cleanName = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  const prefersReducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function makeList(title, texts) {
    const t = now();
    return {
      id: uid(),
      title: title || 'Untitled list',
      names: texts.map((text) => ({ id: uid(), text })),
      createdAt: t, updatedAt: t, lastUsed: t,
    };
  }

  function defaultState() {
    const list = makeList('Example team', DEFAULT_NAMES);
    return {
      lists: [list],
      currentId: list.id,
      winners: [],
      settings: {
        removeWinner: true, sound: true, duration: 6,
        scheme: Themes.DEFAULT_ID,                     // pastel by default
        customColors: Themes.get(Themes.DEFAULT_ID).colors.slice(),
      },
    };
  }

  /** Validates data read from storage so a corrupted entry never breaks the app. */
  function normalizeState(raw) {
    if (!raw || !Array.isArray(raw.lists)) return defaultState();
    const lists = raw.lists
      .filter((l) => l && typeof l.id === 'string' && Array.isArray(l.names))
      .map((l) => ({
        id: l.id,
        title: typeof l.title === 'string' && l.title.trim() ? l.title.slice(0, 60) : 'Untitled list',
        names: l.names
          .filter((n) => n && typeof n.id === 'string' && typeof n.text === 'string' && n.text.trim())
          .map((n) => ({ id: n.id, text: cleanName(n.text) }))
          .slice(0, MAX_NAMES),
        createdAt: +l.createdAt || now(),
        updatedAt: +l.updatedAt || now(),
        lastUsed: +l.lastUsed || now(),
      }));
    if (!lists.length) return defaultState();
    const s = raw.settings || {};
    return {
      lists,
      currentId: lists.some((l) => l.id === raw.currentId) ? raw.currentId : lists[0].id,
      winners: Array.isArray(raw.winners)
        ? raw.winners.filter((w) => w && typeof w.name === 'string').slice(0, MAX_WINNERS)
        : [],
      settings: {
        removeWinner: s.removeWinner !== false,
        sound: s.sound !== false,
        duration: [3, 6, 10].includes(+s.duration) ? +s.duration : 6,
        // Older saved data has no scheme: it gets the pastel default
        scheme: Themes.isValidId(s.scheme) ? s.scheme : Themes.DEFAULT_ID,
        customColors: Themes.sanitizeCustom(s.customColors),
      },
    };
  }

  /* ---------------- State ---------------- */
  let state = normalizeState(AppStorage.loadState());
  let drawn = AppStorage.loadDrawn();   // { listId: [nameId, ...] }
  let spinning = false;
  let pendingWinner = null;              // name object waiting for the dialog to close
  let dialogDecision = 'continue';
  let editingId = null;                  // name currently edited inline
  let toastTimer = null;

  const current = () => state.lists.find((l) => l.id === state.currentId);

  function drawnSet(listId = state.currentId) {
    return new Set(drawn[listId] || []);
  }

  /** Names still on the wheel, in list order. */
  function activeNames() {
    const d = drawnSet();
    return current().names.filter((n) => !d.has(n.id));
  }

  function persist() {
    AppStorage.saveState(state);
    AppStorage.saveDrawn(drawn);
  }

  /** Marks the current list as modified, saves and re-renders. */
  function commit() {
    const list = current();
    list.updatedAt = now();
    // Drop "drawn" ids that no longer exist in the list
    const ids = new Set(list.names.map((n) => n.id));
    if (drawn[list.id]) drawn[list.id] = drawn[list.id].filter((id) => ids.has(id));
    persist();
    render();
  }

  /** Palette of the selected colour scheme. */
  function palette() {
    return Themes.get(state.settings.scheme, state.settings.customColors).colors;
  }

  /** Colour of each active name, matching its wheel segment. */
  function colorMap(active) {
    const colors = Themes.segmentColors(palette(), active.length);
    const map = new Map();
    active.forEach((name, i) => map.set(name.id, colors[i]));
    return map;
  }

  /* ---------------- Rendering ---------------- */
  const wheel = new Wheel(el.canvas, {
    onTick: () => {
      Sound.tick();
      // Little "flick" of the pointer on every segment boundary
      if (el.pointer.animate && !prefersReducedMotion()) {
        el.pointer.animate(
          [{ transform: 'translateX(-50%) rotate(0deg)' }, { transform: 'translateX(-50%) rotate(-14deg)' }, { transform: 'translateX(-50%) rotate(0deg)' }],
          { duration: 110, easing: 'ease-out' }
        );
      }
    },
  });
  const confetti = new Confetti(el.confetti);

  function render() {
    applyTheme();
    renderColors();
    renderWheel();
    renderNames();
    renderLists();
    renderWinners();
    renderControls();
  }

  function renderWheel() {
    const active = activeNames();
    const colors = colorMap(active);
    wheel.emptyMessage = current().names.length ? 'Everyone has been picked!' : 'Add names to get started';
    wheel.setSegments(active.map((n) => ({ label: n.text, color: colors.get(n.id) })));
  }

  function renderNames() {
    const list = current();
    const active = activeNames();
    const colors = colorMap(active);
    const d = drawnSet();

    if (document.activeElement !== el.listTitle) el.listTitle.value = list.title;

    el.nameList.textContent = '';
    const frag = document.createDocumentFragment();
    for (const name of list.names) {
      const isDrawn = d.has(name.id);
      const li = document.createElement('li');
      li.className = 'name-item' + (isDrawn ? ' is-drawn' : '');
      li.dataset.id = name.id;

      const dot = document.createElement('span');
      dot.className = 'dot';
      if (!isDrawn) dot.style.background = colors.get(name.id);
      li.appendChild(dot);

      if (editingId === name.id) {
        const input = document.createElement('input');
        input.className = 'input name-edit';
        input.value = name.text;
        input.maxLength = MAX_NAME_LENGTH;
        input.setAttribute('aria-label', 'Edit name');
        input.dataset.role = 'edit-input';
        li.appendChild(input);
      } else {
        const span = document.createElement('span');
        span.className = 'name-text';
        span.textContent = name.text;       // textContent: names are never interpreted as HTML
        span.title = isDrawn ? `${name.text} (already picked)` : 'Click to edit';
        span.dataset.action = 'edit';
        li.appendChild(span);
      }

      const actions = document.createElement('span');
      actions.className = 'row-actions';
      if (isDrawn) actions.appendChild(iconButton('restore', 'Put back on the wheel', ICONS.restore));
      else actions.appendChild(iconButton('edit', 'Edit name', ICONS.edit));
      actions.appendChild(iconButton('delete', 'Remove name', ICONS.trash, 'danger'));
      li.appendChild(actions);
      frag.appendChild(li);
    }
    el.nameList.appendChild(frag);

    // Focus the inline editor if one is open
    const editor = el.nameList.querySelector('[data-role="edit-input"]');
    if (editor) { editor.focus(); editor.select(); }

    const total = list.names.length;
    const picked = total - active.length;
    el.namesEmpty.hidden = total > 0;
    el.namesCount.textContent = total
      ? `${active.length} on the wheel` + (picked ? ` · ${picked} already picked` : '')
      : '';
    el.namesBadge.textContent = active.length;
  }

  function iconButton(action, label, svg, extraClass) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn' + (extraClass ? ' ' + extraClass : '');
    b.dataset.action = action;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = svg;   // static icon markup only
    return b;
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return sameDay
      ? 'today ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  }

  function renderLists() {
    const lists = state.lists.slice().sort((a, b) => b.lastUsed - a.lastUsed);
    el.savedLists.textContent = '';
    for (const list of lists) {
      const isCurrent = list.id === state.currentId;
      const li = document.createElement('li');
      li.className = 'saved-list' + (isCurrent ? ' is-current' : '');
      li.dataset.id = list.id;

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'saved-list-main';
      main.dataset.action = 'open';
      main.title = isCurrent ? 'Currently on the wheel' : 'Load this list on the wheel';
      const title = document.createElement('span');
      title.className = 'saved-list-title';
      title.textContent = list.title;
      if (isCurrent) {
        const tag = document.createElement('span');
        tag.className = 'current-tag';
        tag.textContent = 'on wheel';
        title.appendChild(tag);
      }
      const meta = document.createElement('span');
      meta.className = 'saved-list-meta';
      const count = list.names.length;
      meta.textContent = `${count} name${count === 1 ? '' : 's'} · used ${formatDate(list.lastUsed)}`;
      main.append(title, meta);

      const actions = document.createElement('span');
      actions.className = 'row-actions';
      const merge = iconButton('merge', 'Add these names to the current wheel', ICONS.merge);
      merge.disabled = isCurrent || !count;
      actions.append(merge, iconButton('rename', 'Rename list', ICONS.rename), iconButton('delete', 'Delete list', ICONS.trash, 'danger'));

      li.append(main, actions);
      el.savedLists.appendChild(li);
    }
    el.listsBadge.textContent = state.lists.length;
  }

  function renderWinners() {
    el.winnerList.textContent = '';
    for (const w of state.winners) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'w-name';
      name.textContent = w.name;
      const meta = document.createElement('span');
      meta.className = 'w-meta';
      meta.textContent = `${w.list} · ${formatDate(w.time)}`;
      li.append(name, meta);
      el.winnerList.appendChild(li);
    }
    el.winnersEmpty.hidden = state.winners.length > 0;
    el.winnersBadge.textContent = state.winners.length;
    el.winnersBadge.hidden = !state.winners.length;
    el.copyWinnersBtn.disabled = el.clearWinnersBtn.disabled = !state.winners.length;
  }

  function renderControls() {
    const list = current();
    const activeCount = activeNames().length;
    el.spinBtn.disabled = spinning || activeCount === 0;
    el.restoreBtn.disabled = activeCount === list.names.length;
    el.clearBtn.disabled = list.names.length < 1;
    el.shuffleBtn.disabled = el.sortBtn.disabled = list.names.length < 2;
    el.removeWinnerToggle.checked = state.settings.removeWinner;
    el.durationSelect.value = String(state.settings.duration);
    el.soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
    Sound.setEnabled(state.settings.sound);

    if (!list.names.length) el.hint.textContent = 'Add some names to start';
    else if (!activeCount) el.hint.textContent = 'Everyone has been picked – use “Restore all” to start again';
    else el.hint.innerHTML = 'Click the wheel or press <kbd>Space</kbd> to spin';
  }

  /* ---------------- Colour schemes ---------------- */

  /** A CSS conic-gradient showing a palette as a tiny wheel. */
  function conic(colors) {
    const step = 100 / colors.length;
    return 'conic-gradient(' + colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(', ') + ')';
  }

  /** Pushes the interface colours of the selected scheme into CSS variables. */
  function applyTheme() {
    const scheme = Themes.get(state.settings.scheme, state.settings.customColors);
    const colors = scheme.colors;
    const ui = Themes.uiColors(colors, scheme.accent);
    const root = document.documentElement.style;
    root.setProperty('--accent', ui.accent);
    root.setProperty('--accent-2', ui.accent2);
    root.setProperty('--accent-soft', ui.accentSoft);
    root.setProperty('--blob-1', ui.blobs[0]);
    root.setProperty('--blob-2', ui.blobs[1]);
    root.setProperty('--blob-3', ui.blobs[2]);
    el.brandLogo.style.background = conic(colors);
    el.colorsSwatch.style.background = conic(colors);
    // Confetti: scheme colours plus the accents, so it stays visible with pastels
    confetti.setColors(colors.concat([ui.accent, ui.accent2]));
  }

  /** Builds the scheme cards (grouped) in the Colors tab. */
  function renderColors() {
    const selected = state.settings.scheme;
    el.schemeGroups.textContent = '';

    const groups = new Map();
    Themes.SCHEMES.forEach((sch) => {
      if (!groups.has(sch.group)) groups.set(sch.group, []);
      groups.get(sch.group).push(sch);
    });
    groups.set('Custom', [Themes.get(Themes.CUSTOM_ID, state.settings.customColors)]);

    for (const [name, schemes] of groups) {
      const section = document.createElement('section');
      section.className = 'scheme-group';
      const h = document.createElement('h3');
      h.className = 'group-title';
      h.textContent = name;
      const grid = document.createElement('div');
      grid.className = 'scheme-grid';
      schemes.forEach((sch) => grid.appendChild(schemeCard(sch, sch.id === selected)));
      section.append(h, grid);
      el.schemeGroups.appendChild(section);
    }
    renderCustomSwatches();
  }

  function schemeCard(sch, isSelected) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'scheme-card' + (isSelected ? ' is-selected' : '');
    b.dataset.scheme = sch.id;
    b.setAttribute('aria-pressed', String(isSelected));
    b.title = `Use the “${sch.name}” colors`;

    const wheelPreview = document.createElement('span');
    wheelPreview.className = 'scheme-wheel';
    wheelPreview.style.background = conic(sch.colors);

    const info = document.createElement('span');
    info.className = 'scheme-info';
    const label = document.createElement('span');
    label.className = 'scheme-name';
    label.textContent = sch.name;
    const strip = document.createElement('span');
    strip.className = 'scheme-strip';
    sch.colors.forEach((c) => {
      const i = document.createElement('i');
      i.style.background = c;
      strip.appendChild(i);
    });
    info.append(label, strip);

    const check = document.createElement('span');
    check.className = 'scheme-check';
    check.innerHTML = ICONS.check;   // static icon markup only
    b.append(wheelPreview, info, check);
    return b;
  }

  /** The editable colour circles of the custom scheme. */
  function renderCustomSwatches() {
    const colors = state.settings.customColors;
    el.customSwatches.textContent = '';
    colors.forEach((c, i) => {
      const wrap = document.createElement('span');
      wrap.className = 'swatch';
      wrap.dataset.index = i;

      const label = document.createElement('label');
      label.className = 'swatch-color';
      label.style.background = c;
      label.title = 'Change this color';
      const input = document.createElement('input');
      input.type = 'color';
      input.value = c.toLowerCase();
      input.setAttribute('aria-label', `Color ${i + 1}`);
      input.dataset.index = i;
      label.appendChild(input);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'swatch-remove';
      remove.dataset.index = i;
      remove.setAttribute('aria-label', `Remove color ${i + 1}`);
      remove.title = 'Remove';
      remove.innerHTML = ICONS.close;
      remove.disabled = colors.length <= Themes.MIN_CUSTOM;

      wrap.append(label, remove);
      el.customSwatches.appendChild(wrap);
    });
    el.addColorBtn.disabled = colors.length >= Themes.MAX_CUSTOM;
    el.copySchemeBtn.disabled = state.settings.scheme === Themes.CUSTOM_ID;
  }

  function selectScheme(id) {
    if (!Themes.isValidId(id) || id === state.settings.scheme) return;
    state.settings.scheme = id;
    persist();
    render();
  }

  /** Lightweight update while a colour picker is being dragged (no DOM rebuild). */
  function previewCustomColor(index, value) {
    state.settings.customColors[index] = value.toUpperCase();
    state.settings.scheme = Themes.CUSTOM_ID;
    const sw = el.customSwatches.querySelector(`.swatch[data-index="${index}"] .swatch-color`);
    if (sw) sw.style.background = value;
    // Refresh the custom card preview and the selection state
    el.schemeGroups.querySelectorAll('.scheme-card').forEach((card) => {
      const on = card.dataset.scheme === Themes.CUSTOM_ID;
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-pressed', String(on));
      if (on) {
        card.querySelector('.scheme-wheel').style.background = conic(state.settings.customColors);
        const dot = card.querySelectorAll('.scheme-strip i')[index];
        if (dot) dot.style.background = value;
      }
    });
    el.copySchemeBtn.disabled = true;
    applyTheme();
    renderWheel();
  }

  /* ---------------- Name actions ---------------- */

  function addNames(texts) {
    const list = current();
    const cleaned = texts.map(cleanName).filter(Boolean);
    if (!cleaned.length) return 0;
    const room = MAX_NAMES - list.names.length;
    const accepted = cleaned.slice(0, Math.max(0, room));
    accepted.forEach((text) => list.names.push({ id: uid(), text }));
    if (accepted.length < cleaned.length) toast(`Limit reached: ${MAX_NAMES} names per list`);
    commit();
    return accepted.length;
  }

  function removeName(id) {
    const list = current();
    list.names = list.names.filter((n) => n.id !== id);
    commit();
  }

  function saveEdit(id, value) {
    const list = current();
    const name = list.names.find((n) => n.id === id);
    editingId = null;
    const text = cleanName(value);
    if (name && text) name.text = text;   // empty input = cancel, keep old name
    commit();
  }

  function restoreName(id) {
    drawn[state.currentId] = (drawn[state.currentId] || []).filter((x) => x !== id);
    persist();
    render();
  }

  function markDrawn(id) {
    const arr = drawn[state.currentId] || (drawn[state.currentId] = []);
    if (!arr.includes(id)) arr.push(id);
    persist();
  }

  /* ---------------- List actions ---------------- */

  function switchList(id) {
    if (!state.lists.some((l) => l.id === id)) return;
    state.currentId = id;
    current().lastUsed = now();
    editingId = null;
    persist();
    render();
  }

  function createList(title, texts) {
    const list = makeList(title, texts.map(cleanName).filter(Boolean).slice(0, MAX_NAMES));
    state.lists.push(list);
    switchList(list.id);
    return list;
  }

  function deleteList(id) {
    const list = state.lists.find((l) => l.id === id);
    if (!list) return;
    if (!confirm(`Delete the list “${list.title}”? This cannot be undone.`)) return;
    state.lists = state.lists.filter((l) => l.id !== id);
    delete drawn[id];
    if (!state.lists.length) state.lists.push(makeList('Untitled list', []));
    if (state.currentId === id) {
      state.currentId = state.lists.slice().sort((a, b) => b.lastUsed - a.lastUsed)[0].id;
    }
    persist();
    render();
    toast('List deleted');
  }

  /* ---------------- Spinning ---------------- */

  function setSpinning(v) {
    spinning = v;
    document.body.classList.toggle('is-spinning', v);
    el.panel.inert = v;   // no editing while the wheel turns
    renderControls();
  }

  async function spin() {
    if (spinning || el.winnerDialog.open || el.bulkDialog.open || el.historyDialog.open) return;
    if (editingId) { editingId = null; renderNames(); }
    const active = activeNames();
    if (!active.length) {
      toast(current().names.length ? 'Everyone has been picked. Click “Restore all”.' : 'Add at least one name first');
      return;
    }
    Sound.unlock();
    setSpinning(true);

    // 1. Pick the winner with an unbiased cryptographic random number
    const target = SecureRandom.int(active.length);

    // 2. Animate the wheel so it stops on that segment
    let duration = state.settings.duration * 1000 * (0.9 + SecureRandom.float() * 0.2);
    if (prefersReducedMotion()) duration = Math.min(duration, 1500);
    const landed = await wheel.spinTo(target, duration);

    // 3. Read the winner from the final wheel position (always equals target)
    const winner = active[landed];
    if (landed !== target) console.warn('Wheel landed on', landed, 'expected', target);

    setSpinning(false);
    wheel.setHighlight(landed);
    announceWinner(winner);
  }

  function announceWinner(winner) {
    const list = current();
    state.winners.unshift({ name: winner.text, list: list.title, time: now() });
    state.winners.length = Math.min(state.winners.length, MAX_WINNERS);
    list.lastUsed = now();
    persist();
    renderWinners();

    el.lastWinnerName.textContent = winner.text;
    el.lastWinner.hidden = false;

    pendingWinner = winner;
    dialogDecision = 'continue';
    el.winnerTitle.textContent = winner.text;
    const remaining = activeNames().length - (state.settings.removeWinner ? 1 : 0);
    el.winnerSub.textContent = state.settings.removeWinner
      ? `They will be removed from the wheel · ${remaining} name${remaining === 1 ? '' : 's'} left`
      : `Picked from “${list.title}”`;
    el.keepBtn.hidden = !state.settings.removeWinner;

    el.winnerDialog.showModal();
    el.continueBtn.focus();
    confetti.burst();
    Sound.win();
  }

  // Runs however the dialog is closed (buttons, Escape key)
  el.winnerDialog.addEventListener('close', () => {
    if (pendingWinner && dialogDecision === 'continue' && state.settings.removeWinner) {
      markDrawn(pendingWinner.id);
    }
    pendingWinner = null;
    render();
  });
  el.continueBtn.addEventListener('click', () => { dialogDecision = 'continue'; el.winnerDialog.close(); });
  el.keepBtn.addEventListener('click', () => { dialogDecision = 'keep'; el.winnerDialog.close(); });
  // Click on the backdrop closes the dialog
  el.winnerDialog.addEventListener('click', (e) => { if (e.target === el.winnerDialog) el.winnerDialog.close(); });

  /* ---------------- Share link ---------------- */

  function shareLink() {
    const list = current();
    if (!list.names.length) { toast('Add names before sharing'); return; }
    const params = new URLSearchParams();
    params.set('title', list.title);
    params.set('names', list.names.map((n) => n.text).join('\n'));
    const url = location.origin + location.pathname + '?' + params.toString();
    copyText(url).then(
      () => toast('Link copied – anyone opening it gets this list'),
      () => window.prompt('Copy this link:', url)
    );
  }

  /** Imports a list passed in the URL (?title=…&names=a%0Ab). */
  function importFromUrl() {
    const params = new URLSearchParams(location.search);
    const raw = params.get('names');
    if (!raw) return;
    // One name per line; a hand-typed single line like "Ann,Bob" is split on commas
    const parts = /\n/.test(raw) ? raw.split(/\r?\n/) : raw.split(',');
    const texts = parts.map(cleanName).filter(Boolean).slice(0, MAX_NAMES);
    const title = cleanName(params.get('title') || 'Shared list').slice(0, 60) || 'Shared list';
    if (texts.length) {
      // Reuse an identical saved list instead of creating duplicates
      const same = state.lists.find((l) => l.title === title &&
        l.names.length === texts.length && l.names.every((n, i) => n.text === texts[i]));
      if (same) switchList(same.id); else createList(title, texts);
      toast(`Loaded “${title}” (${texts.length} names)`);
    }
    // Clean the address bar so a reload doesn't import again
    history.replaceState(null, '', location.pathname + location.hash);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
      ta.remove();
    });
  }

  /* ---------------- Toast ---------------- */
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), 2600);
  }

  /* ---------------- Event wiring ---------------- */

  // Spin triggers
  el.spinBtn.addEventListener('click', spin);
  el.canvas.addEventListener('click', spin);
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    const t = e.target;
    const typing = t.closest && t.closest('input, textarea, select, button, [contenteditable="true"], dialog');
    if (typing) return;
    e.preventDefault();
    spin();
  });

  // Tabs
  el.tabs.forEach((tab) => tab.addEventListener('click', () => {
    el.tabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
      $('tab-' + t.dataset.tab).hidden = !active;
    });
  }));

  // List title (saved as you type)
  el.listTitle.addEventListener('input', () => {
    current().title = el.listTitle.value.slice(0, 60) || 'Untitled list';
    current().updatedAt = now();
    persist();
    renderLists();
  });
  el.listTitle.addEventListener('blur', () => { el.listTitle.value = current().title; });

  // Add names (Enter, button, or paste of several lines)
  el.addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (addNames([el.addInput.value])) el.addInput.value = '';
    el.addInput.focus();
  });
  el.addInput.addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData).getData('text');
    if (!/\r?\n/.test(text)) return;   // single line: normal paste
    e.preventDefault();
    const n = addNames(text.split(/\r?\n/));
    if (n) toast(`${n} names added`);
  });

  // Name list: one delegated listener for edit / delete / restore
  el.nameList.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const id = target.closest('.name-item').dataset.id;
    const action = target.dataset.action;
    if (action === 'edit') { editingId = id; renderNames(); }
    else if (action === 'delete') removeName(id);
    else if (action === 'restore') restoreName(id);
  });
  el.nameList.addEventListener('keydown', (e) => {
    if (e.target.dataset.role !== 'edit-input') return;
    const id = e.target.closest('.name-item').dataset.id;
    if (e.key === 'Enter') { e.preventDefault(); saveEdit(id, e.target.value); }
    if (e.key === 'Escape') { e.preventDefault(); editingId = null; renderNames(); }
  });
  el.nameList.addEventListener('focusout', (e) => {
    if (e.target.dataset.role !== 'edit-input' || editingId === null) return;
    saveEdit(e.target.closest('.name-item').dataset.id, e.target.value);
  });

  // Toolbar
  el.shuffleBtn.addEventListener('click', () => { current().names = SecureRandom.shuffle(current().names); commit(); });
  el.sortBtn.addEventListener('click', () => {
    current().names.sort((a, b) => a.text.localeCompare(b.text, undefined, { sensitivity: 'base' }));
    commit();
  });
  el.restoreBtn.addEventListener('click', () => {
    delete drawn[state.currentId];
    persist(); render();
    toast('All names are back on the wheel');
  });
  el.clearBtn.addEventListener('click', () => {
    if (!confirm('Remove every name from this list?')) return;
    current().names = [];
    commit();
  });

  // Bulk edit
  el.bulkBtn.addEventListener('click', () => {
    el.bulkText.value = current().names.map((n) => n.text).join('\n');
    el.bulkDialog.showModal();
    el.bulkText.focus();
  });
  el.bulkCancel.addEventListener('click', () => el.bulkDialog.close());
  el.bulkSave.addEventListener('click', () => {
    const list = current();
    const texts = el.bulkText.value.split(/\r?\n/).map(cleanName).filter(Boolean).slice(0, MAX_NAMES);
    // Keep the ids of unchanged names so their "already picked" state survives
    const pool = list.names.slice();
    list.names = texts.map((text) => {
      const i = pool.findIndex((n) => n.text === text);
      return i >= 0 ? pool.splice(i, 1)[0] : { id: uid(), text };
    });
    el.bulkDialog.close();
    commit();
  });

  // Settings
  el.removeWinnerToggle.addEventListener('change', () => {
    state.settings.removeWinner = el.removeWinnerToggle.checked;
    persist();
  });
  el.durationSelect.addEventListener('change', () => {
    state.settings.duration = +el.durationSelect.value;
    persist();
  });
  el.soundBtn.addEventListener('click', () => {
    state.settings.sound = !state.settings.sound;
    Sound.setEnabled(state.settings.sound);
    if (state.settings.sound) { Sound.unlock(); Sound.tick(); }
    persist(); renderControls();
    toast(state.settings.sound ? 'Sound on' : 'Sound off');
  });
  el.shareBtn.addEventListener('click', shareLink);

  // Saved lists
  el.newListBtn.addEventListener('click', () => {
    createList('New list ' + (state.lists.length + 1), []);
    document.querySelector('[data-tab="names"]').click();
    el.addInput.focus();
  });
  el.dupListBtn.addEventListener('click', () => {
    const src = current();
    createList(src.title + ' (copy)', src.names.map((n) => n.text));
    toast('List duplicated');
  });
  el.savedLists.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target || target.disabled) return;
    const id = target.closest('.saved-list').dataset.id;
    const list = state.lists.find((l) => l.id === id);
    switch (target.dataset.action) {
      case 'open':
        if (id !== state.currentId) { switchList(id); toast(`“${list.title}” is on the wheel`); }
        break;
      case 'merge': {
        const n = addNames(list.names.map((x) => x.text));
        toast(`${n} names added to “${current().title}”`);
        break;
      }
      case 'rename': {
        const title = prompt('New name for this list:', list.title);
        if (title && title.trim()) {
          list.title = title.trim().slice(0, 60);
          list.updatedAt = now();
          persist(); render();
        }
        break;
      }
      case 'delete':
        deleteList(id);
        break;
    }
  });

  // Winners history
  el.copyWinnersBtn.addEventListener('click', () => {
    const text = state.winners.map((w) => `${w.name}\t${w.list}\t${new Date(w.time).toLocaleString()}`).join('\n');
    copyText(text).then(() => toast('Winners copied'), () => toast('Could not copy'));
  });
  el.clearWinnersBtn.addEventListener('click', () => {
    if (!confirm('Clear the winners history?')) return;
    state.winners = [];
    persist(); renderWinners();
  });

  // Colors tab: pick a scheme
  el.schemeGroups.addEventListener('click', (e) => {
    const card = e.target.closest('.scheme-card');
    if (card) selectScheme(card.dataset.scheme);
  });
  // Custom colours: live preview while picking, save when the picker closes
  el.customSwatches.addEventListener('input', (e) => {
    if (e.target.type === 'color') previewCustomColor(+e.target.dataset.index, e.target.value);
  });
  el.customSwatches.addEventListener('change', (e) => {
    if (e.target.type !== 'color') return;
    previewCustomColor(+e.target.dataset.index, e.target.value);
    persist();
    renderNames();      // update the colour dots in the names list
  });
  el.customSwatches.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch-remove');
    if (!btn || btn.disabled) return;
    state.settings.customColors.splice(+btn.dataset.index, 1);
    state.settings.scheme = Themes.CUSTOM_ID;
    persist(); render();
  });
  el.addColorBtn.addEventListener('click', () => {
    const colors = state.settings.customColors;
    if (colors.length >= Themes.MAX_CUSTOM) return;
    // Suggest a colour from the default pastel scheme not used yet
    const pool = Themes.SCHEMES.flatMap((s) => s.colors);
    colors.push(pool.find((c) => !colors.includes(c)) || '#CCCCCC');
    state.settings.scheme = Themes.CUSTOM_ID;
    persist(); render();
    // Open the picker of the new colour right away
    const inputs = el.customSwatches.querySelectorAll('input[type="color"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  el.copySchemeBtn.addEventListener('click', () => {
    const src = Themes.get(state.settings.scheme, state.settings.customColors);
    state.settings.customColors = src.colors.slice(0, Themes.MAX_CUSTOM);
    state.settings.scheme = Themes.CUSTOM_ID;
    persist(); render();
    toast(`“${src.name}” copied to My colors`);
  });

  // Winners history dialog (header button or the "Last winner" pill)
  function openHistory() {
    renderWinners();
    el.historyDialog.showModal();
  }
  el.historyBtn.addEventListener('click', openHistory);
  el.lastWinner.addEventListener('click', openHistory);
  el.historyClose.addEventListener('click', () => el.historyDialog.close());
  el.historyDialog.addEventListener('click', (e) => { if (e.target === el.historyDialog) el.historyDialog.close(); });

  // Keep several open tabs in sync
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.startsWith('wheelOfNames.state') && !spinning) {
      state = normalizeState(AppStorage.loadState());
      render();
    }
  });

  /* ---------------- Start ---------------- */
  importFromUrl();
  current().lastUsed = now();
  persist();
  render();

  // Exposed for automated tests / debugging in the console
  window.WheelApp = { state: () => state, activeNames, spin, wheel, palette };
})();
