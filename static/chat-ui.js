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
    play: '<path d="m8 5 11 7-11 7V5Z"/>',
    mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6"/>',
    video: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3"/>',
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

  const mediaLabels = {voice:'Voice note', video:'Video'};
  const mediaSizes = {voice:4, video:16};
  function mediaApi(request, path) {
    return {
      async send(thread, kind, file, anonymous) {
        const query = new URLSearchParams({
          recipient_type:thread.type, recipient_id:thread.id ?? 0, kind, is_anonymous:anonymous
        });
        return request(path + '/media?' + query, {
          method:'POST', redirect:'error', headers:{'Content-Type':file.type}, body:file
        });
      },
      async open(id, signal) {
        const response = await request(path + '/media/' + encodeURIComponent(id) + '/open', {
          method:'POST', cache:'no-store', redirect:'error', rawResponse:true, signal
        });
        const ttl = response.headers.get('X-Message-Media-Ttl-Ms');
        const expires = ttl === null ? null : Date.now() + Number(ttl);
        return {blob:await response.blob(), expires};
      }
    };
  }

  function mediaDialog(host, transport, onSent, onOpened, onExpired) {
    const dialog = document.createElement('dialog');
    dialog.className = 'chat-media-dialog';
    dialog.setAttribute('aria-label', 'Chat attachment');
    host.append(dialog);
    let generation = 0, url, expiration, controller, recorder, stream, recordingLimit, playingId, sending = false;

    function release() {
      generation++;
      playingId = null;
      controller?.abort();
      controller = null;
      clearTimeout(expiration);
      clearTimeout(recordingLimit);
      if (recorder?.state === 'recording') recorder.stop();
      recorder = null;
      stream?.getTracks().forEach(track => track.stop());
      stream = null;
      const player = dialog.querySelector('audio,video');
      if (player) {
        player.pause();
        player.removeAttribute('src');
        player.load();
      }
      if (url) URL.revokeObjectURL(url);
      url = null;
      dialog.replaceChildren();
    }
    dialog.addEventListener('close', () => { if (!dialog.open) release(); });
    dialog.addEventListener('cancel', event => { if (sending) event.preventDefault(); });

    function panel(title, body) {
      release();
      dialog.innerHTML = `<div class="chat-media-panel">
        <div class="chat-media-heading"><h3>${title}</h3><button type="button" data-media-close>Close</button></div>
        ${body}<p class="chat-media-status" role="status"></p>
      </div>`;
      dialog.querySelector('[data-media-close]').onclick = () => dialog.close();
      if (!dialog.open) dialog.showModal();
      return dialog.querySelector('.chat-media-status');
    }

    function endPlayback() {
      if (dialog.open) dialog.close();
      onExpired();
    }

    function syncPlayback(messages) {
      if (!playingId || !dialog.open) return;
      const media = messages.find(message => message.media?.id === playingId)?.media;
      clearTimeout(expiration);
      if (!media) dialog.close();
      else if (media.expires_at != null) {
        expiration = setTimeout(endPlayback, Math.max(0, media.expires_at - Date.now()));
      }
    }

    async function play(media) {
      const label = mediaLabels[media.kind];
      const status = panel(label, '<div data-media-player></div>');
      status.textContent = 'Opening…';
      playingId = media.id;
      const current = generation;
      controller = new AbortController();
      try {
        const {blob, expires} = await transport.open(media.id, controller.signal);
        if (current !== generation || !dialog.open) return;
        if (expires !== null) onOpened(media.id, expires);
        if (expires !== null && expires <= Date.now()) {
          dialog.close();
          onExpired();
          return;
        }
        url = URL.createObjectURL(blob);
        const player = document.createElement(media.kind === 'voice' ? 'audio' : 'video');
        player.controls = true;
        player.playsInline = true;
        player.setAttribute('controlsList', 'nodownload');
        player.src = url;
        dialog.querySelector('[data-media-player]').append(player);
        status.textContent = '';
        player.addEventListener('error', () => { status.textContent = 'This file could not play on this device.'; });
        if (expires !== null) {
          expiration = setTimeout(endPlayback, Math.max(0, expires - Date.now()));
        }
        player.focus();
        player.play().catch(() => {});
      } catch (error) {
        if (current === generation && dialog.open) status.textContent = error.message;
      }
    }

    function compose(thread, kind, anonymous) {
      const voice = kind === 'voice';
      const title = voice ? 'Record a voice note' : 'Send a video';
      const status = panel(title, voice
        ? '<button type="button" data-record>Start recording</button><audio controls hidden></audio>'
        : '<label>Choose an MP4, MOV or WebM video<input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"></label>');
      status.insertAdjacentHTML('beforebegin', `<p>Disappears 3 hours after the recipient opens it.</p>
        <button type="button" class="chat-media-send" disabled>Send ${voice ? 'voice note' : 'video'}</button>`);
      const send = dialog.querySelector('.chat-media-send');
      const close = dialog.querySelector('[data-media-close]');
      let attachment;
      const current = generation;

      function select(file) {
        attachment = null;
        send.disabled = true;
        if (!file?.size) return;
        if (file.size > mediaSizes[kind] * 1024 * 1024) {
          status.textContent = `Choose a file up to ${mediaSizes[kind]} MB.`;
          return;
        }
        attachment = file;
        status.textContent = '';
        send.disabled = false;
      }
      const fileInput = dialog.querySelector('input[type=file]');
      if (fileInput) fileInput.onchange = () => {
        const file = fileInput.files[0];
        if (!file) return;
        const type = {mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm'}[file.name.split('.').at(-1).toLowerCase()];
        select(file.type || !type ? file : new Blob([file], {type}));
      };

      const record = dialog.querySelector('[data-record]');
      if (record) record.onclick = async () => {
        if (recorder?.state === 'recording') { recorder.stop(); return; }
        record.disabled = true;
        send.disabled = true;
        const preview = dialog.querySelector('audio');
        if (url) {
          preview.pause();
          preview.removeAttribute('src');
          preview.load();
          URL.revokeObjectURL(url);
          url = null;
        }
        preview.hidden = true;
        try {
          const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
          const mimeType = types.find(type => window.MediaRecorder?.isTypeSupported(type));
          if (!navigator.mediaDevices?.getUserMedia || !mimeType) throw new Error('Voice recording is unavailable in this browser.');
          const input = await navigator.mediaDevices.getUserMedia({audio:true});
          if (current !== generation || !dialog.open) { input.getTracks().forEach(track => track.stop()); return; }
          stream = input;
          recorder = new MediaRecorder(input, {mimeType, audioBitsPerSecond:96000});
          const chunks = [];
          recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
          recorder.onstop = () => {
            input.getTracks().forEach(track => track.stop());
            clearTimeout(recordingLimit);
            if (current !== generation || !dialog.open) return;
            const audio = dialog.querySelector('audio');
            select(new Blob(chunks, {type:mimeType.split(';')[0]}));
            if (url) URL.revokeObjectURL(url);
            audio.hidden = !attachment;
            if (attachment) audio.src = url = URL.createObjectURL(attachment);
            else audio.removeAttribute('src');
            record.textContent = 'Record again';
            record.disabled = false;
          };
          recorder.start();
          status.textContent = 'Recording…';
          record.textContent = 'Stop recording';
          record.disabled = false;
          recordingLimit = setTimeout(() => { if (recorder?.state === 'recording') recorder.stop(); }, 120000);
        } catch(error) {
          if (current !== generation || !dialog.open) return;
          stream?.getTracks().forEach(track => track.stop());
          status.textContent = error.name === 'NotAllowedError' ? 'Allow microphone access to record a voice note.' : error.message;
          send.disabled = !attachment;
          record.disabled = false;
        }
      };
      send.onclick = async () => {
        if (!attachment || sending) return;
        sending = true;
        for (const input of [send, close, fileInput, record]) if (input) input.disabled = true;
        status.textContent = 'Sending…';
        try {
          const message = await transport.send(thread, kind, attachment, anonymous);
          if (current === generation && dialog.open) {
            dialog.close();
            onSent(thread, message);
          }
        } catch(error) {
          status.textContent = error.message;
        } finally {
          sending = false;
          for (const input of [send, close, fileInput, record]) if (input) input.disabled = false;
        }
      };
    }

    return {play, compose, syncPlayback, destroy:() => { release(); dialog.remove(); }};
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
    const welcome = pane.innerHTML;
    const search = host.querySelector('input[type=search]');
    const filters = [...host.querySelectorAll('[data-chat-filter]')];
    list.innerHTML = '<div class="chat-empty" role="status">Loading chats…</div>';
    let expiryTimer;
    const isExpired = row => row.media?.expires_at != null && row.media.expires_at <= Date.now();
    const media = config.media && mediaDialog(host, config.media, (thread, message) => {
      if (dead) return;
      rows.push({...message, peer_type:thread.type, peer_id:thread.id, peer_name:thread.name,
        peer_image_url:thread.image, is_outgoing:true, unread:false});
      remember();
      build();
      if (selected === thread.key && host.classList.contains('chat-is-open')) open(thread.key);
      refresh();
    }, (id, expires) => {
      const row = rows.find(message => message.media?.id === id);
      if (row) row.media.expires_at = expires;
      scheduleExpiry();
    }, expireRows);

    function expireRows() {
      remember();
      build();
      if (selected && host.classList.contains('chat-is-open')) open(selected);
    }
    function scheduleExpiry() {
      clearTimeout(expiryTimer);
      const next = rows.reduce((deadline, row) => Math.min(deadline, row.media?.expires_at ?? Infinity), Infinity);
      if (Number.isFinite(next)) expiryTimer = setTimeout(expireRows, Math.max(0, next - Date.now()));
    }

    const keyFor=r=>r.review_only?`review:${[r.sender_type+':'+(r.sender_id??'anonymous-'+r.id),r.recipient_type+':'+r.recipient_id].sort().join('|')}`:`${r.peer_type}:${r.peer_id??('anonymous-'+r.id)}`;
    function build() {
      rows = rows.filter(row => !isExpired(row));
      media?.syncPlayback(rows);
      scheduleExpiry();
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
          ${m.media && media && !t.review
            ? `<button type="button" class="chat-open-media" data-open-media="${esc(m.media.id)}">
                 ${icon('play')} <span>${mediaLabels[m.media.kind]}</span>
                 <span class="chat-sr-only">. Open attachment</span></button>`
            : `<p>${esc(m.content)}</p>`}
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
        ${media ? `<div class="chat-media-tools">
          <button type="button" data-compose-media="voice">${icon('mic')} Voice note</button>
          <button type="button" data-compose-media="video">${icon('video')} Video</button>
        </div>` : ''}
        ${config.anonymous ? `<label class="chat-anonymous">
          <input name="anonymous" type="checkbox" ${draft.anonymous ? 'checked' : ''}> <span>Send anonymously</span>
          <small>Your name and photo will be hidden. Personal replies are unavailable.</small>
        </label>` : ''}
      </form>`;
    }
    function open(key, focus = false) {
      const t = threads.get(key);
      if (!t) {
        selected = null;
        host.classList.remove('chat-is-open');
        pane.innerHTML = welcome;
        return;
      }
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
      pane.querySelectorAll('[data-compose-media]').forEach(button => button.onclick = () => {
        media.compose(t, button.dataset.composeMedia, !!pane.querySelector('[name=anonymous]')?.checked);
      });
      pane.querySelectorAll('[data-open-media]').forEach(button => button.onclick = () => {
        const item = t.messages.find(message => message.media?.id === button.dataset.openMedia);
        if (item && !isExpired(item)) media.play(item.media);
      });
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
      try {const showPreview=preview=>{if(dead||messagesLoaded)return;rows=preview.rows||[];if(preview.contacts)contacts=preview.contacts;build()};showPreview.initial=!messagesLoaded;const result=await config.load(showPreview);if(dead)return;remember();rows=result.rows||[];if(result.contacts)contacts=result.contacts;messagesLoaded=true;const next=JSON.stringify(result);const changed=signature!==next;signature=next;build();if(selected&&(changed||pane.querySelector('[role="status"]'))&&!busy&&host.classList.contains('chat-is-open')){const log=pane.querySelector('.chat-log'),scroll=log?.scrollTop||0,nearEnd=!log||log.scrollHeight-log.scrollTop-log.clientHeight<60;const text=pane.querySelector('textarea'),active=document.activeElement===text,start=text?.selectionStart,end=text?.selectionEnd;open(selected);if(!nearEnd&&pane.querySelector('.chat-log'))pane.querySelector('.chat-log').scrollTop=scroll;if(active){const nextText=pane.querySelector('textarea');nextText?.focus();nextText?.setSelectionRange(start,end)}}status.textContent='';}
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
    const api={refresh,open:(type,id,name,image)=>{const key=`${type}:${id}`;if(!threads.has(key)){contacts.push({type,id,name,image});build()}open(key,true)},destroy:()=>{dead=true;clearInterval(timer);clearTimeout(expiryTimer);media?.destroy();drafts.clear()},get count(){return rows.length}};
    host._arounusChat=api;api.ready=refresh();return api;
  }
  window.ArounusChat={mount,avatar,mediaApi};
})();

window.ArounusChat.installWorkspace = role => {
  const token=sessionStorage.getItem(role+'Token');
  const request=async(path,options={})=>{
    if(role==='admin')return api(path,options);
    const response=await fetch(path,{...options,cache:'no-store',headers:{...options.headers,[role==='student'?'X-Student-Token':'X-Lecturer-Token']:token}});
    if (response.ok && options.rawResponse) return response;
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
      media:ArounusChat.mediaApi(request, '/'+role+'/messages'),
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
