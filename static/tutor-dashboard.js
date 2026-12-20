/* Tutor dashboard enhancements. Existing task buttons remain the source of navigation state. */
function initialiseTutorDashboard() {
  const icons = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    market: '<path d="M3 9h18l-2-5H5zM5 9v11h14V9M9 20v-7h6v7"/>',
    overview: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    library: '<path d="M4 5h6a3 3 0 0 1 3 3v12a4 4 0 0 0-4-2H4z"/><path d="M20 5h-4a3 3 0 0 0-3 3v12a4 4 0 0 1 4-2h3z"/>',
    create: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
    submissions: '<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 9h6M9 13h6M9 17h3"/>',
    students: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19v-2a5.5 5.5 0 0 1 11 0v2M16 5.5a3 3 0 0 1 0 5.8M17 13a5 5 0 0 1 3.5 5v1"/>',
    messages: '<path d="M20 11a8 8 0 0 1-8 8H7l-4 2 1.3-4A8 8 0 1 1 20 11z"/><path d="M8 11h8"/>',
    lessons: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
    live: '<rect x="3" y="7" width="12" height="10" rx="3"/><path d="m15 10 5-3v10l-5-3z"/>',
    guide: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.2.8-1.5 1.3-1.5 2.5M12 17h.01"/>',
    pdf: '<path d="M6 3h8l5 5v13H6zM14 3v6h5M9 14h7M9 17h5"/>',
    media: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8" cy="10" r="1.5"/><path d="m5 17 5-5 3 3 3-4 4 6"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };
  function icon(name) {
    return '<svg class="td-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || '') + '</svg>';
  }
  const app = document.getElementById('appWrap');
  const tabs = document.querySelector('.tutor-task-nav');
  const hero = document.querySelector('.tutor-command-center');
  if (!app || !tabs || !hero) return;
  const header = app.querySelector('header.top');
  const workspace = [
    ['library', 'My modules'], ['create', 'Create quiz'], ['submissions', 'Mark work'],
    ['students', 'Learners'], ['messages', 'Messages', '/lecturers/messages']
  ];
  function openTask(name, scrollToTask) {
    const tab = tabs.querySelector('[data-tutor-view="' + name + '"]');
    if (!tab) return;
    tab.click();
    if (scrollToTask) requestAnimationFrame(function () {
      const panel = document.querySelector('[data-tutor-view-panel="' + name + '"]');
      if (panel) {
        panel.scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      }
    });
  }
  const sidebar = document.createElement('aside');
  sidebar.className = 'td-sidebar';
  sidebar.setAttribute('aria-label', 'Tutor navigation');
  const brand = document.createElement('a');
  brand.className = 'td-brand';
  brand.href = '/lecturers';
  brand.setAttribute('aria-label', 'Arounus tutor dashboard');
  const originalBrand = header && header.querySelector('.brand-group');
  if (originalBrand) brand.appendChild(originalBrand.cloneNode(true));
  else brand.textContent = 'Arounus';
  sidebar.appendChild(brand);
  function addGroup(label, items, isTask) {
    const group = document.createElement('nav');
    group.className = 'td-side-group';
    group.setAttribute('aria-label', label);
    const heading = document.createElement('span');
    heading.className = 'td-side-label';
    heading.textContent = label;
    group.appendChild(heading);
    items.forEach(function (item) {
      const task = isTask && !item[2];
      const link = document.createElement(task ? 'button' : 'a');
      link.className = 'td-side-link';
      link.innerHTML = icon(item[0]) + '<span></span>';
      link.querySelector('span').textContent = item[1];
      if (task) {
        link.type = 'button';
        link.dataset.tdTask = item[0];
        link.addEventListener('click', function () { openTask(item[0], true); });
      } else {
        link.href = item[2];
      }
      group.appendChild(link);
    });
    sidebar.appendChild(group);
  }
  addGroup('Workspace', workspace, true);
  addGroup('Teaching', [['lessons', 'Video lessons', '/lecturers/lessons'], ['live', 'Live classroom', '/live']], false);
  addGroup('Resources', [['guide', 'Tutor guide', '/lecturers/guide'], ['pdf', 'PDF tools', '/tools/pdf'], ['media', 'Media tools', '/tools/media'], ['market', 'Market', '/market']], false);
  app.prepend(sidebar);
  app.classList.add('td-shell');
  if (header) {
    const context = document.createElement('div');
    context.className = 'td-header-context';
    context.innerHTML = '<span>Tutor</span><span aria-hidden="true"> / </span><strong>Workspace</strong>';
    header.prepend(context);
    const market = header.querySelector('a.tutor-icon-link[title="Market"]');
    if (market) market.innerHTML = icon('market');
    const messages = header.querySelector('a[aria-label="Messages"]');
    if (messages) {
      const badge = messages.querySelector('#tutorUnreadBadge');
      messages.innerHTML = icon('messages');
      if (badge) messages.appendChild(badge);
    }
  }
  function syncTask() {
    const active = tabs.querySelector('.active[data-tutor-view]');
    sidebar.querySelectorAll('[data-td-task]').forEach(function (link) {
      const selected = !!active && link.dataset.tdTask === active.dataset.tutorView;
      link.classList.toggle('is-active', selected);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }
  const messageLink = sidebar.querySelector('a[href="/lecturers/messages"]');
  const unread = document.getElementById('tutorUnreadBadge');
  if (messageLink && unread) {
    const count = document.createElement('span');
    count.className = 'td-unread';
    messageLink.appendChild(count);
    function syncUnread() {
      count.textContent = unread.textContent;
      count.hidden = unread.classList.contains('hidden') || !Number(unread.textContent);
    }
    syncUnread();
    new MutationObserver(syncUnread).observe(unread, {subtree: true, childList: true, attributes: true});
  }
  const library = document.getElementById('tutorQuizLibrary');
  if (library) {
    function decorateLibrary() {
      library.querySelectorAll('.folder-mark:not([data-td-icon])').forEach(function (mark) {
        const parent = mark.closest('.tutor-quiz-card, a.library-folder');
        const type = parent?.matches('.tutor-quiz-card') ? 'submissions' : parent?.getAttribute('href') === '/tools/pdf' ? 'pdf' : 'folder';
        mark.dataset.tdIcon = type;
        mark.innerHTML = icon(type);
      });
    }
    decorateLibrary();
    new MutationObserver(decorateLibrary).observe(library, {childList: true, subtree: true});
  }
  syncTask();
  new MutationObserver(syncTask).observe(tabs, {subtree: true, attributes: true, attributeFilter: ['class', 'aria-current']});
  tabs.querySelectorAll('[data-tutor-view]').forEach(function (tab) {
    const name = tab.dataset.tutorView;
    tab.innerHTML = icon(name) + '<span></span>';
    tab.querySelector('span').textContent = workspace.find(function (item) { return item[0] === name; })[1];
  });
  const copy = hero.querySelector('.hero-copy');
  if (copy) {
    copy.querySelector('.kicker').textContent = 'Tutor dashboard';
    copy.querySelector('h1').textContent = 'Your teaching workspace';
    copy.querySelector('p').textContent = 'Create assessments, support learners and manage your classes in one place.';
  }
  const art = document.createElement('div');
  art.className = 'td-hero-art';
  art.setAttribute('aria-hidden', 'true');
  art.innerHTML = '<svg viewBox="0 0 180 112" fill="none"><defs><linearGradient id="td-book" x1="28" y1="15" x2="148" y2="94" gradientUnits="userSpaceOnUse"><stop stop-color="#b9a9ff"/><stop offset="1" stop-color="#62dfc4"/></linearGradient></defs><ellipse cx="91" cy="57" rx="76" ry="35" transform="rotate(-18 91 57)" stroke="#a8e7da" stroke-opacity=".4" stroke-dasharray="3 5"/><path d="M37 40c20-8 36-7 53 5 17-12 33-13 53-5v43c-20-8-36-7-53 5-17-12-33-13-53-5z" fill="#173e44" stroke="url(#td-book)" stroke-width="2"/><path d="M90 45v43M46 50c13-4 25-3 36 3M46 59c13-4 25-3 36 3M46 68c13-4 25-3 36 3M98 53c11-6 23-7 36-3M98 62c11-6 23-7 36-3M98 71c11-6 23-7 36-3" stroke="url(#td-book)" stroke-opacity=".8" stroke-width="1.7" stroke-linecap="round"/><path d="m126 17 2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" fill="#c6b8ff"/><circle cx="26" cy="70" r="3" fill="#78e5ca"/></svg>';
  if (copy) copy.after(art);
  const actions = hero.querySelector('.tutor-hero-actions');
  if (actions) {
    const media = actions.querySelector('a[href="/tools/media"]');
    if (media) media.remove();
    const create = document.createElement('button');
    create.type = 'button';
    create.className = 'btn td-create-action';
    create.innerHTML = icon('create') + '<span>Create quiz</span>';
    create.addEventListener('click', function () { openTask('create', true); });
    actions.prepend(create);
    const live = actions.querySelector('a[href="/live"]');
    if (live) { live.className = 'btn secondary'; live.innerHTML = icon('live') + '<span>Live classroom</span>'; }
  }
  const mobile = document.querySelector('.mobile-tabbar');
  if (mobile) {
    const mobileIcons = ['overview', 'library', 'lessons', 'live', 'more'];
    [...mobile.children].forEach(function (link, index) {
      const label = link.textContent;
      link.innerHTML = icon(mobileIcons[index]) + '<span></span>';
      link.querySelector('span').textContent = label;
    });
    function syncMobileNavigation() {
      const active = tabs.querySelector('.active[data-tutor-view]')?.dataset.tutorView;
      [...mobile.children].forEach(function (link, index) {
        const current = active === 'create' ? index === 1 : index === 0;
        if (current) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      });
    }
    syncMobileNavigation();
    new MutationObserver(syncMobileNavigation).observe(tabs, {subtree: true, attributes: true, attributeFilter: ['class']});
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialiseTutorDashboard);
else initialiseTutorDashboard();
