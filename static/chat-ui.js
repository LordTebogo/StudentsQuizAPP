/* Shared private and group conversation view. Drafts stay in memory for this view only. */
(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roleName = type => ({student:'Learner',lecturer:'Tutor',landlord:'Market contact',admin:'Administrator',group:'Group chat'}[type] || 'Private conversation');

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
    photo: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 17 4-4 4 4 4-6 6 7"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    pin: '<path d="m16 3 5 5-3 1-3 5v3l-2 2-8-8 2-2h3l5-3 1-3ZM9 15l-5 5"/>',
    newChat: '<path d="M20 16a2 2 0 0 1-2 2H8l-5 3V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2Z"/><path d="M12 8v6m-3-3h6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6 2.1-2.1"/>',
    group: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2"/>',
    sparkle: '<path d="M12 2l2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5L12 2Z"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/>',
    chat: '<path d="M15 4H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h1v4l5-4h3a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/><path d="M20 9v7a2 2 0 0 1-2 2h-3M8 10h5"/>',
    back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    lock: '<rect x="5.5" y="10" width="13" height="10" rx="2"/><path d="M8.5 10V7a3.5 3.5 0 1 1 7 0v3"/>',
    send: '<path d="m3.5 10 17-6.5-6.5 17-3.5-7-7-3.5Zm7 3.5 5-5"/>',
    pending: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    failed: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5m0 3h.01"/>',
    read: '<path d="m2 12 4 4 9-9m-4 8 2 2 9-9"/>',
    delivered: '<path d="m2 12 4 4 9-9m-4 8 2 2 9-9"/>',
    sent: '<path d="m5 12 4 4L19 6"/>'
  };
  const icon = name => '<svg class="chat-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + icons[name] + '</svg>';

  function avatar(name, url) {
    let safe=''; try { const u=new URL(url,location.origin); if(url && ['http:','https:'].includes(u.protocol))safe=u.href; } catch (_) {}
    const initials=String(name||'?').trim().split(/\s+/).slice(0,2).map(p=>Array.from(p)[0]||'').join('').toUpperCase();
    const tint = Array.from(initials).reduce((sum, char) => sum + char.codePointAt(0), 0) % 4;
    return `<span class="chat-avatar" aria-hidden="true" data-tint="${tint}"><span>${esc(initials)}</span>${safe?`<img src="${esc(safe)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:''}</span>`;
  }

  const mediaLabels = {voice:'Voice note', video:'Video', image:'Photo'};
  const mediaSizes = {voice:4, video:16, image:8};
  function attachmentCrop(width, height, margins) {
    const x = Math.floor(width * margins[0] / 100);
    const y = Math.floor(height * margins[1] / 100);
    return {
      x, y,
      width: Math.max(1, width - x - Math.floor(width * margins[2] / 100)),
      height: Math.max(1, height - y - Math.floor(height * margins[3] / 100))
    };
  }

  function rotateMargins(margins) {
    return [margins[3], margins[0], margins[1], margins[2]];
  }

  function photoEditor(host, changed) {
    const sides = ['Left', 'Top', 'Right', 'Bottom'];
    host.innerHTML = '<canvas class="chat-photo-preview" aria-label="Edited photo preview"></canvas>' +
      '<div class="chat-edit-actions"><button type="button" data-rotate>Rotate 90\u00b0</button>' +
      '<button type="button" data-reset>Reset</button></div><div class="chat-crop-controls">' +
      sides.map(side => '<label><span>' + side + ' <output>0%</output></span>' +
        '<input type="range" min="0" max="90" value="0" aria-label="Crop ' + side.toLowerCase() + '"></label>').join('') + '</div>';
    const canvas = host.querySelector('canvas');
    const drawing = canvas.getContext('2d');
    const sliders = [...host.querySelectorAll('input')];
    const outputs = [...host.querySelectorAll('output')];
    let bitmap, rotated, turns = 0, margins = [0, 0, 0, 0], request = 0;

    function render() {
      if (!rotated || !drawing) return;
      const box = attachmentCrop(rotated.width, rotated.height, margins);
      canvas.width = box.width;
      canvas.height = box.height;
      drawing.fillStyle = '#fff';
      drawing.fillRect(0, 0, box.width, box.height);
      drawing.drawImage(rotated, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
      sliders.forEach((input, index) => {
        input.value = margins[index];
        outputs[index].value = margins[index] + '%';
      });
    }

    function orient() {
      if (!bitmap) return;
      rotated.width = turns % 2 ? bitmap.height : bitmap.width;
      rotated.height = turns % 2 ? bitmap.width : bitmap.height;
      const ctx = rotated.getContext('2d');
      ctx.translate(rotated.width / 2, rotated.height / 2);
      ctx.rotate(turns * Math.PI / 2);
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      render();
    }

    function clear() {
      request++;
      bitmap = rotated = null;
      host.hidden = true;
      changed(false);
    }

    host.querySelector('[data-rotate]').onclick = () => {
      turns = (turns + 1) % 4;
      margins = rotateMargins(margins);
      orient();
    };
    host.querySelector('[data-reset]').onclick = () => {
      turns = 0;
      margins = [0, 0, 0, 0];
      orient();
    };
    sliders.forEach((input, index) => input.oninput = () => {
      margins[index] = Math.min(input.valueAsNumber, 90 - margins[(index + 2) % 4]);
      render();
    });

    return {
      async select(file) {
        clear();
        if (!file) return;
        if (!drawing || !window.createImageBitmap) throw Error('Photo editing is unavailable in this browser.');
        if (file.size > 32 * 1024 * 1024) throw Error('Choose a photo smaller than 32 MB.');
        const current = request;
        let photo;
        try {
          photo = await createImageBitmap(file, {imageOrientation:'from-image'});
          if (current !== request) return;
          const scale = Math.min(1, 1600 / Math.max(photo.width, photo.height));
          bitmap = document.createElement('canvas');
          bitmap.width = Math.max(1, Math.round(photo.width * scale));
          bitmap.height = Math.max(1, Math.round(photo.height * scale));
          bitmap.getContext('2d').drawImage(photo, 0, 0, bitmap.width, bitmap.height);
          rotated = document.createElement('canvas');
          turns = 0;
          margins = [0, 0, 0, 0];
          orient();
          host.hidden = false;
          changed(true);
        } finally { photo?.close(); }
      },
      async prepare() {
        const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .88));
        if (!result?.size || result.type !== 'image/jpeg') throw Error('Could not prepare the photo.');
        return result;
      },
      destroy:clear
    };
  }

  const videoTypes = {mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm'};
  const videoLimit = 16 * 1024 * 1024;

  async function editVideo(file, selection, status, signal) {
    const {Input, Output, ALL_FORMATS, BlobSource, BufferTarget, Mp4OutputFormat, WebMOutputFormat, Conversion}
      = await import('https://cdn.jsdelivr.net/npm/mediabunny@1.62.1/+esm');
    signal.throwIfAborted();
    const input = new Input({source:new BlobSource(file), formats:ALL_FORMATS});
    try {
      const primaryVideo = await input.getPrimaryVideoTrack();
      const primaryAudio = selection.mute ? null : await input.getPrimaryAudioTrack();
      if (!primaryVideo) throw Error('This file has no readable video track.');
      const width = await primaryVideo.getDisplayWidth();
      const targetWidth = Math.max(2, Math.floor(Math.min(960, width) / 2) * 2);
      const bitrate = Math.max(180000, Math.min(1800000, Math.floor(116000000 / (selection.end - selection.start)) - 96000));
      const formats = [
        {format:Mp4OutputFormat, video:'avc', audio:'aac', mime:'video/mp4'},
        {format:WebMOutputFormat, video:'vp8', audio:'opus', mime:'video/webm'}
      ];
      let lastError;
      for (const format of formats) {
        signal.throwIfAborted();
        const output = new Output({format:new format.format(), target:new BufferTarget()});
        let conversion;
        const cancel = () => { conversion?.cancel().catch(() => {}); };
        try {
          conversion = await Conversion.init({
            input, output, tracks:'primary', tags:{},
            trim:{start:selection.start, end:selection.end},
            video:{width:targetWidth, codec:format.video, bitrate, forceTranscode:true},
            audio:selection.mute ? {discard:true} : {codec:format.audio, bitrate:96000, forceTranscode:true}
          });
          if (!conversion.isValid || conversion.discardedTracks.some(({track}) =>
            track.id === primaryVideo.id || (primaryAudio && track.id === primaryAudio.id))) continue;
          signal.throwIfAborted();
          signal.addEventListener('abort', cancel, {once:true});
          conversion.onProgress = progress => {
            status.textContent = 'Preparing video. ' + Math.round(progress * 100) + '%';
          };
          await conversion.execute();
          signal.throwIfAborted();
          if (!output.target.buffer?.byteLength) throw Error('The edited clip was empty.');
          return new Blob([output.target.buffer], {type:format.mime});
        } catch (error) {
          if (signal.aborted) throw error;
          lastError = error;
        } finally { signal.removeEventListener('abort', cancel); }
      }
      throw Error('Could not edit this clip in this browser. Try a shorter clip or a different video.', {cause:lastError});
    } finally { input.dispose(); }
  }

  function videoSelection(duration, start, end, mute) {
    if (![duration, start, end].every(Number.isFinite) || duration <= 0 ||
        start < 0 || end > duration || end <= start) throw Error('Choose a valid video selection.');
    return {start, end, mute};
  }

  function videoEditor(host, changed, status) {
    host.innerHTML = '<video controls playsinline preload="metadata"></video>' +
      '<div class="chat-trim-controls"><label><span>Start <output></output></span><input data-start type="range" value="0" min="0" step="any" aria-label="Trim start"></label>' +
      '<label><span>End <output></output></span><input data-end type="range" min="0" step="any" aria-label="Trim end"></label></div>' +
      '<div class="chat-edit-actions"><button type="button" data-sample>Play selection</button>' +
      '<label class="chat-video-mute"><input type="checkbox"> Mute sound</label></div>';
    const video = host.querySelector('video');
    const sliders = [...host.querySelectorAll('input[type=range]')];
    const [start, end] = sliders;
    const outputs = [...host.querySelectorAll('output')];
    const mute = host.querySelector('input[type=checkbox]');
    let duration, url, file, pending, activePreview = false, request = 0;
    function displayRange() {
      sliders.forEach((slider, i) => {
        outputs[i].value = slider.valueAsNumber.toFixed(1) + ' s';
        slider.setAttribute('aria-valuetext', outputs[i].value);
      });
    }
    function clear() {
      request++;
      pending?.abort();
      pending = null;
      activePreview = false;
      if (url) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
      }
      url = null;
      file = null;
      duration = null;
      host.hidden = true;
      changed(false);
    }
    start.oninput = () => {
      video.pause();
      start.value = Math.min(start.valueAsNumber, end.valueAsNumber - Math.min(.25, duration));
      video.currentTime = start.valueAsNumber;
      displayRange();
    };
    end.oninput = () => {
      video.pause();
      end.value = Math.max(end.valueAsNumber, start.valueAsNumber + Math.min(.25, duration));
      video.currentTime = Math.max(start.valueAsNumber, end.valueAsNumber - .08);
      displayRange();
    };
    mute.onchange = () => { video.muted = mute.checked; };
    video.ontimeupdate = () => {
      if (activePreview && video.currentTime >= end.valueAsNumber) {
        video.pause();
        activePreview = false;
        video.currentTime = start.valueAsNumber;
      }
    };
    host.querySelector('[data-sample]').onclick = () => {
      activePreview = true;
      video.currentTime = start.valueAsNumber;
      video.play().catch(() => { status.textContent = 'Could not play this selection.'; });
    };
    return {
      async select(next) {
        clear();
        if (!next) return;
        const mime = Object.values(videoTypes).includes(next.type) ? next.type :
          videoTypes[next.name.split('.').pop().toLowerCase()];
        if (!mime) throw Error('Choose an MP4, MOV or WebM video.');
        if (next.size > 128 * 1024 * 1024) throw Error('Choose a video smaller than 128 MB.');
        const current = request;
        pending = new AbortController();
        const signal = pending.signal;
        file = mime === next.type ? next : new Blob([next], {type:mime});
        await new Promise((resolve, reject) => {
          let timer;
          const load = () => finish(resolve);
          const error = () => finish(() => reject(Error('This browser could not preview the video.')));
          const abort = () => finish(() => reject(signal.reason));
          function finish(done) {
            clearTimeout(timer);
            video.removeEventListener('loadedmetadata', load);
            video.removeEventListener('error', error);
            signal.removeEventListener('abort', abort);
            done();
          }
          video.addEventListener('loadedmetadata', load);
          video.addEventListener('error', error);
          signal.addEventListener('abort', abort, {once:true});
          timer = setTimeout(error, 15000);
          video.src = url = URL.createObjectURL(file);
        });
        if (current !== request) return;
        duration = video.duration;
        if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth) throw Error('This video has no readable preview.');
        sliders.forEach(input => { input.max = duration; });
        start.value = 0;
        end.value = duration;
        mute.checked = video.muted = false;
        displayRange();
        host.hidden = false;
        changed(true);
      },
      async prepare() {
        const selection = videoSelection(duration, start.valueAsNumber, end.valueAsNumber, mute.checked);
        video.pause();
        if (!selection.mute && selection.start === 0 && selection.end === duration && file.size <= videoLimit) return file;
        status.textContent = 'Preparing edited video.';
        return editVideo(file, selection, status, pending.signal);
      },
      destroy:clear
    };
  }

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
    let generation = 0, url, expiration, controller, recorder, stream, recordingLimit, playingId, editor, sending = false;

    function release() {
      generation++;
      playingId = null;
      controller?.abort();
      controller = null;
      editor?.destroy();
      editor = null;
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
      status.textContent = 'Opening.';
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
        const photo = media.kind === 'image';
        const player = document.createElement(photo ? 'img' : media.kind === 'voice' ? 'audio' : 'video');
        if (photo) {
          player.className = 'chat-photo-preview';
          player.alt = 'Photo attachment';
        } else {
          player.controls = true;
          player.playsInline = true;
          player.setAttribute('controlsList', 'nodownload');
        }
        player.src = url;
        dialog.querySelector('[data-media-player]').append(player);
        status.textContent = '';
        player.addEventListener('error', () => { status.textContent = 'This attachment could not open on this device.'; });
        if (expires !== null) {
          expiration = setTimeout(endPlayback, Math.max(0, expires - Date.now()));
        }
        if (!photo) {
          player.focus();
          player.play().catch(() => {});
        }
      } catch (error) {
        if (current === generation && dialog.open) status.textContent = error.message;
      }
    }

    function compose(thread, kind, anonymous) {
      const voice = kind === 'voice';
      const image = kind === 'image';
      const title = voice ? 'Record a voice note' : image ? 'Edit photo' : 'Edit video';
      const status = panel(title, voice
        ? '<button type="button" data-record>Start recording</button><audio controls hidden></audio>'
        : '<label>' + (image ? 'Choose a photo' : 'Choose an MP4, MOV or WebM video') +
          '<input type="file" accept="' + (image ? 'image/*' : 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm') +
          '"></label><div class="chat-attachment-editor" data-attachment-editor hidden></div>');
      status.insertAdjacentHTML('beforebegin', '<p>Disappears 3 hours after the recipient opens it.</p>' +
        '<button type="button" class="chat-media-send" disabled>Send ' + mediaLabels[kind].toLowerCase() + '</button>');
      const send = dialog.querySelector('.chat-media-send');
      const close = dialog.querySelector('[data-media-close]');
      let attachment, selection = 0, preparing = false;
      const current = generation;
      const limit = mediaSizes[kind] * 1024 * 1024;

      function select(file) {
        attachment = null;
        send.disabled = true;
        if (!file?.size) return;
        if (file.size > limit) {
          status.textContent = 'Choose a file up to ' + mediaSizes[kind] + ' MB.';
          return;
        }
        attachment = file;
        status.textContent = '';
        send.disabled = false;
      }
      const fileInput = dialog.querySelector('input[type=file]');
      const editorHost = dialog.querySelector('[data-attachment-editor]');
      if (fileInput) {
        const changed = ready => { send.disabled = !ready; };
        const active = image ? photoEditor(editorHost, changed) : videoEditor(editorHost, changed, status);
        editor = active;
        fileInput.onchange = async () => {
          const selected = ++selection;
          status.textContent = fileInput.files[0] ? 'Opening preview.' : '';
          try {
            await active.select(fileInput.files[0]);
            if (selected === selection && generation === current) status.textContent = '';
          } catch(error) {
            if (selected === selection && generation === current) status.textContent = error.message || 'Could not open this file.';
          }
        };
      }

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
          status.textContent = 'Recording.';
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
        if (preparing || sending || send.disabled) return;
        const active = editor;
        const fields = [send, fileInput, record, ...(editorHost?.querySelectorAll('button, input') || [])].filter(Boolean);
        preparing = true;
        fields.forEach(input => { input.disabled = true; });
        try {
          const output = active ? await active.prepare() : attachment;
          if (current !== generation || !dialog.open) return;
          if (!output?.size) return;
          if (output.size > limit) {
            throw Error(kind === 'video' ? 'The edited video exceeds 16 MB. Select a shorter clip.' :
              'The attachment exceeds the allowed size.');
          }
          sending = true;
          close.disabled = true;
          status.textContent = 'Sending.';
          const message = await transport.send(thread, kind, output, anonymous);
          if (current === generation && dialog.open) {
            dialog.close();
            onSent(thread, message);
          }
        } catch(error) {
          if (current === generation && dialog.open) status.textContent = error.message || 'Could not send this attachment.';
        } finally {
          preparing = false;
          sending = false;
          if (current === generation && dialog.open) {
            close.disabled = false;
            fields.forEach(input => { input.disabled = false; });
          }
        }
      };
    }

    return {play, compose, syncPlayback, destroy:() => { release(); dialog.remove(); }};
  }

  function mount(host, config) {
    host._arounusChat?.destroy();
    let rows=[],contacts=[],selected=null,filter='',unreadOnly=false,busy=false,loading=false,dead=false,timer,signature='',messagesLoaded=false;
    let syncRevision='',lastDirectoryRefresh=0,deliverySending=false,sendRevision=0;
    const drafts=new Map(),readPending=new Set(),pending=new Map(); let threads=new Map();
    const groupCache=new Map(), groupLoading=new Set();
    let groupSyncBusy=false;
    let pins=new Set(),pinRevision=0,pinsReady=false;const pinBusy=new Set();
    host.classList.add('arounus-chat');
    host.classList.toggle('chat-connect',!!config.connect);

    host.innerHTML = `
      <aside class="chat-sidebar" aria-label="Conversations">
        <div class="chat-list-heading">
          <h3>${config.connect ? 'Connect' : 'Chats'}</h3>
          <button type="button" class="chat-refresh" aria-label="Refresh conversations" title="Refresh conversations">${icon('refresh')}</button>
        </div>
        ${config.connect ? `<div class="chat-shortcuts">
          <button type="button" data-new-chat class="chat-shortcut chat-shortcut-new">${icon('newChat')}<span>New chat</span></button>
          <button type="button" data-group-chats class="chat-shortcut chat-shortcut-group">${icon('group')}<span>Group chats</span></button>
        </div>` : ''}
        <label class="chat-search">
          ${icon('search')}
          <input type="search" placeholder="${config.connect ? 'Search names or module codes' : 'Search chats'}" aria-label="Search people, module codes or messages">
        </label>
        <div class="chat-filters" aria-label="Filter chats" role="group">
          <button type="button" class="chat-filter" data-chat-filter="all" aria-pressed="true">All chats</button>
          <button type="button" class="chat-filter" data-chat-filter="unread" aria-pressed="false">Unread</button>
          ${config.openRobot?`<button type="button" class="chat-study-buddy" title="Module robot and live sessions" aria-label="Study buddy: module robot and live sessions">${icon('sparkle')}<span>Study buddy</span></button>`:''}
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
    let peopleDialog=null;
    let updatePeopleDialog=()=>{};
    function openNewChat(){
      if(peopleDialog?.open)return;
      const dialog=document.createElement('dialog');
      dialog.className='chat-people-dialog';
      dialog.setAttribute('aria-label','New chat');
      dialog.innerHTML='<div class="chat-dialog-heading"><h2>New chat</h2><button type="button" data-close aria-label="Close new chat">x</button></div><input type="search" placeholder="Search names or module codes" aria-label="Search registered people"><div class="chat-people-results"></div>';
      document.body.append(dialog);
      peopleDialog=dialog;
      const input=dialog.querySelector('input'),results=dialog.querySelector('.chat-people-results');
      updatePeopleDialog=()=>{
        const query=input.value.trim().toLocaleLowerCase();
        const people=contacts.filter(p=>['student','lecturer','admin'].includes(p.type)&&
          (p.name+' '+roleName(p.type)+' '+(p.module_codes||[]).join(' ')).toLocaleLowerCase().includes(query))
          .sort((a,b)=>a.name.localeCompare(b.name));
        results.innerHTML=people.map(p=>`<button type="button" class="chat-person-row" data-person="${esc(p.type+':'+p.id)}">${avatar(p.name,p.image)}<span><strong>${esc(p.name)}</strong><small>${esc(roleName(p.type))}</small></span></button>`).join('')||
          '<p class="chat-people-empty">'+(messagesLoaded?'No registered people match your search.':'Loading registered people.')+'</p>';
      };
      input.addEventListener('input',updatePeopleDialog);
      results.addEventListener('click',event=>{
        const person=event.target.closest('[data-person]');
        if(!person)return;
        dialog.close();
        open(person.dataset.person,true);
      });
      dialog.querySelector('[data-close]').onclick=()=>dialog.close();
      dialog.addEventListener('close',()=>{dialog.remove();peopleDialog=null;updatePeopleDialog=()=>{};},{once:true});
      updatePeopleDialog();dialog.showModal();input.focus();
      refresh();
    }
    host.querySelector('[data-new-chat]')?.addEventListener('click',openNewChat);
    host.querySelector('[data-group-chats]')?.addEventListener('click',()=>config.openGroups?.());
    host.querySelector('.chat-study-buddy')?.addEventListener('click',()=>config.openRobot?.());
    list.innerHTML = '<div class="chat-empty" role="status">Loading chats.</div>';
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

    const keyFor=r=>r.review_only?`review:${[r.sender_type+':'+(r.sender_id??'anonymous-'+r.id),r.recipient_type+':'+r.recipient_id].sort().join('|')}`:`${r.peer_type}:${r.peer_type==='admin'?0:r.peer_id??('anonymous-'+r.id)}`;
    const canPin=t=>pinsReady&&!!config.setPin&&!t.review&&(t.type==='admin'||t.id!=null)&&['student','lecturer','landlord','admin','group'].includes(t.type);
    const pinKey=t=>`${t.type}:${t.type==='admin'?0:t.id}`;
    function applyPins(values,revision){if(Array.isArray(values)&&revision===pinRevision&&!pinBusy.size){pins=new Set(values.map(p=>`${p.peer_type}:${p.peer_id}`));pinsReady=true;}}
    function syncHeaderPin(){
      const t=threads.get(selected),button=pane.querySelector('[data-header-pin]');
      if(!t||!button)return;
      const pinned=pins.has(pinKey(t));
      button.classList.toggle('is-pinned',pinned);
      button.setAttribute('aria-pressed',String(pinned));
      button.setAttribute('aria-label',`${pinned?'Unpin':'Pin'} ${t.name}`);
      button.disabled=pinBusy.has(pinKey(t));
    }
    async function togglePin(t){
      if(!canPin(t))return;const key=pinKey(t);if(pinBusy.has(key))return;pinBusy.add(key);pinRevision++;drawList();
      try{const pinned=!pins.has(key);await config.setPin(t.type,t.type==='admin'?0:t.id,pinned);if(pinned)pins.add(key);else pins.delete(key);status.textContent='';}
      catch(error){status.textContent=error.message||'The pin could not be saved.';}
      finally{pinBusy.delete(key);pinRevision++;if(!dead){drawList();syncHeaderPin();}}
    }
    function build() {
      rows = rows.filter(row => !isExpired(row));
      media?.syncPlayback(rows);
      scheduleExpiry();
      threads=new Map();
      contacts.forEach(c=>{
        const key=`${c.type}:${c.id}`,t={...c,key,messages:[],unread:0};
        const detail=c.type==='group'&&groupCache.get(key);
        if(detail?.group){
          t.messages=[...detail.items];
          const latest=t.messages[t.messages.length-1];
          if(latest&&(!t.latest||String(latest.created_at)>=String(t.latest.created_at)))t.latest=latest;
        }
        threads.set(key,t);
      });
      [...rows,...pending.values()].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||a.id-b.id).forEach(r=>{
        const key=keyFor(r);let t=threads.get(key);
        if(!t){t={key,type:r.peer_type,id:r.peer_type==='admin'?0:r.peer_id,name:r.peer_name||'Arounus contact',image:r.peer_image_url,messages:[],unread:0,review:r.review_only};threads.set(key,t)}
        t.messages.push(r);t.unread+=r.unread_count??(r.unread?1:0);t.latest=r;
        if(r.peer_image_url)t.image=r.peer_image_url;
      });
      drawList();
      if(peopleDialog?.open)updatePeopleDialog();
    }

    function drawList() {
      const focusedKey = document.activeElement?.dataset.chatKey;
      const focusedPin = document.activeElement?.dataset.pinKey;
      const all = [...threads.values()].sort((a,b) =>
        Number(canPin(b)&&pins.has(pinKey(b)))-Number(canPin(a)&&pins.has(pinKey(a))) ||
        (Date.parse(b.latest?.created_at||'')||0)-(Date.parse(a.latest?.created_at||'')||0) || a.name.localeCompare(b.name));
      const matches = all.filter(t => (!unreadOnly || t.unread) &&
        (t.name + ' ' + roleName(t.type) + ' ' + (t.module_codes || []).join(' ') + ' ' + (t.latest?.content||'') + ' ' + t.messages.map(m => m.content).join(' ')).toLocaleLowerCase().includes(filter));
      if (matches.length) {
        let section='';
        list.innerHTML = matches.map(t => {
          const nextSection=canPin(t)&&pins.has(pinKey(t))?'Pinned':t.latest?.created_at?'Recent':'People and groups';
          const label=config.connect&&nextSection!==section?`<div class="chat-section-title">${nextSection}</div>`:'';
          section=nextSection;
          return label+`
          <div class="chat-contact-line">
          <button type="button" class="chat-contact ${t.key === selected ? 'is-selected' : ''}"
            data-chat-key="${esc(t.key)}" aria-pressed="${t.key === selected}">
            ${avatar(t.name, t.image)}
            <span class="chat-contact-copy">
              <span class="chat-contact-top">
                <strong>${esc(t.name)}</strong>
                ${t.latest ? `<time datetime="${esc(t.latest.created_at)}">${esc(dayLabel(t.latest.created_at, true))}</time>` : ''}
              </span>
              <span class="chat-contact-bottom">
                <span>${esc(t.latest?.content ? (t.latest.is_outgoing ? 'You: ' : '') + t.latest.content : t.type==='group' ? `${t.member_count||0} members` : roleName(t.type))}</span>
                ${t.unread ? `<span class="chat-unread" aria-label="${t.unread} unread messages">${t.unread}</span>` : ''}
              </span>
            </span>
          </button>${canPin(t)?`<button class="chat-pin ${pins.has(pinKey(t))?'is-pinned':''}" type="button" data-pin-key="${esc(t.key)}" aria-pressed="${pins.has(pinKey(t))}" aria-label="${pins.has(pinKey(t))?'Unpin':'Pin'} ${esc(t.name)}" title="${pins.has(pinKey(t))?'Unpin chat':'Pin chat'}" ${pinBusy.has(pinKey(t))?'disabled':''}>${icon('pin')}</button>`:''}</div>`;
        }).join('');
      } else if (!messagesLoaded) {
        list.innerHTML = '<div class="chat-empty" role="status">Loading chats.</div>';
      } else {
        const [title, help] = filter ? ['No matching chats', 'Try another name or module code.'] :
          unreadOnly ? ["You're all caught up", 'New unread chats will appear here.'] :
          config.connect ? ['No registered people found', 'Refresh to try again.'] : ['No conversations yet', 'Messages will appear here when someone gets in touch.'];
        list.innerHTML = `<div class="chat-empty"><strong>${title}</strong><p>${help}</p></div>`;
      }
      if (focusedKey) {
        const contact = [...list.querySelectorAll('[data-chat-key]')].find(button => button.dataset.chatKey === focusedKey);
        (contact || filters.find(button => button.getAttribute('aria-pressed') === 'true'))?.focus({preventScroll:true});
      } else if (focusedPin) {
        const pin = [...list.querySelectorAll('[data-pin-key]')].find(button => button.dataset.pinKey === focusedPin);
        pin?.focus({preventScroll:true});
      }
    }
    function remember() { const text=pane.querySelector('textarea'); if(text&&selected)drafts.set(selected,{text:text.value,anonymous:!!pane.querySelector('[name=anonymous]')?.checked}); }
    function canReply(t) { if(t.type==='group')return !!config.groupSend&&!!groupCache.get(t.key)?.group; return !t.review && (t.id!=null || t.type==='admin') && (!config.canReply || config.canReply(t)); }
    async function markRead(t) {
      if(t.type==='group'||document.hidden||!host.classList.contains('chat-is-open')||!host.getClientRects().length||!messagesLoaded||!t.unread||!config.read||readPending.has(t.key))return;
      readPending.add(t.key);
      const unread=t.messages.filter(m=>m.unread);
      try { for(let i=0;i<unread.length;i+=500)await config.read(t,unread.slice(i,i+500)); const ids=new Set(unread.map(m=>m.id));rows.forEach(m=>{if(ids.has(m.id))m.unread=false}); const current=threads.get(t.key);if(current)current.unread=current.messages.filter(m=>m.unread).length;drawList();Promise.resolve(config.onRead?.()).catch(()=>{}); }
      catch (_) { status.textContent='Read status could not update. It will retry when this chat opens again.'; }
      finally {readPending.delete(t.key)}
    }

    async function acknowledgeDelivery(items) {
      if(!config.delivered||deliverySending||dead||document.hidden)return;
      const ids=[...new Set(items.map(m=>Number(m.id)).filter(id=>Number.isInteger(id)&&id>0))];
      if(!ids.length)return;
      deliverySending=true;
      try { for(let i=0;i<ids.length;i+=500)await config.delivered(ids.slice(i,i+500)); }
      catch (_) { /* The server keeps unacknowledged messages available for the next sync. */ }
      finally { deliverySending=false; }
    }

    function renderTimeline(t) {
      if(t.type==='group'){
        const detail=groupCache.get(t.key);
        if(!detail?.group)return detail?.error?'<div class="chat-empty" role="alert">'+esc(detail.error)+' <button type="button" class="chat-group-retry">Try again</button></div>':'<div class="chat-empty" role="status">Loading group messages.</div>';
      } else if (!messagesLoaded) return '<div class="chat-empty" role="status">Loading messages.</div>';
      if (!t.messages.length) return '<div class="chat-empty">Send a message to start the conversation.</div>';
      let previousDay = '';
      return t.messages.map(m => {
        const day = dayLabel(m.created_at);
        const divider = day && day !== previousDay ? `<div class="chat-day">${esc(day)}</div>` : '';
        previousDay = day;
        const [state, symbol] = m.pending ? ['Sending', 'pending'] : m.failed ? ['Failed to send', 'failed'] :
          m.read_at ? ['Seen', 'read'] : m.delivered_at ? ['Delivered', 'delivered'] : ['Sent', 'sent'];
        return `${divider}<article class="chat-bubble ${m.is_outgoing ? 'chat-sent' : 'chat-received'}"
          ${m.local_key ? `data-local-key="${esc(m.local_key)}"` : ''}>
          ${t.review || (t.type==='group'&&!m.is_outgoing) ? `<strong class="chat-sender-name">${esc(m.sender_name||'Group member')}</strong>` : ''}
          ${m.media && media && !t.review
            ? `<button type="button" class="chat-open-media" data-open-media="${esc(m.media.id)}">
                 ${icon('play')} <span>${mediaLabels[m.media.kind]}</span>
                 <span class="chat-sr-only">. Open attachment</span></button>`
            : `<p>${esc(m.content)}</p>`}
          <div class="chat-meta">
            ${m.is_anonymous ? '<span>Anonymous \u00b7</span>' : ''}
            <time datetime="${esc(m.created_at)}">${esc(date(m.created_at))}</time>
            ${m.is_outgoing && (t.type!=='group'||m.pending||m.failed) ? `<span class="chat-delivery" data-state="${state}" title="${state}">${icon(symbol)}<span>${state}</span></span>` : ''}
          </div>
        </article>`;
      }).join('');
    }
    function renderComposer(t, draft) {
      if (!canReply(t)) {
        if(t.type==='group')return '<p class="chat-read-only">Open the group before sending a message.</p>';
        const text = t.review ? 'This conversation is available for review.' :
          t.id == null ? "This sender's identity is private. Personal replies are unavailable." :
          'Replies are unavailable for this contact.';
        return `<p class="chat-read-only">${text}</p>`;
      }
      return `<form class="chat-composer">
        <label class="chat-input-label"><span class="chat-sr-only">Message ${esc(t.name)}</span>
          <textarea name="message" rows="1" maxlength="2000" placeholder="Write a message." required>${esc(draft.text || '')}</textarea>
        </label>
        <button type="submit" class="chat-send">${icon('send')}<span class="chat-send-label">Send<span class="chat-sr-only"> message</span></span></button>
        ${media && t.type!=='group' ? `<div class="chat-media-tools">
          <button type="button" data-compose-media="voice">${icon('mic')} Voice note</button>
          <button type="button" data-compose-media="video">${icon('video')} Video</button>
          <button type="button" data-compose-media="image">${icon('photo')} Photo</button>
        </div>` : ''}
        ${config.anonymous && t.type!=='group' ? `<label class="chat-anonymous">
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
      if(t.type==='group'&&!config.groupDetail&&config.openGroup){remember();selected=null;host.classList.remove('chat-is-open');pane.innerHTML=welcome;drawList();config.openGroup(t.id);return;}
      if (selected !== key) remember();
      selected = key;
      host.classList.add('chat-is-open');
      drawList();
      const status = t.review ? 'Conversation review' : [t.type==='group'?`${t.member_count??groupCache.get(t.key)?.group?.member_count??0} members`:roleName(t.type), ...(t.module_codes || [])].join(' \u00b7 ');
      pane.innerHTML = `
        <header class="chat-header">
          <button class="chat-back" type="button" aria-label="Back to conversations">${icon('back')}</button>
          ${avatar(t.name, t.image)}
          <div><h3 tabindex="-1">${esc(t.name)}</h3><p title="${esc(status)}" aria-label="${esc(status)}">${esc(status)}</p></div>
          ${t.type==='group'?`<button class="chat-group-settings-button" type="button" data-group-settings aria-label="Group settings" title="Group settings">${icon('settings')}</button>`:t.review ? '' : `<span class="chat-private" aria-label="Private conversation">${icon('lock')}<span>Private</span></span>`}${canPin(t)?`<button type="button" class="chat-pin ${pins.has(pinKey(t))?'is-pinned':''}" data-header-pin aria-pressed="${pins.has(pinKey(t))}" aria-label="${pins.has(pinKey(t))?'Unpin':'Pin'} ${esc(t.name)}">${icon('pin')}</button>`:''}
        </header>
        <div class="chat-log" role="log" aria-label="Conversation with ${esc(t.name)}" tabindex="0">${renderTimeline(t)}</div>
        ${renderComposer(t, drafts.get(key) || {})}`;
      pane.querySelector('.chat-back').addEventListener('click', () => {
        remember();
        host.classList.remove('chat-is-open');
        (list.querySelector('[aria-pressed=true]') || filters.find(button => button.getAttribute('aria-pressed') === 'true'))?.focus();
      });
      pane.querySelector('form')?.addEventListener('submit', send);
      pane.querySelector('[data-header-pin]')?.addEventListener('click',()=>togglePin(t));
      pane.querySelector('[data-group-settings]')?.addEventListener('click',()=>config.groupSettings?.(t.id));
      pane.querySelector('.chat-group-retry')?.addEventListener('click',()=>loadGroup(t,true));
      pane.querySelectorAll('[data-compose-media]').forEach(button => button.onclick = () => {
        media.compose(t, button.dataset.composeMedia, !!pane.querySelector('[name=anonymous]')?.checked);
      });
      bindTimelineMedia(t);
      pane.querySelector('textarea')?.addEventListener('input', remember);
      pane.querySelector('[name=anonymous]')?.addEventListener('change', remember);
      const sendButton = pane.querySelector('.chat-send');
      if (sendButton) sendButton.disabled = busy;
      const log = pane.querySelector('.chat-log');
      log.scrollTop = log.scrollHeight;
      if (focus) pane.querySelector('h3').focus();
      markRead(t);
      if(t.type==='group'&&!groupCache.has(t.key))loadGroup(t);
    }
    async function send(event) {
      event.preventDefault();if(busy)return;
      const t=threads.get(selected),form=event.currentTarget,text=form.elements.message.value.trim();if(!text)return;
      const key=selected,anonymous=!!form.elements.anonymous?.checked,localKey=`local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const local={local_key:localKey,id:localKey,peer_type:t.type,peer_id:t.id,peer_name:t.name,peer_image_url:t.image,
        content:text,is_outgoing:true,is_anonymous:anonymous,created_at:new Date().toISOString(),pending:true};
      for(const [oldKey,item] of pending)if(item.failed&&keyFor(item)===key&&item.content===text)pending.delete(oldKey);
      busy=true;sendRevision++;drafts.set(key,{text:'',anonymous});form.elements.message.value='';pending.set(localKey,local);build();if(selected===key)open(key);status.textContent='';
      try {
        const sent=t.type==='group'?await config.groupSend(t.id,text):await config.send(t,text,anonymous);
        pending.delete(localKey);sendRevision++;
        if(t.type==='group'){
          const detail=groupCache.get(key);
          if(detail?.group){detail.items=[...detail.items.filter(row=>row.id!==sent.id),{...sent,is_outgoing:true}];detail.revision='';}
        }else{
          rows=rows.filter(row=>row.id!==sent.id);
          rows.push({...sent,peer_type:t.type,peer_id:t.id,peer_name:t.name,peer_image_url:t.image,is_outgoing:true,unread:false});
        }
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
    function bindTimelineMedia(t) {
      pane.querySelectorAll('[data-open-media]').forEach(button => button.onclick = () => {
        const item = t.messages.find(message => message.media?.id === button.dataset.openMedia);
        if (item && !isExpired(item)) media.play(item.media);
      });
    }
    function updateTimeline() {
      if(!selected||!host.classList.contains('chat-is-open'))return;
      const t=threads.get(selected),log=pane.querySelector('.chat-log');
      if(!t||!log)return;
      const scroll=log.scrollTop, nearEnd=log.scrollHeight-log.scrollTop-log.clientHeight<60;
      log.innerHTML=renderTimeline(t);bindTimelineMedia(t);
      log.scrollTop=nearEnd?log.scrollHeight:scroll;
      markRead(t);
    }
    function applyGroupDetail(t,detail){
      const group=detail.group;
      groupCache.set(t.key,{...detail,items:detail.items||[],revision:''});
      const c=contacts.find(c=>c.type==='group'&&String(c.id)===String(t.id));
      if(c)Object.assign(c,{name:group.name,member_count:group.member_count,module_codes:group.module_code?[group.module_code]:[]});
      else contacts.push({type:'group',id:t.id,name:group.name,member_count:group.member_count,module_codes:group.module_code?[group.module_code]:[]});
      build();
      if(selected===t.key&&host.classList.contains('chat-is-open')){remember();open(t.key);}
    }
    async function loadGroup(t,force=false){
      if(!config.groupDetail||dead||groupLoading.has(t.key)||(!force&&groupCache.has(t.key)))return;
      groupLoading.add(t.key);const generation=sendRevision;
      try{
        const detail=await config.groupDetail(t.id);
        if(!dead&&threads.has(t.key)&&generation===sendRevision)applyGroupDetail(t,detail);
      }catch(error){
        if(!dead&&threads.has(t.key)&&!groupCache.get(t.key)?.group){groupCache.set(t.key,{error:error.message||'Could not load group messages.'});if(selected===t.key&&host.classList.contains('chat-is-open'))open(t.key);}
      } finally {groupLoading.delete(t.key);}
    }
    async function syncSelectedGroup(){
      const t=threads.get(selected);
      if(!t||t.type!=='group'||!config.groupSync||!host.classList.contains('chat-is-open')||groupSyncBusy||busy||dead)return;
      const detail=groupCache.get(t.key);
      if(!detail?.group){if(!detail)loadGroup(t);return;}
      if(groupLoading.has(t.key))return;
      groupSyncBusy=true;const generation=sendRevision;
      try{
        const result=await config.groupSync(t.id,detail.revision||'');
        if(dead||groupCache.get(t.key)!==detail||generation!==sendRevision)return;
        detail.revision=result.revision||'';
        if(result.changed&&Array.isArray(result.items)){detail.items=result.items;build();if(selected===t.key)updateTimeline();}
      }catch(error){if(selected===t.key)status.textContent=error.message||'Group messages will retry shortly.';}
      finally{groupSyncBusy=false;}
    }
    async function quickRefresh() {
      if(!config.sync||loading||busy||dead||!messagesLoaded)return;
      loading=true;const started=sendRevision;
      try {
        const result=await config.sync(syncRevision);
        if(dead)return;
        acknowledgeDelivery(result.delivery_items||[]);
        if(started!==sendRevision)return;
        syncRevision=result.revision||'';
        if(result.changed&&Array.isArray(result.items)) {
          rows=result.items;build();updateTimeline();
        } else if(selected&&host.classList.contains('chat-is-open')) {
          const t=threads.get(selected);if(t)markRead(t);
        }
      } catch (_) { /* The next quick sync retries without clearing the active chat. */ }
      finally { loading=false; }
    }
    async function refresh() {
      if(loading||dead)return;loading=true;const button=host.querySelector('.chat-refresh');button.disabled=true;
      const revision=pinRevision,started=sendRevision;
      try {const showPreview=preview=>{if(dead||messagesLoaded)return;rows=preview.rows||[];if(preview.contacts)contacts=preview.contacts;applyPins(preview.pins,revision);build()};showPreview.initial=!messagesLoaded;const result=await config.load(showPreview);if(dead)return;lastDirectoryRefresh=Date.now();syncRevision='';acknowledgeDelivery((result.rows||[]).filter(m=>m.unread&&!m.is_outgoing&&!m.review_only&&!m.delivered_at&&!m.read_at));if(started!==sendRevision)return;remember();rows=result.rows||[];if(result.contacts)contacts=result.contacts;applyPins(result.pins,revision);messagesLoaded=true;const next=JSON.stringify(result);const changed=signature!==next;signature=next;build();if(selected&&(changed||pane.querySelector('[role="status"]'))&&!busy&&host.classList.contains('chat-is-open')){const log=pane.querySelector('.chat-log'),scroll=log?.scrollTop||0,nearEnd=!log||log.scrollHeight-log.scrollTop-log.clientHeight<60;const text=pane.querySelector('textarea'),active=document.activeElement===text,start=text?.selectionStart,end=text?.selectionEnd;open(selected);if(!nearEnd&&pane.querySelector('.chat-log'))pane.querySelector('.chat-log').scrollTop=scroll;if(active){const nextText=pane.querySelector('textarea');nextText?.focus();nextText?.setSelectionRange(start,end)}}status.textContent='';}
      catch(error){status.textContent=error.message||'Chats could not load. Try refreshing.';if(!messagesLoaded){const log=pane.querySelector('.chat-log');if(log)log.innerHTML='<div class="chat-empty" role="alert">Messages could not load. Try refreshing.</div>';if(!threads.size)list.innerHTML='<div class="chat-empty" role="alert">Chats could not load. Try refreshing.</div>'}}
      finally{loading=false;if(!dead)button.disabled=false}
    }
    host.addEventListener('error',event=>{if(event.target.matches?.('.chat-avatar img'))event.target.remove()},true);
    search.addEventListener('input', () => { filter = search.value.trim().toLocaleLowerCase(); drawList(); });
    list.addEventListener('click', event => {
      const pin = event.target.closest('[data-pin-key]');
      if(pin){const thread=threads.get(pin.dataset.pinKey);if(thread)togglePin(thread);return;}
      const contact = event.target.closest('[data-chat-key]');
      if (contact) open(contact.dataset.chatKey, true);
    });
    filters.forEach(button => button.addEventListener('click', () => {
      unreadOnly = button.dataset.chatFilter === 'unread';
      filters.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      drawList();
    }));
    host.querySelector('.chat-refresh').addEventListener('click',()=>{refresh();const t=threads.get(selected);if(t?.type==='group'){if(groupCache.get(t.key)?.group)groupCache.get(t.key).revision='';else loadGroup(t,true);syncSelectedGroup();}});
    function openNotificationTarget(messageId, peerType, peerId){
      let thread;
      if(peerType==='group'&&/^\d+$/.test(String(peerId))){thread=threads.get('group:'+Number(peerId));if(thread){open(thread.key,true);return true;}if(config.groupDetail){api.open('group',Number(peerId),'Group chat');return true;}}
      if(messageId) {
        thread=[...threads.values()].find(t=>!t.review&&t.messages.some(m=>String(m.id)===String(messageId)));
      } else if(['student','lecturer','admin','landlord'].includes(peerType)&&/^\d+$/.test(String(peerId))){
        thread=threads.get(peerType+':'+Number(peerId));
      }
      if(thread){open(thread.key,true);return true;}
      status.textContent='This conversation or message is no longer available on your account.';
      return false;
    }
    function pollVisible(){if(!host.isConnected){api.destroy();return}if(!document.hidden&&!host.closest('[hidden],.hidden')&&(!host.closest('dialog')||host.closest('dialog').open)&&host.getClientRects().length){if(!config.sync||!messagesLoaded||Date.now()-lastDirectoryRefresh>=30000)refresh();else quickRefresh();syncSelectedGroup();}}
    timer=setInterval(pollVisible,config.sync?2500:10000);
    document.addEventListener('visibilitychange',pollVisible);
    const api={refresh,openNotificationTarget,refreshGroup:id=>{const t=threads.get('group:'+id);if(t)return loadGroup(t,true)},removeGroup:id=>{const key='group:'+id;groupCache.delete(key);contacts=contacts.filter(c=>!(c.type==='group'&&String(c.id)===String(id)));for(const [k,m] of pending)if(keyFor(m)===key)pending.delete(k);drafts.delete(key);if(selected===key)open(null);build();},open:(type,id,name,image,module_codes)=>{const key=`${type}:${id}`;if(!threads.has(key)){contacts.push({type,id,name,image,module_codes:module_codes||[]});build()}open(key,true)},isPinned:(type,id)=>pins.has(`${type}:${id}`),togglePin:(type,id)=>togglePin({type,id,key:`${type}:${id}`}),destroy:()=>{dead=true;clearInterval(timer);document.removeEventListener('visibilitychange',pollVisible);clearTimeout(expiryTimer);media?.destroy();peopleDialog?.remove();drafts.clear();groupCache.clear()},get count(){return rows.length}};
    host._arounusChat=api;api.ready=refresh();return api;
  }
  window.ArounusChat={mount,avatar,mediaApi};
})();

