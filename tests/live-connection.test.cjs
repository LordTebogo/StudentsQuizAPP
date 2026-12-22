const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const invite = require('../static/live-invite.js');

const page = fs.readFileSync(path.join(__dirname, '../static/live_lesson.html'), 'utf8');
const connectionScript = page.slice(page.indexOf('const $=id=>'), page.indexOf('function bindRoom()'));

test('tutor can connect and retry when legacy invite controls are absent', async () => {
  const calls = [], rendered = [], timers = new Set();
  const roomCode = 'ABCDEF123456';
  const access = {url: 'wss://example.invalid', token: 'fixture-token'};
  const classList = {add() {}, remove() {}};
  const joinMessage = {innerHTML: '', replaceChildren() { this.innerHTML = ''; }};
  const joinButton = () => ({classList, setAttribute() {}, removeAttribute() {}});
  const elements = {
    roomCode: {value: roomCode},
    joinCamera: joinButton(),
    joinListen: joinButton(),
    joinMessage,
    enableClassAudio: {},
    leaveCall: {before() {}},
  };

  class Room {
    localParticipant = {setMicrophoneEnabled: async () => {}};

    async connect(url, token) {
      calls.push({url, token});
      if (calls.length === 1) throw new Error('Fixture connection failed');
    }

    async disconnect() { calls.push('disconnect'); }
  }

  const context = vm.createContext({
    NucleoLiveInvite: invite,
    location: {search: ''},
    sessionStorage: {getItem: key => key === 'lecturerToken' ? 'test-tutor' : null},
    localStorage: {getItem: () => null},
    window: {LivekitClient: {Room}},
    document: {
      getElementById: id => elements[id] || null,
      createElement: () => ({setAttribute() {}, after() {}}),
    },
    setTimeout: () => {
      const timer = Symbol();
      timers.add(timer);
      return timer;
    },
    clearTimeout: timer => timers.delete(timer),
    AbortController,
    FormData,
    URLSearchParams,
    async fetch(url, options) {
      assert.equal(url, '/live/token');
      assert.equal(options.headers['X-Lecturer-Token'], 'test-tutor');
      assert.equal(options.body.get('room_code'), roomCode);
      return {ok: true, json: async () => access};
    },
    bindRoom() {},
    toggleSessionRecording() {},
    showClassroom(result) { rendered.push(result); },
    renderAllParticipants() {},
    syncLocalMicControl() {},
    async loadMediaDevices() {},
  });
  vm.runInContext(connectionScript, context);

  await context.join(false);
  assert.match(joinMessage.innerHTML, /Fixture connection failed/);
  assert.equal(elements.joinListen.disabled, false);
  assert.equal(timers.size, 0);

  await context.join(false);
  assert.deepEqual(calls, [access, 'disconnect', access]);
  assert.deepEqual(rendered, [access]);
  assert.equal(joinMessage.innerHTML, '');
  assert.equal(timers.size, 0);
});
