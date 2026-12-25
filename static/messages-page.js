(() => {
  const role = location.pathname.startsWith('/lecturers/') ? 'lecturer' : 'student';
  const token = sessionStorage.getItem(`${role}Token`);
  const back = role === 'student' ? '/students' : '/lecturers';
  if (!token) { location.replace('/?'+new URLSearchParams({role:role==='student'?'learner':'lecturer',next:location.pathname+location.search})); return; }
  document.title = `${role === 'student' ? 'Learner' : 'Tutor'} messages — Arounus`;
  document.getElementById('messagesBack').href = back;
  document.getElementById('messagesBack').textContent = role === 'student' ? '← My modules' : '← Tutor modules';
  document.getElementById('studentBottomMessages').hidden = role !== 'student';
  document.getElementById('lecturerMessagesCard').hidden = role !== 'lecturer';
  window.ArounusProfileMenu.mount({
    role, nav:document.getElementById('messagesHeaderNav'),
    onEdit:() => location.assign(`${back}?profile=1`),
    onSignOut:() => window.ArounusProfileMenu.signOut(role)
  });
  const install = () => window.ArounusChat?.installWorkspace(role);
  if (window.ArounusChat) install(); else window.addEventListener('load',install,{once:true});
})();
