// Support old learning sign-in links that used the site root. The market route
// is always a market page, even when a link carries old account parameters.
(() => {
  if (location.pathname !== '/' && location.pathname !== '/src') return;
  const params = new URLSearchParams(location.search);
  if (['market', 'listing', 'saved', 'sell', 'create', 'tour', 'account'].some(key => params.has(key))) return;
  const role = params.get('role');
  const mode = params.get('mode');
  const learningRole = ['learner', 'student', 'tutor', 'lecturer'].includes(role);
  const learningMode = !role && ['login', 'register', 'signup'].includes(mode);
  if (learningRole || learningMode || location.hash === '#register') {
    location.replace('/learning' + location.search + location.hash);
  }
})();
