/* Shared private conversation view. Drafts stay in memory for this view only. */
(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roleName = type => ({student:'Learner',lecturer:'Tutor',landlord:'Market contact',admin:'Administrator'}[type] || 'Private conversation');

  const dayFormat = new Intl.DateTimeFormat('en-ZA', {day:'numeric', month:'short'});
  const fullDayFormat = new Intl.DateTimeFormat('en-ZA', {day:'numeric', month:'long', year:'numeric'});
  const timeFormat = new Intl.DateTimeFormat('en-ZA', {hour:'2-digit', minute:'2-digit'});
  const date = value => value && !isNaN(new Date(value)) ? timeFormat.format(new Date(value)) : '';
  function dayLabel(value, short = false) {
    if (!value || isNaN(new Date(value))) return '';
    const day = new Date(value), today = new Date();
    if (day.toDateString() === today.toDateString()) return short ? date(value) : 'Today';
    today.setDate(today.getDate() - 1);
    if (day.toDateString() === today.toDateString()) return 'Yesterday';
    return (short ? dayFormat : fullDayFormat).format(day);
  }

  const icons = {
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/>',
    chat: '<path d="M15 4H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h1v4l5-4h3a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/><path d="M20 9v7a2 2 0 0 1-2 2h-3M8 10h5"/>',
    back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    lock: '<rect x="5.5" y="10" width="13" height="10" rx="2"/><path d="M8.5 10V7a3.5 3.5 0 1 1 7 0v3"/>',
    send: '<path d="m3.5 10 17-6.5-6.5 17-3.5-7-7-3.5Zm7 3.5 5-5"/>',
    pending: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    failed: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5m0 3h.01"/>',
    read: '<path d="m2 12 4 4 9-9m-4 8 2 2 9-9"/>',
    sent: '<path d="m5 12 4 4L19 6"/>'
  };
  const icon = name => '<svg class="chat-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + icons[name] + '</svg>';

  function avatar(name, url) {
    let safe=''; try { const u=new URL(url,location.origin); if(url && ['http:','https:'].includes(u.protocol))safe=u.href; } catch (_) {}
    const initials=String(name||'?').trim().split(/\s+/).slice(0,2).map(p=>Array.from(p)[0]||'').join('').toUpperCase();
    const tint = Array.from(initials).reduce((sum, char) => sum + char.codePointAt(0), 0) % 4;
    return `<span class="chat-avatar" aria-hidden="true" data-tint="${tint}"><span>${esc(initials)}</span>${safe?`<img src="${esc(safe)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:''}</span>`;
  }
  function mount(host, config) {
    host._arounusChat?.destroy();
    let rows=[],contacts=[],selected=null,filter='',unreadOnly=false,busy=false,loading=false,dead=false,timer,signature='',messagesLoaded=false;
    const drafts=new Map(),readPending=new Set(),pending=new Map(); let threads=new Map();
    host.classList.add('arounus-chat');

    host.innerHTML = `
      <aside class="chat-sidebar" aria-label="Conversations">
        <div class="chat-list-heading">
          <h3>Chats</h3>
          <button type="button" class="chat-refresh" aria-label="Refresh conversations" title="Refresh conversations">${icon('refresh')}</button>
        </div>
        <label class="chat-search">
          ${icon('search')}
          <input type="search" placeholder="Search chats" aria-label="Search people or messages">
        </label>
        <div class="chat-filters" aria-label="Filter chats" role="group">
          <button type="button" class="chat-filter" data-chat-filter="all" aria-pressed="true">All chats</button>
          <button type="button" class="chat-filter" data-chat-filter="unread" aria-pressed="false">Unread</button>
        </div>
        <div class="chat-contacts"></div>
      </aside>
      <section class="chat-conversation" aria-label="Selected conversation">
        <div class="chat-welcome">
          <div class="chat-welcome-art" aria-hidden="true"><span>${icon('chat')}</span></div>
          <h3>Pick a chat</h3>
          <p>Choose a conversation to read or send a message.</p>
        </div>
      </section>
      <p class="chat-status" role="status" aria-live="polite"></p>`;
    const list = host.querySelector('.chat-contacts');
    const pane = host.querySelector('.chat-conversation');
    const status = host.querySelector('.chat-status');
    const search = host.querySelector('input[type=search]');
    const filters = [...host.querySelectorAll('[data-chat-filter]')];
    list.innerHTML = '<div class="chat-empty" role="status">Loading chats…</div>';
    const keyFor=r=>r.review_only?`review:${[r.sender_type+':'+(r.sender_id??'anonymous-'+r.id),r.recipient_type+':'+r.recipient_id].sort().join('|')}`:`${r.peer_type}:${r.peer_id??('anonymous-'+r.id)}`;
    function build() {
      threads=new Map();
      contacts.forEach(c=>threads.set(`${c.type}:${c.id}`,{...c,key:`${c.type}:${c.id}`,messages:[],unread:0}));
      [...rows,...pending.values()].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||a.id-b.id).forEach(r=>{
        const key=keyFor(r);let t=threads.get(key);
        if(!t){t={key,type:r.peer_type,id:r.peer_id,name:r.peer_name||'Arounus contact',image:r.peer_image_url,messages:[],unread:0,review:r.review_only};threads.set(key,t)}
        t.messages.push(r);t.unread+=r.unread_count??(r.unread?1:0);t.latest=r;
        if(r.peer_image_url)t.image=r.peer_image_url;
      });
      drawList();
    }

    function drawList() {
      const focusedKey = document.activeElement?.dataset.chatKey;
      const all = [...threads.values()].sort((a,b) =>
        String(b.latest?.created_at || '').localeCompare(String(a.latest?.created_at || '')) || a.name.localeCompare(b.name));
      const matches = all.filter(t => (!unreadOnly || t.unread) &&
        (t.name + ' ' + t.messages.map(m => m.content).join(' ')).toLocaleLowerCase().includes(filter));
      if (matches.length) {
        list.innerHTML = matches.map(t => `
          <button type="button" class="chat-contact ${t.key === selected ? 'is-selected' : ''}"
            data-chat-key="${esc(t.key)}" aria-pressed="${t.key === selected}">
            ${avatar(t.name, t.image)}
            <span class="chat-contact-copy">
              <span class="chat-contact-top">
                <strong>${esc(t.name)}</strong>
                ${t.latest ? `<time datetime="${esc(t.latest.created_at)}">${esc(dayLabel(t.latest.created_at, true))}</time>` : ''}
              </span>
              <span class="chat-contact-bottom">
                <span>${esc(t.latest ? (t.latest.is_outgoing ? 'You: ' : '') + t.latest.content : 'Start a conversation')}</span>
                ${t.unread ? `<span class="chat-unread" aria-label="${t.unread} unread messages">${t.unread}</span>` : ''}
              </span>
            </span>
          </button>`).join('');
      } else if (!messagesLoaded) {
        list.innerHTML = '<div class="chat-empty" role="status">Loading chats…</div>';
      } else {
        const [title, help] = filter ? ['No matching chats', 'Try another name or word.'] :
          unreadOnly ? ['You’re all caught up', 'New unread chats will appear here.'] :
          ['No conversations yet', 'Messages will appear here when someone gets in touch.'];
        list.innerHTML = `<div class="chat-empty"><strong>${title}</strong><p>${help}</p></div>`;
      }
      if (focusedKey) {
        const contact = [...list.querySelectorAll('[data-chat-key]')].find(button => button.dataset.chatKey === focusedKey);
        (contact || filters.find(button => button.getAttribute('aria-pressed') === 'true'))?.focus({preventScroll:true});
      }
    }
    function remember() { const text=pane.querySelector('textarea'); if(text&&selected)drafts.set(selected,{text:text.value,anonymous:!!pane.querySelector('[name=anonymous]')?.checked}); }
    function canReply(t) { return !t.review && (t.id!=null || t.type==='admin') && (!config.canReply || config.canReply(t)); }
    async function markRead(t) {
      if(!messagesLoaded||!t.unread||!config.read||readPending.has(t.key))return;
      readPending.add(t.key);
      const unread=t.messages.filter(m=>m.unread);
      try { await config.read(t,unread); const ids=new Set(unread.map(m=>m.id));rows.forEach(m=>{if(ids.has(m.id))m.unread=false}); const current=threads.get(t.key);if(current)current.unread=current.messages.filter(m=>m.unread).length;drawList();Promise.resolve(config.onRead?.()).catch(()=>{}); }
      catch (_) { status.textContent='Read status could not update. It will retry when this chat opens again.'; }
      finally {readPending.delete(t.key)}
    }

    function renderTimeline(t) {
      if (!messagesLoaded) return '<div class="chat-empty" role="status">Loading messages…</div>';
      if (!t.messages.length) return '<div class="chat-empty">Send a message to start the conversation.</div>';
      let previousDay = '';
      return t.messages.map(m => {
        const day = dayLabel(m.created_at);
        const divider = day && day !== previousDay ? `<div class="chat-day">${esc(day)}</div>` : '';
        previousDay = day;
        const [state, symbol] = m.pending ? ['Sending', 'pending'] : m.failed ? ['Failed to send', 'failed'] :
          m.read_at ? ['Read', 'read'] : ['Sent', 'sent'];
        return `${divider}<article class="chat-bubble ${m.is_outgoing ? 'chat-sent' : 'chat-received'}"
          ${m.local_key ? `data-local-key="${esc(m.local_key)}"` : ''}>
          ${t.review ? `<strong>${esc(m.sender_name)}</strong>` : ''}
          <p>${esc(m.content)}</p>
          <div class="chat-meta">
            ${m.is_anonymous ? '<span>Anonymous ·</span>' : ''}
            <time datetime="${esc(m.created_at)}">${esc(date(m.created_at))}</time>
            ${m.is_outgoing ? `<span class="chat-delivery" role="img" data-state="${state}" aria-label="${state}" title="${state}">${icon(symbol)}</span>` : ''}
          </div>
        </article>`;
      }).join('');
    }
    function renderComposer(t, draft) {
      if (!canReply(t)) {
        const text = t.review ? 'This conversation is available for review.' :
          t.id == null ? 'This sender’s identity is private. Personal replies are unavailable.' :
          'Replies are unavailable for this contact.';
        return `<p class="chat-read-only">${text}</p>`;
      }
      return `<form class="chat-composer">
        <label class="chat-input-label"><span class="chat-sr-only">Message ${esc(t.name)}</span>
          <textarea name="message" rows="1" maxlength="2000" placeholder="Write a message…" required>${esc(draft.text || '')}</textarea>
        </label>
        <button type="submit" class="chat-send">${icon('send')}<span class="chat-send-label">Send<span class="chat-sr-only"> message</span></span></button>
        ${config.anonymous ? `<label class="chat-anonymous">
          <input name="anonymous" type="checkbox" ${draft.anonymous ? 'checked' : ''}> <span>Send anonymously</span>
          <small>Your name and photo will be hidden. Personal replies are unavailable.</small>
        </label>` : ''}
      </form>`;
    }
    function open(key, focus = false) {
      const t = threads.get(key);
      if (!t) return;
      if (selected !== key) remember();
      selected = key;
      host.classList.add('chat-is-open');
      drawList();
      pane.innerHTML = `
        <header class="chat-header">
          <button class="chat-back" type="button" aria-label="Back to conversations">${icon('back')}</button>
          ${avatar(t.name, t.image)}
          <div><h3 tabindex="-1">${esc(t.name)}</h3><p>${esc(t.review ? 'Conversation review' : roleName(t.type))}</p></div>
          ${t.review ? '' : `<span class="chat-private" aria-label="Private conversation">${icon('lock')}<span>Private</span></span>`}
        </header>
        <div class="chat-log" role="log" aria-label="Conversation with ${esc(t.name)}" tabindex="0">${renderTimeline(t)}</div>
        ${renderComposer(t, drafts.get(key) || {})}`;
      pane.querySelector('.chat-back').addEventListener('click', () => {
        remember();
        host.classList.remove('chat-is-open');
        (list.querySelector('[aria-pressed=true]') || filters.find(button => button.getAttribute('aria-pressed') === 'true'))?.focus();
      });
      pane.querySelector('form')?.addEventListener('submit', send);
      pane.querySelector('textarea')?.addEventListener('input', remember);
      pane.querySelector('[name=anonymous]')?.addEventListener('change', remember);
      const sendButton = pane.querySelector('.chat-send');
      if (sendButton) sendButton.disabled = busy;
      const log = pane.querySelector('.chat-log');
      log.scrollTop = log.scrollHeight;
      if (focus) pane.querySelector('h3').focus();
      markRead(t);
    }
    async function send(event) {
      event.preventDefault();if(busy)return;
      const t=threads.get(selected),form=event.currentTarget,text=form.elements.message.value.trim();if(!text)return;
      const key=selected,anonymous=!!form.elements.anonymous?.checked,localKey=`local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const local={local_key:localKey,id:localKey,peer_type:t.type,peer_id:t.id,peer_name:t.name,peer_image_url:t.image,
        content:text,is_outgoing:true,is_anonymous:anonymous,created_at:new Date().toISOString(),pending:true};
      for(const [oldKey,item] of pending)if(item.failed&&keyFor(item)===key&&item.content===text)pending.delete(oldKey);
      busy=true;drafts.set(key,{text:'',anonymous});form.elements.message.value='';pending.set(localKey,local);build();if(selected===key)open(key);status.textContent='';
      try {
        const sent=await config.send(t,text,anonymous);
        pending.delete(localKey);
        rows.push({...sent,peer_type:t.type,peer_id:t.id,peer_name:t.name,peer_image_url:t.image,is_outgoing:true,unread:false});
        build();if(selected===key&&host.classList.contains('chat-is-open')){remember();open(key)}refresh();
      } catch(error) {
        local.pending=false;local.failed=true;build();
        if (selected === key) remember();
        const currentDraft = drafts.get(key);
        if (!currentDraft?.text.trim()) drafts.set(key, {text, anonymous});
        if (selected === key && host.classList.contains('chat-is-open')) open(key);
        status.textContent=error.message||'Message could not send. Your text is ready to retry.';
      } finally {busy=false;const button=pane.querySelector('.chat-send');if(button)button.disabled=false}
    }
    async function refresh() {
      if(loading||dead)return;loading=true;const button=host.querySelector('.chat-refresh');button.disabled=true;
      try {const showPreview=preview=>{if(dead||messagesLoaded)return;rows=preview.rows||[];if(preview.contacts)contacts=preview.contacts;build()};showPreview.initial=!messagesLoaded;const result=await config.load(showPreview);if(dead)return;remember();rows=result.rows||[];if(result.contacts)contacts=result.contacts;messagesLoaded=true;const next=JSON.stringify(result);const changed=signature!==next;signature=next;build();if(selected&&(changed||pane.querySelector('[role="status"]'))&&!busy&&host.classList.contains('chat-is-open')){const log=pane.querySelector('.chat-log'),scroll=log?.scrollTop||0,nearEnd=!log||log.scrollHeight-log.scrollTop-log.clientHeight<60;const text=pane.querySelector('textarea'),active=document.activeElement===text,start=text?.selectionStart,end=text?.selectionEnd;open(selected);if(!nearEnd)pane.querySelector('.chat-log').scrollTop=scroll;if(active){const nextText=pane.querySelector('textarea');nextText?.focus();nextText?.setSelectionRange(start,end)}}status.textContent='';}
      catch(error){status.textContent=error.message||'Chats could not load. Try refreshing.';if(!messagesLoaded){const log=pane.querySelector('.chat-log');if(log)log.innerHTML='<div class="chat-empty" role="alert">Messages could not load. Try refreshing.</div>';if(!threads.size)list.innerHTML='<div class="chat-empty" role="alert">Chats could not load. Try refreshing.</div>'}}
      finally{loading=false;if(!dead)button.disabled=false}
    }
    host.addEventListener('error',event=>{if(event.target.matches?.('.chat-avatar img'))event.target.remove()},true);
    search.addEventListener('input', () => { filter = search.value.trim().toLocaleLowerCase(); drawList(); });
    list.addEventListener('click', event => {
      const contact = event.target.closest('[data-chat-key]');
      if (contact) open(contact.dataset.chatKey, true);
    });
    filters.forEach(button => button.addEventListener('click', () => {
      unreadOnly = button.dataset.chatFilter === 'unread';
      filters.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      drawList();
    }));
    host.querySelector('.chat-refresh').addEventListener('click',refresh);
    timer=setInterval(()=>{if(!host.isConnected){api.destroy();return}if(!document.hidden&&!host.closest('[hidden],.hidden')&&(!host.closest('dialog')||host.closest('dialog').open)&&host.getClientRects().length)refresh()},20000);
    const api={refresh,open:(type,id,name,image)=>{const key=`${type}:${id}`;if(!threads.has(key)){contacts.push({type,id,name,image});build()}open(key,true)},destroy:()=>{dead=true;clearInterval(timer);drafts.clear()},get count(){return rows.length}};
    host._arounusChat=api;api.ready=refresh();return api;
  }
  window.ArounusChat={mount,avatar};
})();

window.ArounusChat.installWorkspace = role => {
  const token=sessionStorage.getItem(role+'Token');
  const request=async(path,options={})=>{
    if(role==='admin')return api(path,options);
    const response=await fetch(path,{...options,cache:'no-store',headers:{...options.headers,[role==='student'?'X-Student-Token':'X-Lecturer-Token']:token}});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.detail||'Could not load messages');return data;
  };
  const post=(path,payload)=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function install(){
    let card=document.getElementById(role==='student'?'studentBottomMessages':role==='lecturer'?'lecturerMessagesCard':'adminMessagingCenter');
    if(role!=='admin'&&(!token||!card))return;
    if(role==='admin'&&!card){const wrap=document.getElementById('appWrap');if(!wrap||wrap.classList.contains('hidden'))return;card=document.createElement('section');card.id='adminMessagingCenter';card.className='card admin-panel';card.dataset.adminArea='people';card.hidden=location.hash!=='#people';wrap.appendChild(card)}
    if(card.dataset.chatInstalled)return;card.dataset.chatInstalled='true';
    const heading = card.classList.contains('messages-card') ? '' :
      '<div class="chat-workspace-heading"><h2>Conversations</h2></div>';
    card.innerHTML = heading + '<div id="' + (role === 'student' ? 'studentMessagesList' : 'workspaceChats') + '"></div>';
    let people=[];
    const chat=ArounusChat.mount(card.querySelector(role==='student'?'#studentMessagesList':'#workspaceChats'),{
      anonymous:role==='student',
      load:async showPreview=>{
        if(showPreview.initial)showPreview({rows:await request('/'+role+'/messages?summary=true')});
        const rows=await request('/'+role+'/messages');
        if(role!=='admin')people=await request(role==='student'?'/student/message-lecturers':'/lecturer/message-students').catch(()=>[]);
        const contacts=people.map(p=>({type:role==='student'?'lecturer':'student',id:p.id,name:p.full_name,image:p.profile_image_url}));
        if(role==='student')contacts.unshift({type:'admin',id:0,name:'Arounus Admin'});
        if(role==='lecturer')fillModules();
        return {rows,contacts};
      },
      canReply:t=>role==='admin'||role==='student'&&['lecturer','landlord','admin'].includes(t.type)||role==='lecturer'&&['student','landlord','admin'].includes(t.type),
      send:(t,content,is_anonymous)=>post('/'+role+'/messages',{recipient_type:t.type,recipient_id:t.id||0,content,is_anonymous}),
      read:(t,rows)=>post('/'+role+'/messages/read',{message_ids:rows.map(m=>m.id)}),
      onRead:()=>{document.dispatchEvent(new Event('arounus-messages-read'))}
    });
    if(role==='admin')window.openAdminChat=async(type,id,name)=>{window.showAdminArea?.('people',false);card.hidden=false;await chat.refresh();chat.open(type,id,name);card.scrollIntoView({behavior:'smooth',block:'start'})};
    function fillModules(){const select=card.querySelector('[name=module_code]');if(!select)return;const old=select.value;select.innerHTML=[...new Set(people.flatMap(p=>p.module_codes||[]))].sort().map(c=>'<option value="'+esc(c)+'">'+esc(window.moduleLabel?.(c)||c)+'</option>').join('');if([...select.options].some(o=>o.value===old))select.value=old}
    if(role!=='student'){
      const panel=document.createElement('details');panel.className='chat-broadcast';panel.innerHTML='<summary>'+ (role==='admin'?'Send an announcement to all learners':'Send a module announcement')+'</summary><p class="muted">Each learner receives a private copy.</p><form>'+(role==='lecturer'?'<label>Module<select name="module_code" required></select></label>':'')+'<label>Announcement<textarea name="content" maxlength="2000" required></textarea></label><button class="btn" type="submit">Send announcement</button><p role="status"></p></form>';card.appendChild(panel);
      panel.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),status=form.querySelector('[role=status]'),content=form.elements.content.value.trim();if(!content||button.disabled)return;if(role==='admin'&&!confirm('Send this announcement to every active learner?'))return;button.disabled=true;status.textContent='Sending…';try{const result=await post('/'+role+'/messages/broadcast',{content,...(role==='admin'?{module_codes:[]}:{module_code:form.elements.module_code.value})});form.elements.content.value='';status.textContent='Sent to '+result.recipient_count+' learners.';await chat.refresh()}catch(error){status.textContent=error.message}finally{button.disabled=false}});
    }
  }
  if(role==='admin'){const wrap=document.getElementById('appWrap');if(wrap)new MutationObserver(install).observe(wrap,{attributes:true,attributeFilter:['class']});}
  install();
};
