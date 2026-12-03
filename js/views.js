window.HLD_VIEWS = (() => {
  const { esc } = window.HLD_UTILS;
  const State = window.HLD_STATE;
  const Content = window.HLD_CONTENT;
  const C = window.HLD_COMPONENTS;
  const config = window.HLD_CONFIG;

  function homeView() {
    const state = State.getState();
    const fundamentals = Content.collection('fundamentals');
    const m = State.metrics(fundamentals.length);
    const done = m.done;
    const accuracy = m.accuracy;
    const groups = Content.learningGroups();
    const last = Content.byAnyId(state.lastId) || Content.byAnyId('consistent-hashing') || fundamentals[0];
    const lastIndex = Math.max(0, fundamentals.findIndex(x => x.id === last?.id));

    return `<section class="hero">
      <div><div class="eyebrow">System Design · Mastery Path</div><h1>Think in <em>systems.</em></h1><p>Small daily cards. Deep understanding. Interview-ready in weeks — not months.</p></div>
      <div class="stats"><div class="stat"><strong>${done}</strong><span>Topics Done</span></div><div class="stat"><strong>${accuracy}%</strong><span>Accuracy</span></div><div class="stat"><strong>${state.streak}</strong><span>Day Streak</span></div></div>
    </section>
    <section class="continue-card" onclick="HLD_ACTIONS.openFund('${esc(last?.id || fundamentals[0]?.id)}')">
      <div><div class="eyebrow">Continue where you left off</div><h2>${esc(last?.title || 'Start Learning')}</h2><p>Card ${lastIndex + 1} of ${fundamentals.length} · ${esc(last?.category || 'System Design')} · ${esc(last?.difficulty || 'Medium')}</p><div class="progress-line">${Array.from({ length: Math.min(24, Math.max(8, fundamentals.length)) }).map((_, i) => `<i class="${i <= lastIndex ? 'hot' : ''}"></i>`).join('')}</div></div><div class="arrow">→</div>
    </section>
    <section class="topic-section"><div class="section-head">All Topics <span>${groups.length} topics · ${fundamentals.length} cards total · scroll to view all</span></div><div class="topic-grid">${groups.map((g, i) => C.learningTopicCard(g, i)).join('')}</div></section>`;
  }

  function learnShell() {
    const state = State.getState();
    const arr = C.currentCollection();
    if (!arr.length) return emptyView();
    const current = State.getCurrent();
    if (current.idx >= arr.length) State.setCurrent({ idx: 0 });
    const item = C.currentItem();
    const right = state.section === 'fundamentals' ? C.rightPanelFund(item) : C.rightPanelGeneric(item);
    const center = state.section === 'fundamentals' ? fundView(item, arr) : state.section === 'guided' ? guidedView(item, arr) : practiceView(item, arr);
    return `<div class="learn-layout">
      <aside class="side">${C.pathPanel()}</aside>
      <main class="learn-main">${C.mobilePath()}${center}<div class="footer-note">Original simplified diagrams and explanations. References stay in the right Read More panel for deeper study.</div></main>
      <aside class="side right">${right}</aside>
    </div>`;
  }

  function emptyView() {
    return `<div class="learn-main"><div class="mini">No cards for this filter. <button class="topic-chip" onclick="HLD_ACTIONS.setFilter('all')">Show all questions</button></div></div>`;
  }

  function fundView(item, arr) {
    const q = item.quiz || { q: 'What is the key idea?', choices: ['Meaning', 'Why', 'Tradeoff', 'All of these'], answer: 3, why: 'System design concepts require meaning, use case, and tradeoff.' };
    const details = Content.detailsFor(item);
    const current = State.getCurrent();
    return `${C.titleBlock(item, arr)}<section class="definition-list">
      ${C.row('What it means', esc(item.meaning))}
      ${C.row('Why it matters', esc(item.why))}
      ${C.row('When to use it', esc(item.when))}
      ${C.row('Example', esc(item.example || ''))}
      ${C.row('Interview phrase', `"${esc(item.phrase)}"`)}
      ${C.row('Memory hook', esc(item.hook), true)}
      ${C.row('Tradeoffs', esc(item.tradeoffs), true)}
    </section>
    ${details.length ? `<div class="grid2"><div class="mini"><b>Deeper notes</b><ul class="detail-list">${details.map(d => `<li>${esc(d)}</li>`).join('')}</ul></div><div class="mini"><b>Types / variations</b><br>${(item.types || []).map(x => '• ' + esc(x)).join('<br>')}</div></div>` : ''}
    <div class="sleepy">› Sleepy Mode — simplified one-liner: ${esc(item.sleepy || item.hook || '')}</div>
    <section class="recall"><h4>Active Recall</h4><div class="question">${esc(q.q)}</div><div class="choices">${(q.choices || []).map((c, i) => C.choice(c, i, q.answer)).join('')}</div>${current.revealed ? `<div class="answer-box"><b>Answer:</b> ${String.fromCharCode(65 + q.answer)}. ${esc(q.why)}</div>` : ''}<div class="actions"><button class="primary" onclick="HLD_ACTIONS.revealFund()">Reveal answer →</button><button class="secondary" onclick="HLD_ACTIONS.nextCard()">Skip</button></div></section>
    <section class="rating"><div class="label">How did it go?</div>${config.reviewLabels.map(r => `<button class="rate ${r.tone}" onclick="HLD_ACTIONS.rateAndNext(${r.score})">${r.label}<span>${r.delay}</span></button>`).join('')}</section>`;
  }

  function guidedBody(body) {
    const raw = String(body || '').trim();
    if (!raw) return '';
    const normalized = raw.replace(/\s+/g, ' ');
    const parts = normalized
      .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
      .map(x => x.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return `<div class="guided-arrows">${parts.map(x => `<p><span>→</span>${esc(x)}</p>`).join('')}</div>`;
    }
    return `<p class="guided-copy">${esc(raw)}</p>`;
  }

  function guidedView(item, arr) {
    const steps = item.steps || [];
    const current = State.getCurrent();
    const step = steps[current.stage] || steps[0] || { name: 'Overview', body: item.summary || '' };
    const isLast = current.stage >= steps.length - 1;
    const cleanStepName = String(step.name || 'Overview').replace(/^\s*\d+\.\s*/, '');
    return `${C.titleBlock(item, arr, 'Guided solution, one interview step at a time.', { current: current.stage + 1, total: Math.max(1, steps.length), label: `Step ${current.stage + 1} of ${Math.max(1, steps.length)}` })}<section class="guided-step-readable"><div class="label">Step ${current.stage + 1}: ${esc(cleanStepName)}</div><div class="guided-step-content">${guidedBody(step.body)}</div></section>${step.diagram ? `<div class="label" style="margin-top:24px">Diagram</div><pre class="diagram">${esc(step.diagram)}</pre>` : ''}${isLast ? `<div class="hook" style="margin-top:22px"><b>60-second summary:</b><br>${esc(item.summary || '')}</div>` : ''}<div class="actions"><button class="ghost" onclick="HLD_ACTIONS.prevCard()">← Prev</button>${current.stage > 0 ? '<button class="ghost" onclick="HLD_ACTIONS.prevStage()">Back</button>' : ''}<button class="primary" onclick="${!isLast ? 'HLD_ACTIONS.nextStage()' : 'HLD_ACTIONS.finishRep()'}">${!isLast ? 'Next step →' : 'Finish rep →'}</button></div>`;
  }

  function practiceView(item, arr) {
    const stages = item.stages || [];
    const current = State.getCurrent();
    const st = stages[current.stage] || stages[0] || { q: item.prompt, sample: '', keywords: [] };
    const keywords = st.keywords || [];
    const hits = current.feedback?.hits || window.HLD_UTILS.keywordHits(current.text || '', keywords);
    const missing = current.feedback?.missing || keywords.filter(k => !hits.includes(k));
    const coverage = keywords.length ? Math.round((hits.length / keywords.length) * 100) : 0;
    const isLast = current.stage >= stages.length - 1;
    const finalSummary = (item.summary || stages.map((x, i) => `${i + 1}. ${x.sample || x.q}`).join(' ')).slice(0, 900);
    return `${C.titleBlock(item, arr, esc(item.prompt || ''))}
      <section class="practice-coach">
        <div><b>Practice mode:</b> answer first, then reveal. The app checks expected keywords, marks weak areas, and schedules review.</div>
        <div class="coach-stat"><span>${coverage}%</span> current keyword coverage</div>
      </section>
      <section class="recall"><h4>Question ${current.stage + 1} of ${stages.length || 1}</h4><div class="question">${esc(st.q)}</div>
      <textarea class="textarea" placeholder="Write your rough interview answer here…" oninput="HLD_ACTIONS.updateText(this.value)">${esc(current.text || '')}</textarea>
      ${current.revealed ? `<div class="answer-box"><b>Sample answer:</b><br>${esc(st.sample)}</div>
        <div class="keyword-grid"><div><div class="label" style="margin-top:18px">Detected</div>${hits.length ? hits.map(k => `<span class="keyword hit">${esc(k)}</span>`).join('') : '<p class="copy">No expected keywords detected yet.</p>'}</div>
        <div><div class="label" style="margin-top:18px">Missing</div>${missing.length ? missing.map(k => `<span class="keyword miss">${esc(k)}</span>`).join('') : '<p class="copy">Looks solid. No major keyword gaps detected.</p>'}</div></div>
        <div class="score-strip"><i style="width:${Math.max(5, coverage)}%"></i></div>
        ${isLast ? `<div class="answer-box"><b>Final 60-second answer builder:</b><br>${esc(finalSummary)}</div>` : ''}` : ''}
      <div class="actions"><button class="ghost" onclick="HLD_ACTIONS.prevCard()">← Prev</button>${current.stage > 0 ? '<button class="ghost" onclick="HLD_ACTIONS.prevStage()">Back</button>' : ''}<button class="primary" onclick="${current.revealed ? (!isLast ? 'HLD_ACTIONS.nextPracticeStage()' : 'HLD_ACTIONS.finishRep()') : 'HLD_ACTIONS.revealPractice()'}">${current.revealed ? (!isLast ? 'Next question →' : 'Finish practice →') : 'Reveal sample'}</button></div></section>`;
  }

  return { homeView, learnShell };
})();