window.ArounusChat.installWorkspace = role => {
  const token=sessionStorage.getItem(role+'Token');
  const roleName=type=>({student:'Learner',lecturer:'Tutor',landlord:'Market contact',admin:'Administrator'}[type]||'Private conversation');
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
      '<div class="chat-workspace-heading"><h2>Chats</h2></div>';
    card.innerHTML = heading + '<div id="' + (role === 'student' ? 'studentMessagesList' : 'workspaceChats') + '"></div>';
    let people=[], savedGroups=[];
    const chat=ArounusChat.mount(card.querySelector(role==='student'?'#studentMessagesList':'#workspaceChats'),{
      connect:true,
      anonymous:role==='student',
      media:ArounusChat.mediaApi(request, '/'+role+'/messages'),
      load:async showPreview=>{
        const [directory,groups,pinData,summary]=await Promise.all([
          request(role==='admin'?'/admin/chat-people':'/'+role+'/message-people').catch(()=>null),
          request('/'+role+'/chat-groups').catch(()=>null),
          request('/'+role+'/chat-pins').catch(()=>null),
          showPreview.initial?request('/'+role+'/messages?summary=true').catch(()=>[]):Promise.resolve([])
        ]);
        if(Array.isArray(directory))people=directory;
        const contacts=people.map(p=>({type:p.type,id:p.id,name:p.full_name,image:p.profile_image_url,module_codes:p.module_codes||[]}));
        if(role!=='admin')contacts.unshift({type:'admin',id:0,name:'Arounus Admin'});
        if(Array.isArray(groups?.items))savedGroups=groups.items;
        for(const group of savedGroups)contacts.push({type:'group',id:group.id,name:group.name,member_count:group.member_count,module_codes:group.module_code?[group.module_code]:[],latest:group.latest_created_at?{created_at:group.latest_created_at,content:group.latest_message}:undefined});
        if(showPreview.initial)showPreview({rows:summary,contacts,pins:pinData?.items});
        const rows=await request('/'+role+'/messages');
        if(role==='lecturer')fillModules().catch(()=>{});
        return {rows,contacts,pins:pinData?.items};
      },
      setPin:(peer_type,peer_id,pinned)=>request('/'+role+'/chat-pins',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peer_type,peer_id,pinned})}),
      groupDetail:id=>request('/'+role+'/chat-groups/'+id),
      groupSync:(id,revision)=>request('/'+role+'/chat-groups/'+id+'/sync?revision='+encodeURIComponent(revision)),
      groupSend:(id,content)=>post('/'+role+'/chat-groups/'+id+'/messages',{content}),
      groupSettings:id=>openGroupSettings(id),
      openGroups:()=>openWorkspaceTool('group'),
      openRobot:()=>openWorkspaceTool('robot'),
      canReply:t=>role==='admin'||['student','lecturer','landlord','admin'].includes(t.type),
      send:(t,content,is_anonymous)=>post('/'+role+'/messages',{recipient_type:t.type,recipient_id:t.id||0,content,is_anonymous}),
      sync:revision=>request('/'+role+'/messages/sync?revision='+encodeURIComponent(revision)),
      delivered:message_ids=>post('/'+role+'/messages/delivered',{message_ids}),
      read:(t,rows)=>post('/'+role+'/messages/read',{message_ids:rows.map(m=>m.id)}),
      onRead:()=>{document.dispatchEvent(new Event('arounus-messages-read'))}
    });

    const toolsPanel=document.createElement('dialog');
    toolsPanel.className='chat-tool-dialog';
    toolsPanel.setAttribute('aria-label','Chat tools');
    toolsPanel.innerHTML='<div class="chat-dialog-heading"><h2 data-tool-title>Group chats</h2><button type="button" data-close aria-label="Close chat tools">x</button></div><section class="chat-tool" data-group-panel><button type="button" class="btn secondary" data-create-group>Create group</button><div data-group-list></div></section><section class="chat-tool chat-group-settings" data-group-settings-panel hidden></section><section class="chat-tool module-assistant" data-robot-panel hidden><form><label>Module<select name="module_code"><option value="">Search all my modules</option></select></label><label>Question<textarea name="question" rows="2" maxlength="2000" placeholder="Ask about tasks, quizzes or live sessions" required></textarea></label><button class="btn" type="submit">Ask Arounus</button></form><div class="module-assistant-followups"><button type="button" data-quick="Show available tasks and quizzes" class="btn secondary">Available tasks and quizzes</button><button type="button" data-quick="Are there any active live sessions?" class="btn secondary">Live sessions</button></div><div class="module-assistant-answer" aria-live="polite"></div></section>';
    card.appendChild(toolsPanel);
    toolsPanel.querySelector('[data-close]').onclick=()=>toolsPanel.close();
    const path=tail=>'/'+role+'/'+tail;
    const searchPeople=q=>request(role==='admin'?'/admin/chat-people?q='+encodeURIComponent(q):path('message-people?q='+encodeURIComponent(q)));
    const groupList=toolsPanel.querySelector('[data-group-list]'), settingsPanel=toolsPanel.querySelector('[data-group-settings-panel]');
    let settingsRequest=0;
    toolsPanel.addEventListener('close',()=>{settingsRequest++;});
    function showTool(kind){
      toolsPanel.querySelector('[data-group-panel]').hidden=kind!=='group';
      toolsPanel.querySelector('[data-robot-panel]').hidden=kind!=='robot';
      settingsPanel.hidden=kind!=='settings';
      const title=kind==='group'?'Group chats':kind==='settings'?'Group settings':'Study buddy';
      toolsPanel.querySelector('[data-tool-title]').textContent=title;
      toolsPanel.setAttribute('aria-label',title);
      if(!toolsPanel.open)toolsPanel.showModal();
    }
    function openWorkspaceTool(kind,id){
      settingsRequest++;
      if(kind==='group'&&id){openGroup(id);return;}
      showTool(kind);
      if(kind==='group')loadGroups();
    }
    async function loadGroups(){
      try{
        const data=await request(path('chat-groups'));groupList.replaceChildren();
        for(const group of (data.items||[]).sort((a,b)=>Number(chat.isPinned('group',b.id))-Number(chat.isPinned('group',a.id))||(Date.parse(b.latest_created_at)||0)-(Date.parse(a.latest_created_at)||0)||a.name.localeCompare(b.name))){const btn=document.createElement('button');btn.type='button';btn.className='btn secondary';btn.textContent=group.name+' \u00b7 '+group.member_count+' members';btn.onclick=()=>openGroup(group.id);groupList.append(btn)}
        if(!data.items?.length)groupList.textContent='No groups yet.';
      }catch(error){groupList.textContent=error.message}
    }
    function chooseMembers(title,moduleCode='',existing=[]){
      return new Promise(resolve=>{
        const dialog=document.createElement('dialog'),picked=new Map(),existingKeys=new Set(existing.map(p=>p.type+':'+p.id));
        dialog.className='card';dialog.style.cssText='width:min(520px,calc(100% - 28px));max-height:80vh;overflow:auto;padding:20px';
        dialog.innerHTML='<h3>'+esc(title)+'</h3><p>Search names or registered module codes. Select as many people as you need.</p><input type="search" placeholder="Name or module code" aria-label="Find group members"><div data-matches style="max-height:40vh;overflow:auto;margin:12px 0"></div><p data-selected role="status"></p><button type="button" class="btn" data-confirm>Confirm members</button> <button type="button" class="btn secondary" data-cancel>Cancel</button>';
        document.body.append(dialog);const input=dialog.querySelector('input'),matches=dialog.querySelector('[data-matches]'),selected=dialog.querySelector('[data-selected]');
        input.value=moduleCode;let timer,serial=0,confirmed=false;
        function count(){selected.textContent=picked.size+' selected'}
        async function load(){const revision=++serial;matches.textContent='Finding people.';try{
          const rows=await searchPeople(input.value.trim());if(revision!==serial||!dialog.isConnected)return;
          matches.replaceChildren();for(const person of rows){if(moduleCode&&!(person.module_codes||[]).some(code=>String(code).toUpperCase()===moduleCode.toUpperCase()))continue;
            const key=person.type+':'+person.id,already=existingKeys.has(key),label=document.createElement('label'),box=document.createElement('input');
            label.style.cssText='display:flex;align-items:center;gap:10px;padding:10px;border-bottom:1px solid var(--line,#ddd)';box.type='checkbox';box.style.width='auto';box.disabled=already;box.checked=already||picked.has(key);box.onchange=()=>{if(box.checked)picked.set(key,{member_type:person.type,member_id:person.id});else picked.delete(key);count()};
            label.append(box,document.createTextNode(person.full_name+' \u00b7 '+roleName(person.type)+(already?' \u00b7 Already in group':'')));matches.append(label);
          }if(!matches.children.length)matches.textContent='No registered people matched this search.';
        }catch(error){if(revision===serial)matches.textContent=error.message}}
        input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(load,250)});
        dialog.querySelector('[data-confirm]').onclick=()=>{confirmed=true;dialog.close()};dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
        dialog.addEventListener('close',()=>{clearTimeout(timer);serial++;dialog.remove();resolve(confirmed?[...picked.values()]:null)},{once:true});
        count();dialog.showModal();load();
      });
    }
    toolsPanel.querySelector('[data-create-group]').onclick=async()=>{
      const name=prompt('Group name');if(!name?.trim())return;
      try{const module=prompt('Module code (optional; leave blank for a general group)');if(module===null)return;const module_code=module.trim().toUpperCase();const members=await chooseMembers('Invite members',module_code);if(members===null)return;
        const group=await post(path('chat-groups'),{name:name.trim(),module_code,members});await chat.refresh();openGroup(group.id,group.name);
      }catch(error){alert(error.message)}
    };
    function openGroup(id,name){
      if(toolsPanel.open)toolsPanel.close();
      chat.open('group',id,name||savedGroups.find(g=>String(g.id)===String(id))?.name||'Group chat');
    }
    async function openGroupSettings(id){
      const serial=++settingsRequest;
      showTool('settings');settingsPanel.textContent='Loading group settings.';
      try{
        const detail=await request(path('chat-groups/'+id)),group=detail.group;
        if(serial!==settingsRequest||!toolsPanel.open||settingsPanel.hidden)return;
        settingsPanel.innerHTML='<div class="chat-group-info"><div class="chat-group-info-avatar">'+ArounusChat.avatar(group.name)+'</div><h3>'+esc(group.name)+'</h3><p>'+esc(group.member_count)+' members'+(group.module_code?' &middot; '+esc(group.module_code):'')+'</p></div><h4>Members</h4><div class="chat-group-members"></div><div class="chat-group-actions"></div><div class="chat-group-danger"></div>';
        const members=settingsPanel.querySelector('.chat-group-members'),controls=settingsPanel.querySelector('.chat-group-actions'),danger=settingsPanel.querySelector('.chat-group-danger');
        for(const m of detail.members||[]){const row=document.createElement('div');row.className='chat-group-member';row.innerHTML=ArounusChat.avatar(m.name)+'<div><strong>'+esc(m.name)+'</strong><small>'+esc(roleName(m.type))+'</small></div>'+(m.is_admin?'<span class="chat-group-admin">Admin</span>':'');members.append(row);}
        async function changed(){await chat.refresh();await chat.refreshGroup(id);if(serial===settingsRequest&&toolsPanel.open)openGroupSettings(id);}
        async function removeGroup(){chat.removeGroup(id);savedGroups=savedGroups.filter(g=>String(g.id)!==String(id));if(toolsPanel.open)toolsPanel.close();await chat.refresh();}
        const patch=payload=>request(path('chat-groups/'+id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        function action(parent,label,handler,isDanger=false){const btn=document.createElement('button');btn.type='button';btn.className='btn secondary'+(isDanger?' chat-group-danger-button':'');btn.textContent=label;btn.onclick=async()=>{btn.disabled=true;try{await handler();}catch(error){alert(error.message||'Could not update the group.');}finally{btn.disabled=false;}};parent.append(btn);}
        if(group.is_admin){
          action(controls,'Rename group',async()=>{const name=prompt('Group name',group.name);if(name?.trim()&&name.trim()!==group.name){await patch({name:name.trim()});await changed();}});
          action(controls,'Add members',async()=>{const people=await chooseMembers('Add members',group.module_code||'',detail.members||[]);if(people?.length){await patch({add_members:people});await changed();}});
          for(const [index,m] of (detail.members||[]).entries())if(!m.is_admin&&m.type!=='admin'){
            action(members.children[index],'Remove',async()=>{if(confirm('Remove '+m.name+' from '+group.name+'?')){await patch({remove_members:[{member_type:m.type,member_id:m.id}]});await changed();}},true);
          }
          action(danger,'Delete group',async()=>{if(confirm('Delete this group and all its messages?')){await request(path('chat-groups/'+id),{method:'DELETE'});await removeGroup();}},true);
        }
        if(group.is_member)action(danger,'Leave group',async()=>{if(confirm('Leave '+group.name+'? Another member will become admin if needed.')){await post(path('chat-groups/'+id+'/leave'),{});await removeGroup();}},true);
      }catch(error){if(serial===settingsRequest&&toolsPanel.open)settingsPanel.textContent=error.message||'Could not load group settings.';}
    }
    const toolParams=new URLSearchParams(location.search);
    const requestedGroup=toolParams.get('group');
    if(requestedGroup&&/^\d+$/.test(requestedGroup)&&Number(requestedGroup)>0){
      chat.ready.then(()=>{openGroup(Number(requestedGroup));if(toolParams.get('settings')==='1')openGroupSettings(Number(requestedGroup));});
    }else if(toolParams.get('groups')==='1'){
      chat.ready.then(()=>openWorkspaceTool('group'));
    }else if(toolParams.get('robot')==='1'){
      chat.ready.then(()=>openWorkspaceTool('robot'));
    }else if(toolParams.has('message')||toolParams.has('peer_type')){
      chat.ready.then(()=>chat.openNotificationTarget(toolParams.get('message'),toolParams.get('peer_type'),toolParams.get('peer_id')));
    }
    const assistant=toolsPanel.querySelector('.module-assistant'),form=assistant.querySelector('form'),answer=assistant.querySelector('.module-assistant-answer'),select=form.elements.module_code;
    request(path('module-assistant/modules')).then(items=>{for(const item of items){const option=document.createElement('option');option.value=item.module_code;option.textContent=item.module_name||item.module_code;select.append(option)}}).catch(()=>{});
    async function ask(question){
      answer.textContent='Searching Arounus.';
      try{
        const result=await post(path('module-assistant'),{question,module_code:select.value});answer.replaceChildren();
        const copy=document.createElement('p');copy.textContent=result.answer;copy.style.whiteSpace='pre-wrap';answer.append(copy);
        for(const source of result.sources||[]){
          if(!/^\/(?:students\?module=[A-Za-z0-9_-]+&quiz=\d+|students\/lessons\?lesson=\d+|live\?module=[A-Za-z0-9_-]+&tutor=\d+)$/.test(source.url))continue;
          const link=document.createElement('a');link.href=source.url;link.textContent=source.label;link.className='module-robot-link';answer.append(link);
        }
        for(const question of result.follow_up_questions||[]){const btn=document.createElement('button');btn.type='button';btn.className='btn secondary';btn.textContent=question;btn.onclick=()=>{form.elements.question.value=question;ask(question)};answer.append(btn)}
      }catch(error){answer.textContent=error.message}
    }
    form.onsubmit=e=>{e.preventDefault();ask(form.elements.question.value.trim())};
    assistant.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{form.elements.question.value=b.dataset.quick;ask(b.dataset.quick)});

    if(role==='admin')window.openAdminChat=async(type,id,name)=>{window.showAdminArea?.('people',false);card.hidden=false;await chat.refresh();chat.open(type,id,name);card.scrollIntoView({behavior:'smooth',block:'start'})};
    async function fillModules(){const select=card.querySelector('.chat-broadcast [name=module_code]');if(!select)return;const old=select.value,modules=await request('/lecturer/module-assistant/modules');select.replaceChildren();for(const module of modules){const option=document.createElement('option');option.value=module.module_code;option.textContent=window.moduleLabel?.(module.module_code)||module.module_name||module.module_code;select.append(option)}if([...select.options].some(o=>o.value===old))select.value=old}
    if(role!=='student'){
      const panel=document.createElement('details');panel.className='chat-broadcast';panel.innerHTML='<summary>'+ (role==='admin'?'Send an announcement to all learners':'Send a module announcement')+'</summary><p class="muted">Each learner receives a private copy.</p><form>'+(role==='lecturer'?'<label>Module<select name="module_code" required></select></label>':'')+'<label>Announcement<textarea name="content" maxlength="2000" required></textarea></label><button class="btn" type="submit">Send announcement</button><p role="status"></p></form>';card.appendChild(panel);
      panel.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),status=form.querySelector('[role=status]'),content=form.elements.content.value.trim();if(!content||button.disabled)return;if(role==='admin'&&!confirm('Send this announcement to every active learner?'))return;button.disabled=true;status.textContent='Sending.';try{const result=await post('/'+role+'/messages/broadcast',{content,...(role==='admin'?{module_codes:[]}:{module_code:form.elements.module_code.value})});form.elements.content.value='';status.textContent='Sent to '+result.recipient_count+' learners.';await chat.refresh()}catch(error){status.textContent=error.message}finally{button.disabled=false}});
    }
  }
  if(role==='admin'){const wrap=document.getElementById('appWrap');if(wrap)new MutationObserver(install).observe(wrap,{attributes:true,attributeFilter:['class']});}
  install();
};
