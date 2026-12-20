const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const script = name => fs.readFileSync(path.join(__dirname, '../static', name), 'utf8');

test('inactive tutor offers other sessions and an exit', async () => {
  const dom = new JSDOM('<body></body>', {url:'https://arounus.com/students', runScripts:'outside-only'});
  const w = dom.window;
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.dispatchEvent(new w.Event('close')); };
  w.api = async route => {
    assert.equal(route, '/student/live-classrooms/BIO101/1');
    return {selected:null, alternatives:[
      {module_name:'Biology', tutor_name:'Tutor B', room:'ROOMB'},
      {module_name:'Chemistry', tutor_name:'Tutor C', room:'ROOMC'}
    ]};
  };
  w.eval(script('module-live.js'));
  await w.openModuleLive('BIO101', 1);
  const dialog = w.document.querySelector('dialog');
  assert.match(dialog.textContent, /No live session right now/);
  assert.match(dialog.textContent, /Biology · Tutor B/);
  assert.match(dialog.textContent, /Chemistry · Tutor C/);
  assert.equal([...dialog.querySelectorAll('button')].filter(b => b.textContent === 'Join this session').length, 2);
  [...dialog.querySelectorAll('button')].find(b => b.textContent === 'Exit').click();
  assert.equal(w.document.querySelector('dialog'), null);
  w.close();
});

test('tutor entry selects the module and asks about guest access', async () => {
  const dom = new JSDOM('<section id="joinCard"><h1 id="joinTitle"></h1><p id="joinIntro"></p><label for="roomCode"></label><div class="room-row"><input id="roomCode"></div><div class="join-actions"></div><details id="prejoinPanel"></details><div id="joinMessage"></div></section>',
    {url:'https://arounus.com/live?module=CHE101', runScripts:'outside-only'});
  const w = dom.window;
  w.$ = id => w.document.getElementById(id);
  w.role = 'lecturer'; w.invited = ''; w.lecturerToken = 'token';
  w.fetch = async () => ({ok:true, json:async () => ({module_codes:['BIO101','CHE101']})});
  w.eval(script('live-classroom-entry.js'));
  await w.initLiveClassroomEntry();
  assert.equal(w.document.querySelector('select').value, 'CHE101');
  assert.ok(w.document.querySelector('input[type=checkbox]'));
  assert.equal(w.document.querySelector('#joinTitle').textContent, 'Start a live classroom');
  assert.equal(w.document.querySelector('.entry-actions').hidden, false);
  assert.equal(w.document.querySelector('#joinCard > .join-actions').hidden, true);
  assert.match(w.document.querySelector('.entry-actions').textContent, /Start classroom/);
  assert.equal(w.document.querySelector('.entry-actions button').disabled, false);
  w.close();
});
