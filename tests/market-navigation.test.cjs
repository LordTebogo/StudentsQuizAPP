const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const redirect = fs.readFileSync('static/campus-redirect.js', 'utf8');
function destination(path) {
  const url = new URL(path, 'https://arounus.com');
  let result = null;
  vm.runInNewContext(redirect, {
    URLSearchParams,
    location: {pathname: url.pathname, search: url.search, hash: url.hash, replace: value => { result = value; }}
  });
  return result;
}
test('market links never redirect to the learning workspace', () => {
  for (const path of ['/market', '/market?role=lecturer', '/market?mode=login#register', '/?saved=1&role=student', '/?listing=room-1&role=learner']) {
    assert.equal(destination(path), null, path);
  }
});
test('legacy learning sign-in links still work', () => {
  assert.equal(destination('/?role=lecturer'), '/learning?role=lecturer');
  assert.equal(destination('/?role=learner'), '/learning?role=learner');
  assert.equal(destination('/?mode=login'), '/learning?mode=login');
  assert.equal(destination('/?role=advertiser'), null);
});
test('offline market fallback rejects cached learning pages', () => {
  const worker = fs.readFileSync('static/service-worker.js', 'utf8');
  const context = {URL, self: {location: {origin: 'https://arounus.com'}, addEventListener() {}}};
  vm.runInNewContext(worker, context);
  assert.equal(context.isCachedMarketPage({url:'https://arounus.com/learning', redirected:false}), false);
  assert.equal(context.isCachedMarketPage({url:'https://arounus.com/?role=lecturer', redirected:false}), false);
  assert.equal(context.isCachedMarketPage({url:'https://arounus.com/market', redirected:false}), true);
  assert.equal(context.isCachedMarketPage({url:'https://arounus.com/market', redirected:true}), false);
});
test('workspace market links use the explicit market route', () => {
  assert.match(fs.readFileSync('static/student-library.js', 'utf8'), /market\.href = '\/market'/);
  assert.match(fs.readFileSync('static/tutor-library.js', 'utf8'), /market\.href='\/market'/);
  assert.match(fs.readFileSync('static/academics.html', 'utf8'), /href="https:\/\/market\.arounus\.com\/" class="btn secondary market-back-link"/);
});
