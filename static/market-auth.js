(() => {
  const dialog = document.getElementById('marketAuthDialog');
  if (!dialog) return;
  const content = document.getElementById('marketAuthContent');
  const title = document.getElementById('marketAuthTitle');
  const status = document.getElementById('marketAuthStatus');
  const roles = {student:{key:'studentToken',header:'X-Student-Token',active:'student'},lecturer:{key:'lecturerToken',header:'X-Lecturer-Token',active:'lecturer'},landlord:{key:'landlordToken',header:'X-Landlord-Token',active:'advertiser'}};
  let pending = null, complete = null, mode = 'question', intent = 'sell', authenticating = false;
  const clearMarketSession = () => ['marketToken','marketSessionSource','marketProfile'].forEach(key=>sessionStorage.removeItem(key));
  function sources() {
    const active = sessionStorage.getItem('activeRole');
    return Object.entries(roles).filter(([,value])=>sessionStorage.getItem(value.key)).sort((a,b)=>Number(b[1].active===active)-Number(a[1].active===active));
  }
  function save(result) {
    const role = roles[result.role];
    if (!role || !result.token || !result.market_token) throw new Error('Sign in could not be completed. Please try again.');
    Object.values(roles).forEach(value=>sessionStorage.removeItem(value.key));
    sessionStorage.setItem(role.key,result.token);
    sessionStorage.setItem('activeRole',role.active);
    cache(result,role);
  }
  function cache(result,role) {
    sessionStorage.setItem('marketToken',result.market_token);
    sessionStorage.setItem('marketSessionSource',role.key+':'+result.token);
    sessionStorage.setItem('marketProfile',JSON.stringify(result.profile));
    document.dispatchEvent(new Event('market-session-changed'));
  }
  async function post(path,body,headers={}) {
    const response=await fetch(path,{method:'POST',headers:body instanceof FormData?headers:{'Content-Type':'application/json',...headers},body:body instanceof FormData?body:JSON.stringify(body)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){const error=new Error(typeof data.detail==='string'?data.detail:'Sign in could not be completed. Please try again.');error.status=response.status;throw error;}
    return data;
  }
  function render(next='question') {
    mode=next;status.textContent='';status.classList.remove('error');
    if(mode==='question') {
      title.textContent='Your Market account';
      content.innerHTML='<p>Do you already have a Market or Learning account?</p><div class="sell-tabs market-account-choice"><button type="button" data-account-answer="yes">Yes, sign in</button><button type="button" data-account-answer="no">No, create an account</button></div>';
    } else {
      const register=mode==='register';
      title.textContent=register?'Create a Market account':'Sign in to Market';
      content.innerHTML=`<p>${register?'Choose Customer to browse and message providers, or choose a provider type to publish listings.':'Sign in with your Market account or existing Student or Tutor credentials.'}</p><form id="marketAuthForm" class="sell-form">
        ${register?`<label>Account type<select name="provider_type"><option value="customer" ${intent==='browse'?'selected':''}>Customer — browse and contact providers</option><option value="residence" ${intent==='sell'?'selected':''}>Landlord</option><option value="agent">Room agent</option><option value="other">Other provider</option></select></label><label>Full name<input name="full_name" autocomplete="name" required></label><label data-provider-only>Business or service name <span>(optional)</span><input name="business_name" autocomplete="organization"></label><label>Contact number <span>(optional for customers)</span><input name="phone" type="tel" inputmode="numeric" pattern="\\s*(?:\\+\\s*2\\s*7(?:\\s*[0-9]){9}|[0-9](?:\\s*[0-9]){9})\\s*" title="Enter exactly 10 digits" autocomplete="tel"></label><label>Profile picture <span>(optional)</span><input name="profile_image" type="file" accept="image/*"></label>`:''}
        <label>${register?'Email':'Email or student username'}<input name="${register?'email':'identifier'}" type="${register?'email':'text'}" autocomplete="${register?'email':'username'}" ${register ? 'pattern="[^\\s@]+@[a-zA-Z0-9\\-]+(?:\\.[a-zA-Z0-9\\-]+)+" title="Enter a valid email address"' : ''} required></label>
        <label>Password<input name="password" type="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="8"':''} required></label>
        ${register?'<label>Confirm password<input name="confirm_password" type="password" autocomplete="new-password" minlength="8" required></label>':''}
        <button type="submit">${register?'Create account':'Sign in'}</button></form><div class="market-auth-links">${register ? '<button type="button" data-auth-mode="login">Already have an account? Sign in</button>' : '<a href="/reset-password?role=landlord&amp;from=market">Forgot password?</a><button type="button" data-auth-mode="register">Create account</button>'}</div><p class="market-auth-learning">For quizzes, lessons and tutoring, visit <a href="https://arounus.com/">Arounus Learning</a>.</p>`;
      if(register){const select=content.querySelector('[name=provider_type]');const sync=()=>{const customer=select.value==='customer';content.querySelector('[data-provider-only]').hidden=customer;content.querySelector('[name=phone]').required=!customer;};select.addEventListener('change',sync);sync();}
    }
    (content.querySelector('input')||content.querySelector('button'))?.focus();
  }
  function finish(result) {
    const resolve=complete;complete=null;
    if(dialog.open)dialog.close();
    resolve?.(result);
  }
  async function connect() {
    for(const [kind,role] of sources()) {
      const token=sessionStorage.getItem(role.key);
      if(sessionStorage.getItem('marketToken')&&sessionStorage.getItem('marketSessionSource')===role.key+':'+token) {
        try{return {market_token:sessionStorage.getItem('marketToken'),profile:JSON.parse(sessionStorage.getItem('marketProfile')),role:kind};}catch{clearMarketSession();}
      }
      try {
        const result=await post('/marketing/session',{}, {[role.header]:token});
        cache(result,role);
        return result;
      } catch(error) {
        if(error.status!==401)throw error;
        sessionStorage.removeItem(role.key);clearMarketSession();
      }
    }
    clearMarketSession();
    return new Promise(resolve=>{
      complete=resolve;
      if(!dialog.open)dialog.showModal();
      render();
    });
  }
  function ensureSignedIn(nextIntent='sell') {
    intent=nextIntent;
    if(!pending)pending=connect().finally(()=>{pending=null;});
    return pending;
  }
  dialog.addEventListener('click',event=>{
    const choice=event.target.closest('[data-account-answer]');
    if(choice)render(choice.dataset.accountAnswer==='yes'?'login':'register');
    const switchMode=event.target.closest('[data-auth-mode]');
    if(switchMode && !authenticating)render(switchMode.dataset.authMode);
    if(event.target.closest('[data-close-market-auth]'))finish(null);
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});
  dialog.addEventListener('close',()=>{if(complete)finish(null);});
  dialog.addEventListener('submit',async event=>{
    if(event.target.id!=='marketAuthForm')return;
    event.preventDefault();
    if (authenticating || !event.target.reportValidity()) return;
    authenticating=true;
    const form=event.target,button=form.querySelector('[type=submit]');
    button.disabled=true;status.textContent=mode==='register'?'Creating your account…':'Signing in…';status.classList.remove('error');
    try {
      let result;
      if(mode==='register') {
        const data=new FormData(form);
        if(data.get('password')!==data.get('confirm_password'))throw new Error('Passwords do not match.');
        const registered=await post('/marketing/landlords/register',data);
        result={...registered,role:'landlord',market_token:registered.token};
      } else result=await post('/marketing/login',{identifier:form.elements.identifier.value.trim(),password:form.elements.password.value});
      if(!dialog.open)return;
      save(result);finish(result);
    } catch(error) {status.textContent=error.message;status.classList.add('error');}
    finally {authenticating=false;if(form.isConnected)button.disabled=false;}
  });
  async function request(path,options={},retry=true) {
    const session=await ensureSignedIn();
    if(!session)return null;
    const response=await fetch(path,{...options,headers:{...options.headers,'X-Landlord-Token':session.market_token}});
    if (response.ok && options.rawResponse) return response;
    const data=await response.json().catch(()=>({}));
    if(response.status===401&&retry){clearMarketSession();return request(path,options,false);}
    if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'The request could not be completed.');
    return data;
  }
  function signOut() {
    Object.values(roles).forEach(role=>sessionStorage.removeItem(role.key));
    sessionStorage.removeItem('activeRole');clearMarketSession();
    document.dispatchEvent(new Event('market-session-changed'));
  }
  function updateAccountLink() {
    const link = document.querySelector('.market-account-link');
    if (!link) return;
    const signedIn = sources().length > 0;
    const label = signedIn ? 'My account' : 'Sign in';
    link.querySelector('.market-account-label').textContent = label;
    link.href = signedIn ? '/market?sell=1' : '/market?account=login';
    link.setAttribute('aria-label', signedIn ? 'My Market account' : 'Market sign in');
    link.title = signedIn ? 'My Market account' : 'Market sign in';
    link.toggleAttribute('data-open-sell', signedIn);
  }
  document.addEventListener('market-session-changed', updateAccountLink);
  updateAccountLink();
  window.ArounusMarketAuth={ensureSignedIn,request,signOut};
  const accountParams=new URLSearchParams(location.search);
  if(['login','register'].includes(accountParams.get('account'))){
    const openAccountForm=()=>{
      intent='browse';
      if(!dialog.open)dialog.showModal();
      render(accountParams.get('account'));
      const url=new URL(location.href);url.searchParams.delete('account');
      history.replaceState(history.state,'',url.pathname+url.search+url.hash);
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',openAccountForm,{once:true});
    else openAccountForm();
  }
})();
