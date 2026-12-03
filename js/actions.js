window.HLD_ACTIONS = (() => {
  const State = window.HLD_STATE;
  const Content = window.HLD_CONTENT;
  const C = window.HLD_COMPONENTS;

  function render() { window.HLD_APP.render(); }


  function toggleTools() {
    State.patchState({ toolsOpen: !State.getState().toolsOpen });
    render();
  }

  function exportProgress() {
    State.downloadExport();
  }

  function startImportProgress() {
    const input = document.getElementById('progress-import-file');
    if (!input) return;
    input.value = '';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        State.importSnapshot(JSON.parse(text));
        State.patchState({ toolsOpen: false });
        render();
        alert('Progress imported successfully.');
      } catch (err) {
        alert('Could not import progress. Please choose a valid HLD Mastery progress JSON file.');
      }
    };
    input.click();
  }

  function resetProgress() {
    if (!confirm('Reset all local progress, accuracy, weak tags, and review schedule? Export a backup first if needed.')) return;
    State.resetProgressOnly();
    State.patchState({ toolsOpen: false });
    render();
  }

  function setCurrentById(id) {
    const arr = C.currentCollection();
    const index = arr.findIndex(item => item.id === id || item.parentId === id);
    State.resetCurrent({ idx: Math.max(0, index) });
    State.patchState({ lastId: id });
  }

  function goHome() { State.patchState({ section: 'home', mobilePanelOpen: false }); render(); }

  function setSection(section) {
    State.patchState({ section, filter: 'all', mobilePanelOpen: false });
    State.resetCurrent();
    render();
  }

  function openFund(id) {
    State.patchState({ section: 'fundamentals', filter: 'all', mobilePanelOpen: false });
    setCurrentById(id);
    render();
  }

  function selectItem(id) {
    const arr = C.currentCollection();
    const index = arr.findIndex(item => item.id === id);
    if (index >= 0) {
      State.resetCurrent({ idx: index });
      State.patchState({ lastId: id, mobilePanelOpen: false });
      render();
    }
  }

  function setFilter(filter) {
    State.patchState({ filter });
    State.resetCurrent();
    render();
  }

  function setPracticeFilter(practiceFilter) {
    State.patchState({ practiceFilter });
    State.resetCurrent();
    render();
  }

  function toggleGroup(groupId) {
    const state = State.getState();
    const openGroups = { ...(state.openGroups || {}) };
    openGroups[groupId] = !openGroups[groupId];
    State.patchState({ openGroups });
    render();
  }

  function toggleMobilePanel() {
    const state = State.getState();
    State.patchState({ mobilePanelOpen: !state.mobilePanelOpen });
    render();
  }

  function collapseMobilePanel() {
    if (State.getState().mobilePanelOpen) State.patchState({ mobilePanelOpen: false });
  }


  function selectChoice(index) {
    const item = C.currentItem();
    const current = State.getCurrent();
    const answer = item?.quiz?.answer;
    if (item?.id && current.selected === null && answer !== undefined) {
      State.record(item.id, Number(index) === Number(answer) ? 1 : 0, { title: item.title, tags: Content.tagsFor(item), section: 'fundamentals' });
    }
    State.setCurrent({ selected: index, revealed: true });
    render();
  }

  function revealFund() { State.setCurrent({ revealed: true }); render(); }

  function nextCard() {
    const arr = C.currentCollection();
    const current = State.getCurrent();
    const nextIdx = arr.length ? (current.idx + 1) % arr.length : 0;
    State.resetCurrent({ idx: nextIdx });
    if (arr[nextIdx]?.id) State.patchState({ lastId: arr[nextIdx].id });
    render();
  }

  function prevCard() {
    const current = State.getCurrent();
    State.resetCurrent({ idx: Math.max(0, current.idx - 1) });
    render();
  }

  function rateAndNext(score) {
    const item = C.currentItem();
    const current = State.getCurrent();
    // If the quiz was already answered, do not double-count the same card from the rating buttons.
    if (item?.id && current.selected === null) State.record(item.id, score, { title: item.title, tags: Content.tagsFor(item), section: State.getState().section });
    nextCard();
  }

  function nextStage() {
    const current = State.getCurrent();
    State.setCurrent({ stage: current.stage + 1, selected: null, revealed: false, text: '' });
    render();
  }

  function prevStage() {
    const current = State.getCurrent();
    State.setCurrent({ stage: Math.max(0, current.stage - 1), revealed: false });
    render();
  }

  function finishRep() {
    const item = C.currentItem();
    if (item?.id && State.getState().section !== 'practice') State.record(item.id, 1, { title: item.title, tags: Content.tagsFor(item), section: State.getState().section });
    nextCard();
  }

  function updateText(value) { State.setCurrent({ text: value }); }

  function revealPractice() {
    const item = C.currentItem();
    const current = State.getCurrent();
    const st = (item.stages || [])[current.stage] || {};
    const keywords = st.keywords || [];
    const hits = window.HLD_UTILS.keywordHits(current.text || '', keywords);
    const coverage = keywords.length ? hits.length / keywords.length : ((current.text || '').trim().length ? .7 : .25);
    const lengthBonus = (current.text || '').trim().length > 160 ? .15 : 0;
    const score = Math.min(1, Math.max(.25, coverage + lengthBonus));
    const missing = keywords.filter(k => !hits.includes(k));
    if (item?.id) State.record(item.id, score, { title: item.title, tags: Content.tagsFor(item), section: 'practice' });
    State.setCurrent({ revealed: true, feedback: { hits, missing, score, coverage } });
    render();
  }

  function nextPracticeStage() {
    const current = State.getCurrent();
    State.setCurrent({ stage: current.stage + 1, revealed: false, text: '' });
    render();
  }

  return { toggleTools, exportProgress, startImportProgress, resetProgress, goHome, setSection, openFund, selectItem, setFilter, setPracticeFilter, toggleGroup, toggleMobilePanel, selectChoice, revealFund, nextCard, prevCard, rateAndNext, nextStage, prevStage, finishRep, updateText, revealPractice, nextPracticeStage };
})();
