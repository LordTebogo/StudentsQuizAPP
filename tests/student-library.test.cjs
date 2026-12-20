const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

test('student library starts with modules, keeps PDF last, and links lessons by topic', async () => {
  const dom = new JSDOM(`<!doctype html><main id="appWrap" class="hidden"><header class="top"><nav><a id="lockBtn">Lock</a></nav></header><div class="card"><div class="profile-strip"></div></div><section id="studentProfileCard" class="hidden"></section><h2>Find your quizzes</h2><p class="lede">Old intro</p><section id="moduleCard"><h2>Choose a module</h2><div id="moduleList"></div><div id="moduleMsg"></div></section><section id="quizListCard" class="hidden"><div><h2>Available quizzes</h2><span id="moduleLabel"></span><button id="backBtn"></button></div><div id="quizList"></div><div id="quizListMsg"></div></section><section id="resultCard" class="hidden"><div id="scoreStamp"></div></section><section id="studentBottomMessages"></section></main>`, {url:'https://arounus.com/students', runScripts:'outside-only'});
  const {window} = dom;
  window.escapeHtml = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  window.moduleLabel = code => code === 'PHY' ? 'Physics' : code;
  window.loadModules = async () => {};
  window.loadModule = async () => {};
  window.loadQuiz = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.api = async route => {
    if (route === '/student/quiz-modules') return [{module_code:'PHY',module_name:'Physics',quiz_count:1}];
    if (route.includes('/student/quizzes/by-module/')) return [{id:7,title:'Forces quiz',topic:'Forces',assessment_type:'quiz',is_fun:true}];
    if (route.includes('/student/lessons?')) return [{id:9,title:'Forces lesson',topic:'Forces'}];
    if (route === '/student/messages/unread') return {count:2};
    return [];
  };
  window.eval(fs.readFileSync(path.join(__dirname,'../static/profile-menu.js'),'utf8'));
  window.eval(fs.readFileSync(path.join(__dirname,'../static/student-library.js'),'utf8'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await window.loadModules();
  const modules = [...window.document.querySelectorAll('#moduleList .library-folder')];
  assert.deepEqual(modules.map(button => button.querySelector('strong').textContent), ['Physics','PDF tools']);
  assert.equal(modules[1].getAttribute('href'),'/tools/pdf');
  await modules[0].onclick();
  assert.equal(new URL(window.location.href).searchParams.get('module'),'PHY');
  assert.match(window.document.getElementById('quizList').textContent, /Quizzes.*Tests.*Examinations.*Lessons/);
  [...window.document.querySelectorAll('#quizList button')].find(button => button.textContent.includes('Lessons')).click();
  assert.equal(new URL(window.location.href).searchParams.get('section'),'lessons');
  assert.match(window.document.getElementById('quizList').textContent, /Forces/);
  window.document.querySelector('#quizList button').click();
  assert.equal(new URL(window.location.href).searchParams.get('folder'),'Forces');
  assert.equal(window.document.querySelector('#quizList a').getAttribute('href'), '/students/lessons?lesson=9');
  assert.equal(window.document.getElementById('studentUnreadBadge').textContent, '2');
  assert.equal(window.document.querySelector('a[aria-label="Messages"]').getAttribute('href'),'/students/messages');
  window.document.querySelector('.profile-photo-button').click();
  assert.equal(window.document.querySelector('.profile-photo-menu').classList.contains('hidden'),false);
  window.document.querySelector('[data-profile-edit]').click();
  assert.equal(window.document.getElementById('studentProfileCard').classList.contains('hidden'),false);
  window.close();
});

test('student chooses a tutor before seeing that tutor’s subject content', async () => {
  const dom = new JSDOM(`<!doctype html><main id="appWrap" class="hidden"><header class="top"><nav><a id="lockBtn">Lock</a></nav></header><section id="studentProfileCard"></section><section id="moduleCard"><h2>Modules</h2><div id="moduleList"></div><div id="moduleMsg"></div></section><section id="quizListCard" class="hidden"><h2></h2><span id="moduleLabel"></span><div id="quizList"></div><div id="quizListMsg"></div><button id="backBtn"></button></section><section id="resultCard" class="hidden"></section></main>`, {url:'https://arounus.com/students',runScripts:'outside-only'});
  const w=dom.window;
  w.escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;');
  w.moduleLabel=code=>code;
  w.loadModules=async()=>{}; w.loadModule=async()=>{}; w.loadQuiz=()=>{};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.api=async route=>{
    if(route==='/student/quiz-modules')return [{module_code:'PHY',module_name:'Physics',quiz_count:2}];
    if(route.includes('module-tutors'))return [{id:1,full_name:'Tutor A',lesson_count:1,quiz_count:1},{id:2,full_name:'Tutor B',lesson_count:1,quiz_count:1}];
    if(route.includes('quizzes/by-module'))return [{id:11,title:'A quiz',lecturer_id:1},{id:22,title:'B quiz',lecturer_id:2}];
    if(route.includes('/student/lessons?'))return [{id:31,title:'A lesson',topic:'One',lecturer_id:1},{id:32,title:'B lesson',topic:'Two',lecturer_id:2}];
    if(route==='/student/messages/unread')return {count:0};
    return [];
  };
  w.eval(fs.readFileSync(path.join(__dirname,'../static/profile-menu.js'),'utf8'));
  w.eval(fs.readFileSync(path.join(__dirname,'../static/student-library.js'),'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  await w.loadModules();
  await w.document.querySelector('#moduleList button').onclick();
  assert.match(w.document.querySelector('#quizList').textContent,/Tutor A.*Tutor B/);
  w.document.querySelector('#quizList [data-action="tutor-1"]').click();
  assert.equal(new URL(w.location.href).searchParams.get('tutor'),'1');
  [...w.document.querySelectorAll('#quizList button')].find(button=>button.textContent.includes('Lessons')).click();
  assert.match(w.document.querySelector('#quizList').textContent,/One/);
  assert.doesNotMatch(w.document.querySelector('#quizList').textContent,/Two/);
  const back=new Promise(resolve=>w.addEventListener('popstate',resolve,{once:true}));
  w.history.back();
  await back;
  assert.match(w.document.querySelector('#quizList').textContent,/Quizzes.*Tests.*Examinations.*Lessons/);
  w.close();
});

test('modules load when the account request finishes before search is mounted', async () => {
  const dom = new JSDOM('<!doctype html><main id="appWrap"><header class="top"><nav><a id="lockBtn">Lock</a></nav></header><section id="studentProfileCard"></section><section id="moduleCard"><h2>Choose a module</h2><div id="moduleList"></div><div id="moduleMsg"></div></section><section id="quizListCard" class="hidden"><h2></h2><span id="moduleLabel"></span><div id="quizList"></div><div id="quizListMsg"></div><button id="backBtn"></button></section><section id="resultCard" class="hidden"></section></main>',{url:'https://arounus.com/students',runScripts:'outside-only'});
  const w=dom.window;
  w.escapeHtml=value=>String(value);
  w.moduleLabel=code=>code;
  w.api=async route=>route==='/student/quiz-modules'?[{module_code:'PHY',module_name:'Physics',quiz_count:0}]:[];
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.eval(fs.readFileSync(path.join(__dirname,'../static/profile-menu.js'),'utf8'));
  w.eval(fs.readFileSync(path.join(__dirname,'../static/student-library.js'),'utf8'));
  await w.loadModules();
  assert.match(w.document.querySelector('#moduleList').textContent,/Physics/);
  assert.doesNotMatch(w.document.querySelector('#moduleList').textContent,/Could not load modules/);
  w.close();
});

function learnerLibrary(t, api, url = 'https://arounus.com/students') {
  const page = fs.readFileSync(path.join(__dirname, '../static/student.html'), 'utf8');
  const dom = new JSDOM(page, {url, runScripts: 'outside-only'});
  const w = dom.window;
  t.after(() => w.close());
  w.escapeHtml = String;
  w.api = api;
  w.eval(fs.readFileSync(path.join(__dirname, '../static/module-names.js'), 'utf8'));
  // The shared navigation has already replaced the old Lock link.
  w.document.querySelector('#appWrap header.top nav').replaceChildren();
  w.eval(fs.readFileSync(path.join(__dirname, '../static/student-library.js'), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  assert.ok(w.document.getElementById('libraryTrail'));
  return w;
}

const bio = 'ARU-ML-BTN-Y3';
const catalogue = Array.from({length: 28}, (_, i) => ({
  module_code: i ? 'M' + i : bio, module_name: i ? 'Module ' + i : 'Applications of Biotechnology',
  quiz_count: i ? 0 : 4, lesson_count: 0, search_terms: i ? [] : ['Enzyme technology']
}));
const rows = ['quiz','quiz','quiz','test'].map((assessment_type, i) =>
  ({id: i + 1, title:'Activity ' + i, is_fun: i < 2, assessment_type}));

test('28 modules use one catalogue request and only the open module loads details', async t => {
  const paths = [];
  const w = learnerLibrary(t, async path => {
    if (path === '/student/messages/unread') return {count:0};
    paths.push(path);
    if (path === '/student/quiz-modules') return catalogue;
    return path.includes('/quizzes/') ? rows : [];
  });
  const find = selector => w.document.querySelector(selector);
  await w.loadModules();
  const search = find('#learningSearch');
  search.value = 'enzyme';
  search.dispatchEvent(new w.Event('input'));
  assert.equal(w.document.querySelectorAll('#moduleList button').length, 1);
  assert.deepEqual(paths, ['/student/quiz-modules']);
  await find('#moduleList button').onclick();
  assert.deepEqual(paths.slice(1), [
    '/student/quizzes/by-module/' + bio, '/student/lessons?module_code=' + bio, '/student/module-tutors/' + bio
  ]);
  assert.match(find('#quizList').textContent, /Quizzes3 available.*Tests1 available/);
  find('#quizList [data-action="quizzes"]').click();
  assert.match(find('#quizList').textContent, /2 available.*1 available/);
  assert.equal(paths.length, 4);
});

test('deep link can retry failed assessments without a false zero or losing the test filter', async t => {
  let fail = true;
  const w = learnerLibrary(t, async path => {
    if (path === '/student/quiz-modules') return catalogue;
    if (path.includes('/quizzes/')) {
      if (fail) throw Error('HTTP 500');
      return rows;
    }
    return [];
  }, 'https://arounus.com/students?module=' + bio + '&section=tests');
  await w.loadModules();
  const list = w.document.getElementById('quizList');
  const message = w.document.getElementById('quizListMsg');
  assert.match(message.textContent, /Could not load assessments/);
  assert.doesNotMatch(list.textContent, /0 available|Nothing published/);
  fail = false;
  await message.querySelector('button').onclick();
  assert.equal(message.textContent, '');
  assert.equal(list.querySelectorAll('[data-quiz]').length, 1);
  assert.match(list.textContent, /Activity 3/);
});

test('leaving a loading module cancels requests and ignores stale responses', async t => {
  let finish;
  let signal;
  const w = learnerLibrary(t, async (path, options) => {
    if (path === '/student/quiz-modules') return catalogue;
    if (path.includes('/quizzes/') && path.endsWith(bio)) {
      signal = options.signal;
      return new Promise(resolve => {finish = resolve;});
    }
    return [];
  });
  await w.loadModules();
  const first = w.loadModule(bio);
  w.document.getElementById('backBtn').click();
  assert.ok(signal.aborted);
  await w.loadModule('M1');
  finish(rows);
  await first;
  assert.equal(w.document.getElementById('moduleLabel').textContent, 'M1');
  assert.match(w.document.getElementById('quizList').textContent, /Quizzes0 available/);
});

test('failed catalogue retries and a lesson outage does not hide quizzes', async t => {
  let attempts = 0;
  const w = learnerLibrary(t, async path => {
    if (path === '/student/quiz-modules') {
      if (!attempts++) throw Error('Request failed');
      return catalogue;
    }
    if (path.includes('/lessons?')) throw Error('HTTP 500');
    return path.includes('/quizzes/') ? rows : [];
  });
  await w.loadModules();
  const find = selector => w.document.querySelector(selector);
  assert.match(find('#moduleMsg').textContent, /Could not load/);
  await find('#moduleMsg button').onclick();
  await find('#moduleList button').onclick();
  assert.match(find('#quizList').textContent, /Quizzes3 available.*Tests1 available/);
  assert.match(find('#quizListMsg').textContent, /Could not load lessons/);
  assert.doesNotMatch(find('[data-action="lessons"]').textContent, /0 available/);
  find('[data-action="tests"]').click();
  assert.match(find('#quizList').textContent, /Activity 3/);
});

test('search works inside a module and opens matching assessments', async t => {
  const searchable = [{module_code:bio, module_name:'Applications of Biotechnology', quiz_count:2, lesson_count:1,
    search_terms:['Enzyme technology', 'Fermentation'],
    search_items:[{id:37, title:'Enzyme Technology Challenge', topic:'Enzyme technology', type:'quiz'},
      {id:40, title:'Industrial Biotechnology Test', topic:'Fermentation', type:'test'},
      {id:9, title:'Fermentation basics', topic:'Fermentation', type:'lesson'}]}];
  const w = learnerLibrary(t, async path => {
    if (path === '/student/quiz-modules') return searchable;
    if (path.includes('/quizzes/')) return [{id:37}, {id:40}];
    return [];
  });
  let opened;
  w.loadQuiz = id => { opened = id; };
  await w.loadModules();
  await w.loadModule(bio);
  const input = w.document.getElementById('learningSearch');
  const card = w.document.getElementById('learnerSearchCard');
  w.document.getElementById('appWrap').classList.remove('hidden');
  assert.equal(card.closest('.hidden'), null);
  input.value = 'TECHNOLOGY   enzyme';
  input.dispatchEvent(new w.Event('input'));
  const results = w.document.getElementById('learningSearchResults');
  assert.match(results.textContent, /Enzyme Technology Challenge/);
  assert.doesNotMatch(results.textContent, /Fermentation basics/);
  await results.querySelector('button').onclick();
  assert.equal(opened, 37);
  assert.equal(input.value, '');
  input.value = 'fermentation lesson';
  input.dispatchEvent(new w.Event('input'));
  assert.equal(results.querySelector('a').getAttribute('href'), '/students/lessons?lesson=9');
  input.value = 'no-such-material';
  input.dispatchEvent(new w.Event('input'));
  assert.match(results.textContent, /No matching/);
  input.value = '';
  input.dispatchEvent(new w.Event('input'));
  assert.ok(results.classList.contains('hidden'));
});
