const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('static/arounus-interface.js', 'utf8');

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.attrs = {}; }
  append(...children) { this.children.push(...children); }
  addEventListener(name, fn) { this.events[name] = fn; }
  setAttribute(name, value) { this.attrs[name] = value; }
  contains(element) { return this === element || this.children.some(child => child.contains?.(element)); }
  closest() { return null; }
  focus() { this.focused = true; }
  before(element) { this.previous = element; }
}

function setup(pathname, listing = false) {
  const header = new Element('header');
  const main = new Element('main');
  const events = {};
  const document = {
    body: { classList: { contains: name => name === 'arounus-interface' } },
    createElement: tag => new Element(tag),
    createTextNode: text => ({ text }),
    querySelector: selector => selector === 'main' ? main : listing ? main : null,
    querySelectorAll: () => [header],
    addEventListener: (name, fn) => { events[name] = fn; }
  };
  vm.runInNewContext(source, { document, location: { pathname } });
  return { header, main, events };
}

test('secondary navigation exposes routes and supports Escape and outside clicks', () => {
  const { header, events } = setup('/trust');
  const menu = header.children[0];
  const [summary, nav] = menu.children;
  assert.equal(summary.tag, 'summary');
  assert.equal(nav.children.length, 5);
  menu.open = true;
  menu.events.keydown({ key: 'Escape' });
  assert.equal(menu.open, false);
  assert.equal(summary.focused, true);
  menu.open = true;
  events.click({ target: new Element('outside') });
  assert.equal(menu.open, false);
});

test('premium and listing pages get a utility header', () => {
  assert.equal(setup('/premium').main.previous.className, 'au-utility-header');
  assert.equal(setup('/market/room/1', true).main.previous.className, 'au-utility-header');
});

test('live and admin pages keep their existing navigation', () => {
  assert.equal(setup('/live').header.children.length, 0);
  assert.equal(setup('/admin').header.children.length, 0);
});
