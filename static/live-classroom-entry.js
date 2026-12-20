/* Entry to a module classroom or a shared invitation. */
async function initLiveClassroomEntry() {
  const card = $('joinCard'), title = $('joinTitle'), intro = $('joinIntro');
  const legacyActions = card.querySelector('.join-actions');
  legacyActions.hidden = true;
  const controls = document.createElement('div');
  controls.className = 'join-actions entry-actions';
  card.insertBefore(controls, $('joinMessage'));
  card.querySelector('label[for="roomCode"]').hidden = true;
  card.querySelector('.room-row').hidden = true;
  $('prejoinPanel').hidden = true;
  const button = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn secondary'; b.textContent = label;
    b.onclick = fn; controls.append(b); return b;
  };
  const link = (label, href) => {
    const a = document.createElement('a');
    a.className = 'btn secondary'; a.textContent = label; a.href = href; controls.append(a);
  };
  const fail = error => { message(error.message || 'Could not open the classroom.'); };
  const request = async (url, options) => {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'Classroom request failed');
    return data;
  };
  const moduleCode = (new URLSearchParams(location.search).get('module') || '').toUpperCase();
  if (invited) {
    $('roomCode').value = invited;
    title.textContent = 'Live classroom';
    intro.textContent = 'Checking this invitation…';
    let info;
    try {
      info = await request('/live/classrooms/' + encodeURIComponent(invited) + '/invite');
    } catch (error) {
      intro.textContent = 'This invitation could not be opened.';
      fail(error); link('Exit', '/'); return;
    }
    title.textContent = info.module_name;
    if (role === 'lecturer') {
      try {
        const profile = await request('/lecturer/me', {headers:{'X-Lecturer-Token':lecturerToken}});
        if (profile.id === info.tutor_id) {
          intro.textContent = 'Opening your classroom.';
          button('Try opening again', () => join(false));
          link('Back to workspace', '/lecturers');
          await join(false);
        } else {
          intro.textContent = 'This classroom belongs to another tutor.';
          link('Start your own classroom', '/live');
          link('Back to workspace', '/lecturers');
        }
      } catch (error) { fail(error); link('Sign in again', '/?role=lecturer'); }
      return;
    }
    if (!info.active) {
      intro.textContent = 'This tutor has no live session at the moment. Please consult your tutor.';
      button('Check again', () => location.reload());
      link('Exit', role === 'student' ? '/students' : '/');
      return;
    }
    if (role) {
      intro.textContent = 'Opening your invited classroom…';
      button('Try joining again', () => join(false));
      if (role === 'guest') button('Use another account', () => {
        sessionStorage.removeItem('liveGuestSession'); location.reload();
      });
      else link('Sign in again', NucleoLiveInvite.loginUrl(location));
      link('Exit', role === 'student' ? '/students' : '/lecturers');
      await join(false);
      return;
    }
    try {
      intro.textContent = 'Live with ' + info.tutor_name + '. Sign in to join this classroom.';
      if (info.active) {
        link('Sign in as a learner', NucleoLiveInvite.loginUrl(location));
        if (info.allow_guests) button('Join as a guest', async event => {
          const b = event.currentTarget; b.disabled = true;
          try {
            const result = await request('/live/classrooms/' + encodeURIComponent(invited) + '/guest', {method:'POST'});
            sessionStorage.setItem('liveGuestSession', JSON.stringify({room:invited, token:result.token}));
            location.reload();
          } catch (error) { fail(error); b.disabled = false; }
        });
      }
      button('Check again', () => location.reload());
      link('Exit', '/');
    } catch (error) { intro.textContent = 'This invitation could not be opened.'; fail(error); link('Exit', '/'); }
    return;
  }
  if (role !== 'lecturer') {
    title.textContent = 'Live classrooms';
    intro.textContent = 'Open a module, select your tutor, then choose Live classroom.';
    link(role === 'student' ? 'My modules' : 'Sign in', role === 'student' ? '/students' : NucleoLiveInvite.loginUrl(location));
    return;
  }
  title.textContent = 'Start a live classroom';
  intro.textContent = 'Choose a module and decide whether guests may join.';
  try {
    const profile = await request('/lecturer/me', {headers:{'X-Lecturer-Token':lecturerToken}});
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Module');
    for (const code of profile.module_codes || []) {
      const option = document.createElement('option'); option.value = code; option.textContent = code; select.append(option);
    }
    if (moduleCode && [...select.options].some(o => o.value === moduleCode)) select.value = moduleCode;
    controls.append(select);
    const label = document.createElement('label'), checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; label.append(checkbox, ' Allow guests with the invitation link');
    controls.append(label);
    const start = button('Start classroom', async () => {
      start.disabled = true;
      try {
        const result = await request('/lecturer/live-classrooms', {
          method:'POST', headers:{'Content-Type':'application/json','X-Lecturer-Token':lecturerToken},
          body:JSON.stringify({module_code:select.value, allow_guests:checkbox.checked})
        });
        $('roomCode').value = result.room;
        await join(false);
        if (!room) start.disabled = false;
      } catch (error) { fail(error); start.disabled = false; }
    });
    start.disabled = !select.options.length;
    link('Back to workspace', '/lecturers');
  } catch (error) { fail(error); link('Sign in again', '/?role=lecturer'); link('Back to workspace', '/lecturers'); }
}
