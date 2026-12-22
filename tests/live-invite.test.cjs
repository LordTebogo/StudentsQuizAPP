const test = require('node:test');
const assert = require('node:assert/strict');
const invite = require('../static/live-invite.js');

const origin = 'https://bioscientistapp.com';

test('the active tutor account takes precedence over a saved learner session', () => {
  assert.equal(invite.accountRole('lecturer', 'tutor', 'student', true), 'lecturer');
  assert.equal(invite.accountRole('student', 'tutor', 'student', true), 'student');
  assert.equal(invite.accountRole(null, '', '', true), 'guest');
  assert.equal(invite.accountRole('lecturer', '', 'student', false), 'student');
});

test('a classroom invitation survives sign in', () => {
  const live = new URL(invite.shareUrl(origin, 'bio101-live'));
  assert.equal(live.pathname + live.search, '/live?room=BIO101-LIVE');
  const signIn = new URL(invite.loginUrl(live), origin);
  assert.equal(signIn.pathname, '/learning');
  assert.equal(signIn.searchParams.get('role'), 'learner');
  assert.equal(signIn.searchParams.get('next'), '/live?room=BIO101-LIVE');
  assert.equal(invite.postLoginUrl(signIn), '/live?room=BIO101-LIVE');
});

test('sign in ignores unrelated or external destinations', () => {
  for (const next of ['https://example.com/live?room=BIO101', '//example.com/live?room=BIO101', '/admin', '/live?room=bad code']) {
    const signIn = new URL(`${origin}/?next=${encodeURIComponent(next)}`);
    assert.equal(invite.postLoginUrl(signIn), '/students');
  }
  assert.equal(invite.shareUrl(origin, 'a b'), '');
});

test('module invitations survive sign in without exposing transport room codes', () => {
  const live = new URL(origin + '/live?module=BIO101&tutor=7&invite=1');
  const signIn = new URL(invite.loginUrl(live), origin);
  assert.equal(invite.postLoginUrl(signIn), '/live?module=BIO101&tutor=7&invite=1');
  assert.equal(invite.destination('/live?module=BIO101&tutor=bad', origin), '');
});
