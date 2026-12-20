/* Student dashboard. The module library remains responsible for browsing and quizzes. */
(function () {
  'use strict';
  function summariseProgress(modules, results) {
    if (!Array.isArray(modules) || !Array.isArray(results)) return null;
    const available = new Map(modules.map(function (module) { return [String(module.module_code), module]; }));
    const submitted = new Set();
    results.forEach(function (result) {
      const module = available.get(String(result.module_code));
      if (!module || result.quiz_id == null) return;
      if (Array.isArray(module.search_items) && !module.search_items.some(function (item) {
        return item.type !== 'lesson' && String(item.id) === String(result.quiz_id);
      })) return;
      submitted.add(String(result.module_code) + ':' + String(result.quiz_id));
    });
    const total = modules.reduce(function (sum, module) { return sum + Math.max(0, Number(module.quiz_count) || 0); }, 0);
    const lessons = modules.reduce(function (sum, module) { return sum + Math.max(0, Number(module.lesson_count) || 0); }, 0);
    const count = Math.min(submitted.size, total);
    return {modules: modules.length, lessons: lessons, submitted: count, total: total, percent: total ? Math.round(count / total * 100) : 0};
  }
  function selectQuizOpportunities(rows, limit) {
    if (!Array.isArray(rows)) return [];
    const seen = new Set();
    return rows.filter(function (row) {
      if (!row || row.id == null || !row.module_code || !['resume', 'new'].includes(row.status)) return false;
      const id = String(row.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'resume' ? -1 : 1;
      const date = function (row) { return Date.parse(row.status === 'resume' ? row.draft_updated_at : row.created_at) || 0; };
      return date(b) - date(a) || Number(b.id) - Number(a.id);
    }).slice(0, limit);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {summariseProgress, selectQuizOpportunities};
  if (typeof document === 'undefined') return;

  const paths = {
    home: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    modules: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    lessons: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
    results: '<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 16v-3m3 3V9m3 7v-5"/>',
    messages: '<path d="M20 11a8 8 0 0 1-8 8H7l-4 2 1.3-4A8 8 0 1 1 20 11z"/><path d="M8 11h8"/>',
    live: '<rect x="3" y="7" width="12" height="10" rx="3"/><path d="m15 10 5-3v10l-5-3z"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    market: '<path d="M3 9h18l-2-5H5zM5 9v11h14V9M9 20v-7h6v7"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15 15 5 5"/>',
    book: '<path d="M4 5h6a3 3 0 0 1 3 3v12a4 4 0 0 0-4-2H4zM20 5h-4a3 3 0 0 0-3 3v12a4 4 0 0 1 4-2h3z"/>'
  };
  function icon(name) {
    return '<svg class="sd-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || '') + '</svg>';
  }
  function initialise() {
    const app = document.getElementById('appWrap');
    const moduleCard = document.getElementById('moduleCard');
    const search = document.getElementById('learnerSearchCard');
    if (!app || !moduleCard || app.querySelector('.sd-home')) return;
    const header = app.querySelector('header.top');
    const resultsButton = document.getElementById('checkBtn');
    const resultsCard = resultsButton?.closest('section');
    if (resultsCard && !resultsCard.id) resultsCard.id = 'studentResults';
    const state = {modules: null, results: null, moduleError: false, resultError: false, studentId: null, request: null};
    const home = document.createElement('section');
    home.className = 'sd-home';
    home.setAttribute('aria-label', 'Student dashboard');
    home.innerHTML =
      '<section class="sd-welcome"><div class="sd-welcome-copy"><span class="sd-eyebrow">Student dashboard</span>' +
      '<h2 id="sdGreeting">Your learning workspace</h2><p>Explore your subjects, track assessments and connect with your tutors.</p>' +
      '<button type="button" class="sd-primary" data-sd-action="modules">' + icon('modules') + 'Explore modules</button></div>' +
      '<div class="sd-welcome-art" aria-hidden="true"><svg viewBox="0 0 170 125" fill="none">' +
      '<defs><linearGradient id="sd-art-gradient" x1="28" y1="20" x2="140" y2="105" gradientUnits="userSpaceOnUse"><stop stop-color="#c4b5ff"/><stop offset="1" stop-color="#80e8c5"/></linearGradient></defs>' +
      '<ellipse cx="85" cy="63" rx="72" ry="36" transform="rotate(-19 85 63)" stroke="#a6e5cf" stroke-opacity=".55" stroke-dasharray="3 5"/>' +
      '<path d="M33 44c19-8 35-7 52 5 17-12 33-13 52-5v42c-19-8-35-7-52 5-17-12-33-13-52-5z" fill="#194942" stroke="url(#sd-art-gradient)" stroke-width="2"/>' +
      '<path d="M85 49v42M42 55c13-4 24-3 35 3m-35 7c13-4 24-3 35 3m16-10c11-6 22-7 35-3m-35 13c11-6 22-7 35-3" stroke="url(#sd-art-gradient)" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="m119 20 2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" fill="#c7b6ff"/><circle cx="24" cy="78" r="3" fill="#82e7c5"/></svg></div>' +
      '<div class="sd-overview"><div class="sd-progress"><div class="sd-progress-heading"><strong>Assessment progress</strong><span id="sdPercent">—</span></div>' +
      '<div class="sd-progress-track" role="progressbar" aria-label="Assessments submitted" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>' +
      '<small id="sdProgressText">Loading progress…</small></div>' +
      '<div class="sd-stats"><div><strong id="sdModuleCount">—</strong><span>Modules</span></div><div><strong id="sdLessonCount">—</strong><span>Lessons</span></div></div></div></section>' +
      '<section class="sd-quick" aria-label="Quick actions"><div class="sd-section-heading"><h3>Quick actions</h3><p>Pick up where you need to be.</p></div>' +
      '<div class="sd-action-grid">' +
      '<a href="/students/lessons" class="sd-action"><span class="sd-action-icon sd-lilac">' + icon('lessons') + '</span><span><strong>Video lessons</strong><small>Browse learning videos</small></span></a>' +
      '<button type="button" class="sd-action" data-sd-action="results"><span class="sd-action-icon sd-mint">' + icon('results') + '</span><span><strong>My results</strong><small>Review scores and scripts</small></span></button>' +
      '<a href="/students/messages" class="sd-action"><span class="sd-action-icon sd-lilac">' + icon('messages') + '</span><span><strong>Messages</strong><small>Contact your tutors</small></span></a></div></section>' +
      '<section class="sd-recent sd-opportunities" aria-labelledby="sdQuizTitle" hidden>' +
      '<div class="sd-section-heading"><div><h3 id="sdQuizTitle">Quizzes to attempt</h3><p>Continue a saved quiz or start a newly published one.</p></div></div>' +
      '<div id="sdQuizList" aria-live="polite"></div></section>';
    (search || moduleCard).before(home);

    function goHome(target) {
      if (moduleCard.classList.contains('hidden')) document.getElementById('backBtn')?.click();
      const element = target === 'modules' ? moduleCard : target === 'results' ? resultsCard : home;
      if (target === 'results') resultsButton?.click();
      requestAnimationFrame(function () {
        markNavigation(target);
        element?.scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      });
    }
    home.addEventListener('click', function (event) {
      const action = event.target.closest('[data-sd-action]');
      if (action) goHome(action.dataset.sdAction);
    });
    if (header) {
      const sidebar = document.createElement('aside');
      sidebar.className = 'sd-sidebar';
      sidebar.setAttribute('aria-label', 'Student navigation');
      const brand = document.createElement('button');
      brand.type = 'button';
      brand.className = 'sd-brand';
      const logo = header.querySelector('.brand-group');
      if (logo) brand.appendChild(logo.cloneNode(true));
      else brand.textContent = 'Arounus';
      brand.addEventListener('click', function () { goHome('home'); });
      sidebar.appendChild(brand);
      const nav = document.createElement('nav');
      nav.setAttribute('aria-label', 'Learning workspace');
      const label = document.createElement('span');
      label.className = 'sd-nav-label';
      label.textContent = 'Learning space';
      nav.appendChild(label);
      const items = [
        ['home', 'Overview', null, 'home'], ['modules', 'My modules', null, 'modules'],
        ['lessons', 'Video lessons', '/students/lessons'], ['results', 'My results', null, 'results'],
        ['messages', 'Messages', '/students/messages'], ['live', 'Live classroom', '/live']
      ];
      items.forEach(function (item) {
        const link = document.createElement(item[2] ? 'a' : 'button');
        link.className = 'sd-nav-link';
        link.innerHTML = icon(item[0]) + '<span></span>';
        link.querySelector('span').textContent = item[1];
        if (item[2]) {
          link.href = item[2];
          if (item[0] === 'messages') link.dataset.sdMessages = 'true';
        }
        else {
          link.type = 'button';
          link.dataset.sdNav = item[3];
          link.addEventListener('click', function () { goHome(item[3]); });
        }
        nav.appendChild(link);
      });
      sidebar.appendChild(nav);
      const unread = document.getElementById('studentUnreadBadge');
      const messageLink = nav.querySelector('[data-sd-messages]');
      if (unread && messageLink) {
        const badge = document.createElement('span'); badge.className = 'sd-unread'; messageLink.appendChild(badge);
        function syncUnread() {
          badge.textContent = unread.textContent;
          badge.hidden = unread.classList.contains('hidden') || !Number(unread.textContent);
        }
        syncUnread();
        new MutationObserver(syncUnread).observe(unread, {attributes: true, childList: true, subtree: true});
      }
      app.prepend(sidebar);
      app.classList.add('sd-shell');
      const context = document.createElement('div');
      context.className = 'sd-header-context';
      context.textContent = 'Student / Learning space';
      header.prepend(context);
      const market = header.querySelector('a.student-icon-link[aria-label="Market"]');
      if (market) market.innerHTML = icon('market');
      const messages = header.querySelector('a.student-icon-link[aria-label="Messages"]');
      if (messages) {
        const badge = messages.querySelector('#studentUnreadBadge');
        messages.innerHTML = icon('messages');
        if (badge) messages.appendChild(badge);
      }
    }
    function markNavigation(active) {
      app.querySelectorAll('[data-sd-nav]').forEach(function (link) {
        if (link.dataset.sdNav === active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      });
    }
    let wasQuizFocused = app.classList.contains('quiz-focus');
    function syncView() {
      const focused = app.classList.contains('quiz-focus');
      if (wasQuizFocused && !focused && state.studentId) loadOpportunities();
      wasQuizFocused = focused;
      const onHome = !moduleCard.classList.contains('hidden') && !app.classList.contains('quiz-focus');
      home.hidden = !onHome;
      const active = onHome ? 'home' : 'modules';
      markNavigation(active);
      const mobile = document.querySelector('.mobile-tabbar');
      if (mobile) [...mobile.children].forEach(function (link, index) {
        if (index === (onHome ? 0 : 1)) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      });
    }
    const mobile = document.querySelector('.mobile-tabbar');
    if (mobile) {
      const names = ['home', 'modules', 'lessons', 'live', 'more'];
      [...mobile.children].forEach(function (link, index) {
        const label = link.textContent;
        link.innerHTML = icon(names[index]) + '<span></span>';
        link.querySelector('span').textContent = label;
        if (index < 2) link.addEventListener('click', function (event) {
          event.preventDefault();
          goHome(index === 0 ? 'home' : 'modules');
        });
      });
    }
    new MutationObserver(syncView).observe(moduleCard, {attributes: true, attributeFilter: ['class']});
    new MutationObserver(syncView).observe(app, {attributes: true, attributeFilter: ['class']});
    syncView();

    function render() {
      const progress = summariseProgress(state.modules, state.results);
      const byId = function (id) { return document.getElementById(id); };
      if (state.modules) {
        byId('sdModuleCount').textContent = state.modules.length;
        byId('sdLessonCount').textContent = state.modules.reduce(function (sum, m) { return sum + Math.max(0, Number(m.lesson_count) || 0); }, 0);
      }
      if (progress) {
        byId('sdPercent').textContent = progress.total ? progress.percent + '%' : '—';
        const track = home.querySelector('.sd-progress-track');
        track.setAttribute('aria-valuenow', String(progress.percent));
        track.firstElementChild.style.width = progress.percent + '%';
        byId('sdProgressText').textContent = progress.total
          ? progress.submitted + ' of ' + progress.total + ' assessments submitted'
          : 'No assessments available yet.';
      } else {
        byId('sdProgressText').textContent = state.moduleError || state.resultError ? 'Progress could not be loaded.' : 'Loading progress…';
      }
    }
    let opportunityRequest = null;
    const opportunityPanel = home.querySelector('.sd-opportunities');
    function renderOpportunities(rows) {
      const list = document.getElementById('sdQuizList');
      list.replaceChildren();
      const selected = selectQuizOpportunities(rows, 3);
      opportunityPanel.hidden = !selected.length;
      selected.forEach(function (quiz) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'sd-quiz-row';
        const description = document.createElement('span');
        const title = document.createElement('strong'); title.textContent = quiz.title || 'Quiz';
        const detail = document.createElement('small');
        const date = new Date(quiz.status === 'resume' ? quiz.draft_updated_at : quiz.created_at);
        const dateLabel = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'});
        detail.textContent = [quiz.module_code, dateLabel && (quiz.status === 'resume' ? 'Saved ' : 'Uploaded ') + dateLabel].filter(Boolean).join(' · ');
        description.append(title, detail);
        const action = document.createElement('span');
        action.className = 'sd-quiz-status' + (quiz.status === 'resume' ? ' is-resume' : '');
        action.textContent = quiz.status === 'resume' ? 'Resume →' : 'Start →';
        button.append(description, action);
        button.addEventListener('click', async function () {
          if (!window.openStudentDashboardQuiz) return;
          button.disabled = true;
          try { await window.openStudentDashboardQuiz(quiz); }
          catch (_) { action.textContent = 'Try again'; }
          finally { button.disabled = false; }
        });
        list.appendChild(button);
      });
    }
    async function loadOpportunities() {
      if (!state.studentId) return;
      opportunityRequest?.abort();
      const controller = new AbortController();
      opportunityRequest = controller;
      try {
        const response = await fetch('/student/quiz-opportunities', {
          headers: {'X-Student-Token': sessionStorage.getItem('studentToken') || ''}, signal: controller.signal
        });
        if (!response.ok) throw new Error('Quiz list unavailable');
        const rows = await response.json();
        if (opportunityRequest === controller) renderOpportunities(rows);
      } catch (_) {
        if (opportunityRequest === controller && !controller.signal.aborted) renderOpportunities([]);
      }
    }
    async function loadResults(studentId) {
      if (!studentId) return;
      state.request?.abort();
      const controller = new AbortController();
      state.request = controller; state.resultError = false; state.results = null; render();
      try {
        const response = await fetch('/results/' + encodeURIComponent(studentId), {
          headers: {'X-Student-Token': sessionStorage.getItem('studentToken') || ''}, signal: controller.signal
        });
        if (state.request !== controller) return;
        if (response.status === 404) state.results = [];
        else {
          if (!response.ok) throw new Error('Results unavailable');
          const data = await response.json();
          if (!Array.isArray(data)) throw new Error('Invalid results');
          if (state.request !== controller) return;
          state.results = data;
        }
      } catch (error) {
        if (controller.signal.aborted || state.request !== controller) return;
        state.resultError = true;
      }
      if (state.request === controller) { state.request = null; render(); }
    }
    function syncProfile() {
      if (typeof currentStudent === 'undefined' || !currentStudent) return;
      const id = currentStudent.student_number;
      const first = String(currentStudent.full_name || '').trim().split(/\s+/)[0];
      if (first) document.getElementById('sdGreeting').textContent = 'Welcome, ' + first;
      if (id && id !== state.studentId) { state.studentId = id; loadResults(id); loadOpportunities(); }
    }
    const summary = document.getElementById('studentSummary');
    if (summary) new MutationObserver(syncProfile).observe(summary, {childList: true, subtree: true, characterData: true});
    window.addEventListener('arounus:student-modules', function (event) {
      state.modules = event.detail; state.moduleError = false; render();
    });
    window.addEventListener('arounus:student-modules-loading', function () {
      state.modules = null; state.moduleError = false; render();
    });
    window.addEventListener('arounus:student-modules-error', function () { state.moduleError = true; render(); });
    const resultCard = document.getElementById('resultCard');
    if (resultCard) new MutationObserver(function () {
      if (!resultCard.classList.contains('hidden') && state.studentId) loadResults(state.studentId);
    }).observe(resultCard, {attributes: true, attributeFilter: ['class']});
    const list = document.getElementById('moduleList');
    function decorateModules() {
      list?.querySelectorAll('.folder-mark:not([data-sd-icon])').forEach(function (mark) {
        mark.dataset.sdIcon = 'true'; mark.innerHTML = icon('book');
      });
    }
    if (list) { decorateModules(); new MutationObserver(decorateModules).observe(list, {childList: true, subtree: true}); }
    const searchInput = document.getElementById('learningSearch');
    const searchLabel = search?.querySelector('.module-search');
    if (searchInput && searchLabel && !searchLabel.querySelector('.sd-search-icon')) {
      const mark = document.createElement('span'); mark.className = 'sd-search-icon'; mark.innerHTML = icon('search');
      searchLabel.appendChild(mark);
    }
    window.addEventListener('focus', loadOpportunities);
    syncProfile();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialise);
  else initialise();
})();
