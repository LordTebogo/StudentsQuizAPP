const test = require('node:test');
const assert = require('node:assert/strict');
const {summariseProgress, selectQuizOpportunities} = require('../static/student-dashboard.js');

test('progress counts distinct available assessments in assigned modules', () => {
  const modules = [
    {module_code: 'BIO', quiz_count: 2, lesson_count: 3, search_items: [
      {id: 1, type: 'quiz'}, {id: 2, type: 'test'}, {id: 9, type: 'lesson'}
    ]},
    {module_code: 'CHEM', quiz_count: 1, lesson_count: 2, search_items: [{id: 3, type: 'exam'}]}
  ];
  const results = [
    {module_code: 'BIO', quiz_id: 1}, {module_code: 'BIO', quiz_id: '1'},
    {module_code: 'CHEM', quiz_id: 3}, {module_code: 'BIO', quiz_id: 9},
    {module_code: 'BIO', quiz_id: 99}, {module_code: 'OTHER', quiz_id: 4}
  ];
  assert.deepEqual(summariseProgress(modules, results), {
    modules: 2, lessons: 5, submitted: 2, total: 3, percent: 67
  });
});

test('loading and empty states do not report invented progress', () => {
  assert.equal(summariseProgress(null, []), null);
  assert.equal(summariseProgress([], null), null);
  assert.deepEqual(summariseProgress([], []), {modules: 0, lessons: 0, submitted: 0, total: 0, percent: 0});
});

test('saved quizzes take priority, then newest uploads, without duplicates', () => {
  const rows = [
    {id: 1, module_code: 'BIO', status: 'new', created_at: '2026-12-20T10:00:00Z'},
    {id: 2, module_code: 'BIO', status: 'resume', draft_updated_at: '2026-12-01T10:00:00Z'},
    {id: 3, module_code: 'BIO', status: 'new', created_at: '2026-12-19T10:00:00Z'},
    {id: 1, module_code: 'BIO', status: 'new', created_at: '2026-12-20T10:00:00Z'},
    {id: 4, module_code: 'BIO', status: 'completed'}
  ];
  assert.deepEqual(selectQuizOpportunities(rows, 3).map(row => row.id), [2, 1, 3]);
  assert.deepEqual(rows.map(row => row.id), [1, 2, 3, 1, 4]);
  assert.deepEqual(selectQuizOpportunities(null, 3), []);
});
