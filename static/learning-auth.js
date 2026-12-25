  (() => {
    const roleTabs = [...document.querySelectorAll('[data-entry-role]')];
    const modeTabs = [...document.querySelectorAll('[data-entry-mode]')];
    const form = document.getElementById('entryForm');
    const roleChoices = document.getElementById('entryRoleChoices');
    const heading = document.getElementById('entryHeading');
    const note = document.getElementById('entryRoleNote');
    const message = document.getElementById('entryMessage');
    const panel = document.getElementById('accountEntry');
    if (!form) return;

    const params = new URLSearchParams(location.search);
    let role = ['lecturer', 'tutor'].includes(params.get('role')) ? 'lecturer' : 'learner';
    let mode = (['register', 'signup'].includes(params.get('mode')) || location.hash === '#register') ? 'register' : 'login';

    let submitting = false;

    const esc = value => { const d = document.createElement('div'); d.textContent = value ?? ''; return d.innerHTML; };

    function setStatus(text, kind = 'ok') {
      message.innerHTML = text ? `<div class="ui-status ${kind}">${esc(text)}</div>` : '';
      if (text) message.focus({ preventScroll: true });
    }

    function clearErrors() {
      form.querySelectorAll('[aria-invalid="true"]').forEach(el => {
        el.removeAttribute('aria-invalid');
        const err = document.getElementById(el.id + '-error');
        if (err) err.textContent = '';
      });
    }

    function setError(el, msg) {
      if (!el) return;
      el.setAttribute('aria-invalid', 'true');
      let err = document.getElementById(el.id + '-error');
      if (!err) {
        err = document.createElement('span');
        err.className = 'field-error';
        err.id = el.id + '-error';
        err.setAttribute('role', 'alert');
        el.insertAdjacentElement('afterend', err);
      }
      err.textContent = msg;
      const described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
      if (!described.includes(err.id)) {
        described.push(err.id);
        el.setAttribute('aria-describedby', described.join(' '));
      }
    }

    function field({ id, name, label, type = 'text', autocomplete = '', required = false, hint = '', extra = '', value = '' }) {
      const hintId = hint ? `${id}-hint` : '';
      return `<div class="field">
        <label for="${id}">${label}${required ? ' <span aria-hidden="true">*</span>' : ''}</label>
        <input id="${id}" name="${name}" type="${type}"${autocomplete ? ` autocomplete="${autocomplete}"` : ''}${required ? ' required aria-required="true"' : ''}${hintId ? ` aria-describedby="${hintId}"` : ''}${extra ? ' ' + extra : ''} value="${esc(value)}">
        ${hint ? `<span class="field-hint" id="${hintId}">${hint}</span>` : ''}
        <span class="field-error" id="${id}-error" role="alert"></span>
      </div>`;
    }

    function passwordField({ id = 'entryPassword', name = 'password', label = 'Password', autocomplete = 'new-password', required = true, hint = '', withStrength = false }) {
      return `<div class="field">
        <label for="${id}">${label}${required ? ' <span aria-hidden="true">*</span>' : ''}</label>
        <span class="pw-wrap">
          <input id="${id}" name="${name}" type="password"${autocomplete ? ` autocomplete="${autocomplete}"` : ''}${required ? ` required aria-required="true"${autocomplete === 'new-password' ? ' minlength="8"' : ''}` : ''}${hint ? ` aria-describedby="${id}-hint"` : ''}>
          <button type="button" class="pw-toggle" data-pw-toggle="${id}" aria-controls="${id}" aria-pressed="false">Show</button>
        </span>
        ${hint ? `<span class="field-hint" id="${id}-hint">${hint}</span>` : ''}
        ${withStrength ? `<span class="pw-strength" data-strength-for="${id}" data-score="0" aria-hidden="true"><span></span><span></span><span></span><span></span></span><span class="pw-strength-label" data-strength-label-for="${id}"></span>` : ''}
        <span class="field-error" id="${id}-error" role="alert"></span>
      </div>`;
    }

    const optionalDetails = (title, bioLabel) => `<details class="entry-details"><summary>${title}</summary>
      <div class="field"><label for="entryPhone">Phone</label><input id="entryPhone" name="phone" type="tel" autocomplete="tel"></div>
      <div class="field"><label for="entryInstitution">Institution</label><input id="entryInstitution" name="institution" autocomplete="organization"></div>
      <div class="field"><label for="entryBio">${bioLabel}</label><textarea id="entryBio" name="bio" rows="3"></textarea></div>
      <div class="field"><label for="entryImage">Profile picture</label><input id="entryImage" name="profile_image" type="file" accept="image/*"></div>
    </details>`;

    function renderEntry() {
      clearErrors();
      setStatus('');
      roleTabs.forEach(tab => {
        const active = tab.dataset.entryRole === role;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active || (!role && tab === roleTabs[0]) ? 0 : -1;
      });
      const registering = mode === 'register';
      const roleLabel = role === 'learner' ? 'student' : 'tutor';
      heading.textContent = registering ? `Create ${roleLabel} account` : 'Sign in to Learning';
      roleChoices.hidden = false;
      roleChoices.querySelector('.entry-choice-label').textContent = registering ? 'Choose your Learning account type' : 'Sign in as';
      document.getElementById('entryForgotPassword').href = '/reset-password?role=' + role + '&from=learning';
      document.getElementById('entryForgotPassword').hidden = registering;
      document.getElementById('modeTab-register').hidden = registering;
      document.getElementById('modeTab-login').hidden = !registering;
      form.hidden = false;
      panel.setAttribute('aria-labelledby', 'entryHeading');
      form.setAttribute('aria-labelledby', 'entryHeading');
      note.hidden = true;
      note.textContent = '';
      if (!registering) {
        form.innerHTML = `${field({id:'entryIdentifier',name:'identifier',label:role === 'learner' ? 'Username or email' : 'Email',type:role === 'learner' ? 'text' : 'email',autocomplete:'username',required:true})}
          ${passwordField({autocomplete:'current-password'})}
          <button class="btn" type="submit">Sign in</button>`;
        wirePasswordToggles();
        return;
      }

      const password = passwordField({ hint: 'At least 8 characters. A mix of words, numbers and symbols is stronger.', withStrength: true });
      const confirm = passwordField({ id: 'entryConfirmPassword', name: 'confirm_password', label: 'Confirm password', hint: 'Type the same password again.' });

      if (role === 'learner') {
        form.innerHTML = `
          ${field({ id: 'entryUsername', name: 'username', label: 'Unique username', autocomplete: 'username', required: true,
                    hint: '3–40 characters. Letters, numbers, dots, underscores or hyphens.',
                    extra: 'pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,39}" title="3–40 characters: letters, numbers, dot, underscore or hyphen"' })}
          ${field({ id: 'entryFullName', name: 'full_name', label: 'Full name', autocomplete: 'name', required: true })}
          ${field({ id: 'entryEmail', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', required: true })}
          ${password}
          ${confirm}
          ${optionalDetails('Optional profile details', 'About you')}
          <button class="btn" type="submit">Create student account</button>`;
      } else if (role === 'lecturer') {
        form.innerHTML = `
          ${field({ id: 'entryFullName', name: 'full_name', label: 'Full name', autocomplete: 'name', required: true })}
          ${field({ id: 'entryEmail', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', required: true })}
          ${password}
          ${confirm}
          <div data-module-picker></div>
          ${optionalDetails('Optional professional details', 'Professional bio')}
          <button class="btn" type="submit">Create tutor account</button>`;
      }
      wirePasswordToggles();
    }

    function wirePasswordToggles() {
      form.querySelectorAll('[data-pw-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const input = document.getElementById(btn.dataset.pwToggle);
          if (!input) return;
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          btn.textContent = show ? 'Hide' : 'Show';
          btn.setAttribute('aria-pressed', String(show));
        });
      });
      form.querySelectorAll('[data-strength-for]').forEach(meter => {
        const input = document.getElementById(meter.dataset.strengthFor);
        const label = form.querySelector(`[data-strength-label-for="${meter.dataset.strengthFor}"]`);
        if (!input) return;
        input.addEventListener('input', () => {
          const score = passwordScore(input.value);
          meter.dataset.score = String(score);
          if (label) label.textContent = input.value ? ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][score] : '';
        });
      });
    }

    function passwordScore(value) {
      if (!value) return 0;
      if (value.length < 8) return 1;
      let score = 1;
      if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
      if (/\d/.test(value)) score++;
      if (/[^A-Za-z0-9]/.test(value) || value.length >= 14) score++;
      return Math.min(score, 4);
    }

    async function request(path, options) {
      const response = await fetch(path, options);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.detail || 'The request could not be completed. Please try again.');
      return data;
    }

    function validate() {
      clearErrors();
      const firstInvalid = [];
      const fail = (el, msg) => { if (el) { setError(el, msg); firstInvalid.push(el); } };

      form.querySelectorAll('[required]').forEach(el => {
        if (!el.value || !String(el.value).trim()) fail(el, 'This field is required.');
      });
      const email = form.querySelector('input[type="email"]');
      if (email && email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) fail(email, 'Enter a valid email address.');

      const username = form.querySelector('#entryUsername');
      if (username && username.value && !/^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(username.value.trim())) {
        fail(username, 'Use 3–40 letters, numbers, dots, underscores or hyphens, starting with a letter or number.');
      }

      const pw = form.querySelector('#entryPassword');
      if (mode === 'register' && pw && pw.value && pw.value.length < 8) fail(pw, 'Use at least 8 characters.');
      const confirm = form.querySelector('#entryConfirmPassword');
      if (pw && confirm && confirm.value && pw.value !== confirm.value) fail(confirm, 'The passwords do not match.');

      if (firstInvalid.length) {
        setStatus(`Please fix ${firstInvalid.length} field${firstInvalid.length > 1 ? 's' : ''} below.`, 'error');
        firstInvalid[0].focus();
        return false;
      }
      return true;
    }

    function storeSession(kind, result) {
      const requested = new URLSearchParams(location.search).get('next');
      const allowed = kind === 'learner' ? ['/students','/students/messages','/live'] : ['/lecturers','/lecturers/messages','/live'];
      let next = '';
      if (requested) {
        try {
          const destination = new URL(requested, location.origin);
          if (destination.origin === location.origin && allowed.includes(destination.pathname)) next = destination.pathname + destination.search;
        } catch (_) {}
      }
      sessionStorage.removeItem('studentToken');
      sessionStorage.removeItem('lecturerToken');
      sessionStorage.removeItem('landlordToken');
      ['marketToken','marketSessionSource','marketProfile'].forEach(key => sessionStorage.removeItem(key));
      if (kind === 'learner') {
        sessionStorage.setItem('studentToken', result.token);
        sessionStorage.setItem('activeRole', 'student');
        const dest = (window.NucleoLiveInvite && NucleoLiveInvite.postLoginUrl) ? NucleoLiveInvite.postLoginUrl(location) : '/students';
        location.href = next || dest;
      } else if (kind === 'lecturer') {
        sessionStorage.setItem('lecturerToken', result.token);
        sessionStorage.setItem('activeRole', 'lecturer');
        location.href = next || '/lecturers';
      }
    }

    function updateEntryUrl() {
      const url = new URL(location.href);
      url.searchParams.set('mode', mode);
      url.searchParams.set('role', role);
      if (url.hash === '#register') url.hash = '';
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }

    function selectRole(tab) {
      if (submitting) return;
      role = tab.dataset.entryRole;
      updateEntryUrl();
      renderEntry();
      const first = form.querySelector('input, select, button');
      if (first) first.focus();
    }
    function selectMode(tab) {
      if (submitting) return;
      mode = tab.dataset.entryMode;
      updateEntryUrl();
      renderEntry();
      const first = form.querySelector('input, select, button');
      if (first) first.focus();
      document.getElementById('guestChoices').scrollIntoView?.({block:'start',behavior:'auto'});
    }

    function wireTabs(tabs, onSelect) {
      tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => onSelect(tab));
        tab.addEventListener('keydown', event => {
          const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (event.key === 'Home') { event.preventDefault(); onSelect(tabs[0]); tabs[0].focus(); }
          else if (event.key === 'End') { event.preventDefault(); const last = tabs[tabs.length - 1]; onSelect(last); last.focus(); }
          else if (step) { event.preventDefault(); const next = tabs[(index + step + tabs.length) % tabs.length]; onSelect(next); next.focus(); }
        });
      });
    }

    wireTabs(roleTabs, selectRole);
    modeTabs.forEach(link => link.addEventListener('click', event => { event.preventDefault(); selectMode(link); }));

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submitting || !validate()) return;
      submitting = true;
      const submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      setStatus(mode === 'login' ? 'Signing you in…' : 'Creating your account…');
      try {
        if (mode === 'login') {
          const values = Object.fromEntries(new FormData(form));
          const student = role === 'learner';
          const credentials = student ? {identifier:values.identifier.trim(), password:values.password} : {email:values.identifier.trim(), password:values.password};
          const result = await request(student ? '/students/login' : '/lecturers/login', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials)});
          if (!result.token) throw new Error('Sign in could not be completed. Please try again.');
          storeSession(role, result);
          return;
        }

        const data = new FormData(form);
        let result;
        if (role === 'learner') result = await request('/students/register', { method: 'POST', body: data });
        else { data.set('module_codes', (window.ArounusModulePicker?.selected(form) || []).join(',')); result = await request('/lecturers/register', { method: 'POST', body: data }); }

        if (result && result.token) {
          setStatus('Account created. Taking you to your workspace…', 'ok');
          storeSession(role, result);
          return;
        }
        // Fallback for older backends that did not return a token.
        mode = 'login';
        updateEntryUrl();
        renderEntry();
        const identifier = form.querySelector('#entryIdentifier');
        if (identifier) identifier.value = data.get('username') || data.get('email');
        setStatus(result.message || 'Account created. Please sign in.', 'ok');
      } catch (error) {
        setStatus(error.message, 'error');
      } finally {
        submitting = false;
        if (submit && document.body.contains(submit)) submit.disabled = false;
      }
    });

    renderEntry();
  })();
