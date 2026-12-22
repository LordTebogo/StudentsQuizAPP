/* Module-aware classroom entry. Room identifiers stay internal to the media service. */
async function initLiveClassroomEntry() {
  const card = $('joinCard'), title = $('joinTitle'), intro = $('joinIntro');
  const params = new URLSearchParams(location.search);
  const invited = NucleoLiveInvite.roomCode(params.get('room'));
  const moduleCode = NucleoLiveInvite.roomCode(params.get('module'));
  const tutorId = /^\d+$/.test(params.get('tutor') || '') ? params.get('tutor') : '';
  const isInvite = params.get('invite') === '1';
  card.querySelector('.join-actions').hidden = true;
  card.querySelector('label[for="roomCode"]').hidden = true;
  card.querySelector('.room-row').hidden = true;
  $('prejoinPanel').hidden = true;
  const controls = document.createElement('div');
  controls.className = 'entry-actions';
  $('joinMessage').before(controls);
  const add = (tag, text, parent = controls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };
  const button = (text, fn, secondary = false, parent = controls) => {
    const el = add('button', text, parent);
    el.type = 'button'; el.className = secondary ? 'btn secondary' : 'btn';
    el.onclick = fn; return el;
  };
  const link = (text, href) => {
    const el = add('a', text); el.className = 'btn secondary'; el.href = href; return el;
  };
  const request = async (url, options = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {...options, signal:controller.signal});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Classroom request failed');
      return data;
    } finally { clearTimeout(timer); }
  };
  const studentRequest = url => request(url, {headers:{'X-Student-Token':studentToken}});
  const showError = error => message(error.name === 'AbortError' ? 'The classroom service did not respond. Please try again.' : error.message || 'Could not open the classroom.');
  const setRoom = info => {
    $('roomCode').value = info.room;
    window.liveModuleInvite = {room:info.room, module:info.module_code, tutor:info.tutor_id};
  };
  const sessionList = (sessions, heading = 'Other live sessions') => {
    if (!sessions.length) return;
    add('h2', heading);
    sessions.forEach(info => {
      const row = add('section', '', controls); row.className = 'entry-session';
      add('strong', info.module_name, row);
      add('span', info.tutor_name + ' · ' + info.module_code, row);
      button('Join session', () => {
        location.href = '/live?module=' + encodeURIComponent(info.module_code) + '&tutor=' + encodeURIComponent(info.tutor_id);
      }, false, row);
    });
  };
  const retry = () => button('Check again', () => location.reload(), true);
  const exit = () => link(role === 'lecturer' ? 'Back to tutor workspace' : 'Back to my modules', role === 'lecturer' ? '/lecturers' : '/students');
  const open = async (info, camera = false) => {
    setRoom(info);
    intro.textContent = 'Connecting to ' + info.module_name + ' with ' + info.tutor_name + '…';
    const buttons = [...controls.querySelectorAll('button')];
    buttons.forEach(b => { b.disabled = true; });
    try { await join(camera); }
    finally { buttons.forEach(b => { b.disabled = false; }); }
  };
  const offerJoin = info => {
    setRoom(info);
    controls.replaceChildren();
    button('Join classroom', () => { prepareMeetingAudio(); open(info); });
    button('Join with camera', () => { prepareMeetingAudio(); open(info, true); }, true);
    exit();
  };
  const signedOut = () => {
    title.textContent = 'Live classroom';
    intro.textContent = 'Sign in to access your live classroom.';
    link('Sign in as a learner', NucleoLiveInvite.loginUrl(location));
    link('Back to learning', '/learning');
  };
  try {
    // Old shared room links remain usable, including optional guest access.
    if (invited || (moduleCode && tutorId && isInvite)) {
      const endpoint = invited ? '/live/classrooms/' + encodeURIComponent(invited) + '/invite'
        : '/live/classrooms/by-module/' + encodeURIComponent(moduleCode) + '/' + tutorId;
      intro.textContent = 'Checking the classroom invitation…';
      const info = await request(endpoint);
      title.textContent = info.module_name;
      if (role === 'lecturer') {
        const profile = await request('/lecturer/me', {headers:{'X-Lecturer-Token':lecturerToken}});
        if (profile.id !== info.tutor_id) {
          intro.textContent = 'This classroom belongs to another tutor.'; exit(); return;
        }
        offerJoin(info); return;
      }
      if (!info.active) {
        intro.textContent = 'This tutor has no live session at the moment. Please consult your tutor.';
        retry(); if (role === 'student') exit(); else link('Back to learning', '/learning'); return;
      }
      if (role === 'student' || role === 'guest') {
        offerJoin(info); await open(info); return;
      }
      intro.textContent = 'Live with ' + info.tutor_name + '. Sign in to join.';
      link('Sign in as a learner', NucleoLiveInvite.loginUrl(location));
      if (info.allow_guests) button('Join as a guest', async event => {
        const target = event.currentTarget; target.disabled = true;
        try {
          const result = await request('/live/classrooms/' + encodeURIComponent(info.room) + '/guest', {method:'POST'});
          sessionStorage.setItem('liveGuestSession', JSON.stringify({room:info.room, token:result.token}));
          location.href = '/live?room=' + encodeURIComponent(info.room);
        } catch (error) { showError(error); target.disabled = false; }
      }, true);
      link('Back to learning', '/learning'); return;
    }
    if (!role) { signedOut(); return; }
    if (role === 'student') {
      title.textContent = 'Live classrooms';
      if (!moduleCode) {
        intro.textContent = 'Choose a live session from your registered modules, or open a module to select a tutor.';
        const result = await studentRequest('/student/live-classrooms');
        if (result.sessions.length) sessionList(result.sessions, 'Live now');
        else add('p', 'No sessions are live in your registered modules right now.');
        exit(); return;
      }
      intro.textContent = 'Checking live sessions for ' + moduleCode + '…';
      const endpoint = '/student/live-classrooms/' + encodeURIComponent(moduleCode) + (tutorId ? '/' + tutorId : '');
      const result = await studentRequest(endpoint);
      if (result.selected) {
        title.textContent = result.selected.module_name;
        offerJoin(result.selected);
        await open(result.selected); return;
      }
      intro.textContent = 'There is no live session with your selected tutor in ' + moduleCode + '. Please consult your tutor.';
      if (!tutorId && result.alternatives.some(s => s.module_code === moduleCode)) {
        intro.textContent = 'Choose a live tutor for ' + moduleCode + '.';
      }
      sessionList(result.alternatives || []);
      retry(); exit(); return;
    }
    if (role !== 'lecturer') { signedOut(); return; }
    title.textContent = 'Start a live classroom';
    intro.textContent = 'Select your module and start teaching.';
    const profile = await request('/lecturer/me', {headers:{'X-Lecturer-Token':lecturerToken}});
    const field = add('div', '', controls); field.className = 'entry-field';
    const label = add('label', 'Teaching module', field);
    const select = add('select', '', label);
    select.setAttribute('aria-label', 'Teaching module');
    for (const code of profile.module_codes || []) {
      const option = add('option', code, select); option.value = code;
    }
    if (moduleCode) {
      if ([...select.options].some(o => o.value === moduleCode)) select.value = moduleCode;
      else {
        select.selectedIndex = -1;
        message('This module is not assigned to your tutor account.');
      }
    }
    const codeHint = add('p', '', field);
    const updateCode = () => { codeHint.textContent = select.value ? 'Session code: ' + select.value : 'No teaching modules assigned.'; };
    select.onchange = updateCode; updateCode();
    const guestLabel = add('label', '', controls); guestLabel.className = 'entry-guest';
    const checkbox = add('input', '', guestLabel); checkbox.type = 'checkbox';
    guestLabel.append(document.createTextNode(' Allow guests with the invitation link'));
    const start = button('Start classroom', async () => {
      start.disabled = true;
      try {
        const info = await request('/lecturer/live-classrooms', {
          method:'POST', headers:{'Content-Type':'application/json','X-Lecturer-Token':lecturerToken},
          body:JSON.stringify({module_code:select.value, allow_guests:checkbox.checked})
        });
        await open(info);
      } catch (error) { showError(error); }
      finally { start.disabled = false; }
    });
    select.addEventListener('change', () => { start.disabled = !select.value; });
    start.disabled = !select.value;
    exit();
  } catch (error) {
    intro.textContent = 'We could not open this classroom.';
    showError(error); retry();
    if (role) {
      link('Sign in again', role === 'lecturer' ? '/?role=lecturer' : NucleoLiveInvite.loginUrl(location));
      exit();
    } else link('Sign in', NucleoLiveInvite.loginUrl(location));
  }
}
