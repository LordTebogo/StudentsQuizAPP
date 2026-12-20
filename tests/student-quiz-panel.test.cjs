const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

test('dashboard hides empty quizzes and opens saved or new quizzes directly', async () => {
  const dom = new JSDOM('<!doctype html><body><div id="appWrap"><header class="top"><div class="brand-group"></div></header><section id="learnerSearchCard"></section><section id="moduleCard"></section><section><button id="checkBtn"></button></section><div id="studentSummary"></div></div></body>', {
    url: 'https://example.test/students', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  let rows = [];
  const opened = [];
  w.currentStudent = {student_number: 'LEARN001', full_name: 'Learner Example'};
  w.sessionStorage.setItem('studentToken', 'test');
  w.matchMedia = () => ({matches: false});
  w.fetch = async url => url === '/student/quiz-opportunities'
    ? {ok: true, json: async () => rows}
    : {ok: false, status: 404, json: async () => ({})};
  w.openStudentDashboardQuiz = async quiz => { opened.push(quiz.id); };
  try {
    w.eval(fs.readFileSync(path.join(__dirname, '../static/student-dashboard.js'), 'utf8'));
    await new Promise(resolve => setTimeout(resolve, 30));
    const panel = w.document.querySelector('.sd-opportunities');
    assert.ok(panel);
    assert.equal(panel.hidden, true);
    rows = [
      {id: 1, module_code: 'BIO', title: 'New quiz', status: 'new', created_at: '2026-12-20T00:00:00Z'},
      {id: 2, module_code: 'BIO', title: 'Saved quiz', status: 'resume', draft_updated_at: '2026-12-01T00:00:00Z'}
    ];
    w.dispatchEvent(new w.Event('focus'));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(panel.hidden, false);
    const buttons = [...panel.querySelectorAll('.sd-quiz-row')];
    assert.match(buttons[0].textContent, /Saved quiz.*Resume/);
    buttons[0].click(); buttons[1].click();
    assert.deepEqual(opened, [2, 1]);
    rows = [];
    w.dispatchEvent(new w.Event('focus'));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(panel.hidden, true);
  } finally { w.close(); }
});
