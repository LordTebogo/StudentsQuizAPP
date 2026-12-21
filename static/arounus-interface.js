/* Route switcher for secondary pages. Workspace sidebars keep their own navigation. */
(() => {
  if (!document.body.classList.contains('arounus-interface')) return;
  if (/^\/(admin|live|reset-password)(\/|$)/.test(location.pathname)) return;
  const routes = [
    ['/', 'Local market'],
    ['/learning', 'Learning'],
    ['/students', 'Learner workspace'],
    ['/lecturers', 'Tutor workspace'],
    ['/trust#support', 'Help & support']
  ];
  const menus = [];
  if (location.pathname === '/premium' || document.querySelector('main.listing-page')) {
    const main = document.querySelector('main');
    if (main) {
      const header = document.createElement('header');
      header.className = 'au-utility-header';
      const brand = document.createElement('a');
      brand.href = '/';
      brand.className = 'au-utility-brand';
      const logo = document.createElement('img');
      logo.src = '/branding/logo';
      logo.alt = '';
      brand.append(logo, document.createTextNode('Arounus'));
      header.append(brand);
      main.before(header);
    }
  }
  document.querySelectorAll('header.top, .about-header, .vacancies-header, .au-utility-header').forEach(header => {
    // The learning sign-in header has its own account and installation controls.
    if (header.closest('#welcome')) return;
    const menu = document.createElement('details');
    menu.className = 'au-route-menu';
    const summary = document.createElement('summary');
    summary.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke-linecap="round"/></svg><span>Explore</span>';
    const nav = document.createElement('nav');
    nav.className = 'au-route-menu__links';
    nav.setAttribute('aria-label', 'Explore Arounus');
    routes.forEach(([href, label]) => {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      if (!href.includes('#') && location.pathname === href) link.setAttribute('aria-current', 'page');
      nav.append(link);
    });
    menu.append(summary, nav);
    header.append(menu);
    menus.push(menu);
    menu.addEventListener('toggle', () => {
      if (menu.open) menus.forEach(other => { if (other !== menu) other.open = false; });
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        summary.focus();
      }
    });
    menu.addEventListener('focusout', event => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
  });
  document.addEventListener('click', event => {
    menus.forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
  });
})();
