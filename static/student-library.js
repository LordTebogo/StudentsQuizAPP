/* The learner library keeps subjects, assessment types and lessons together. */
(() => {
  const byId = id => document.getElementById(id);
  const state = {modules: [], quizzes: new Map(), lessons: new Map(), tutors: new Map(), code: null, tutorId: null, section: null, sub: null};
  const label = code => typeof window.moduleLabel === 'function' ? window.moduleLabel(code) : code;
  const clean = value => String(value || '').trim();
  const norm = value => clean(value).toLocaleLowerCase();
  const escape = value => escapeHtml(value);
  const folder = (title, detail, action, icon = '▤') => `<button class="library-folder" type="button" data-action="${escape(action).replaceAll('"', '&quot;')}"><span class="folder-mark" aria-hidden="true">${icon}</span><span><strong>${escape(title)}</strong><small>${escape(detail)}</small></span></button>`;
  const pdfCard = () => '<a class="library-folder" href="/tools/pdf"><span class="folder-mark" aria-hidden="true">▤</span><span><strong>PDF tools</strong><small>Open your PDF tools</small></span></a>';
  const syncPath = () => {
    const url = new URL(location.href);
    for (const key of ['module','tutor','section','folder']) url.searchParams.delete(key);
    if (state.code) url.searchParams.set('module',state.code);
    if (state.tutorId) url.searchParams.set('tutor',String(state.tutorId));
    if (state.section) url.searchParams.set('section',state.section);
    if (state.sub) url.searchParams.set('folder',state.sub);
    if (url.href !== location.href) history.pushState(null,'',url);
  };
  const quizSection = q => q.assessment_type === 'exam' ? 'exams' : q.assessment_type === 'test' ? 'tests' : 'quizzes';
  const queryLessons = code => (state.lessons.get(code) || []).filter(item => !state.tutorId || Number(item.lecturer_id) === state.tutorId);
  const queryQuizzes = code => (state.quizzes.get(code) || []).filter(item => !state.tutorId || Number(item.lecturer_id) === state.tutorId);
  const requestList = async (path, signal) => {
    const rows = await api(path, {signal}, true);
    if (!Array.isArray(rows)) throw new Error('Expected a list');
    return rows;
  };
  const retryMessage = (container, message, retry) => {
    const notice = document.createElement('div');
    notice.className = 'msg error';
    notice.setAttribute('role', 'alert');
    notice.textContent = message + ' ';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn secondary';
    button.textContent = 'Try again';
    button.onclick = retry;
    notice.append(button);
    container.replaceChildren(notice);
  };

  // Only one module is active. A late response must never reopen a previous view.
  let activeRequest;
  const cancelRequest = () => {
    activeRequest?.abort();
    activeRequest = null;
  };
  const home = (push = true) => {
    cancelRequest();
    byId('quizListCard').classList.add('hidden');
    byId('moduleCard').classList.remove('hidden');
    byId('androidAppCard')?.classList.remove('hidden');
    state.code = state.tutorId = state.section = state.sub = null;
    if (push) syncPath();
  };
  const openModule = async (code, {section = null, sub = null, tutorId = null, push = true} = {}) => {
    cancelRequest();
    const controller = new AbortController();
    activeRequest = controller;
    Object.assign(state, {code, section, sub, tutorId});
    if (push) syncPath();
    byId('moduleCard').classList.add('hidden');
    byId('androidAppCard')?.classList.add('hidden');
    byId('quizListCard').classList.remove('hidden');
    byId('moduleLabel').textContent = label(code);
    byId('quizListCard').querySelector('h2').textContent = 'Loading module…';
    byId('libraryTrail')?.replaceChildren();
    byId('quizListMsg').replaceChildren();
    const list = byId('quizList');
    list.replaceChildren();
    list.setAttribute('aria-busy', 'true');

    const key = encodeURIComponent(code);
    const requests = [
      [state.quizzes, `/student/quizzes/by-module/${key}`],
      [state.lessons, `/student/lessons?module_code=${key}`],
      [state.tutors, `/student/module-tutors/${key}`]
    ];
    const results = await Promise.allSettled(requests.map(([, path]) => requestList(path, controller.signal)));
    if (activeRequest !== controller) return;
    activeRequest = null;
    list.removeAttribute('aria-busy');
    results.forEach((result, index) => {
      const cache = requests[index][0];
      if (result.status === 'fulfilled') cache.set(code, result.value);
      else cache.delete(code);
    });
    const tutors = state.tutors.get(code);
    if (tutorId && tutors && !tutors.some(tutor => tutor.id === tutorId)) state.tutorId = null;
    show(code, section, sub, false);
  };
  const show = (code, section = null, sub = null, push = true) => {
    if (state.code && state.code !== code) state.tutorId = null;
    state.code = code; state.section = section; state.sub = sub;
    if (push) syncPath();
    byId('moduleCard').classList.add('hidden');
    byId('androidAppCard')?.classList.add('hidden');
    byId('quizListCard').classList.remove('hidden');
    const tutors = state.tutors.get(code) || [];
    const tutor = tutors.find(item => item.id === state.tutorId);
    byId('moduleLabel').textContent = tutor ? `${label(code)} · ${tutor.full_name}` : label(code);
    byId('quizListMsg').textContent = '';
    byId('quizListCard').querySelector('h2').textContent = section ? ({quizzes:'Quizzes', tests:'Tests', exams:'Examinations', lessons:'Lessons'})[section] : label(code);
    const list = byId('quizList');
    list.className = section ? 'library-items' : 'library-folder-grid';
    const trail = byId('libraryTrail');
    if (trail) {
      trail.replaceChildren();
      const steps = [{name:'My modules', open:home}, {name:label(code), open:() => {state.tutorId = null; show(code);}}];
      if (tutor) steps.push({name:tutor.full_name, open:() => show(code)});
      if (section) steps.push({name:({quizzes:'Quizzes',tests:'Tests',exams:'Examinations',lessons:'Lessons'})[section], open:() => show(code,section)});
      if (sub) steps.push({name:section === 'quizzes' ? (sub === 'fun' ? 'MCQ fun quizzes' : 'Challenging quizzes') : sub});
      steps.forEach((step,index) => {if (index) trail.append(document.createTextNode(' › ')); if (step.open && index < steps.length-1) {const button = document.createElement('button'); button.type='button'; button.textContent=step.name; button.onclick=step.open; trail.append(button);} else {const current=document.createElement('strong'); current.textContent=step.name; trail.append(current);}});
    }
    byId('moduleLessonLink')?.remove();
    const assessmentsReady = state.quizzes.has(code);
    const lessonsReady = state.lessons.has(code);
    const tutorsReady = state.tutors.has(code);
    const missing = [];
    if (!assessmentsReady) missing.push('assessments');
    if (!lessonsReady) missing.push('lessons');
    if (!tutorsReady) missing.push('tutors');
    if (missing.length) {
      retryMessage(byId('quizListMsg'), `Could not load ${missing.join(', ')}.`,
        () => openModule(code, {section, sub, tutorId:state.tutorId, push:false}));
      // Never show an empty list or remove the selected tutor filter on a failed request.
      if ((!tutorsReady && state.tutorId) || (section && !(section === 'lessons' ? lessonsReady : assessmentsReady))) {
        list.replaceChildren();
        return;
      }
    }
    const quizzes = queryQuizzes(code), lessons = queryLessons(code);
    if (!section && !state.tutorId && tutors.length && code !== 'AROUNUS') {
      list.innerHTML = tutors.map(item => folder(item.full_name, `${item.lesson_count} lesson(s) · ${item.quiz_count} assessment(s)${item.institution ? ' · ' + item.institution : ''}`, `tutor-${item.id}`, '◉')).join('');
      list.querySelectorAll('[data-action]').forEach(button => button.onclick = () => {state.tutorId = Number(button.dataset.action.slice(6)); show(code);});
      return;
    }
    if (!section) {
      const sections = [
        ['quizzes', 'Quizzes', `${quizzes.filter(q => quizSection(q) === 'quizzes').length} available · MCQ and challenging`, '✦'],
        ['tests', 'Tests', `${quizzes.filter(q => quizSection(q) === 'tests').length} available`, '✓'],
        ['exams', 'Examinations', `${quizzes.filter(q => quizSection(q) === 'exams').length} available`, '▣'],
        ['lessons', 'Lessons', `${lessons.length} available · by topic`, '▶'],
        ...(state.tutorId ? [['live', 'Live classroom', 'Check this tutor live session', '>']] : [])
      ];
      list.innerHTML = sections.map(([key, title, detail, icon]) => {
        const ready = key === 'lessons' ? lessonsReady : assessmentsReady;
        return folder(title, ready ? detail : 'Could not load', key, icon);
      }).join('');
      list.querySelectorAll('[data-action]').forEach(button => button.onclick = () => {
        if (button.dataset.action === 'live') return window.openModuleLive(code, state.tutorId);
        show(code, button.dataset.action);
      });
      return;
    }
    if (section === 'quizzes' && !sub) {
      const fun = quizzes.filter(q => quizSection(q) === 'quizzes' && q.is_fun).length;
      const normal = quizzes.filter(q => quizSection(q) === 'quizzes' && !q.is_fun).length;
      list.className = 'library-folder-grid';
      list.innerHTML = folder('MCQ fun quizzes', `${fun} available · quick practice`, 'fun', '✦') + folder('Challenging quizzes', `${normal} available · deeper practice`, 'normal', '◆');
      list.querySelectorAll('[data-action]').forEach(button => button.onclick = () => show(code, section, button.dataset.action));
      return;
    }
    let rows = section === 'lessons' ? lessons : quizzes.filter(q => quizSection(q) === section && (section !== 'quizzes' || q.is_fun === (sub === 'fun')));
    if (section === 'lessons' && !sub) {
      const topics = [...new Set(rows.map(row => clean(row.topic) || 'Other topics'))].sort((a,b) => a.localeCompare(b));
      list.className = 'library-folder-grid';
      list.innerHTML = topics.map(topic => folder(topic, `${rows.filter(row => (clean(row.topic) || 'Other topics') === topic).length} lesson(s)`, topic, '▶')).join('') || '<p class="muted">No lessons yet in this module.</p>';
      list.querySelectorAll('[data-action]').forEach(button => button.onclick = () => show(code, section, button.dataset.action));
      return;
    }
    if (section === 'lessons') rows = rows.filter(row => (clean(row.topic) || 'Other topics') === sub);
    list.innerHTML = rows.map(row => section === 'lessons'
      ? `<a class="library-item" href="/students/lessons?lesson=${encodeURIComponent(row.id)}"><span><strong>${escape(row.title)}</strong><small>${escape(row.topic || 'Lesson')}</small></span><span>Watch →</span></a>`
      : `<button class="library-item" type="button" data-quiz="${row.id}"><span><strong>${escape(row.title)}</strong><small>${escape(row.topic || label(code))}</small></span><span>${row.completed ? 'Completed' : 'Start →'}</span></button>`).join('') || '<p class="muted">Nothing published here yet.</p>';
    list.querySelectorAll('[data-quiz]').forEach(button => button.onclick = () => loadQuiz(button.dataset.quiz));
  };
  const searchWords = value => String(value || '').normalize('NFKD')
    .replace(/\p{M}/gu, '').toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const matchesSearch = (query, ...values) => {
    const words = searchWords(query);
    const text = searchWords(values.join(' ')).join(' ');
    return words.length > 0 && words.every(word => text.includes(word));
  };
  const renderSearch = () => {
    const input = byId('learningSearch'), results = byId('learningSearchResults');
    if (!input || !results) return;
    const term = input.value.trim();
    results.replaceChildren();
    results.classList.toggle('hidden', !term);
    if (!term) return;
    if (!state.modules.length) {
      results.textContent = 'Learning search is unavailable until your modules load.';
      return;
    }
    const hits = [];
    for (const module of state.modules) {
      if (matchesSearch(term, module.module_name, label(module.module_code), module.module_code)) {
        hits.push({module, type:'module', title:module.module_name || label(module.module_code)});
      }
      for (const item of module.search_items || []) {
        if (matchesSearch(term, module.module_name, module.module_code, item.title, item.topic, item.type)) {
          hits.push({module, ...item});
        }
      }
    }
    const summary = document.createElement('p');
    summary.className = 'muted';
    summary.textContent = hits.length ? `${hits.length} result(s)${hits.length > 50 ? ' · showing first 50' : ''}` : 'No matching learning material.';
    results.append(summary);
    const list = document.createElement('div');
    list.className = 'library-items';
    for (const hit of hits.slice(0, 50)) {
      const item = document.createElement(hit.type === 'lesson' ? 'a' : 'button');
      item.className = 'library-item';
      if (hit.type === 'lesson') item.href = `/students/lessons?lesson=${encodeURIComponent(hit.id)}`;
      else {
        item.type = 'button';
        item.onclick = async () => {
          input.value = '';
          renderSearch(); renderHome();
          await openModule(hit.module.module_code);
          if (hit.type !== 'module' && state.code === hit.module.module_code &&
              state.quizzes.get(state.code)?.some(row => row.id === hit.id)) loadQuiz(hit.id);
        };
      }
      const title = document.createElement('span');
      const strong = document.createElement('strong');
      const detail = document.createElement('small');
      strong.textContent = hit.title;
      detail.textContent = [hit.type, hit.module.module_name, hit.topic].filter(Boolean).join(' · ');
      title.append(strong, detail);
      item.append(title);
      list.append(item);
    }
    results.append(list);
  };
  const renderHome = () => {
    const list = byId('moduleList');
    const term = norm(byId('learningSearch')?.value);
    const modules = state.modules.filter(module => !term ||
      matchesSearch(term, module.module_name, label(module.module_code), module.module_code,
        ...(module.search_terms || [])));
    list.classList.add('library-folder-grid');
    list.innerHTML = modules.map(module => {
      const lessons = module.lesson_count == null ? '' : ` · ${module.lesson_count} lesson(s)`;
      return folder(module.module_name || label(module.module_code),
        `${module.quiz_count} assessment(s)${lessons}`, module.module_code);
    }).join('') + (!term ? pdfCard() : '');
    list.querySelectorAll('[data-action]').forEach(button => button.onclick = () => loadModule(button.dataset.action));
    byId('moduleMsg').textContent = !state.modules.length ? 'Choose your subjects in your profile to see them here.' : !modules.length ? 'No modules match your search.' : '';
  };
  const search = () => {
    renderSearch();
    if (state.modules.length) renderHome();
  };
  loadModules = async function () {
    cancelRequest();
    const controller = new AbortController();
    activeRequest = controller;
    state.modules = [];
    window.dispatchEvent(new Event('arounus:student-modules-loading'));
    byId('moduleMsg').replaceChildren();
    byId('moduleList').innerHTML = '<p class="muted" role="status">Loading your modules…</p>';
    try {
      const modules = await requestList('/student/quiz-modules', controller.signal);
      if (activeRequest !== controller) return;
      activeRequest = null;
      state.modules = modules;
      window.dispatchEvent(new CustomEvent('arounus:student-modules', {detail: modules}));
    } catch (error) {
      if (activeRequest !== controller) return;
      activeRequest = null;
      byId('moduleList').replaceChildren();
      window.dispatchEvent(new Event('arounus:student-modules-error'));
      retryMessage(byId('moduleMsg'), 'Could not load your modules.', loadModules);
      return;
    }
    renderHome();
    renderSearch();
    return restorePath();
  };
  const restorePath = () => {
    const params = new URLSearchParams(location.search), code = params.get('module');
    if (!code || !state.modules.some(item => item.module_code === code)) {home(false);return;}
    const quizId = Number(params.get('quiz')) || null;
    if (quizId) return openModule(code, {section:'quizzes', push:false}).then(()=>loadQuiz(quizId));
    const tutorId = Number(params.get('tutor')) || null;
    const section = ['quizzes','tests','exams','lessons'].includes(params.get('section')) ? params.get('section') : null;
    const sub = section ? params.get('folder') : null;
    if (code === state.code && !activeRequest && tutorId === state.tutorId) {
      return show(code, section, sub, false);
    }
    return openModule(code, {section, sub, tutorId, push:false});
  };
  window.openStudentDashboardQuiz = async function (quiz) {
    const code = quiz.module_code;
    await openModule(code, {section: 'quizzes', sub: quiz.is_fun ? 'fun' : 'normal'});
    if (state.code !== code || activeRequest) return;
    return loadQuiz(quiz.id);
  };
  loadModule = code => openModule(code);
  document.addEventListener('DOMContentLoaded', () => {
    if (location.hash === '#studentBottomMessages') {location.replace('/students/messages');return;}
    const app = byId('appWrap'); if (!app) return;
    if (app.dataset.studentLibraryReady) return;
    app.dataset.studentLibraryReady = 'true';
    app.querySelector('.learner-command-center')?.remove();
    app.querySelector('.workflow-nav')?.remove();
    app.querySelector('.learner-tools-grid')?.remove();
    app.querySelector('#mediaToolsCard')?.remove();
    app.querySelector('[aria-labelledby="arounusGuideHeading"]')?.remove();
    [...app.children].find(child => child.tagName === 'H2' && child.textContent === 'Find your quizzes')?.remove();
    [...app.children].find(child => child.classList?.contains('lede'))?.remove();
    app.querySelector('.profile-strip')?.closest('.card')?.classList.add('hidden');
    const searchCard = byId('learnerSearchCard');
    app.querySelector('header.top').after(byId('moduleCard'));
    if (searchCard) byId('moduleCard').before(searchCard);
    const nav = app.querySelector('header.top nav');
    nav.replaceChildren();
    const market = document.createElement('a'); market.href = '/market'; market.className = 'student-icon-link'; market.textContent = '⌂'; market.setAttribute('aria-label', 'Market'); market.title = 'Market'; nav.append(market);
    const messages = document.createElement('a'); messages.href = '/students/messages'; messages.className = 'student-icon-link'; messages.innerHTML = '✉ <span id="studentUnreadBadge" class="student-unread hidden">0</span>'; messages.setAttribute('aria-label', 'Messages'); nav.append(messages);
    const editProfile = () => {byId('studentProfileCard').classList.remove('hidden'); byId('studentProfileCard').scrollIntoView({behavior:'smooth'});};
    window.ArounusProfileMenu?.mount({role:'student',nav,onEdit:editProfile,onSignOut:()=>window.ArounusProfileMenu.signOut('student')});
    if (new URLSearchParams(location.search).get('profile') === '1') editProfile();
    const moduleCard = byId('moduleCard'); moduleCard.querySelector('h2').textContent = 'My modules';
    const trail = document.createElement('nav'); trail.id='libraryTrail'; trail.className='library-crumbs'; trail.setAttribute('aria-label','Learning path'); byId('quizList').before(trail);
    const addLevel = document.createElement('button'); addLevel.type='button'; addLevel.className='btn secondary'; addLevel.textContent='Add a subject or next level';
    addLevel.onclick = async () => {const result = await window.addStudentModule?.(sessionStorage.getItem('studentToken')); if(result) loadModules();};
    moduleCard.querySelector('.module-heading')?.after(addLevel);
    const androidCard = byId('androidAppCard');
    if (androidCard) app.append(androidCard);
    byId('learningSearch')?.addEventListener('input', search);
    window.addEventListener('popstate', restorePath);
    byId('backBtn').onclick = home;
    const refreshBadge = async () => {try {const result = await api('/student/messages/unread', {}, true); const badge = byId('studentUnreadBadge'); badge.textContent = result.count || 0; badge.classList.toggle('hidden', !result.count);} catch (_) {}};
    refreshBadge(); setInterval(refreshBadge, 60000);
    if (!app.classList.contains('hidden') && !state.modules.length && !activeRequest) loadModules();
    const result = byId('resultCard');
    new MutationObserver(async () => {
      if (result.classList.contains('hidden') || !currentQuiz) return;
      const score = byId('scoreStamp')?.textContent?.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
      if (!score || Number(score[2]) === 0 || Number(score[1]) / Number(score[2]) >= .5) return;
      const related = queryLessons(currentQuiz.module_code).find(lesson => norm(lesson.topic) === norm(currentQuiz.topic)) || queryLessons(currentQuiz.module_code)[0];
      if (!related || byId('reviewLessonLink')) return;
      const link = document.createElement('a'); link.id = 'reviewLessonLink'; link.className = 'btn secondary'; link.href = `/students/lessons?lesson=${encodeURIComponent(related.id)}`; link.textContent = `Review lesson: ${related.title}`; result.append(link);
    }).observe(result, {attributes:true, attributeFilter:['class']});
  });
})();
