(() => {
  const role = location.pathname.startsWith('/lecturers/') ? 'lecturer' : 'student';
  const token = sessionStorage.getItem(role + 'Token');
  const back = role === 'student' ? '/students' : '/lecturers';
  if (!token) { location.replace('/?' + new URLSearchParams({role:role==='student'?'learner':'lecturer',next:location.pathname+location.search})); return; }
  document.title = (role === 'student' ? 'Learner' : 'Tutor') + ' messages — Arounus';
  document.getElementById('messagesBack').href = back;
  document.getElementById('messagesBack').textContent = role === 'student' ? '← My modules' : '← Tutor modules';
  const card = document.getElementById(role === 'student' ? 'studentBottomMessages' : 'lecturerMessagesCard');
  if (!card) return;
  card.hidden = false;
  card.innerHTML = '<div class="chat-boot-state" role="status"><span class="chat-boot-state__dot" aria-hidden="true"></span><span>Loading your chats…</span></div>';
  try {
    window.ArounusProfileMenu?.mount({
      role, nav:document.getElementById('messagesHeaderNav'),
      onEdit:() => location.assign(back + '?profile=1'),
      onSignOut:() => window.ArounusProfileMenu.signOut(role)
    });
  } catch (_) {}
  const showStartError = () => {
    card.innerHTML = '<div class="chat-boot-state chat-boot-state--error" role="alert"><strong>Chats could not start.</strong><span>Refresh the page to try again.</span><button type="button">Refresh</button></div>';
    card.querySelector('button')?.addEventListener('click', () => location.reload());
  };
  const install = () => {
    const start = window.ArounusChat?.installWorkspace;
    if (typeof start !== 'function') {
      console.error('Arounus chat script did not load.');
      showStartError(); return;
    }
    try { start(role); } catch (error) {
      console.error('Arounus chat startup failed:', error);
      showStartError();
    }
  };
  if (window.ArounusChat) install();
  else window.addEventListener('load', install, {once:true});
})();