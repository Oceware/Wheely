/* =========================================================
   app.js – application logic and user interface

   Data model (saved in localStorage via AppStorage):
   {
     lists:    [{ id, title, names: [{ id, text }], createdAt, updatedAt, lastUsed }],
     roster:   [name, ...]  everyone, including people who are in no list,
     selectedIds: ids of the lists on the wheel (always at least one),
     order:    [personKey, ...]  wheel order after Shuffle / Sort (empty = list order),
     settings: { removeWinner, sound, duration, scheme, customColors }
   }

   A person is identified by their name (ignoring case): the same name in
   several lists is the same person, and appears only once on the wheel.

   Two screens: "Play" (the wheel and its options) and "Lists & people"
   (create lists, add people, organise them).

   Colour schemes are defined in themes.js; `settings.scheme` is the
   selected scheme id ('custom' = the user's own colours).

   "Drawn" names (already picked during this visit) are kept in
   sessionStorage as { [listId]: [personKey, ...] }. They disappear
   from the wheel but stay in the saved list, so the full list is
   available again next time (or immediately with "Reset all").
   ========================================================= */
(function () {
  'use strict';

  /* ---------------- Constants ---------------- */
  const MAX_NAMES = 1000;
  const MAX_NAME_LENGTH = 80;

  const DEFAULT_NAMES = ['Alice', 'Bob', 'Charlie', 'Diana', 'Ethan', 'Fatima', 'George', 'Hana'];

  const ICONS = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    restore: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };

  /* ---------------- DOM references ---------------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    canvas: $('wheelCanvas'), spinBtn: $('spinBtn'), pointer: $('pointer'), hint: $('hint'),
    lastWinner: $('lastWinner'), lastWinnerName: $('lastWinnerName'),
    viewButtons: document.querySelectorAll('[data-view]'), viewPlay: $('viewPlay'), viewManage: $('viewManage'),
    // Play screen
    panel: $('playPanel'), listsBadge: $('listsBadge'), playListSearch: $('playListSearch'), playLists: $('playLists'),
    manageBtn: $('manageBtn'), resetListsBtn: $('resetListsBtn'),
    namesBadge: $('namesBadge'), playPeopleSearch: $('playPeopleSearch'), playPeople: $('playPeople'), namesCount: $('namesCount'),
    shuffleBtn: $('shuffleBtn'), sortBtn: $('sortBtn'),
    removeWinnerToggle: $('removeWinnerToggle'), durationSelect: $('durationSelect'),
    // Lists & people screen
    newListBtn: $('newListBtn'), listSearch: $('listSearch'), manageLists: $('manageLists'),
    everyoneTitle: $('everyoneTitle'), listTitle: $('listTitle'), listActions: $('listActions'),
    spinListBtn: $('spinListBtn'), copyListBtn: $('copyListBtn'), deleteListBtn: $('deleteListBtn'),
    addBox: $('addBox'), addForm: $('addForm'), addInput: $('addInput'), suggestions: $('suggestions'), pasteBtn: $('pasteBtn'),
    checkAll: $('checkAll'), peopleCount: $('peopleCount'), peopleSearch: $('peopleSearch'),
    bulkBar: $('bulkBar'), bulkCount: $('bulkCount'), bulkAdd: $('bulkAdd'), bulkRemove: $('bulkRemove'),
    bulkDelete: $('bulkDelete'), bulkClear: $('bulkClear'),
    peopleGrid: $('peopleGrid'), peopleEmpty: $('peopleEmpty'),
    // Dialogs
    winnerDialog: $('winnerDialog'), winnerTitle: $('winnerTitle'), winnerSub: $('winnerSub'),
    continueBtn: $('continueBtn'),
    personDialog: $('personDialog'), personForm: $('personForm'), personName: $('personName'),
    personListSearch: $('personListSearch'), personLists: $('personLists'), personError: $('personError'),
    personDelete: $('personDelete'), personCancel: $('personCancel'),
    pasteDialog: $('pasteDialog'), pasteForm: $('pasteForm'), pasteText: $('pasteText'), pasteCancel: $('pasteCancel'),
    shareBtn: $('shareBtn'), soundBtn: $('soundBtn'),
    schemeGroups: $('schemeGroups'), customSwatches: $('customSwatches'),
    addColorBtn: $('addColorBtn'), copySchemeBtn: $('copySchemeBtn'),
    colorsSwatch: $('colorsSwatch'), brandLogo: $('brandLogo'),
    confetti: $('confettiCanvas'), toast: $('toast'),
  };

  /* ---------------- Helpers ---------------- */
  const uid = () => Date.now().toString(36) + '-' + SecureRandom.int(0x7fffffff).toString(36);
  const now = () => Date.now();
  const cleanName = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  /** Identifies a person: "alice" and "Alice" are the same one. */
  const keyOf = (text) => cleanName(text).normalize('NFC').toLocaleLowerCase();
  const prefersReducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Cleans names, dropping empty ones and repeats. */
  function uniqueNames(texts) {
    const seen = new Set();
    return texts.map(cleanName).filter((text) => {
      const key = keyOf(text);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function makeList(title, texts) {
    const t = now();
    return {
      id: uid(),
      title: title || 'Untitled list',
      names: uniqueNames(texts).slice(0, MAX_NAMES).map((text) => ({ id: uid(), text })),
      createdAt: t, updatedAt: t, lastUsed: t,
    };
  }

  function defaultState() {
    const list = makeList('Example team', DEFAULT_NAMES);
    return {
      lists: [list],
      roster: DEFAULT_NAMES.slice(),
      selectedIds: [list.id],
      order: [],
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
        names: uniqueNames(l.names.map((n) => (n && typeof n.text === 'string' ? n.text : '')))
          .slice(0, MAX_NAMES)
          .map((text) => ({ id: uid(), text })),
        createdAt: +l.createdAt || now(),
        updatedAt: +l.updatedAt || now(),
        lastUsed: +l.lastUsed || now(),
      }));
    if (!lists.length) return defaultState();
    const s = raw.settings || {};
    let selectedIds = Array.isArray(raw.selectedIds) ? raw.selectedIds : [raw.currentId];   // older data: one current list
    selectedIds = lists.map((l) => l.id).filter((id) => selectedIds.includes(id));
    if (!selectedIds.length) selectedIds = [lists[0].id];
    return {
      lists,
      roster: uniqueNames([
        ...(Array.isArray(raw.roster) ? raw.roster.filter((t) => typeof t === 'string') : []),
        ...lists.flatMap((l) => l.names.map((n) => n.text)),
      ]),
      selectedIds,
      order: Array.isArray(raw.order) ? raw.order.filter((k) => typeof k === 'string') : [],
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
  let drawn = AppStorage.loadDrawn();   // { listId: [personKey, ...] }
  let spinning = false;
  let pendingWinner = null;              // person waiting for the dialog to close
  let dialogDecision = 'continue';
  let view = 'play';                     // 'play' or 'manage'
  let viewedId = null;                   // Lists & people: list being shown (null = everyone)
  let checked = new Set();               // Lists & people: keys of the ticked people
  let suggestOpen = false;               // Lists & people: suggestions under the add field
  let toastTimer = null;

  const isSelected = (id) => state.selectedIds.includes(id);
  /** Every list on the wheel. */
  const selectedLists = () => state.lists.filter((l) => isSelected(l.id));

  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

  /** Everyone, in alphabetical order, with the lists they belong to: [{ key, text, lists }]. */
  function everyone() {
    const map = new Map(state.roster.map((text) => [keyOf(text), { key: keyOf(text), text, lists: [] }]));
    for (const list of state.lists) {
      for (const name of list.names) {
        const key = keyOf(name.text);
        if (!map.has(key)) map.set(key, { key, text: name.text, lists: [] });
        map.get(key).lists.push(list);
      }
    }
    return [...map.values()].sort((a, b) => collator.compare(a.text, b.text));
  }

  /** The people in some lists, each one once, in wheel order. */
  function people(lists) {
    const map = new Map();
    for (const list of lists) {
      for (const name of list.names) {
        const key = keyOf(name.text);
        if (map.has(key)) map.get(key).lists.push(list);
        else map.set(key, { key, text: name.text, lists: [list] });
      }
    }
    const all = [...map.values()];
    if (!state.order.length) return all;
    const rank = new Map(state.order.map((key, i) => [key, i]));
    const at = (p) => (rank.has(p.key) ? rank.get(p.key) : rank.size);   // new people go last
    return all.sort((a, b) => at(a) - at(b));
  }

  /** Someone picked in one of the lists on the wheel is picked for the whole wheel. */
  function pickedKeys() {
    return new Set(state.selectedIds.flatMap((id) => drawn[id] || []));
  }

  /** How many people of a list have already been picked. */
  function pickedCount(list) {
    const d = isSelected(list.id) ? pickedKeys() : new Set(drawn[list.id] || []);
    return list.names.filter((n) => d.has(keyOf(n.text))).length;
  }

  /** People still on the wheel. */
  function activeNames() {
    const d = pickedKeys();
    return people(selectedLists()).filter((p) => !d.has(p.key));
  }

  function persist() {
    AppStorage.saveState(state);
    AppStorage.saveDrawn(drawn);
  }

  /** Saves and re-renders after lists or people changed. */
  function commit() {
    // Forget "drawn" and "order" entries of people who are gone
    const kept = {};
    for (const list of state.lists) {
      const keys = new Set(list.names.map((n) => keyOf(n.text)));
      const picked = (drawn[list.id] || []).filter((key) => keys.has(key));
      if (picked.length) kept[list.id] = picked;
    }
    drawn = kept;
    const all = everyone();
    state.roster = all.map((p) => p.text);
    const known = new Set(all.map((p) => p.key));
    state.order = state.order.filter((key) => known.has(key));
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
    active.forEach((name, i) => map.set(name.key, colors[i]));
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
    renderWheel();
    renderControls();
    if (view === 'manage') renderManage();
    else {
      renderColors();
      renderPlayLists();
      renderPlayPeople();
    }
  }

  function renderWheel() {
    const active = activeNames();
    const colors = colorMap(active);
    wheel.emptyMessage = selectedLists().some((l) => l.names.length) ? 'Everyone has been picked!' : 'Add names to get started';
    wheel.setSegments(active.map((n) => ({ label: n.text, color: colors.get(n.key) })));
  }

  /** Creates an element; text is never interpreted as HTML. */
  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, action) {
    const b = make('button', className, text);
    b.type = 'button';
    if (action) b.dataset.action = action;
    return b;
  }

  function iconButton(action, label, svg, extraClass) {
    const b = button('icon-btn' + (extraClass ? ' ' + extraClass : ''), undefined, action);
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = svg;   // static icon markup only
    return b;
  }

  const countPeople = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
  const matches = (text, input) => keyOf(text).includes(keyOf(input.value));

  /* ----- Play screen ----- */

  function renderPlayLists() {
    el.playListSearch.hidden = state.lists.length <= 8;
    if (el.playListSearch.hidden) el.playListSearch.value = '';
    el.playLists.replaceChildren(...state.lists.filter((l) => matches(l.title, el.playListSearch)).map((list) => {
      const selected = isSelected(list.id);
      const picked = pickedCount(list);
      const total = list.names.length;
      const li = make('li', 'saved-list' + (selected ? ' is-selected' : ''));
      li.dataset.id = list.id;

      const main = button('saved-list-main', undefined, 'toggle');
      main.title = selected ? 'Take this list off the wheel' : 'Add this list to the wheel';
      main.setAttribute('aria-pressed', String(selected));
      main.append(
        make('span', 'saved-list-title', list.title),
        make('span', 'saved-list-meta', picked ? `${total - picked} of ${total} left` : countPeople(total))
      );

      const actions = make('span', 'row-actions');
      const reset = iconButton('reset', 'Reset list (put everyone back)', ICONS.restore);
      reset.disabled = !picked;
      const only = button('btn btn-small', 'Only', 'only');
      only.title = 'Use only this list';
      only.disabled = selected && state.selectedIds.length === 1;
      actions.append(reset, only);

      li.append(main, actions);
      return li;
    }));
    el.listsBadge.textContent = `${state.selectedIds.length} of ${state.lists.length}`;
    el.resetListsBtn.disabled = !state.lists.some(pickedCount);
  }

  function renderPlayPeople() {
    const active = activeNames();
    const colors = colorMap(active);
    const all = people(selectedLists());
    el.playPeopleSearch.hidden = all.length <= 20;
    if (el.playPeopleSearch.hidden) el.playPeopleSearch.value = '';
    el.playPeople.replaceChildren(...all.filter((p) => matches(p.text, el.playPeopleSearch)).map((p) => {
      const on = colors.has(p.key);
      const b = button('chip chip-person');
      b.dataset.value = p.key;
      b.title = on ? 'Take off the wheel' : 'Put back on the wheel';
      b.setAttribute('aria-pressed', String(on));
      const dot = make('span', 'dot');
      if (on) dot.style.background = colors.get(p.key);
      b.append(dot, make('span', 'chip-text', p.text));
      return b;
    }));
    const off = all.length - active.length;
    el.namesBadge.textContent = active.length;
    el.namesCount.textContent = !all.length ? 'These lists are empty.'
      : `Click a name to take it off the wheel or put it back.${off ? ` ${off} off the wheel.` : ''}`;
    el.shuffleBtn.disabled = el.sortBtn.disabled = all.length < 2;
  }

  function renderControls() {
    const activeCount = activeNames().length;
    el.spinBtn.disabled = spinning || activeCount === 0;
    el.viewButtons.forEach((b) => { b.disabled = spinning; });
    el.removeWinnerToggle.checked = state.settings.removeWinner;
    el.durationSelect.value = String(state.settings.duration);
    el.soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
    Sound.setEnabled(state.settings.sound);

    if (!selectedLists().some((l) => l.names.length)) el.hint.textContent = 'Add people in “Lists & people” to start';
    else if (!activeCount) el.hint.textContent = 'Everyone has been picked – use “Reset all” to start again';
    else el.hint.innerHTML = 'Click the wheel or press <kbd>Space</kbd> to spin';
  }

  /* ----- Lists & people screen ----- */

  const viewedList = () => state.lists.find((l) => l.id === viewedId) || null;

  function renderManage() {
    const list = viewedList();
    if (!list) viewedId = null;
    const all = everyone();
    const members = list ? all.filter((p) => p.lists.includes(list)) : all;
    const memberKeys = new Set(members.map((p) => p.key));
    checked = new Set([...checked].filter((key) => memberKeys.has(key)));

    renderManageLists(all.length);

    // Title and actions of the list
    el.everyoneTitle.hidden = !!list;
    el.listTitle.hidden = el.listActions.hidden = !list;
    if (list && document.activeElement !== el.listTitle) el.listTitle.value = list.title;
    el.spinListBtn.disabled = !members.length;
    el.addInput.placeholder = list ? 'Add someone: type a name, or choose below' : 'New person: type a name';

    // People
    el.peopleSearch.hidden = members.length <= 8;
    if (el.peopleSearch.hidden) el.peopleSearch.value = '';
    const shown = members.filter((p) => matches(p.text, el.peopleSearch));
    el.peopleGrid.replaceChildren(...shown.map((p) => personRow(p, list)));
    el.peopleCount.textContent = shown.length === members.length ? countPeople(members.length) : `${shown.length} of ${countPeople(members.length)}`;
    el.peopleEmpty.hidden = shown.length > 0;
    el.peopleEmpty.textContent = members.length ? 'Nobody matches your search.'
      : list ? 'This list is empty. Add people with the field above.' : 'Nobody yet. Add people with the field above.';

    // Actions on the ticked people
    const ticked = shown.filter((p) => checked.has(p.key)).length;
    el.checkAll.checked = shown.length > 0 && ticked === shown.length;
    el.checkAll.indeterminate = ticked > 0 && ticked < shown.length;
    el.checkAll.disabled = !shown.length;
    el.bulkBar.hidden = !checked.size;
    el.bulkCount.textContent = `${checked.size} selected`;
    el.bulkRemove.hidden = !list;
    el.bulkAdd.replaceChildren(
      new Option('Add to a list…', ''),
      new Option('+ New list with them', 'new'),
      ...state.lists.filter((l) => l !== list).map((l) => new Option(l.title, l.id))
    );

    renderSuggestions(all, list);
  }

  function renderManageLists(total) {
    el.listSearch.hidden = state.lists.length <= 8;
    if (el.listSearch.hidden) el.listSearch.value = '';
    const row = (id, title, count) => {
      const li = make('li');
      const b = button('nav-list' + (id === viewedId ? ' is-active' : ''));
      b.dataset.id = id || '';
      if (id === viewedId) b.setAttribute('aria-current', 'true');
      b.append(make('span', 'nav-list-title', title), make('span', 'badge', count));
      li.append(b);
      return li;
    };
    el.manageLists.replaceChildren(
      row(null, 'Everyone', total),
      ...state.lists.filter((l) => matches(l.title, el.listSearch)).map((l) => row(l.id, l.title, l.names.length))
    );
  }

  function personRow(person, list) {
    const li = make('li', 'person' + (checked.has(person.key) ? ' is-checked' : ''));
    li.dataset.key = person.key;
    const check = make('input', 'check');
    check.type = 'checkbox';
    check.checked = checked.has(person.key);
    check.setAttribute('aria-label', `Select ${person.text}`);
    const main = button('person-main', undefined, 'edit');
    main.title = 'Rename or change lists';
    const others = person.lists.filter((l) => l !== list).map((l) => l.title).join(' · ');
    main.append(make('span', 'person-name', person.text));
    if (others || !list) main.append(make('span', 'person-lists', others ? (list ? 'Also in ' : '') + others : 'In no list'));
    li.append(check, main, list
      ? iconButton('remove', 'Remove from this list', ICONS.close)
      : iconButton('delete', 'Delete person', ICONS.trash, 'danger'));
    return li;
  }

  /** People who can be added to the shown list, under the add field. */
  function renderSuggestions(all = everyone(), list = viewedList()) {
    const text = cleanName(el.addInput.value);
    const items = [];
    if (suggestOpen && list) {
      if (text && !all.some((p) => p.key === keyOf(text))) {
        const b = button('suggestion is-new', `+ Create “${text}”`);
        b.dataset.name = text;
        items.push(b);
      }
      all.filter((p) => !p.lists.includes(list) && matches(p.text, el.addInput)).slice(0, 100).forEach((p) => {
        const b = button('suggestion');
        b.dataset.name = p.text;
        b.append(make('span', 'person-name', p.text), make('span', 'person-lists', p.lists.map((l) => l.title).join(' · ')));
        items.push(b);
      });
    }
    el.suggestions.replaceChildren(...items);
    el.suggestions.hidden = !items.length;
  }

  function showView(name) {
    if (spinning) return;
    view = name;
    el.viewPlay.hidden = name !== 'play';
    el.viewManage.hidden = name !== 'manage';
    el.shareBtn.hidden = name !== 'play';
    el.viewButtons.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.view === name);
      b.setAttribute('aria-pressed', String(b.dataset.view === name));
    });
    render();
    window.scrollTo(0, 0);
  }

  /** Shows a list (or everyone, with null) in the Lists & people screen. */
  function openList(id) {
    viewedId = id;
    checked.clear();
    suggestOpen = false;
    el.addInput.value = el.peopleSearch.value = '';
    const list = viewedList();
    if (list) el.listTitle.value = list.title;
    render();
  }

  /** A small on/off button, used to choose lists. */
  function chip(label, value, pressed) {
    const b = button('chip', label);
    b.dataset.value = value;
    b.setAttribute('aria-pressed', String(pressed));
    return b;
  }
  const isPressed = (b) => b.getAttribute('aria-pressed') === 'true';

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

  const joinTitles = (lists) => lists.map((l) => `“${l.title}”`).join(', ');

  /** Adds people to a list, or just to everyone (list = null). Known people keep their usual spelling. */
  function addPeople(texts, list) {
    const names = uniqueNames(texts);
    if (!names.length) return;
    const known = new Map(everyone().map((p) => [p.key, p.text]));
    const present = list ? new Set(list.names.map((n) => keyOf(n.text))) : new Set(known.keys());
    let added = 0;
    let full = false;
    for (const name of names) {
      const key = keyOf(name);
      if (present.has(key)) continue;
      if (!list) state.roster.push(name);
      else if (list.names.length < MAX_NAMES) list.names.push({ id: uid(), text: known.get(key) || name });
      else { full = true; break; }
      added++;
    }
    commit();
    const where = list ? ` to “${list.title}”` : '';
    if (full) toast(`Limit reached: ${MAX_NAMES} names per list`);
    else if (!added) toast(names.length === 1 ? `“${names[0]}” is already here` : 'They are all here already');
    else toast(names.length === 1 ? `“${known.get(keyOf(names[0])) || names[0]}” added${where}` : `${countPeople(added)} added${where}`);
  }

  /** Renames a person everywhere and sets the lists they belong to. */
  function savePerson(oldKey, text, listIds) {
    const newKey = keyOf(text);
    let full = false;
    for (const list of state.lists) {
      const i = list.names.findIndex((n) => keyOf(n.text) === oldKey);
      if (listIds.includes(list.id)) {
        if (i >= 0) list.names[i].text = text;
        else if (list.names.length < MAX_NAMES) list.names.push({ id: uid(), text });
        else full = true;
      } else if (i >= 0) list.names.splice(i, 1);
    }
    const rename = (key) => (key === oldKey ? newKey : key);
    state.roster = state.roster.map((t) => (keyOf(t) === oldKey ? text : t));
    for (const id of Object.keys(drawn)) drawn[id] = drawn[id].map(rename);
    state.order = state.order.map(rename);
    commit();
    if (full) toast(`Limit reached: ${MAX_NAMES} names per list`);
  }

  /** Takes people out of a list. They stay in "Everyone". */
  function removeFromList(keys, list) {
    const gone = new Set(keys);
    list.names = list.names.filter((n) => !gone.has(keyOf(n.text)));
    commit();
    toast(`${countPeople(gone.size)} removed from “${list.title}”`);
  }

  /** Deletes people from everywhere. Returns false if cancelled. */
  function deletePeople(keys) {
    const gone = new Set(keys);
    const targets = everyone().filter((p) => gone.has(p.key));
    if (!targets.length) return true;
    const who = targets.length === 1 ? `“${targets[0].text}”` : countPeople(targets.length);
    const from = targets.some((p) => p.lists.length) ? ' and remove them from every list' : '';
    if (!confirm(`Delete ${who}${from}? This cannot be undone.`)) return false;
    state.roster = state.roster.filter((t) => !gone.has(keyOf(t)));
    for (const list of state.lists) list.names = list.names.filter((n) => !gone.has(keyOf(n.text)));
    commit();
    return true;
  }

  /** Makes picked people available again in some lists. */
  function putBack(keys, listIds) {
    const back = new Set(keys);
    for (const id of listIds) if (drawn[id]) drawn[id] = drawn[id].filter((key) => !back.has(key));
    persist();
    render();
  }

  function markDrawn(key) {
    for (const list of selectedLists()) {
      if (!list.names.some((n) => keyOf(n.text) === key)) continue;
      const arr = drawn[list.id] || (drawn[list.id] = []);
      if (!arr.includes(key)) arr.push(key);
    }
    persist();
  }

  /* ---------------- List actions ---------------- */

  /** Puts a single list on the wheel. */
  function switchList(id) {
    const list = state.lists.find((l) => l.id === id);
    if (!list) return;
    state.selectedIds = [id];
    list.lastUsed = now();
    persist();
    render();
  }

  /** Adds a list to the wheel, or takes it off (the last one always stays). */
  function toggleList(id) {
    if (!isSelected(id)) state.selectedIds.push(id);
    else if (state.selectedIds.length > 1) state.selectedIds = state.selectedIds.filter((x) => x !== id);
    else { toast('At least one list stays on the wheel'); return; }
    persist();
    render();
  }

  function createList(title, texts) {
    const list = makeList(title, texts);
    state.lists.push(list);
    commit();
    return list;
  }

  function deleteList(id) {
    const list = state.lists.find((l) => l.id === id);
    if (!list) return;
    if (!confirm(`Delete the list “${list.title}”? The people in it are kept in “Everyone”.`)) return;
    state.lists = state.lists.filter((l) => l.id !== id);
    if (!state.lists.length) state.lists.push(makeList('Untitled list', []));
    state.selectedIds = state.selectedIds.filter((x) => x !== id);
    if (!state.selectedIds.length) state.selectedIds = [state.lists[0].id];
    commit();
    toast('List deleted');
  }

  /** Puts the picked people of one list back on its wheel. */
  function resetList(id) {
    const list = state.lists.find((l) => l.id === id);
    if (!list) return;
    putBack(list.names.map((n) => keyOf(n.text)), isSelected(id) ? state.selectedIds : [id]);
    toast(`“${list.title}” has been reset`);
  }

  function resetAllLists() {
    drawn = {};
    persist();
    render();
    toast('All lists have been reset');
  }

  /* ---------------- Person dialog ---------------- */

  let personKey = null;                  // person being edited

  function openPersonDialog(key) {
    const person = everyone().find((p) => p.key === key);
    if (!person) return;
    personKey = key;
    el.personName.value = person.text;
    el.personListSearch.value = '';
    el.personListSearch.hidden = state.lists.length <= 12;
    el.personLists.replaceChildren(...state.lists.map((l) => chip(l.title, l.id, person.lists.includes(l))));
    el.personError.textContent = '';
    el.personDialog.showModal();
    el.personName.select();
  }

  function submitPersonDialog() {
    const text = cleanName(el.personName.value);
    const key = keyOf(text);
    let error = '';
    if (!text) error = 'Enter a name.';
    else if (key !== personKey && everyone().some((p) => p.key === key)) error = `“${text}” already exists.`;
    el.personError.textContent = error;
    if (error) return;
    const listIds = [...el.personLists.children].filter(isPressed).map((b) => b.dataset.value);
    el.personDialog.close();
    savePerson(personKey, text, listIds);
  }

  /* ---------------- Spinning ---------------- */

  function setSpinning(v) {
    spinning = v;
    document.body.classList.toggle('is-spinning', v);
    el.panel.inert = v;   // no editing while the wheel turns
    renderControls();
  }

  async function spin() {
    if (spinning || document.querySelector('dialog[open]')) return;
    const active = activeNames();
    if (!active.length) {
      toast(selectedLists().some((l) => l.names.length) ? 'Everyone has been picked. Click “Reset all”.' : 'Add people in “Lists & people” first');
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
    const t = now();
    selectedLists().forEach((l) => { l.lastUsed = t; });
    persist();

    el.lastWinnerName.textContent = winner.text;
    el.lastWinner.hidden = false;

    pendingWinner = winner;
    dialogDecision = 'continue';
    el.winnerTitle.textContent = winner.text;
    const remaining = activeNames().length - (state.settings.removeWinner ? 1 : 0);
    el.winnerSub.textContent = state.settings.removeWinner
      ? `They will be removed from the wheel · ${remaining} name${remaining === 1 ? '' : 's'} left`
      : `Picked from ${joinTitles(winner.lists)}`;

    el.winnerDialog.showModal();
    el.continueBtn.focus();
    confetti.burst();
    Sound.win();
  }

  // Runs however the dialog is closed (buttons, Escape key)
  el.winnerDialog.addEventListener('close', () => {
    if (pendingWinner && dialogDecision === 'continue' && state.settings.removeWinner) {
      markDrawn(pendingWinner.key);
    }
    pendingWinner = null;
    render();
  });
  el.continueBtn.addEventListener('click', () => { dialogDecision = 'continue'; el.winnerDialog.close(); });
  // Click on the backdrop closes the dialog
  el.winnerDialog.addEventListener('click', (e) => { if (e.target === el.winnerDialog) el.winnerDialog.close(); });

  /* ---------------- Share link ---------------- */

  function shareLink() {
    // Several lists on the wheel are shared as one combined list
    const lists = selectedLists();
    const names = people(lists);
    if (!names.length) { toast('Add names before sharing'); return; }
    const params = new URLSearchParams();
    params.set('title', lists.map((l) => l.title).join(' + ').slice(0, 60));
    params.set('names', names.map((n) => n.text).join('\n'));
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
    const texts = uniqueNames(parts).slice(0, MAX_NAMES);
    const title = cleanName(params.get('title') || 'Shared list').slice(0, 60) || 'Shared list';
    if (texts.length) {
      // Reuse an identical saved list instead of creating duplicates
      const same = state.lists.find((l) => l.title === title &&
        l.names.length === texts.length && l.names.every((n, i) => n.text === texts[i]));
      switchList((same || createList(title, texts)).id);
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
    if (view !== 'play' || (e.code !== 'Space' && e.key !== ' ')) return;
    const t = e.target;
    const typing = t.closest && t.closest('input, textarea, select, button, summary, [contenteditable="true"], dialog');
    if (typing) return;
    e.preventDefault();
    spin();
  });

  // Screens
  el.viewButtons.forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  el.manageBtn.addEventListener('click', () => showView('manage'));

  /* ----- Play screen ----- */

  el.playListSearch.addEventListener('input', renderPlayLists);
  el.playLists.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const id = target.closest('.saved-list').dataset.id;
    const action = target.dataset.action;
    if (action === 'toggle') toggleList(id);
    else if (action === 'only') switchList(id);
    else if (action === 'reset') resetList(id);
    // The rows were rebuilt: keep the keyboard focus on the same list
    const row = [...el.playLists.children].find((li) => li.dataset.id === id);
    if (row) row.querySelector('.saved-list-main').focus({ preventScroll: true });
  });
  el.resetListsBtn.addEventListener('click', resetAllLists);

  el.playPeopleSearch.addEventListener('input', renderPlayPeople);
  el.playPeople.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    const key = b.dataset.value;
    if (isPressed(b)) { markDrawn(key); render(); }
    else putBack([key], state.selectedIds);
    const again = [...el.playPeople.children].find((x) => x.dataset.value === key);
    if (again) again.focus({ preventScroll: true });
  });
  el.shuffleBtn.addEventListener('click', () => {
    state.order = SecureRandom.shuffle(people(selectedLists()).map((p) => p.key));
    persist(); render();
  });
  el.sortBtn.addEventListener('click', () => {
    state.order = everyone().map((p) => p.key);   // already alphabetical
    persist(); render();
  });

  /* ----- Lists & people screen ----- */

  el.listSearch.addEventListener('input', () => renderManageLists(everyone().length));
  el.manageLists.addEventListener('click', (e) => {
    const b = e.target.closest('.nav-list');
    if (b) openList(b.dataset.id || null);
  });

  /** Creates a list and lets the user type its name right away. */
  function startNewList(texts = []) {
    const titles = new Set(state.lists.map((l) => l.title));
    let title = 'New list';
    for (let i = 2; titles.has(title); i++) title = `New list ${i}`;
    el.listSearch.value = '';
    openList(createList(title, texts).id);
    el.listTitle.focus();
    el.listTitle.select();
  }
  el.newListBtn.addEventListener('click', () => startNewList());

  // List title (saved as you type, Enter goes on to adding people)
  el.listTitle.addEventListener('input', () => {
    const list = viewedList();
    if (!list) return;
    list.title = cleanName(el.listTitle.value).slice(0, 60) || 'Untitled list';
    list.updatedAt = now();
    persist();
    renderManageLists(everyone().length);
  });
  el.listTitle.addEventListener('blur', () => { const list = viewedList(); if (list) el.listTitle.value = list.title; });
  el.listTitle.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.addInput.focus(); } });

  el.spinListBtn.addEventListener('click', () => { switchList(viewedId); showView('play'); });
  el.copyListBtn.addEventListener('click', () => {
    const list = viewedList();
    if (list) openList(createList(list.title.slice(0, 53) + ' (copy)', list.names.map((n) => n.text)).id);
  });
  el.deleteListBtn.addEventListener('click', () => deleteList(viewedId));

  // Add people: Enter, a suggestion, or a paste of several lines
  const setSuggestOpen = (open) => { suggestOpen = open; renderSuggestions(); };
  const addTyped = (texts) => { el.addInput.value = ''; addPeople(texts, viewedList()); el.addInput.focus(); };
  el.addForm.addEventListener('submit', (e) => { e.preventDefault(); addTyped([el.addInput.value]); });
  el.addInput.addEventListener('focus', () => setSuggestOpen(true));
  el.addInput.addEventListener('input', () => setSuggestOpen(true));
  el.addInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') setSuggestOpen(false); });
  el.addInput.addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData).getData('text');
    if (!/\r?\n/.test(text)) return;   // single line: normal paste
    e.preventDefault();
    addTyped(text.split(/\r?\n/));
  });
  el.addBox.addEventListener('focusout', (e) => { if (!el.addBox.contains(e.relatedTarget)) setSuggestOpen(false); });
  // Keep the focus in the field, so several people can be added in a row
  el.suggestions.addEventListener('mousedown', (e) => e.preventDefault());
  el.suggestions.addEventListener('click', (e) => {
    const b = e.target.closest('.suggestion');
    if (b) addTyped([b.dataset.name]);
  });

  // Add several people at once
  el.pasteBtn.addEventListener('click', () => {
    el.pasteText.value = '';
    el.pasteDialog.showModal();
    el.pasteText.focus();
  });
  el.pasteCancel.addEventListener('click', () => el.pasteDialog.close());
  el.pasteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    el.pasteDialog.close();
    addPeople(el.pasteText.value.split(/\r?\n/), viewedList());
  });

  // People
  el.peopleSearch.addEventListener('input', renderManage);
  el.peopleGrid.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const key = target.closest('.person').dataset.key;
    const action = target.dataset.action;
    if (action === 'edit') openPersonDialog(key);
    else if (action === 'remove') removeFromList([key], viewedList());
    else if (action === 'delete') deletePeople([key]);
  });
  el.peopleGrid.addEventListener('change', (e) => {
    if (!e.target.matches('.check')) return;
    const key = e.target.closest('.person').dataset.key;
    if (e.target.checked) checked.add(key); else checked.delete(key);
    renderManage();
    const row = [...el.peopleGrid.children].find((li) => li.dataset.key === key);
    if (row) row.querySelector('.check').focus({ preventScroll: true });
  });
  // "Select all" applies to the people shown by the search
  el.checkAll.addEventListener('change', () => {
    for (const li of el.peopleGrid.children) {
      if (el.checkAll.checked) checked.add(li.dataset.key); else checked.delete(li.dataset.key);
    }
    renderManage();
  });

  // Actions on the ticked people
  el.bulkAdd.addEventListener('change', () => {
    const target = el.bulkAdd.value;
    const texts = everyone().filter((p) => checked.has(p.key)).map((p) => p.text);
    if (target === 'new') { startNewList(texts); return; }
    const list = state.lists.find((l) => l.id === target);
    if (!list) return;
    checked.clear();
    addPeople(texts, list);
  });
  el.bulkRemove.addEventListener('click', () => { const list = viewedList(); if (list) removeFromList([...checked], list); });
  el.bulkDelete.addEventListener('click', () => deletePeople([...checked]));
  el.bulkClear.addEventListener('click', () => { checked.clear(); renderManage(); });

  // Person dialog
  el.personForm.addEventListener('submit', (e) => { e.preventDefault(); submitPersonDialog(); });
  el.personCancel.addEventListener('click', () => el.personDialog.close());
  el.personDelete.addEventListener('click', () => { if (deletePeople([personKey])) el.personDialog.close(); });
  el.personLists.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b) b.setAttribute('aria-pressed', String(!isPressed(b)));
  });
  el.personListSearch.addEventListener('input', () => {
    for (const b of el.personLists.children) b.hidden = !matches(b.textContent, el.personListSearch);
  });
  el.personListSearch.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });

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

  // Colors: pick a scheme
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
    renderPlayPeople();   // update the colour dots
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

  // Keep several open tabs in sync
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.startsWith('wheelOfNames.state') && !spinning) {
      state = normalizeState(AppStorage.loadState());
      render();
    }
  });

  /* ---------------- Start ---------------- */
  viewedId = state.selectedIds[0];
  importFromUrl();
  persist();
  render();

  // Exposed for automated tests / debugging in the console
  window.WheelApp = { state: () => state, activeNames, spin, wheel, palette };
})();
