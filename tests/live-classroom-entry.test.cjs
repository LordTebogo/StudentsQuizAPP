const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(role, invited = '') {
  class Element {
    constructor() { this.children = []; this.hidden = false; this.options = []; }
    append(...nodes) {
      this.children.push(...nodes);
      if (this.tag === 'select') this.options.push(...nodes);
    }
    insertBefore(node) { this.children.push(node); }
    setAttribute() {}
  }
  const elements = Object.fromEntries(
    ['joinCard','joinTitle','joinIntro','joinMessage','roomCode','prejoinPanel'].map(id => [id, new Element()])
  );
  const legacy = new Element(), label = new Element(), row = new Element();
  elements.joinCard.querySelector = selector => ({
    '.join-actions': legacy, 'label[for="roomCode"]': label, '.room-row': row
  })[selector];
  const document = {
    createElement(tag) { const node = new Element(); node.tag = tag; return node; }
  };
  const context = {
    document, $: id => elements[id], role, invited, lecturerToken: 'token',
    location: {search: '?module=CHE101'}, URLSearchParams,
    fetch: async () => ({ok: true, json: async () => ({id: 7, module_codes: ['BIO101','CHE101'], tutor_id: 7})}),
    join: async () => { context.joined = true; }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('static/live-classroom-entry.js', 'utf8'), context);
  return {context, elements, legacy, controls: () => elements.joinCard.children[0]};
}

test('tutor can see and start a classroom for the selected module', async () => {
  const {context, elements, legacy, controls} = fixture('lecturer');
  await context.initLiveClassroomEntry();
  assert.equal(elements.joinTitle.textContent, 'Start a live classroom');
  assert.equal(legacy.hidden, true);
  assert.equal(controls().hidden, false);
  const select = controls().children.find(node => node.tag === 'select');
  select.value = 'CHE101';
  const start = controls().children.find(node => node.textContent === 'Start classroom');
  assert.ok(start);
  assert.equal(start.disabled, false);
});

test('the owner can reopen an invited classroom even when it is inactive', async () => {
  const {context} = fixture('lecturer', 'ROOM1234');
  await context.initLiveClassroomEntry();
  assert.equal(context.joined, true);
});
