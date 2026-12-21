/* Module workspace for tutors */
(() => {
  const $ = id => document.getElementById(id);
  const icons = {
    home:'<path d="m3 10 9-7 9 7v10H6V10"/><path d="M10 20v-7h4v7"/>',
    book:'<path d="M3 5h6c2 0 3 1 3 3v12c-1-2-3-2-5-2H3zM21 5h-6c-2 0-3 1-3 3v12c1-2 3-2 5-2h4z"/>',
    quiz:'<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    create:'<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>',
    mark:'<path d="m4 17 1 4 4-1L21 8l-5-5zM13 6l5 5"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/>',
    video:'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3z"/>',
    message:'<path d="M21 11a9 9 0 0 1-9 9H7l-4 2 1-6a9 9 0 1 1 17-5z"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
    refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .6-1 1.3-1 3M12 18h.01"/>'
  };
  const icon = k => '<svg class="tw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[k]||'')+'</svg>';
  const el = (tag,cls,html='') => {const n=document.createElement(tag);n.className=cls;n.innerHTML=html;return n;};
  const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const label = c => window.moduleLabel?.(c)||c;
  const norm = v => String(v||'').trim().toLocaleLowerCase();
  const count = (n,w) => n+' '+w+(n===1?'':'s');
  const views=[['overview','home','Overview'],['assessments','quiz','Assessments'],['create','create','Create quiz'],['marking','mark','Marking'],['learners','people','Learners'],['lessons','video','Lessons'],['live','video','Live classroom']];
  const state={module:'',view:'home',quiz:'',filter:'all',search:'',moduleSearch:'',lessons:[],learners:[],lessonError:'',learnerError:''};
  let shell,sidebar,main,panels={},moduleQuery,homeQuery,homeGrid,moduleList,moduleNav,context,status,queueHost,assessmentHost,learnerHost,lessonHost;
  const rows=()=>typeof tutorQuizRows==='undefined'?[]:tutorQuizRows;
  const modules=()=>[...new Set([...(window.LECTURER_PROFILE?.module_codes||[]),...rows().map(q=>q.module_code)])].filter(Boolean).sort((a,b)=>label(a).localeCompare(label(b)));
  const moduleRows=()=>rows().filter(q=>q.module_code===state.module);
  const pending=list=>list.reduce((n,q)=>n+Number(q.pending_count||0),0);
  const type=q=>q.is_fun?'Fun quiz':q.assessment_type==='exam'?'Examination':q.assessment_type==='test'?'Test':'Topic quiz';
  function button(html,fn,cls='tw-button') {const b=el('button',cls,html);b.type='button';b.addEventListener('click',fn);return b;}
  function announce(msg,error=false){status.textContent=msg;status.classList.toggle('tw-error',error);status.hidden=!msg;}
  function route(push){
    if(!push)return;
    const url=new URL(location.href);
    for(const k of ['module','view','quiz','section','folder'])url.searchParams.delete(k);
    if(state.module)url.searchParams.set('module',state.module);
    if(state.view!=='home')url.searchParams.set('view',state.view);
    if(state.quiz)url.searchParams.set('quiz',state.quiz);
    url.hash='';if(url.href!==location.href)history.pushState(null,'',url);
  }
  function go(module='',view='overview',quiz='',push=true){
    const next=module?(views.some(v=>v[0]===view)||view==='settings'?view:'overview'):(view==='profile'?'profile':'home');
    if(next==='create'&&module&&push&&$('builderModuleCode').value!==module){
      if(window.startQuizInModule&&!window.startQuizInModule(module))return;
    }
    if(state.module!==module)panels.create?.querySelector('.tw-published')?.setAttribute('hidden','');
    state.module=module;state.view=next;state.quiz=String(quiz||'');
    window.TUTOR_WORKSPACE_MODULE=module;
    if(next==='create')window.refreshTutorQuizDrafts?.().catch(()=>announce('Could not load drafts.',true));
    if(next!=='marking'||!quiz)currentQuizId=null;
    sidebar.classList.remove('tw-expanded');sidebar.querySelector('.tw-mobile-toggle')?.setAttribute('aria-expanded','false');
    state.search='';state.filter='all';
    if($('twAssessmentSearch'))$('twAssessmentSearch').value='';
    if($('twAssessmentFilter'))$('twAssessmentFilter').value='all';
    announce('');route(push);updatePanels();
    if(next==='marking'&&state.quiz)openAttempts(state.quiz);
    if(next==='settings'&&state.quiz)selectSettings(state.quiz);
    shell.querySelector('.tw-content').scrollIntoView({block:'start',behavior:'auto'});
  }
  function restore(){const p=new URLSearchParams(location.search);go(p.get('module')||'',p.get('view')||(p.get('module')?'overview':'home'),p.get('quiz')||'',false);}
  function renderNavigation(){
    moduleList.replaceChildren();
    const matches=modules().filter(c=>norm(c+' '+label(c)).includes(norm(state.moduleSearch)));
    matches.forEach(c=>{const full=label(c),suffix=' ('+c+')',name=full===c?'':full.endsWith(suffix)?full.slice(0,-suffix.length):full;const b=button(icon('book')+'<span><strong>'+esc(c)+'</strong>'+(name?'<small>'+esc(name)+'</small>':'')+'</span>',()=>go(c),'tw-module-link');b.classList.toggle('is-active',state.module===c);if(state.module===c)b.setAttribute('aria-current','page');moduleList.append(b);});
    if(!matches.length)moduleList.append(el('p','tw-muted','No matching modules.'));
    moduleNav.hidden=!state.module;
    moduleNav.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('is-active',b.dataset.view===state.view);if(b.dataset.view===state.view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    sidebar.querySelector('[data-home]').classList.toggle('is-active',state.view==='home');
  }
  function renderHome(){
    homeGrid.replaceChildren();
    const list=modules().filter(c=>norm(c+' '+label(c)).includes(norm(state.moduleSearch)));
    list.forEach(c=>{const qs=rows().filter(q=>q.module_code===c);homeGrid.append(button('<span class="tw-tile-icon">'+icon('book')+'</span><span class="tw-tile-copy"><strong>'+esc(c)+'</strong><small>'+esc(label(c))+'</small></span><span class="tw-tile-bottom">'+count(qs.length,'assessment')+(pending(qs)?' · '+count(pending(qs),'pending script'):'')+'</span>'+icon('arrow'),()=>go(c),'tw-module-tile'));});
    if(!list.length)homeGrid.append(el('p','tw-empty','No matching modules.'));
  }
  function renderOverview(){
    const host=panels.overview,qs=moduleRows();host.replaceChildren(el('div','tw-section-intro','<span class="tw-eyebrow">Module workspace</span><h2>Choose an activity</h2><p>Everything for this module is available here.</p>'));
    const desc={assessments:count(qs.length,'assessment')+' in this module',create:'Build or import a quiz',marking:count(pending(qs),'script')+' waiting for marking',learners:'View enrolled learners',lessons:'Browse and add video lessons'};
    desc.live='Host a session for this module';
    const grid=el('div','tw-activity-grid');
    views.filter(v=>v[0]!=='overview').forEach(([v,i,t])=>grid.append(button('<span class="tw-tile-icon">'+icon(i)+'</span><strong>'+t+'</strong><small>'+desc[v]+'</small>'+icon('arrow'),()=>go(state.module,v),'tw-activity-tile')));
    host.append(grid);
  }
  function card(q,marking=false){
    const c=el('article','tw-assessment-card');
    c.append(el('div','tw-card-top','<span class="tw-pill">'+esc(type(q))+'</span><span class="tw-pill '+(q.is_active===false?'tw-off':'tw-on')+'">'+(q.is_active===false?'Inactive':'Active')+'</span>'));
    c.append(el('h3','',esc(q.title)),el('p','tw-muted',esc(q.topic||'No topic')+' · '+count(Number(q.attempt_count||0),'learner')+' attempted'));
    if(q.pending_count)c.append(el('span','tw-pending',count(Number(q.pending_count),'script')+' to mark'));
    const a=el('div','tw-card-actions');
    a.append(button('View submissions',()=>go(state.module,'marking',q.id),'tw-button tw-primary'));
    if(!marking){
      a.append(button('Manage',()=>go(state.module,'settings',q.id)));
      a.append(button(q.is_active===false?'Activate':'Deactivate',async e=>{
        const b=e.currentTarget;b.disabled=true;
        try{await api('/lecturer/quizzes/'+q.id+'/availability',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({is_active:q.is_active===false})},true);const ok=await loadQuizzes();announce(ok?(q.is_active===false?'Quiz activated.':'Quiz deactivated. Existing submissions are preserved.'):'Saved. Refresh the list.',!ok);}
        catch(err){announce(err.message,true);b.disabled=false;}
      }));
    }
    c.append(a);return c;
  }
  function renderAssessments(){
    if(!assessmentHost)return;assessmentHost.replaceChildren();
    const list=moduleRows().filter(q=>norm(q.title+' '+q.topic).includes(norm(state.search))&&(state.filter==='all'||(state.filter==='inactive'?q.is_active===false:q.is_active!==false)));
    list.forEach(q=>assessmentHost.append(card(q)));
    if(!list.length)assessmentHost.append(el('p','tw-empty','No assessments match this view.'));
  }
  function renderMarking(){
    if(!queueHost)return;
    const q=moduleRows().find(r=>String(r.id)===state.quiz);
    queueHost.replaceChildren();queueHost.hidden=!!q;
    $('submissionsCard').hidden=!q;$('gradingCard').hidden=!q;
    if(q){$('twSelectedQuiz').textContent=q.title;return;}
    const list=moduleRows().filter(r=>r.pending_count>0);
    list.forEach(r=>queueHost.append(card(r,true)));
    if(!list.length)queueHost.append(el('p','tw-empty','No scripts are waiting for marking in this module.'));
  }
  function openAttempts(id){$('quizSelect').value=id;$('quizSelect').dispatchEvent(new Event('change'));$('gradingCard').classList.add('hidden');$('gradingCard').hidden=true;loadSubmissions(id);}
  function selectSettings(id){
    const q=rows().find(r=>String(r.id)===String(id));if(!q)return;
    $('quizSelect').value=id;$('quizSelect').dispatchEvent(new Event('change'));
    $('quizTitleCorrection').value=q.title;$('tutorQuizDetailTitle').textContent='Manage assessment';
    $('tutorQuizDetailMeta').textContent=label(q.module_code);$('tutorQuizDetail').classList.remove('hidden');
  }
  function renderLessons(){
    if(!lessonHost)return;lessonHost.replaceChildren();
    if(state.lessonError){lessonHost.append(el('p','tw-empty',esc(state.lessonError)));return;}
    const list=state.lessons.filter(r=>r.module_code===state.module);
    list.forEach(r=>{const a=el('a','tw-lesson-link','<strong>'+esc(r.title)+'</strong><small>'+esc(r.topic||'Lesson')+'</small>'+icon('arrow'));a.href='/lecturers/lessons?module='+encodeURIComponent(state.module)+'&lesson='+encodeURIComponent(r.id);lessonHost.append(a);});
    if(!list.length)lessonHost.append(el('p','tw-empty','No lessons in this module yet.'));
  }
  function renderLearners(){
    if(!learnerHost)return;learnerHost.replaceChildren();
    if(state.learnerError){learnerHost.append(el('p','tw-empty',esc(state.learnerError)));return;}
    const list=state.learners.filter(r=>(r.module_codes||[]).includes(state.module));
    list.forEach(r=>learnerHost.append(el('div','tw-learner','<strong>'+esc(r.full_name)+'</strong><small>'+esc(r.student_number)+'</small>')));
    if(!list.length)learnerHost.append(el('p','tw-empty','No enrolled learners in this module yet.'));
  }
  function renderData(){if(!shell)return;renderNavigation();renderHome();renderOverview();renderAssessments();renderMarking();renderLessons();renderLearners();}
  async function extra(){
    await Promise.all([
      api('/lecturer/lessons',{},true).then(r=>{state.lessons=r;state.lessonError='';}).catch(()=>{state.lessonError='Could not load lessons. Try refreshing.';}),
      api('/lecturer/students',{},true).then(r=>{state.learners=r;state.learnerError='';}).catch(()=>{state.learnerError='Could not load learners. Try refreshing.';})
    ]);renderLessons();renderLearners();
  }
  async function refresh(){
    const b=$('twRefresh');b.disabled=true;
    try{const [ok]=await Promise.all([loadQuizzes(),extra()]);if(state.view==='marking'&&state.quiz)await loadSubmissions(state.quiz);renderData();if(!ok)announce('Could not refresh assessments. Please try again.',true);}
    finally{b.disabled=false;}
  }
  function installBuilder(){
    const card=$('quizBuilderCard'),tools=card.querySelector('.quiz-builder-tools');
    const [ai,drafts,csv]=[...tools.querySelectorAll(':scope > details')],json=card.querySelector('.advanced-quiz-import');
    card.querySelector('.quiz-builder-heading').after(el('div','tw-method','<label for="twMethod">Creation method</label><select id="twMethod"><option value="blocks">Question blocks</option><option value="ai">AI quiz generator</option><option value="json">JSON file</option><option value="csv">CSV or Excel file</option></select><small>Choose how you want to prepare this assessment.</small>'));
    const meta=card.querySelector('.quiz-builder-meta'),parts=[card.querySelector('.question-builder-header'),$('quizQuestionsBuilder'),card.querySelector('.quiz-builder-footer'),$('builderMsg')];
    ai.querySelector('summary').textContent='AI generator settings';csv.querySelector('summary').textContent='Import CSV or Excel';json.querySelector('summary').textContent='Import and publish JSON';drafts.querySelector('summary').textContent='Saved drafts';
    function change(){
      const v=$('twMethod').value;ai.hidden=v!=='ai';ai.open=v==='ai';csv.hidden=v!=='csv';csv.open=v==='csv';json.hidden=v!=='json';json.open=v==='json';meta.hidden=v==='json';parts.forEach(n=>n.hidden=v==='json');
      if(v==='json'){$('moduleCode').value=$('builderModuleCode').value;$('uploadQuizTopic').value=$('builderTopic').value;$('uploadAssessmentType').value=$('builderAssessmentType').value;}
    }
    $('twMethod').addEventListener('change',change);$('builderModuleCode').addEventListener('change',()=>{$('moduleCode').value=$('builderModuleCode').value;});change();
    card.querySelector('.quiz-builder-heading h2').textContent='Create an assessment';
    card.querySelector('.quiz-builder-heading p').textContent='Choose a method, review your questions and publish when ready.';
    $('newQuizBuilderBtn').addEventListener('click',()=>{if(state.module){$('builderModuleCode').value=state.module;$('moduleCode').value=state.module;}});
  }
  function updatePanels(){
    Object.entries(panels).forEach(([n,p])=>{p.hidden=n!==state.view;});
    panels.marking.querySelector('.tw-mark-detail').hidden=!state.quiz;
    context.querySelector('.tw-breadcrumb').innerHTML='<button type="button" class="tw-crumb">Modules</button>'+(state.module?'<span>/</span><strong>'+esc(state.module)+'</strong><span>/</span><span>'+esc(views.find(v=>v[0]===state.view)?.[2]||'Manage')+'</span>':state.view==='profile'?'<span>/</span><strong>Profile</strong>':'');
    context.querySelector('.tw-crumb').addEventListener('click',()=>go('','home'));
    const lessonLink=panels.lessons.querySelector('.tw-lesson-actions a');if(lessonLink)lessonLink.href='/lecturers/lessons?module='+encodeURIComponent(state.module);
    panels.live.querySelector('a').href='/live?module='+encodeURIComponent(state.module);
    renderData();
  }
  function install(){
    const app=$('appWrap'),page=$('pageMain');if(!app||!page||!app.hasAttribute('data-module-workspace'))return;
    const builder=$('quizBuilderCard'),detail=$('tutorQuizDetail'),submissions=$('submissionsCard'),grading=$('gradingCard'),profile=$('profileCard');
    const legacy=el('div','tw-legacy');legacy.hidden=true;
    shell=el('div','tw-shell');sidebar=el('aside','tw-sidebar');
    sidebar.innerHTML='<a class="tw-brand" href="/lecturers"><span class="tw-brand-mark">A</span><span><strong>Arounus</strong><small>Tutor workspace</small></span></a><button type="button" class="tw-nav-button" data-home>'+icon('home')+'<span>All modules</span></button><div class="tw-side-heading">Find a module</div><label class="tw-search">'+icon('search')+'<input type="search" placeholder="Search modules" aria-label="Search modules"></label><div class="tw-module-list"></div><nav class="tw-module-nav" aria-label="Module activities" hidden><div class="tw-side-heading">Module activities</div></nav><div class="tw-side-heading">Workspace</div><nav class="tw-global-nav" aria-label="Workspace links"></nav>';
    const toggle=button('Modules &amp; navigation',()=>{const open=sidebar.classList.toggle('tw-expanded');toggle.setAttribute('aria-expanded',String(open));},'tw-mobile-toggle');toggle.setAttribute('aria-expanded','false');sidebar.querySelector('.tw-brand').after(toggle);
    moduleQuery=sidebar.querySelector('input');moduleList=sidebar.querySelector('.tw-module-list');moduleNav=sidebar.querySelector('.tw-module-nav');
    sidebar.querySelector('[data-home]').addEventListener('click',()=>go('','home'));
    moduleQuery.addEventListener('input',()=>{state.moduleSearch=moduleQuery.value;if(homeQuery)homeQuery.value=moduleQuery.value;renderNavigation();renderHome();});
    views.forEach(([v,i,t])=>{const b=button(icon(i)+'<span>'+t+'</span>',()=>go(state.module,v),'tw-nav-button');b.dataset.view=v;moduleNav.append(b);});
    const globalNav=sidebar.querySelector('.tw-global-nav');
    [['message','Messages','/lecturers/messages'],['video','Live classroom','/live'],['help','Tutor guide','/lecturers/guide']].forEach(([i,t,h])=>{const a=el('a','tw-nav-button',icon(i)+'<span>'+t+'</span>');a.href=h;globalNav.append(a);});
    globalNav.append(el('details','tw-more-tools','<summary>More tools</summary><a href="/tools/pdf">PDF tools</a><a href="/tools/media">Media tools</a><a href="/">Arounus home</a>'));
    main=el('div','tw-content');context=el('header','tw-topbar','<div class="tw-breadcrumb"></div><button type="button" id="twRefresh" class="tw-button" aria-label="Refresh workspace">'+icon('refresh')+'<span>Refresh</span></button>');
    context.querySelector('#twRefresh').addEventListener('click',refresh);
    const profileNav=el('div','tw-profile-nav');context.append(profileNav);
    window.ArounusProfileMenu?.mount({role:'lecturer',nav:profileNav,onEdit:()=>go('','profile'),onSignOut:()=>window.ArounusProfileMenu.signOut('lecturer')});
    status=el('p','tw-status');status.setAttribute('role','status');status.hidden=true;main.append(context,status);shell.append(sidebar,main);page.append(shell,legacy);
    ['home','overview','assessments','create','marking','learners','lessons','live','settings','profile'].forEach(n=>{panels[n]=el('section','tw-panel');panels[n].dataset.panel=n;main.append(panels[n]);});
    panels.home.innerHTML='<div class="tw-welcome"><span class="tw-eyebrow">Tutor workspace</span><h1>Your modules</h1><p>Find a module to create assessments, review work and support learners.</p></div><label class="tw-search tw-home-search">'+icon('search')+'<input type="search" placeholder="Search by module name or code" aria-label="Search by module name or code"></label><div class="tw-home-grid"></div>';
    homeQuery=panels.home.querySelector('input');homeGrid=panels.home.querySelector('.tw-home-grid');
    homeQuery.addEventListener('input',()=>{state.moduleSearch=homeQuery.value;moduleQuery.value=homeQuery.value;renderNavigation();renderHome();});
    panels.assessments.innerHTML='<div class="tw-section-intro"><span class="tw-eyebrow">Library</span><h2>Assessments</h2><p>Manage availability or open learner submissions.</p></div><div class="tw-filters"><input id="twAssessmentSearch" type="search" placeholder="Search assessments" aria-label="Search assessments"><select id="twAssessmentFilter" aria-label="Availability"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div><div class="tw-card-list"></div>';
    assessmentHost=panels.assessments.querySelector('.tw-card-list');
    $('twAssessmentSearch').addEventListener('input',e=>{state.search=e.target.value;renderAssessments();});$('twAssessmentFilter').addEventListener('change',e=>{state.filter=e.target.value;renderAssessments();});
    panels.create.append(builder);installBuilder();
    const published=el('div','tw-published');published.hidden=true;panels.create.prepend(published);
    window.addEventListener('tutor-quiz-published',()=>{published.replaceChildren(el('strong','','Assessment published'),button('View assessments',()=>go(state.module,'assessments')));published.hidden=false;});
    $('newQuizBuilderBtn').addEventListener('click',()=>{published.hidden=true;});
    panels.marking.innerHTML='<div class="tw-section-intro"><span class="tw-eyebrow">Learner work</span><h2>Marking</h2><p>Open a pending assessment or review submissions.</p></div><div class="tw-mark-detail" hidden><button type="button" class="tw-button" id="twMarkBack">Back to marking queue</button><h3 id="twSelectedQuiz"></h3></div><div class="tw-card-list"></div>';
    queueHost=panels.marking.querySelector('.tw-card-list');$('twMarkBack').addEventListener('click',()=>go(state.module,'marking'));panels.marking.append(submissions,grading);
    $('submissionsBody').addEventListener('click',e=>{if(e.target.closest('tr.clickable')&&!e.target.closest('.row-download-btn')){grading.hidden=false;requestAnimationFrame(()=>grading.scrollIntoView({block:'start',behavior:'smooth'}));}});
    panels.learners.innerHTML='<div class="tw-section-intro"><span class="tw-eyebrow">Module roster</span><h2>Learners</h2><p>Students enrolled in this module.</p></div><div class="tw-card-list"></div>';learnerHost=panels.learners.querySelector('.tw-card-list');
    panels.lessons.innerHTML='<div class="tw-section-intro"><span class="tw-eyebrow">Teaching</span><h2>Lessons</h2><p>Open a lesson or add one to this module.</p></div><div class="tw-lesson-actions"></div><div class="tw-card-list"></div>';
    panels.lessons.querySelector('.tw-lesson-actions').append(el('a','tw-button tw-primary','Add lesson'));lessonHost=panels.lessons.querySelector('.tw-card-list');
    panels.live.innerHTML='<div class="tw-section-intro"><span class="tw-eyebrow">Teaching</span><h2>Live classroom</h2><p>Start a session for this module and choose whether guests can join.</p></div><a class="tw-button tw-primary">Open live classroom</a>';
    panels.settings.append(button('Back to assessments',()=>go(state.module,'assessments')),detail);
    $('loadStudentsBtn').addEventListener('click',()=>{if(state.quiz)go(state.module,'marking',state.quiz);});
    window.addEventListener('tutor-quiz-copied',()=>go(state.module,'create'));
    panels.profile.append(profile);profile.classList.remove('hidden');$('editProfileBtn').addEventListener('click',()=>go('','profile'));
    [...page.children].forEach(n=>{if(n!==shell&&n!==legacy)legacy.append(n);});
    const header=app.querySelector('header.top');if(header)header.hidden=true;
    renderTutorQuizLibrary=renderData;window.addEventListener('popstate',restore);restore();
    getLecturerProfile().then(()=>{if(state.view==='create'&&state.module){$('builderModuleCode').value=state.module;$('moduleCode').value=state.module;}renderData();extra();}).catch(()=>announce('Could not load assigned modules.',true));
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
