window.HLD_APP = (() => {
  const State = window.HLD_STATE;
  const Components = window.HLD_COMPONENTS;
  const Views = window.HLD_VIEWS;

  function render() {
    const root = document.getElementById('app');
    const section = State.getState().section;
    root.innerHTML = `<div class="shell">${Components.topbar()}${Components.utilityPanel()}${section === 'home' ? Views.homeView() : Views.learnShell()}${section !== 'home' ? '<button class="back-top" onclick="window.scrollTo({top:0,behavior:\'smooth\'})">↑</button>' : ''}</div>`;
  }

  function handleKeys(event) {
    const tag = (event.target?.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'input') return;
    const section = State.getState().section;
    if (section === 'home') return;
    if (event.key === 'ArrowRight') { event.preventDefault(); window.HLD_ACTIONS.nextCard(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); window.HLD_ACTIONS.prevCard(); }
    if (event.key === ' ' && section === 'fundamentals') { event.preventDefault(); window.HLD_ACTIONS.revealFund(); }
    if (section === 'fundamentals' && ['1','2','3','4'].includes(event.key)) {
      event.preventDefault();
      window.HLD_ACTIONS.selectChoice(Number(event.key) - 1);
    }
  }

  function boot() {
    document.addEventListener('keydown', handleKeys);
    render();
  }

  return { boot, render };
})();

window.HLD_APP.boot();
