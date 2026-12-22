const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
test('module classroom links preserve the selected tutor', () => {
  const context = {window:{}, location:{}, URLSearchParams};
  vm.runInNewContext(fs.readFileSync('static/module-live.js','utf8'), context);
  context.window.openModuleLive('BIO101', 7);
  assert.equal(context.location.href, '/live?module=BIO101&tutor=7');
  context.window.openModuleLive('CHE101');
  assert.equal(context.location.href, '/live?module=CHE101');
});
