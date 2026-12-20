/* Live sessions are discovered from the selected module and tutor. */
window.openModuleLive = async function(code, tutorId) {
  const dialog = document.createElement('dialog');
  dialog.className = 'module-live-dialog';
  const content = document.createElement('div');
  dialog.append(content);
  document.body.append(dialog);
  const add = (tag, text, parent = content) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const action = (text, fn, parent = content) => {
    const button = add('button', text, parent);
    button.type = 'button';
    button.onclick = fn;
  };
  const join = room => { location.href = '/live?room=' + encodeURIComponent(room); };
  const close = () => dialog.close();
  const load = async () => {
    content.replaceChildren();
    add('h2', 'Live classroom');
    add('p', 'Checking for a live session…');
    try {
      const result = await api('/student/live-classrooms/' + encodeURIComponent(code) + '/' + tutorId, {}, true);
      if (!dialog.isConnected) return;
      if (result.selected) { join(result.selected.room); return; }
      content.replaceChildren();
      add('h2', 'No live session right now');
      add('p', 'This tutor is not holding a session at the moment. Please consult your tutor.');
      if (result.alternatives?.length) {
        add('h3', 'Other live sessions');
        result.alternatives.forEach(session => {
          const row = add('section', '');
          add('p', session.module_name + ' · ' + session.tutor_name, row);
          action('Join this session', () => join(session.room), row);
        });
      }
      action('Check again', load);
      action('Exit', close);
    } catch (error) {
      content.replaceChildren();
      add('h2', 'Could not check live sessions');
      add('p', error.message || 'Please try again.');
      action('Try again', load);
      action('Exit', close);
    }
  };
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  dialog.showModal();
  await load();
};
