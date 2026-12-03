window.HLD_COMPONENTS = (() => {
  const { esc, titleCase } = window.HLD_UTILS;
  const State = window.HLD_STATE;
  const Content = window.HLD_CONTENT;
  const config = window.HLD_CONFIG;

  function topbar() {
    const section = State.getState().section;
    const total = Content.collection('fundamentals').length;
    const m = State.metrics(total);
    return `<header class="topbar">
      <div class="brand"><button onclick="HLD_ACTIONS.goHome()"><span class="logo">✦</span><span>HLD Mastery</span></button>${section !== 'home' ? '<span class="crumb">← All Topics</span>' : ''}</div>
      <nav class="nav">
        <button class="${section === 'fundamentals' ? 'active' : ''}" onclick="HLD_ACTIONS.setSection('fundamentals')">Learn</button>
        <button class="${section === 'guided' ? 'active' : ''}" onclick="HLD_ACTIONS.setSection('guided')">Guided</button>
        <button class="${section === 'practice' ? 'active' : ''}" onclick="HLD_ACTIONS.setSection('practice')">Practice</button>
        <button onclick="HLD_ACTIONS.toggleTools()">Tools</button>
        <div class="streak"><span class="flame">●</span><span>${State.getState().streak} day streak</span><span>${m.accuracy || 0}% accuracy</span><span>${m.done} / ${total} done</span></div>
      </nav>
    </header>`;
  }


  function utilityPanel() {
    const state = State.getState();
    if (!state.toolsOpen) return '';
    const total = Content.collection('fundamentals').length;
    const m = State.metrics(total);
    return `<div class="tools-panel" role="dialog" aria-label="Progress tools">
      <div class="tools-card">
        <div class="tools-head">
          <div><b>Progress tools</b><span>Export, import, reset, and offline install support.</span></div>
          <button class="icon-btn" onclick="HLD_ACTIONS.toggleTools()" aria-label="Close tools">×</button>
        </div>
        <div class="tools-grid">
          <button class="tool-action" onclick="HLD_ACTIONS.exportProgress()">
            <b>Export progress</b><span>Download completed cards, accuracy, weak tags, and review schedule as JSON.</span>
          </button>
          <button class="tool-action" onclick="HLD_ACTIONS.startImportProgress()">
            <b>Import progress</b><span>Restore progress from a previous export on another browser or device.</span>
          </button>
          <button class="tool-action" onclick="HLD_ACTIONS.resetProgress()">
            <b>Reset progress</b><span>Clear attempts, scores, weak tags, and review schedule from this browser.</span>
          </button>
        </div>
        <div class="offline-note"><b>Offline mode</b><span>After one successful visit from localhost or HTTPS, the app shell and content are cached for offline reopening.</span></div>
        <div class="mini metrics-strip"><span>${m.done}/${total} cards done</span><span>${m.accuracy}% accuracy</span><span>${m.weak} weak</span><span>${m.due} due</span></div>
      </div>
    </div>`;
  }

  function topicCard(card, index) {
    // Backward compatible single-card renderer. Mostly used only if a future page passes cards directly.
    const accent = index === 3 ? 'orange' : index === 4 ? 'amber' : index === 5 ? 'purple' : '';
    const no = String(card.topicIndex != null ? card.topicIndex + 1 : index + 1).padStart(2, '0');
    const text = card.example || card.meaning || card.subtitle || '';
    return `<article class="topic-card theme-${index % 6}" onclick="HLD_ACTIONS.openFund('${esc(card.id)}')" title="${esc(card.title)}">
      <div class="card-top"><span class="pill">${esc(card.category || 'Foundations')}</span><span class="dot ${accent}"></span></div>
      <div><div class="topic-meta">${no} —</div><h3>${esc(card.topicTitle || card.title)}</h3><p>${esc(text)}</p><div class="mini-arrow">→</div></div>
    </article>`;
  }

  function learningTopicCard(group, index) {
    const first = group.cards?.[0];
    const accent = index % 6 === 3 ? 'orange' : index % 6 === 4 ? 'amber' : index % 6 === 5 ? 'purple' : '';
    const no = String(index + 1).padStart(2, '0');
    const cardCount = group.cards?.length || 0;
    const tooltip = (group.cards || []).map((card, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${esc(card.title)}</li>`).join('');
    const sample = first ? (first.meaning || first.example || first.subtitle || '') : '';
    return `<article class="topic-card learning-topic-card theme-${index % 6}" onclick="HLD_ACTIONS.openFund('${esc(first?.id || '')}')">
      <div class="card-top"><span class="pill">${esc(group.label)}</span><span class="dot ${accent}"></span></div>
      <div>
        <div class="topic-meta">${no} — ${cardCount} card${cardCount === 1 ? '' : 's'}</div>
        <h3>${esc(group.label)}</h3>
        <p>${esc(sample)}</p>
        <div class="mini-arrow">→</div>
      </div>
      <div class="topic-tooltip" onclick="event.stopPropagation()">
        <b>${esc(group.label)} cards</b>
        <ul>${tooltip}</ul>
      </div>
    </article>`;
  }

  function pathPanel() {
    const state = State.getState();
    const current = currentItem();
    const arr = Content.collection(state.section);
    const label = config.sections[state.section]?.sidebarTitle || 'Learning Path';
    if (state.section === 'fundamentals') return fundamentalsPathPanel(label, current);
    const tools = state.section === 'practice' ? practiceTools() : '';
    return `<h4>${label}</h4>${tools}<div class="path-list">${arr.map((item, i) => pathItem(item, i, current)).join('')}</div>`;
  }

  function practiceTools() {
    const state = State.getState();
    const m = State.metrics();
    const chip = (id, label, count = '') => `<button class="mini-filter ${state.practiceFilter === id ? 'active' : ''}" onclick="HLD_ACTIONS.setPracticeFilter('${id}')">${label}${count !== '' ? ` <span>${count}</span>` : ''}</button>`;
    return `<div class="practice-tools">${chip('all', 'All')}${chip('weak', 'Weak', m.weak)}${chip('due', 'Due', m.due)}</div>`;
  }

  function fundamentalsPathPanel(label, current) {
    const groups = Content.learningGroups();
    const totalCards = Content.collection('fundamentals').length;
    return `<div class="path-head"><h4>${label}</h4><span>Pick a topic path</span></div>
      <div class="path-list">
        <button class="path-item all-topics" onclick="HLD_ACTIONS.setFilter('all')"><span>∞</span><span>All topics</span><span>${totalCards}</span></button>
        ${groups.map((group, i) => topicGroup(group, i, current)).join('')}
      </div>`;
  }

  function topicGroup(group, index, current) {
    const state = State.getState();
    const active = group.cards.some(card => card.id === current?.id);
    const open = active || Boolean(state.openGroups?.[group.id]);
    const done = group.cards.filter(card => State.progressFor(card.id).done).length;
    return `<div class="topic-group ${active ? 'active' : ''}">
      <button class="topic-group-head" onclick="HLD_ACTIONS.toggleGroup('${esc(group.id)}')">
        <span class="topic-num">${String(index + 1).padStart(2, '0')}</span>
        <span class="topic-name">${esc(group.label)}</span>
        <span class="topic-progress">${done}/${group.cards.length}</span>
        <span class="topic-caret">${open ? '⌄' : '›'}</span>
      </button>
      ${open ? `<div class="topic-cards">${group.cards.map((card, cardIndex) => pathChild(card, cardIndex, current)).join('')}</div>` : ''}
    </div>`;
  }

  function pathChild(item, index, current) {
    const progress = State.progressFor(item.id);
    const active = current?.id === item.id;
    return `<button class="path-child ${active ? 'active' : ''}" onclick="HLD_ACTIONS.selectItem('${esc(item.id)}')">
      <span>${String(index + 1).padStart(2, '0')}</span><span>${esc(item.title)}</span><span>${progress.done ? '<b class="check">✓</b>' : active ? '<i class="current-dot"></i>' : ''}</span>
    </button>`;
  }

  function pathItem(item, index, current) {
    const progress = State.progressFor(item.id);
    const active = current?.id === item.id;
    const state = State.getState();
    const name = state.section === 'fundamentals' ? (item.topicTitle || item.title) : item.title.replace(/^Practice:\s*/, '');
    return `<button class="path-item ${active ? 'active' : ''}" onclick="HLD_ACTIONS.selectItem('${esc(item.id)}')">
      <span>${String(index + 1).padStart(2, '0')}</span><span>${esc(name)}</span><span>${progress.done ? '<b class="check">✓</b>' : active ? '<i class="current-dot"></i>' : ''}</span>
    </button>`;
  }

  function mobilePath() {
    const state = State.getState();
    const open = Boolean(state.mobilePanelOpen);
    const label = state.section === 'fundamentals' ? 'Learning path' : state.section === 'guided' ? 'Guided systems' : 'Practice questions';
    return `<div class="mobile-menu ${open ? 'open' : ''}">
      <button class="mobile-toggle" onclick="HLD_ACTIONS.toggleMobilePanel()"><span>${esc(label)}</span><span>${open ? 'Hide' : 'Show'}</span></button>
      ${open ? `<div class="mobile-path">${pathPanel()}</div>` : ''}
    </div>`;
  }

  function currentCollection() {
    const state = State.getState();
    let arr = Content.filteredCollection(state.section, state.filter);
    if (state.section === 'practice') {
      if (state.practiceFilter === 'weak') arr = arr.filter(item => State.isWeak(item.id));
      if (state.practiceFilter === 'due') arr = arr.filter(item => State.isDue(item.id));
    }
    return arr;
  }

  function currentItem() {
    const arr = currentCollection();
    return arr[State.getCurrent().idx] || arr[0] || Content.collection('fundamentals')[0];
  }

  function titleBlock(item, arr, subtitle = '', progress = null) {
    const current = State.getCurrent();
    const isStepProgress = Boolean(progress);
    const total = Math.max(1, Number(progress?.total || arr.length || 1));
    const done = Math.max(1, Math.min(total, Number(progress?.current || current.idx + 1)));
    const countLabel = progress?.label || `Card ${current.idx + 1} of ${arr.length}`;
    const dashCount = isStepProgress ? total : 10;
    const activeIndex = isStepProgress
      ? done - 1
      : Math.max(0, Math.min(dashCount - 1, Math.floor(((current.idx + 1) / Math.max(1, arr.length)) * dashCount) - 1));
    return `<div class="learn-title"><div><div class="badges"><span class="badge ${item.difficulty || ''}">${titleCase(item.difficulty || 'Medium')}</span><span class="badge blue">${esc(item.category || (item.tags?.[0] || 'System Design'))}</span></div><h1>${esc(item.title)}</h1><div class="title-dash ${isStepProgress ? 'step-dash' : ''}">${Array.from({ length: dashCount }).map((_, i) => `<i class="${i === activeIndex ? 'hot' : ''}"></i>`).join('')}</div></div><div class="card-count">${esc(countLabel)}</div></div>${subtitle ? `<p class="copy" style="margin-top:18px">${subtitle}</p>` : ''}${topicChips(item)}`;
  }

  function row(label, text, orange = false) {
    return `<div class="row"><div class="label ${orange ? 'orange' : ''}">${label}</div><p class="copy">${text}</p></div>`;
  }

  function refs(refList = []) {
    return `<div class="ref"><b>Read More</b><br>${(refList || []).map(r => `• ${esc(r)}`).join('<br>')}</div>`;
  }

  function choice(text, index, answer) {
    const current = State.getCurrent();
    const selected = current.selected === index;
    const cls = selected ? (index === answer ? 'selected correct' : 'selected wrong') : '';
    return `<button class="choice ${cls}" onclick="HLD_ACTIONS.selectChoice(${index})"><strong>${String.fromCharCode(65 + index)}</strong>${esc(text)}</button>`;
  }

  function topicChips(item) {
    const state = State.getState();
    if (state.section === 'fundamentals') return '';
    const tags = Content.tagsFor(item).filter(t => t !== item.difficulty);
    return `<div class="topic-row"><span>Topics covered</span>${tags.map(t => `<button class="topic-chip ${state.filter === t ? 'active' : ''}" onclick="HLD_ACTIONS.setFilter('${esc(t)}')">${esc(t)}</button>`).join('')}${state.filter !== 'all' ? '<button class="topic-chip" onclick="HLD_ACTIONS.setFilter(\'all\')">Show all questions</button>' : ''}</div>`;
  }

  function rightPanelFund(item) {
    const state = State.getState();
    const m = State.metrics(Content.collection('fundamentals').length);
    return `<div class="session"><h4>Related Systems</h4><ul>${Content.relatedSystems(item).map(x => `<li>→ ${esc(x)}</li>`).join('')}</ul><h4>Read More</h4><ul>${(item.refs || []).map(x => `<li>→ ${esc(x)}</li>`).join('')}</ul><h4>Session</h4><p>Cards reviewed · ${m.attempts || state.todayCount || 0}<br>Accuracy · ${m.accuracy || 0}%<br>Topics done · ${m.done} / ${m.totalCards}<br>Next review · Tomorrow</p></div>`;
  }

  function rightPanelGeneric(item) {
    const state = State.getState();
    const m = State.metrics(Content.collection('fundamentals').length);
    const weakTags = State.weakTagsSorted(6);
    const practiceBox = state.section === 'practice' ? `<h4>Practice Engine</h4><p>Weak items · ${m.weak}<br>Review due · ${m.due}<br>Answer attempts · ${m.attempts || 0}</p>` : '';
    return `<div class="session"><h4>Topics</h4><ul>${Content.tagsFor(item).map(x => `<li>→ ${esc(x)}</li>`).join('')}</ul><h4>Read More</h4><ul>${(item.refs || []).map(x => `<li>→ ${esc(x)}</li>`).join('')}</ul>${practiceBox}<h4>Weak Tags</h4><ul>${weakTags.length ? weakTags.map(x => `<li>→ ${esc(x.tag)} <span class="muted-count">${x.count}</span></li>`).join('') : '<li>No weak tags yet</li>'}</ul><h4>Session</h4><p>Cards reviewed · ${m.attempts || state.todayCount || 0}<br>Accuracy · ${m.accuracy || 0}%<br>Topics done · ${m.done} / ${m.totalCards}<br>Next review · Tomorrow</p></div>`;
  }

  return { topbar, utilityPanel, topicCard, learningTopicCard, pathPanel, mobilePath, currentCollection, currentItem, titleBlock, row, refs, choice, rightPanelFund, rightPanelGeneric };
})();
