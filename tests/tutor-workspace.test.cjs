const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, requestInterceptor, VirtualConsole} = require('jsdom');
const staticDir = path.join(__dirname, '..', 'static');
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

test('module workspace connects creation, availability and marking to existing tools', async () => {
  const scripts = new Set(['profile-menu.js','module-names.js','experience.js','quiz-builder.js','tutor-workspace.js']);
  const resources = {interceptors:[requestInterceptor(request => {
    const file = path.basename(new URL(request.url).pathname);
    return new Response(scripts.has(file) ? fs.readFileSync(path.join(staticDir, file)) : '',
      {headers:{'Content-Type':'application/javascript'}});
  })]};
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.cause?.stack || error.detail?.stack || error.message));
  const quizzes = [
    {id:1, module_code:'SBTB031', title:'Enzymes', topic:'Technology', is_active:true, attempt_count:2, pending_count:1},
    {id:2, module_code:'MATH', title:'Algebra', topic:'Functions', is_active:false, attempt_count:0, pending_count:0}
  ];
  const requests = [];
  const dom = new JSDOM(fs.readFileSync(path.join(staticDir,'lecturer.html'),'utf8'), {
    url:'https://example.test/lecturers', runScripts:'dangerously', resources,
    pretendToBeVisual:true, virtualConsole:console,
    beforeParse(w) {
      w.sessionStorage.setItem('lecturerToken','test');
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.matchMedia = () => ({matches:false, addEventListener(){}, removeEventListener(){}});
      w.confirm = () => true;
      w.fetch = async (url, options = {}) => {
        requests.push([url, options]);
        let data = [];
        if (url === '/lecturer/me') data = {full_name:'Tutor', module_codes:['SBTB031','MATH']};
        if (url === '/quizzes') data = quizzes;
        if (url === '/lecturer/quizzes/1/availability') {
          quizzes[0].is_active = JSON.parse(options.body).is_active; data = quizzes[0];
        }
        if (url === '/lecturer/quiz/1/submissions') data = [
          {id:7, student_name:'Learner', student_id:'L1', total_score:1, max_score:2, fully_marked:false}
        ];
        return {ok:true, json:async () => data};
      };
    }
  });
  const w = dom.window, d = w.document;
  const click = selector => {const node = d.querySelector(selector); assert.ok(node, selector); node.click();};
  try {
    await new Promise(resolve => w.addEventListener('load', resolve, {once:true}));
    await tick();
    assert.deepEqual(errors, []);
    assert.equal(d.querySelector('[data-panel="home"]').hidden, false);
    const search = d.querySelector('.tw-home-search input');
    search.value = 'SBTB031'; search.dispatchEvent(new w.Event('input'));
    assert.equal(d.querySelectorAll('.tw-module-tile').length, 1);
    click('.tw-module-tile');
    assert.equal(d.querySelector('[data-panel="overview"]').hidden, false);
    click('[data-view="assessments"]');
    assert.match(d.querySelector('.tw-assessment-card').textContent, /Enzymes/);
    [...d.querySelectorAll('.tw-card-actions button')].find(b => b.textContent === 'Deactivate').click();
    await tick();
    assert.equal(quizzes[0].is_active, false);
    assert.match(d.querySelector('.tw-assessment-card').textContent, /Inactive/);
    [...d.querySelectorAll('.tw-card-actions button')].find(b => b.textContent === 'Activate').click();
    await tick();
    assert.equal(quizzes[0].is_active, true);
    click('[data-view="marking"]');
    click('.tw-card-actions button');
    await tick();
    assert.match(d.querySelector('#submissionsBody').textContent, /Learner/);
    click('#submissionsBody button.tw-grade-link');
    await tick();
    assert.equal(d.querySelector('#gradingCard').hidden, false);
    click('[data-view="create"]');
    assert.equal(d.querySelector('[data-panel="create"]').hidden, false);
    const method = d.querySelector('#twMethod');
    method.value = 'ai'; method.dispatchEvent(new w.Event('change'));
    assert.equal(d.querySelector('.ai-quiz-panel').closest('details').open, true);
    method.value = 'json'; method.dispatchEvent(new w.Event('change'));
    assert.equal(d.querySelector('.advanced-quiz-import').open, true);
    assert.equal(d.querySelector('.question-builder-header').hidden, true);
    method.value = 'csv'; method.dispatchEvent(new w.Event('change'));
    assert.equal(d.querySelector('#quizSpreadsheetFile').closest('details').open, true);
    assert.ok(requests.some(([url]) => url === '/lecturer/quizzes/1/availability'));
    assert.deepEqual(errors, []);
  } finally { w.close(); }
});
