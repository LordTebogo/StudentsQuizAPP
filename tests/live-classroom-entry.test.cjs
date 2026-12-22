const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');
const invite = require('../static/live-invite.js');
const source = fs.readFileSync('static/live-classroom-entry.js', 'utf8');

function fixture(role, query = '', replies = {}) {
  const dom = new JSDOM('<section id="joinCard"><h1 id="joinTitle"></h1><p id="joinIntro"></p><label for="roomCode"></label><div class="room-row"><input id="roomCode"></div><div class="entry-body"><div class="join-actions"></div><details id="prejoinPanel"></details><div id="joinMessage"></div></div></section>',
    {url:'https://arounus.com/live' + query, runScripts:'outside-only'});
  const w = dom.window, calls = [], joined = [], errors = [];
  w.$ = id => w.document.getElementById(id);
  w.role = role; w.studentToken = 'student'; w.lecturerToken = 'tutor';
  w.NucleoLiveInvite = invite;
  w.message = text => errors.push(text);
  w.prepareMeetingAudio = () => {};
  w.join = async camera => { joined.push({camera, room:w.$('roomCode').value}); };
  w.fetch = async (url, options) => {
    calls.push({url, options});
    const reply = replies[url];
    if (reply instanceof Error) throw reply;
    return {ok:reply !== undefined, json:async () => reply || {detail:'Access denied'}};
  };
  w.eval(source);
  return {w, calls, joined, errors, run:() => w.initLiveClassroomEntry(), close:() => w.close()};
}
const classroom = {room:'ABCDEF123456', module_code:'BIO101', module_name:'Biology', tutor_id:7, tutor_name:'Tutor A', active:true};

test('learner joins from module and tutor without entering a code', async () => {
  const f = fixture('student', '?module=BIO101&tutor=7', {'/student/live-classrooms/BIO101/7':{selected:classroom, alternatives:[]}});
  await f.run();
  assert.deepEqual(f.joined, [{camera:false, room:classroom.room}]);
  assert.equal(f.calls[0].options.headers['X-Student-Token'], 'student');
  assert.equal(f.w.document.querySelector('label[for=roomCode]').hidden, true);
  assert.equal(f.w.liveModuleInvite.module, 'BIO101');
  f.close();
});
test('inactive tutor offers only returned alternatives and exit', async () => {
  const f = fixture('student', '?module=BIO101&tutor=7', {'/student/live-classrooms/BIO101/7':{selected:null, alternatives:[{...classroom,tutor_name:'Tutor B',tutor_id:8}]}});
  await f.run();
  assert.equal(f.joined.length, 0);
  assert.match(f.w.$('joinIntro').textContent, /no live session/);
  assert.match(f.w.document.querySelector('.entry-session').textContent, /Tutor B/);
  assert.ok([...f.w.document.querySelectorAll('a')].some(a => a.href.endsWith('/students')));
  f.close();
});
test('module-only entry joins the sole active session', async () => {
  const f = fixture('student', '?module=BIO101', {'/student/live-classrooms/BIO101':{selected:classroom, alternatives:[]}});
  await f.run(); assert.equal(f.joined[0].room, classroom.room); f.close();
});
test('tutor sees module code and starts with guest preference', async () => {
  const f = fixture('lecturer', '?module=BIO101', {'/lecturer/me':{module_codes:['CHE101','BIO101']}, '/lecturer/live-classrooms':classroom});
  await f.run();
  assert.equal(f.w.document.querySelector('select').value, 'BIO101');
  assert.match(f.w.document.querySelector('.entry-field').textContent, /Session code: BIO101/);
  f.w.document.querySelector('.entry-guest input').checked = true;
  f.w.document.querySelector('.entry-actions button').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(JSON.parse(f.calls[1].options.body).allow_guests, true);
  assert.equal(f.joined[0].room, classroom.room);
  f.close();
});
test('failed account check offers sign in and a retry', async () => {
  const f = fixture('student', '?module=BIO101', {});
  await f.run();
  assert.match(f.errors[0], /Access denied/);
  assert.match(f.w.$('joinIntro').textContent, /could not/);
  assert.ok([...f.w.document.querySelectorAll('a')].some(a => a.textContent === 'Sign in again'));
  f.close();
});


test('legacy shared invite derives its room from the link without a global invited variable', async () => {
  const f = fixture('student', '?room=abcdef123456', {'/live/classrooms/ABCDEF123456/invite':classroom});
  await f.run();
  assert.equal(f.calls[0].url, '/live/classrooms/ABCDEF123456/invite');
  assert.deepEqual(f.joined, [{camera:false, room:classroom.room}]);
  assert.deepEqual(f.errors, []);
  f.close();
});
test('module invitation opens without a global invited variable', async () => {
  const f = fixture('student', '?module=BIO101&tutor=7&invite=1', {'/live/classrooms/by-module/BIO101/7':classroom});
  await f.run();
  assert.equal(f.calls[0].url, '/live/classrooms/by-module/BIO101/7');
  assert.deepEqual(f.joined, [{camera:false, room:classroom.room}]);
  assert.deepEqual(f.errors, []);
  f.close();
});
test('general tutor entry loads assigned modules without a global invited variable', async () => {
  const f = fixture('lecturer', '', {'/lecturer/me':{module_codes:['BIO101']}});
  await f.run();
  assert.equal(f.w.document.querySelector('select').value, 'BIO101');
  assert.match(f.w.document.querySelector('.entry-field').textContent, /Session code: BIO101/);
  assert.deepEqual(f.errors, []);
  f.close();
});


test('actual classroom page initializes tutor entry', async () => {
  const html = fs.readFileSync('static/live_lesson.html', 'utf8');
  const dom = new JSDOM(html, {url:'https://arounus.com/live?module=BIO101', runScripts:'outside-only', pretendToBeVisual:true});
  const w = dom.window, context = dom.getInternalVMContext(), calls = [];
  try {
    w.ResizeObserver = class { observe() {} disconnect() {} };
    w.sessionStorage.setItem('activeRole', 'lecturer');
    w.sessionStorage.setItem('lecturerToken', 'test-token');
    w.fetch = async url => {
      calls.push(url);
      return {ok:true, json:async () => ({id:7, module_codes:['BIO101','CHE101']})};
    };
    const inline = [...w.document.scripts].find(script => !script.src && script.textContent.includes('const $=id=>document.getElementById(id)'));
    assert.ok(inline, 'meeting initialization script is present');
    vm.runInContext(fs.readFileSync('static/live-invite.js', 'utf8'), context);
    vm.runInContext(inline.textContent, context);
    vm.runInContext(source, context);
    await vm.runInContext('initLiveClassroomEntry()', context);
    assert.deepEqual(calls, ['/lecturer/me']);
    assert.equal(w.document.getElementById('joinTitle').textContent, 'Start a live classroom');
    assert.equal(w.document.querySelector('.entry-field select').value, 'BIO101');
    assert.equal(w.document.getElementById('joinMessage').textContent, '');
    assert.equal(w.document.querySelector('.entry-actions button').disabled, false);
  } finally { w.close(); }
});
