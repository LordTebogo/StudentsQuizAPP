const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(file, 'utf8');
test('Learning renders usable credentials in HTML and uses only Learning roles', () => {
  const html=read('static/academics.html'), js=read('static/learning-auth.js');
  const form=html.match(/<form class="entry-form"[\s\S]*?<\/form>/)[0];
  assert.match(form,/method="post"/);
  assert.match(form,/name="identifier"/);
  assert.match(form,/name="password" type="password"/);
  assert.match(html,/src="\/static\/learning-auth\.js\?v=1"/);
  assert.doesNotMatch(html,/id="roleTab-advertiser"/);
  assert.match(js,/\/students\/login/);
  assert.match(js,/\/lecturers\/login/);
  assert.match(js,/\/students\/register/);
  assert.match(js,/\/lecturers\/register/);
  assert.doesNotMatch(js,/\/marketing\/(login|landlords\/register)/);
});
test('Market retains shared credentials and separate customer or provider signup', () => {
  const html=read('static/index.html'),js=read('static/market-auth.js');
  assert.match(html,/href="\/market\?account=login"/);
  assert.match(html,/href="\/market\?account=register"/);
  assert.match(js,/\/marketing\/login/);
  assert.match(js,/\/marketing\/landlords\/register/);
  assert.match(js,/value="customer"/);
  assert.match(js,/data-auth-mode="register"/);
});
test('offline classification distinguishes the public domains and new versioned auth assets', () => {
  const source=read('static/service-worker.js');
  const context={URL,self:{location:{origin:'https://arounus.com'},addEventListener(){}}};
  vm.runInNewContext(source,context);
  assert.equal(context.isMarketNavigation(new URL('https://arounus.com/')),false);
  assert.equal(context.isMarketNavigation(new URL('https://arounus.com/?mode=register')),false);
  assert.equal(context.isMarketNavigation(new URL('https://market.arounus.com/')),true);
  assert.equal(context.isMarketNavigation(new URL('https://market.arounus.com/?account=register')),true);
  for(const asset of ['learning-auth.js?v=1','market-auth.js?v=6','compact-entry.css?v=3','market-sell.css?v=8']) {
    assert.ok(source.includes('/static/'+asset));
    assert.ok(fs.existsSync('static/'+asset.split('?')[0]));
  }
});
test('learning offline fallback cannot fall back to a stale Market root', async()=>{
  const source=read('static/service-worker.js');
  const request={url:'https://arounus.com/?mode=register',method:'GET',mode:'navigate'};
  const learning={url:'https://arounus.com/learning'},staleMarket={url:'https://arounus.com/'};
  const events={};
  const context={URL,Response,self:{location:{origin:'https://arounus.com'},addEventListener(name,fn){events[name]=fn;}},
    fetch:async()=>{throw Error('offline')},caches:{match:async key=>key==='/learning'?learning:staleMarket}};
  vm.runInNewContext(source,context);
  let result; events.fetch({request,respondWith(p){result=p;}});
  assert.equal(await result,learning);
});
