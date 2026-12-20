(function () {
  const root = document.getElementById('quizBuilderCard');
  if (!root || !LECTURER_TOKEN) return;

  const state = {
    questions: [],
    modules: [],
    draftId: null,
    dirty: false,
    previewUrls: [],
  };

  const byId = id => document.getElementById(id);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `q-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const html = value => String(value ?? '').replace(/[&<>]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[character]));
  const attr = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const mathSymbols = [
    ['√','\\sqrt{#0}','Square root'], ['ⁿ√','\\sqrt[#0]{#?}','Nth root'], ['a⁄b','\\frac{#0}{#?}','Fraction'],
    ['x²','#0^{2}','Square'], ['xⁿ','#0^{#?}','Power'], ['xₙ','#0_{#?}','Subscript'], ['|x|','\\left|#0\\right|','Absolute value'],
    ['()','\\left(#0\\right)','Brackets'], ['∫','\\int_{#0}^{#?}\\,','Definite integral'], ['∮','\\oint_{#0}^{#?}\\,','Contour integral'],
    ['d/dx','\\frac{d}{dx}\\left(#0\\right)','Derivative'], ['∂/∂x','\\frac{\\partial}{\\partial x}\\left(#0\\right)','Partial derivative'],
    ['lim','\\lim_{#0\\to#?}','Limit'], ['Σ','\\sum_{#0}^{#?}','Summation'], ['Π','\\prod_{#0}^{#?}','Product'],
    ['∞','\\infty','Infinity'], ['sin','\\sin\\left(#0\\right)','Sine'], ['cos','\\cos\\left(#0\\right)','Cosine'],
    ['tan','\\tan\\left(#0\\right)','Tangent'], ['log','\\log_{#0}\\left(#?\\right)','Logarithm'], ['ln','\\ln\\left(#0\\right)','Natural logarithm'],
    ['π','\\pi','Pi'], ['θ','\\theta','Theta'], ['α','\\alpha','Alpha'], ['β','\\beta','Beta'], ['γ','\\gamma','Gamma'],
    ['±','\\pm','Plus or minus'], ['≠','\\ne','Not equal'], ['≤','\\le','Less than or equal'], ['≥','\\ge','Greater than or equal'],
    ['≈','\\approx','Approximately'], ['→','\\to','Approaches'], ['∈','\\in','Element of'], ['ℝ','\\mathbb{R}','Real numbers'],
    ['ℕ','\\mathbb{N}','Natural numbers'], ['∇','\\nabla','Nabla'], ['Δ','\\Delta','Delta'], ['Text','\\text{#0}\\,','Insert upright text']
  ];
  const looksLikeLatex = value => /\\[A-Za-z]+|[_^]\s*\{/.test(String(value || ''));

  function mathToolsMarkup(question) {
    return `<math-field class="builder-question-math ${question.mathMode ? '' : 'hidden'}" data-field="question" aria-label="Mathematical question" virtual-keyboard-mode="manual" smart-fence placeholder="Write the mathematical question">${html(question.question)}</math-field><div class="builder-math-tools"><button class="math-tool-toggle" type="button" data-math-mode aria-pressed="${question.mathMode}">${question.mathMode ? 'Aa Use text editor' : 'ƒx Use math editor'}</button><span class="math-tool-help">Roots, fractions, powers, sums and integrals contain editable slots. Use arrow keys to move between them.</span><div class="builder-math-toolbar ${question.mathMode ? '' : 'hidden'}" role="toolbar" aria-label="Mathematical structures">${mathSymbols.map(([label,latex,title])=>`<button type="button" data-math-insert="${attr(latex)}" title="${attr(title)}" aria-label="${attr(title)}">${html(label)}</button>`).join('')}</div></div>`;
  }

  function installMathTools() {
    const container = byId('quizQuestionsBuilder');
    if (!container) return;
    container.querySelectorAll('.question-editor').forEach(editor => {
      if (editor.querySelector('.builder-math-tools')) return;
      const questionInput = editor.querySelector('textarea[data-field="question"]');
      const question = state.questions.find(item => item.key === editor.dataset.key);
      if (!question || !questionInput) return;
      questionInput.insertAdjacentHTML('afterend', mathToolsMarkup(question));
      questionInput.classList.toggle('hidden', question.mathMode);
      const mathField = editor.querySelector('.builder-question-math');
      customElements.whenDefined('math-field').then(() => {
        if (mathField.isConnected && !mathField.value) mathField.value = question.question;
      });
    });
  }

  function blankQuestion(type = 'mcq') {
    return {
      key: uid(), type, question: '', mathMode: false, marks: 1,
      options: type === 'mcq' ? ['', ''] : [],
      correctIndex: -1, correct_answer: '', image_url: '', file: null,
      explanation: '', similar_question: '',
      similar_options: type === 'mcq' ? ['', ''] : [],
      similarCorrectIndex: -1, similar_correct_answer: '',
    };
  }

  function normalizeQuestion(question = {}) {
    const type = ['mcq', 'short', 'long'].includes(question.type) ? question.type : 'mcq';
    const options = type === 'mcq' ? [...(question.options || [])].map(String) : [];
    while (type === 'mcq' && options.length < 2) options.push('');
    const correctAnswer = String(question.correct_answer ?? question.answer ?? '');
    const similarOptions = type === 'mcq' ? [...(question.similar_options || [])].map(String) : [];
    while (type === 'mcq' && similarOptions.length < 2) similarOptions.push('');
    const similarAnswer = String(question.similar_correct_answer || '');
    return {
      key: uid(),
      type,
      question: String(question.question || ''),
      mathMode: Boolean(question.mathMode || question.math_mode || looksLikeLatex(question.question)),
      marks: Number(question.marks) > 0 ? Number(question.marks) : 1,
      options,
      correctIndex: type === 'mcq' && correctAnswer ? options.findIndex(option => option === correctAnswer) : -1,
      correct_answer: type === 'short' ? correctAnswer : '',
      image_url: String(question.image_url || question.image || ''),
      file: null,
      explanation: String(question.explanation || ''),
      similar_question: String(question.similar_question || ''),
      similar_options: similarOptions,
      similarCorrectIndex: type === 'mcq' && similarAnswer ? similarOptions.findIndex(option => option === similarAnswer) : -1,
      similar_correct_answer: type === 'short' ? similarAnswer : '',
    };
  }

  function currentCorrectAnswer(question) {
    return question.type === 'mcq'
      ? String(question.options[question.correctIndex] || '').trim()
      : question.type === 'short' ? String(question.correct_answer || '').trim() : '';
  }

  function questionPayload(question) {
    return {
      type: question.type,
      question: String(question.question || '').trim(),
      options: question.type === 'mcq' ? question.options.map(option => String(option).trim()).filter(Boolean) : [],
      correct_answer: currentCorrectAnswer(question),
      marks: Number(question.marks) || 0,
      image_url: String(question.image_url || '').trim(),
      explanation: String(question.explanation || '').trim(),
      similar_question: String(question.similar_question || '').trim(),
      similar_options: question.type === 'mcq' ? question.similar_options.map(option => String(option).trim()).filter(Boolean) : [],
      similar_correct_answer: question.type === 'mcq'
        ? String(question.similar_options[question.similarCorrectIndex] || '').trim()
        : String(question.similar_correct_answer || '').trim(),
    };
  }

  function showBuilderMessage(text, kind = 'ok') {
    const box = byId('builderMsg');
    box.replaceChildren();
    const message = document.createElement('div');
    message.className = `msg ${kind}`;
    message.textContent = text;
    box.appendChild(message);
  }

  function setDirty(dirty = true) {
    state.dirty = dirty;
    if (dirty) byId('quizDraftStatus').textContent = 'Unsaved changes';
  }

  function updateSummary() {
    const count = state.questions.length;
    const total = state.questions.reduce((sum, question) => sum + (Number(question.marks) || 0), 0);
    byId('builderQuestionCount').textContent = `${count} question${count === 1 ? '' : 's'}`;
    byId('builderTotalMarks').textContent = `${Number(total.toFixed(2))} total mark${total === 1 ? '' : 's'}`;
    installMathTools();
  }

  function typeFields(question) {
    if (question.type === 'mcq') {
      return `<div class="question-type-fields"><label>Answer options <span class="muted">— select the correct one</span></label><div class="question-options">${question.options.map((option, index) => `<div class="question-option"><input type="radio" name="correct-${attr(question.key)}" data-correct-index="${index}" aria-label="Mark option ${index + 1} as correct" ${question.correctIndex === index ? 'checked' : ''}><input type="text" data-option-index="${index}" value="${attr(option)}" placeholder="Option ${String.fromCharCode(65 + index)}"><button class="option-remove" type="button" data-action="remove-option" data-index="${index}" aria-label="Remove option ${index + 1}">Remove</button></div>`).join('')}</div><button class="btn secondary" type="button" data-action="add-option">+ Add option</button></div>`;
    }
    if (question.type === 'short') {
      return `<div class="question-type-fields"><label for="short-${attr(question.key)}">Correct short answer</label><input id="short-${attr(question.key)}" type="text" data-field="correct_answer" value="${attr(question.correct_answer)}" placeholder="${byId('builderIsFun').checked ? 'Up to three words' : 'One or two words'}"><small class="muted">The marking key can contain a maximum of ${byId('builderIsFun').checked ? 'three' : 'two'} words.</small></div>`;
    }
    return '<div class="question-type-fields"><p class="muted">Students write a longer response. This question will wait for manual tutor marking.</p></div>';
  }

  function funFields(question) {
    if (!byId('builderIsFun').checked) return '';
    const similarAnswer = question.type === 'mcq'
      ? `<label>Similar answer options — select the correct one</label><div class="question-options">${question.similar_options.map((option, index) => `<div class="question-option"><input type="radio" name="similar-correct-${attr(question.key)}" data-similar-correct-index="${index}" aria-label="Mark similar option ${index + 1} as correct" ${question.similarCorrectIndex === index ? 'checked' : ''}><input type="text" data-similar-option-index="${index}" value="${attr(option)}" placeholder="Similar option ${String.fromCharCode(65 + index)}"><button class="option-remove" type="button" data-action="remove-similar-option" data-index="${index}">Remove</button></div>`).join('')}</div><button class="btn secondary" type="button" data-action="add-similar-option">+ Add similar option</button>`
      : `<label>Correct answer for the similar question</label><input type="text" data-field="similar_correct_answer" value="${attr(question.similar_correct_answer)}" placeholder="Up to three words">`;
    return `<section class="fun-question-fields"><h4>Fun Quiz feedback</h4><label>Explanation shown after viewing the answer</label><textarea data-field="explanation" placeholder="Explain why the answer is correct in a friendly, helpful way">${html(question.explanation)}</textarea><label>Try another similar question</label><textarea data-field="similar_question" placeholder="Write a different question that tests the same idea">${html(question.similar_question)}</textarea>${similarAnswer}</section>`;
  }

  function imageFields(question) {
    const selected = question.file ? question.file.name : question.image_url;
    const preview = question.image_url ? `<img src="${attr(question.image_url)}" alt="Question image preview">` : '';
    return `<div class="question-image-row"><div><label for="q-image-${attr(question.key)}">Question image (optional)</label><input id="q-image-${attr(question.key)}" type="file" accept="image/*" data-image-file><input type="text" data-image-guidance placeholder="Image guidance (optional, e.g. free-body diagram)"><button class="btn secondary" type="button" data-action="generate-image">Generate AI image</button></div>${selected ? '<button class="btn secondary" type="button" data-action="clear-image">Remove image</button>' : ''}</div>${selected ? `<div class="question-image-preview">${preview}<small>${html(question.file ? `Selected: ${question.file.name}` : question.image_url)}</small></div>` : ''}`;
  }

  function renderQuestions() {
    const container = byId('quizQuestionsBuilder');
    if (!state.questions.length) {
      container.innerHTML = '<div class="question-empty">No questions yet. Select “Add question” to begin.</div>';
      updateSummary();
      return;
    }
    container.innerHTML = state.questions.map((question, index) => `<article class="question-editor" data-key="${attr(question.key)}"><div class="question-editor-head"><div class="question-number"><span>${index + 1}</span>Question ${index + 1}</div><div class="question-actions"><button type="button" data-action="move-up" ${index === 0 ? 'disabled' : ''}>↑ Up</button><button type="button" data-action="move-down" ${index === state.questions.length - 1 ? 'disabled' : ''}>↓ Down</button><button type="button" data-action="duplicate">Duplicate</button><button type="button" data-action="delete">Delete</button></div></div><div class="question-editor-grid"><div><label for="q-type-${attr(question.key)}">Question type</label><select id="q-type-${attr(question.key)}" data-field="type"><option value="mcq" ${question.type === 'mcq' ? 'selected' : ''}>Multiple choice</option><option value="short" ${question.type === 'short' ? 'selected' : ''}>Short answer</option><option value="long" ${question.type === 'long' ? 'selected' : ''} ${byId('builderIsFun').checked ? 'disabled' : ''}>Long answer</option></select></div><div><label for="q-marks-${attr(question.key)}">Marks</label><input id="q-marks-${attr(question.key)}" type="number" min="0.5" step="0.5" data-field="marks" value="${attr(question.marks)}"></div></div><label>Question</label><textarea data-field="question" placeholder="Write the question students will see">${html(question.question)}</textarea>${typeFields(question)}${funFields(question)}${imageFields(question)}</article>`).join('');
    updateSummary();
  }

  function questionFor(target) {
    const card = target.closest('[data-key]');
    return card ? state.questions.find(question => question.key === card.dataset.key) : null;
  }

  function replaceQuestions(questions) {
    state.questions = (questions || []).map(normalizeQuestion);
    if (!state.questions.length) state.questions = [blankQuestion()];
    renderQuestions();
  }

  function populateModuleSelect(select, selectedValue = '') {
    select.innerHTML = state.modules.length
      ? '<option value="">Choose a module</option>' + state.modules.map(code => `<option value="${attr(code)}">${html(moduleLabel(code))}</option>`).join('')
      : '<option value="">No modules assigned</option>';
    select.disabled = !state.modules.length;
    if (selectedValue && state.modules.includes(selectedValue)) select.value = selectedValue;
  }

  function syncAiQuestionTypes() {
    const select = byId('aiQuestionTypes');
    const longOption = select?.querySelector('option[value="long"]');
    const isFun = byId('builderIsFun').checked;
    if (longOption) longOption.disabled = isFun;
    if (isFun && select.value === 'long') select.value = 'mixed';
  }

  function profileWithTimeout(refresh = false) {
    const request = typeof getLecturerProfile === 'function'
      ? getLecturerProfile(refresh)
      : api('/lecturer/me', {}, true);
    return Promise.race([
      request,
      new Promise((_, reject) => setTimeout(() => reject(new Error('The module request timed out. Check your connection and retry.')), 12000)),
    ]);
  }

  async function loadProfile(refresh = false) {
    const builderSelect = byId('builderModuleCode');
    const legacySelect = byId('moduleCode');
    const retryButton = byId('retryBuilderModulesBtn');
    if (!refresh && window.LECTURER_PROFILE) {
      state.modules = [...new Set(window.LECTURER_PROFILE.module_codes || [])].map(String).sort();
      const selected = builderSelect.value;
      populateModuleSelect(builderSelect, selected || state.modules[0] || '');
      populateModuleSelect(legacySelect, selected || state.modules[0] || '');
      retryButton.classList.add('hidden');
      return;
    }
    builderSelect.disabled = true;
    legacySelect.disabled = true;
    builderSelect.innerHTML = '<option value="">Loading assigned modules…</option>';
    legacySelect.innerHTML = '<option value="">Loading assigned modules…</option>';
    retryButton.classList.add('hidden');
    try {
      const profile = await profileWithTimeout(refresh);
      state.modules = [...new Set(profile.module_codes || [])].map(String).sort();
      const selected = builderSelect.value;
      populateModuleSelect(builderSelect, selected || state.modules[0] || '');
      populateModuleSelect(legacySelect, selected || state.modules[0] || '');
    } catch (error) {
      state.modules = [];
      builderSelect.innerHTML = '<option value="">Could not load assigned modules</option>';
      legacySelect.innerHTML = '<option value="">Could not load assigned modules</option>';
      retryButton.classList.remove('hidden');
      throw error;
    }
  }

  async function loadDraftList(selectId = state.draftId) {
    const allDrafts = await api('/lecturer/quiz-drafts', {}, true);
    const drafts = window.TUTOR_WORKSPACE_MODULE
      ? allDrafts.filter(draft => draft.module_code === window.TUTOR_WORKSPACE_MODULE) : allDrafts;
    const select = byId('quizDraftSelect');
    select.innerHTML = drafts.length
      ? '<option value="">Choose a saved draft</option>' + drafts.map(draft => `<option value="${draft.id}">${html(moduleLabel(draft.module_code) || 'No module')} — ${html(moduleDisplayTitle(draft.title, draft.module_code))} (${draft.question_count})</option>`).join('')
      : '<option value="">No saved drafts</option>';
    if (selectId && drafts.some(draft => draft.id === Number(selectId))) select.value = String(selectId);
    byId('loadQuizDraftBtn').disabled = !drafts.length;
    byId('deleteQuizDraftBtn').disabled = !drafts.length;
  }
  window.refreshTutorQuizDrafts = () => loadDraftList();

  function draftPayload() {
    return {
      title: byId('builderQuizTitle').value.trim() || 'Untitled quiz',
      module_code: byId('builderModuleCode').value,
      topic: byId('builderTopic').value.trim(),
      assessment_type: byId('builderAssessmentType').value,
      is_fun: byId('builderIsFun').checked,
      fun_level: byId('builderFunLevel').value,
      questions: state.questions.map(questionPayload),
    };
  }

  async function uploadPendingDraftImages() {
    for (let index = 0; index < state.questions.length; index += 1) {
      const question = state.questions[index];
      if (!question.file) continue;
      byId('quizDraftStatus').textContent = `Uploading image ${index + 1}…`;
      const form = new FormData();
      form.append('image', question.file);
      const result = await api('/lecturer/quiz-builder/image', {method: 'POST', body: form}, true);
      question.image_url = result.image_url;
      question.file = null;
    }
  }

  async function saveDraft() {
    const button = byId('saveQuizDraftBtn');
    button.disabled = true;
    try {
      await uploadPendingDraftImages();
      const path = state.draftId ? `/lecturer/quiz-drafts/${state.draftId}` : '/lecturer/quiz-drafts';
      const result = await api(path, {method: state.draftId ? 'PUT' : 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(draftPayload())}, true);
      state.draftId = result.id;
      setDirty(false);
      renderQuestions();
      await loadDraftList(result.id);
      byId('quizDraftStatus').textContent = `Saved ${formatSAST(result.updated_at)}`;
      showBuilderMessage('Quiz draft saved to your tutor account.');
    } catch (error) {
      showBuilderMessage(`Could not save draft: ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  }

  async function loadDraft() {
    const id = byId('quizDraftSelect').value;
    if (!id) { showBuilderMessage('Choose a saved draft first.', 'error'); return; }
    if (state.dirty && !confirm('Replace your unsaved builder changes with this draft?')) return;
    try {
      const draft = await api(`/lecturer/quiz-drafts/${id}`, {}, true);
      state.draftId = draft.id;
      byId('builderQuizTitle').value = draft.title;
      byId('builderTopic').value = draft.topic || '';
      byId('builderAssessmentType').value = draft.assessment_type || 'quiz';
      populateModuleSelect(byId('builderModuleCode'), draft.module_code);
      byId('builderIsFun').checked = Boolean(draft.is_fun);
      syncAiQuestionTypes();
      byId('builderFunLevel').value = draft.fun_level || 'starter';
      byId('funQuizLevelField').classList.toggle('hidden', !draft.is_fun);
      replaceQuestions(draft.questions);
      setDirty(false);
      byId('quizDraftStatus').textContent = `Loaded ${formatSAST(draft.updated_at)}`;
      showBuilderMessage(`Loaded draft “${draft.title}”.`);
    } catch (error) { showBuilderMessage(`Could not load draft: ${error.message}`, 'error'); }
  }

  async function deleteDraft() {
    const id = byId('quizDraftSelect').value || state.draftId;
    if (!id) { showBuilderMessage('Choose a saved draft first.', 'error'); return; }
    if (!confirm('Delete this unpublished quiz draft?')) return;
    try {
      await api(`/lecturer/quiz-drafts/${id}`, {method:'DELETE'}, true);
      if (Number(id) === Number(state.draftId)) newQuiz(false);
      await loadDraftList();
      showBuilderMessage('Quiz draft deleted.');
    } catch (error) { showBuilderMessage(`Could not delete draft: ${error.message}`, 'error'); }
  }

  function newQuiz(ask = true) {
    if (ask && state.dirty && !confirm('Discard your unsaved builder changes and start a new quiz?')) return false;
    state.draftId = null;
    state.dirty = false;
    byId('builderQuizTitle').value = '';
    byId('builderTopic').value = '';
    byId('builderAssessmentType').value = 'quiz';
    byId('builderIsFun').checked = false;
    syncAiQuestionTypes();
    byId('builderFunLevel').value = 'starter';
    byId('funQuizLevelField').classList.add('hidden');
    populateModuleSelect(byId('builderModuleCode'), state.modules[0] || '');
    byId('quizDraftSelect').value = '';
    byId('quizDraftStatus').textContent = 'New unsaved quiz';
    replaceQuestions([blankQuestion()]);
    byId('builderMsg').replaceChildren();
    return true;
  }

  window.startQuizInModule = moduleCode => {
    if (!state.modules.includes(moduleCode) || !newQuiz(true)) return false;
    byId('builderModuleCode').value = moduleCode;
    byId('moduleCode').value = moduleCode;
    return true;
  };

  async function duplicateQuiz() {
    const quizId = byId('quizSelect').value;
    if (!quizId) { showBuilderMessage('Choose an existing quiz to duplicate.', 'error'); return; }
    if (state.dirty && !confirm('Replace your unsaved builder changes with a copy of this quiz?')) return;
    const button = byId('duplicateQuizBtn');
    button.disabled = true;
    try {
      const quiz = await api(`/lecturer/quizzes/${quizId}`, {}, true);
      state.draftId = null;
      byId('builderQuizTitle').value = `${moduleDisplayTitle(quiz.title, quiz.module_code)} — copy`;
      byId('builderTopic').value = quiz.topic || '';
      byId('builderAssessmentType').value = quiz.assessment_type || 'quiz';
      populateModuleSelect(byId('builderModuleCode'), quiz.module_code);
      byId('builderIsFun').checked = Boolean(quiz.is_fun);
      syncAiQuestionTypes();
      byId('builderFunLevel').value = quiz.fun_level || 'starter';
      byId('funQuizLevelField').classList.toggle('hidden', !quiz.is_fun);
      replaceQuestions(quiz.questions);
      setDirty(true);
      showBuilderMessage('Quiz copied into the builder. Review it, then save as a draft or publish.');
      window.dispatchEvent(new CustomEvent('tutor-quiz-copied'));
    } catch (error) { showBuilderMessage(`Could not duplicate quiz: ${error.message}`, 'error'); }
    finally { button.disabled = false; }
  }

  async function importSpreadsheet() {
    const input = byId('quizSpreadsheetFile');
    if (!input.files.length) { showBuilderMessage('Choose an Excel or CSV file first.', 'error'); return; }
    if (state.dirty && !confirm('Replace the current questions with the imported spreadsheet questions?')) return;
    const button = byId('importSpreadsheetBtn');
    button.disabled = true;
    try {
      const form = new FormData(); form.append('file', input.files[0]);
      const result = await api('/lecturer/quiz/import-spreadsheet', {method:'POST', body:form}, true);
      replaceQuestions(result.questions);
      setDirty(true);
      input.value = '';
      showBuilderMessage(`Imported ${result.num_questions} question${result.num_questions === 1 ? '' : 's'}. Review them before publishing.`);
    } catch (error) { showBuilderMessage(`Import failed: ${error.message}`, 'error'); }
    finally { button.disabled = false; }
  }

  async function generateQuiz() {
    const topic = byId('aiQuizTopic').value.trim();
    const moduleCode = byId('builderModuleCode').value;
    const count = Number(byId('aiQuestionCount').value);
    if (!moduleCode) { showBuilderMessage('Choose an assigned module before generating questions.', 'error'); return; }
    if (topic.length < 3) { showBuilderMessage('Describe the quiz topic or learning outcomes.', 'error'); return; }
    if (!Number.isInteger(count) || count < 1 || count > 30) { showBuilderMessage('Choose between 1 and 30 questions.', 'error'); return; }
    if (state.dirty && state.questions.some(question => question.question.trim()) && !confirm('Replace the current unsaved questions with a generated quiz?')) return;
    const button = byId('generateQuizBtn');
    const status = byId('aiQuizStatus');
    button.disabled = true;
    button.textContent = 'Generating…';
    status.textContent = 'Creating and checking questions. This may take a few minutes…';
    try {
      const result = await api('/lecturer/quiz/generate', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({
          topic,
          module_code: moduleCode,
          title: byId('builderQuizTitle').value.trim(),
          question_count: count,
          difficulty: byId('aiDifficulty').value,
          question_types: byId('aiQuestionTypes').value,
          is_fun: byId('builderIsFun').checked,
          source_text: byId('aiSourceText').value.trim(),
        }),
      }, true);
      if (!byId('builderQuizTitle').value.trim()) byId('builderQuizTitle').value = result.title;
      replaceQuestions(result.questions);
      state.draftId = null;
      setDirty(true);
      status.textContent = `${result.num_questions} editable questions generated. Review every answer before publishing.`;
      showBuilderMessage(`Generated ${result.num_questions} questions for “${result.title}”. Review and edit them before publishing.`);
      byId('quizQuestionsBuilder').scrollIntoView({behavior:'smooth', block:'start'});
    } catch (error) {
      status.textContent = 'Generation did not complete.';
      showBuilderMessage(`Could not generate quiz: ${error.message}`, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Generate questions';
    }
  }

  function validateQuiz() {
    const errors = [];
    const isFun = byId('builderIsFun').checked;
    if (!byId('builderQuizTitle').value.trim()) errors.push('Enter a quiz title');
    if (!byId('builderTopic').value.trim()) errors.push('Enter a topic');
    if (!byId('builderModuleCode').value) errors.push('Choose an assigned module');
    if (!state.questions.length) errors.push('Add at least one question');
    state.questions.forEach((question, index) => {
      const label = `Question ${index + 1}`;
      const payload = questionPayload(question);
      if (!payload.question) errors.push(`${label}: enter the question text`);
      if (!(payload.marks > 0)) errors.push(`${label}: marks must be greater than zero`);
      if (question.type === 'mcq') {
        if (payload.options.length < 2) errors.push(`${label}: add at least two answer options`);
        if (!payload.correct_answer || !payload.options.includes(payload.correct_answer)) errors.push(`${label}: select the correct option`);
      }
      if (question.type === 'short') {
        if (!payload.correct_answer) errors.push(`${label}: enter the correct short answer`);
        else if (payload.correct_answer.split(/\s+/).filter(Boolean).length > (isFun ? 3 : 2)) errors.push(`${label}: the short-answer key can contain at most ${isFun ? 'three' : 'two'} words`);
      }
      if (isFun) {
        if (question.type === 'long') errors.push(`${label}: fun quizzes cannot use long answers`);
        if (!payload.explanation) errors.push(`${label}: add the answer explanation`);
        if (!payload.similar_question) errors.push(`${label}: add a similar question`);
        if (!payload.similar_correct_answer) errors.push(`${label}: select or enter the similar question's correct answer`);
        if (question.type === 'mcq' && payload.similar_options.length < 2) errors.push(`${label}: add at least two similar-question options`);
        if (question.type === 'short' && payload.similar_correct_answer.split(/\s+/).filter(Boolean).length > 3) errors.push(`${label}: the similar short-answer key can contain at most three words`);
      }
    });
    return errors;
  }

  function clearPreviewUrls() {
    state.previewUrls.forEach(url => URL.revokeObjectURL(url));
    state.previewUrls = [];
  }

  function renderedQuestionMath(value) {
    const text = String(value || '');
    return looksLikeLatex(text)
      ? `<math-field class="quiz-authored-math" read-only aria-label="Mathematical expression">${html(text)}</math-field>`
      : html(text);
  }

  function previewQuiz() {
    const errors = validateQuiz();
    if (errors.length) { showBuilderMessage(errors.slice(0, 6).join(' • '), 'error'); return; }
    clearPreviewUrls();
    byId('quizPreviewTitle').textContent = byId('builderQuizTitle').value.trim();
    byId('quizPreviewMeta').textContent = `${byId('builderModuleCode').value} · ${state.questions.length} questions · ${byId('builderTotalMarks').textContent}${byId('builderIsFun').checked ? ` · Fun Quiz: ${byId('builderFunLevel').value}` : ''}`;
    byId('quizPreviewQuestions').innerHTML = state.questions.map((question, index) => {
      let imageSource = question.image_url;
      if (question.file) { imageSource = URL.createObjectURL(question.file); state.previewUrls.push(imageSource); }
      const answers = question.type === 'mcq' ? question.options.filter(option => option.trim()).map(option => `<label class="quiz-preview-option"><input type="radio" disabled> ${renderedQuestionMath(option)}</label>`).join('') : question.type === 'short' ? '<input type="text" disabled placeholder="Student short answer">' : '<textarea disabled placeholder="Student long answer"></textarea>';
      const funPreview = byId('builderIsFun').checked ? `<div class="fun-question-fields"><strong>After an incorrect answer</strong><p>${html(question.explanation)}</p><strong>Similar question</strong><p>${renderedQuestionMath(question.similar_question)}</p></div>` : '';
      return `<article class="quiz-preview-question"><header><strong>Question ${index + 1}</strong><span class="qmarks">${question.marks} mark${Number(question.marks) === 1 ? '' : 's'}</span></header><p>${renderedQuestionMath(question.question)}</p>${imageSource ? `<img src="${attr(imageSource)}" alt="Question image">` : ''}${answers}${funPreview}</article>`;
    }).join('');
    const dialog = byId('quizPreviewDialog');
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  }

  async function publishQuiz() {
    const errors = validateQuiz();
    if (errors.length) { showBuilderMessage(errors.slice(0, 8).join(' • '), 'error'); return; }
    const button = byId('publishQuizBtn');
    button.disabled = true;
    try {
      const legacyQuestions = state.questions.map((question, index) => {
        const payload = questionPayload(question);
        const result = {type: payload.type, question: payload.question, marks: payload.marks};
        if (payload.type === 'mcq') result.options = payload.options;
        if (payload.type === 'mcq' || payload.type === 'short') result.answer = payload.correct_answer;
        if (byId('builderIsFun').checked) {
          result.explanation = payload.explanation;
          result.similar_question = payload.similar_question;
          result.similar_options = payload.similar_options;
          result.similar_correct_answer = payload.similar_correct_answer;
        }
        if (question.file) {
          const extension = question.file.name.includes('.') ? question.file.name.slice(question.file.name.lastIndexOf('.')) : '';
          result.image = `builder-question-${index + 1}${extension}`;
        } else if (payload.image_url) result.image = payload.image_url;
        return result;
      });
      const form = new FormData();
      const documentBody = {title: byId('builderQuizTitle').value.trim(), is_fun: byId('builderIsFun').checked, fun_level: byId('builderFunLevel').value, questions: legacyQuestions};
      form.append('file', new Blob([JSON.stringify(documentBody)], {type:'application/json'}), 'quiz.json');
      form.append('module_code', byId('builderModuleCode').value);
      form.append('topic', byId('builderTopic').value.trim());
      form.append('assessment_type', byId('builderAssessmentType').value);
      state.questions.forEach((question, index) => {
        if (!question.file) return;
        const extension = question.file.name.includes('.') ? question.file.name.slice(question.file.name.lastIndexOf('.')) : '';
        form.append('images', question.file, `builder-question-${index + 1}${extension}`);
      });
      const result = await api('/quiz/upload', {method:'POST', body:form}, true);
      if (state.draftId) await api(`/lecturer/quiz-drafts/${state.draftId}`, {method:'DELETE'}, true).catch(() => null);
      state.draftId = null;
      setDirty(false);
      await Promise.all([loadDraftList(), loadQuizzes()]);
      byId('quizSelect').value = String(result.quiz_id);
      byId('loadStudentsBtn').disabled = false;
      const link = `${location.origin}/students`;
      byId('shareLink').textContent = link;
      byId('shareBox').classList.remove('hidden');
      showBuilderMessage(`Published “${moduleDisplayTitle(result.title, result.module_code)}” with ${result.num_questions} questions. Students in ${moduleLabel(result.module_code)} can now open it.`);
      window.dispatchEvent(new CustomEvent('tutor-quiz-published', {detail:result}));
    } catch (error) { showBuilderMessage(`Could not publish quiz: ${error.message}`, 'error'); }
    finally { button.disabled = false; }
  }

  root.addEventListener('input', event => {
    const question = questionFor(event.target);
    if (!question) return;
    const field = event.target.dataset.field;
    if (field && field !== 'type') question[field] = field === 'marks' ? Number(event.target.value) : event.target.value;
    if (event.target.dataset.optionIndex !== undefined) question.options[Number(event.target.dataset.optionIndex)] = event.target.value;
    if (event.target.dataset.similarOptionIndex !== undefined) question.similar_options[Number(event.target.dataset.similarOptionIndex)] = event.target.value;
    setDirty(true); updateSummary();
  });

  root.addEventListener('focusin', event => {
    if (!event.target.matches('textarea[data-field="question"], math-field[data-field="question"], input[data-option-index], input[data-field="correct_answer"]')) return;
    const editor = event.target.closest('.question-editor');
    editor?.querySelectorAll('.math-entry-active').forEach(field => field.classList.remove('math-entry-active'));
    event.target.classList.add('math-entry-active');
  });

  root.addEventListener('change', event => {
    const question = questionFor(event.target);
    if (question && event.target.dataset.field === 'type') {
      question.type = event.target.value;
      if (question.type === 'mcq' && question.options.length < 2) question.options = ['', ''];
      if (question.type === 'mcq' && question.similar_options.length < 2) question.similar_options = ['', ''];
      if (question.type !== 'mcq') question.correctIndex = -1;
      if (question.type !== 'mcq') question.similarCorrectIndex = -1;
      renderQuestions(); setDirty(true); return;
    }
    if (question && event.target.dataset.correctIndex !== undefined) { question.correctIndex = Number(event.target.dataset.correctIndex); setDirty(true); }
    if (question && event.target.dataset.similarCorrectIndex !== undefined) { question.similarCorrectIndex = Number(event.target.dataset.similarCorrectIndex); setDirty(true); }
    if (question && event.target.matches('[data-image-file]') && event.target.files.length) { question.file = event.target.files[0]; question.image_url = ''; renderQuestions(); setDirty(true); }
  });

  root.addEventListener('click', async event => {
    const mathModeButton = event.target.closest('[data-math-mode]');
    if (mathModeButton) {
      const editor = mathModeButton.closest('.question-editor');
      const question = questionFor(mathModeButton);
      const textarea = editor.querySelector('textarea[data-field="question"]');
      const mathField = editor.querySelector('math-field[data-field="question"]');
      const toolbar = editor.querySelector('.builder-math-toolbar');
      await customElements.whenDefined('math-field');
      question.mathMode = !question.mathMode;
      if (question.mathMode) {
        mathField.value = textarea.value;
        textarea.classList.add('hidden');
        mathField.classList.remove('hidden');
        toolbar.classList.remove('hidden');
        mathModeButton.textContent = 'Aa Use text editor';
        mathModeButton.setAttribute('aria-pressed', 'true');
        mathField.focus();
      } else {
        textarea.value = mathField.value;
        question.question = mathField.value;
        mathField.classList.add('hidden');
        textarea.classList.remove('hidden');
        toolbar.classList.add('hidden');
        mathModeButton.textContent = 'ƒx Use math editor';
        mathModeButton.setAttribute('aria-pressed', 'false');
        textarea.focus();
      }
      setDirty(true);
      return;
    }
    const mathButton = event.target.closest('[data-math-insert]');
    if (mathButton) {
      const editor = mathButton.closest('.question-editor');
      const mathField = editor.querySelector('math-field[data-field="question"]');
      await customElements.whenDefined('math-field');
      mathField.focus();
      mathField.executeCommand(['insert', mathButton.dataset.mathInsert, {insertionMode:'replaceSelection'}]);
      mathField.dispatchEvent(new Event('input', {bubbles:true}));
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const question = questionFor(button); if (!question) return;
    const index = state.questions.indexOf(question);
    const action = button.dataset.action;
    if (action === 'generate-image') {
      const editor = button.closest('.question-editor');
      const description = editor.querySelector('[data-image-guidance]').value.trim();
      if (!question.question.trim()) { showBuilderMessage('Write the question before generating its image.', 'error'); return; }
      button.disabled = true; button.textContent = 'Generating image…';
      try {
        const result = await api('/lecturer/quiz-builder/generate-image', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question:question.question, description})}, true);
        question.image_url = result.image_url; question.file = null;
        renderQuestions(); setDirty(true);
        showBuilderMessage('AI image attached. Review it before saving or publishing.');
      } catch (error) { showBuilderMessage(`Could not generate image: ${error.message}`, 'error'); button.disabled = false; button.textContent = 'Generate AI image'; }
      return;
    }
    if (action === 'move-up' && index > 0) [state.questions[index - 1], state.questions[index]] = [state.questions[index], state.questions[index - 1]];
    if (action === 'move-down' && index < state.questions.length - 1) [state.questions[index + 1], state.questions[index]] = [state.questions[index], state.questions[index + 1]];
    if (action === 'duplicate') state.questions.splice(index + 1, 0, {...question, key:uid(), options:[...question.options], similar_options:[...question.similar_options]});
    if (action === 'delete') state.questions.splice(index, 1);
    if (action === 'add-option') question.options.push('');
    if (action === 'add-similar-option') question.similar_options.push('');
    if (action === 'remove-option' && question.options.length > 2) {
      const optionIndex = Number(button.dataset.index); question.options.splice(optionIndex, 1);
      if (question.correctIndex === optionIndex) question.correctIndex = -1;
      else if (question.correctIndex > optionIndex) question.correctIndex -= 1;
    }
    if (action === 'remove-similar-option' && question.similar_options.length > 2) {
      const optionIndex = Number(button.dataset.index); question.similar_options.splice(optionIndex, 1);
      if (question.similarCorrectIndex === optionIndex) question.similarCorrectIndex = -1;
      else if (question.similarCorrectIndex > optionIndex) question.similarCorrectIndex -= 1;
    }
    if (action === 'clear-image') { question.file = null; question.image_url = ''; }
    renderQuestions(); setDirty(true);
  });

  byId('builderQuizTitle').addEventListener('input', () => setDirty(true));
  byId('builderTopic').addEventListener('input', () => setDirty(true));
  byId('builderAssessmentType').addEventListener('change', () => setDirty(true));
  byId('builderModuleCode').addEventListener('change', event => { byId('moduleCode').value = event.target.value; setDirty(true); });
  byId('builderIsFun').addEventListener('change', event => {
    byId('funQuizLevelField').classList.toggle('hidden', !event.target.checked);
    syncAiQuestionTypes();
    if (event.target.checked) state.questions.forEach(question => { if (question.type === 'long') question.type = 'short'; });
    renderQuestions(); setDirty(true);
  });
  byId('builderFunLevel').addEventListener('change', () => setDirty(true));
  byId('newQuizBuilderBtn').addEventListener('click', () => newQuiz(true));
  byId('retryBuilderModulesBtn').addEventListener('click', () => {
    loadProfile(true).catch(error => showBuilderMessage(`Could not load assigned modules: ${error.message}`, 'error'));
  });
  byId('addQuestionBtn').addEventListener('click', () => { state.questions.push(blankQuestion()); renderQuestions(); setDirty(true); });
  byId('saveQuizDraftBtn').addEventListener('click', saveDraft);
  byId('loadQuizDraftBtn').addEventListener('click', loadDraft);
  byId('deleteQuizDraftBtn').addEventListener('click', deleteDraft);
  byId('duplicateQuizBtn').addEventListener('click', duplicateQuiz);
  byId('importSpreadsheetBtn').addEventListener('click', importSpreadsheet);
  byId('generateQuizBtn').addEventListener('click', generateQuiz);
  byId('previewQuizBtn').addEventListener('click', previewQuiz);
  byId('publishQuizBtn').addEventListener('click', publishQuiz);
  byId('closeQuizPreviewBtn').addEventListener('click', () => { byId('quizPreviewDialog').close(); clearPreviewUrls(); });
  byId('quizPreviewDialog').addEventListener('close', clearPreviewUrls);
  window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });

  replaceQuestions([blankQuestion()]);
  Promise.all([loadProfile(), loadDraftList()]).catch(error => showBuilderMessage(`Could not start the quiz builder: ${error.message}`, 'error'));
})();
