const {test}=require('node:test');const assert=require('node:assert/strict');const {JSDOM}=require('jsdom');const fs=require('node:fs');
const tick=()=>new Promise(r=>setTimeout(r,15));
function setup(options={}){const dom=new JSDOM('<div id="chat"></div>',{url:'https://arounus.com/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;w.eval(fs.readFileSync('static/chat-ui.js','utf8'));const rows=[{id:1,peer_type:'landlord',peer_id:2,peer_name:'Thandi Mokoena',peer_image_url:'/photo.png',content:'Is the room available?',created_at:'2026-11-03T10:00:00Z',unread:true},{id:2,peer_type:'landlord',peer_id:3,peer_name:'Sipho',content:'Hello',created_at:'2026-11-02T10:00:00Z',unread:true}];const calls={read:[],send:[]};const config={load:async()=>({rows:structuredClone(rows)}),read:async(t,m)=>calls.read.push([t.id,m.map(m=>m.id)]),send:async(...args)=>calls.send.push(args),...options};const chat=w.ArounusChat.mount(w.document.getElementById('chat'),config);return {w,d:w.document,chat,calls,rows};}
test('inbox groups by named contact with photo; only selected conversation is marked read',async()=>{const {w,d,chat,calls}=setup();try{await tick();assert.equal(d.querySelectorAll('.chat-contact').length,2);assert.equal(calls.read.length,0);assert.equal(d.querySelector('.chat-avatar img').getAttribute('src'),'https://arounus.com/photo.png');d.querySelector('.chat-contact').click();await tick();assert.equal(calls.read.length,1);assert.deepEqual(JSON.parse(JSON.stringify(calls.read[0])),[2,[1]]);assert.match(d.querySelector('.chat-log').textContent,/room available/);assert.doesNotMatch(d.querySelector('.chat-log').textContent,/Hello/);assert.equal(d.querySelectorAll('.chat-unread').length,1);assert.ok(d.querySelector('.chat-is-open'));}finally{chat.destroy();w.close()}});
test('search contacts and message content; switching retains a separate draft per person',async()=>{const {w,d,chat}=setup();try{await tick();chat.open('landlord',2);d.querySelector('textarea').value='Draft for Thandi';d.querySelector('textarea').dispatchEvent(new w.Event('input'));chat.open('landlord',3);assert.equal(d.querySelector('textarea').value,'');chat.open('landlord',2);assert.equal(d.querySelector('textarea').value,'Draft for Thandi');const search=d.querySelector('input[type=search]');search.value='Hello';search.dispatchEvent(new w.Event('input'));assert.equal(d.querySelectorAll('.chat-contact').length,1);assert.match(d.querySelector('.chat-contact').textContent,/Sipho/);}finally{chat.destroy();w.close()}});
test('send appears immediately with a clock, then failed text can be retried',async()=>{let reject;const {w,d,chat}=setup({send:()=>new Promise((_,r)=>reject=r)});try{await tick();chat.open('landlord',2);d.querySelector('textarea').value='Please confirm';d.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal(d.querySelector('.chat-send').disabled,true);assert.match(d.querySelector('.chat-sent:last-child').textContent,/Please confirm/);assert.equal(d.querySelector('.chat-sent:last-child .chat-delivery').getAttribute('aria-label'),'Sending');reject(Error('Connection lost'));await tick();assert.equal(d.querySelector('textarea').value,'Please confirm');assert.match(d.querySelector('[role=status]').textContent,/Connection lost/);assert.equal(d.querySelector('.chat-send').disabled,false);}finally{chat.destroy();w.close()}});
test('anonymous peer cannot be replied to; unsafe profile URLs and message markup are escaped',async()=>{const {w,d,chat}=setup({load:async()=>({rows:[{id:5,peer_type:'student',peer_id:null,peer_name:'Anonymous student',peer_image_url:'javascript:alert(1)',content:'<img src=x onerror=alert(1)>',created_at:'2026-11-03T10:00:00Z'}]})});try{await tick();d.querySelector('.chat-contact').click();assert.equal(d.querySelectorAll('img').length,0);assert.equal(d.querySelector('textarea'),null);assert.match(d.querySelector('.chat-log').textContent,/<img/);assert.match(d.querySelector('.chat-read-only').textContent,/identity is private/);}finally{chat.destroy();w.close()}});
test('newest chat is first, messages are chronological and read has a labelled indicator',async()=>{const {w,d,chat}=setup({load:async()=>({rows:[{id:2,peer_type:'student',peer_id:1,peer_name:'Lerato',content:'Second',is_outgoing:true,read_at:'2026-11-03',created_at:'2026-11-03T12:00:00Z'},{id:1,peer_type:'student',peer_id:1,peer_name:'Lerato',content:'First',created_at:'2026-11-03T10:00:00Z'}]})});try{await tick();d.querySelector('.chat-contact').click();assert.deepEqual([...d.querySelectorAll('.chat-bubble p')].map(e=>e.textContent),['First','Second']);assert.equal(d.querySelector('.chat-sent .chat-delivery').getAttribute('aria-label'),'Read');}finally{chat.destroy();w.close()}});
test('refresh failure retains current conversation and draft',async()=>{let fail=false;const {w,d,chat}=setup({load:async()=>{if(fail)throw Error('Offline');return {contacts:[{type:'admin',id:0,name:'Arounus Admin'}]}}});try{await tick();chat.open('admin',0);d.querySelector('textarea').value='Saved draft';fail=true;await chat.refresh();assert.equal(d.querySelector('textarea').value,'Saved draft');assert.match(d.querySelector('.chat-status').textContent,/Offline/);}finally{chat.destroy();w.close()}});
test('returning to the chat list does not read newly arriving messages in the previous conversation',async()=>{const {w,d,chat,rows,calls}=setup();try{await chat.ready;chat.open('landlord',2);await tick();d.querySelector('.chat-back').click();const before=calls.read.length;rows.push({id:3,peer_type:'landlord',peer_id:2,peer_name:'Thandi Mokoena',content:'New while browsing',unread:true,created_at:'2026-11-03T12:00:00Z'});await chat.refresh();assert.equal(calls.read.length,before);assert.equal(d.querySelector('.arounus-chat').classList.contains('chat-is-open'),false);}finally{chat.destroy();w.close()}});
test('names appear before messages and the open chat shows a loading state',async()=>{let finish;const full=new Promise(resolve=>finish=resolve);const preview=[{id:1,peer_type:'landlord',peer_id:2,peer_name:'Thandi',content:'Preview',created_at:'2026-11-03T10:00:00Z'}];const {w,d,chat}=setup({load:async show=>{show({rows:preview});return {rows:await full}}});try{await tick();assert.match(d.querySelector('.chat-contact').textContent,/Thandi/);d.querySelector('.chat-contact').click();assert.match(d.querySelector('.chat-log').textContent,/Loading messages/);finish([{...preview[0],content:'Full history'}]);await chat.ready;assert.match(d.querySelector('.chat-log').textContent,/Full history/);}finally{chat.destroy();w.close()}});
test('outgoing delivery changes from sending to sent to read',async()=>{let finish,source;const {w,d,chat,rows}=setup({send:()=>new Promise(resolve=>finish=resolve)});source=rows;try{await chat.ready;chat.open('landlord',2);d.querySelector('textarea').value='Ready?';d.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal(d.querySelector('.chat-sent .chat-delivery').getAttribute('aria-label'),'Sending');const sent={id:9,peer_type:'landlord',peer_id:2,peer_name:'Thandi Mokoena',content:'Ready?',is_outgoing:true,created_at:'2026-11-03T13:00:00Z'};source.push(sent);finish(sent);await tick();assert.equal(d.querySelector('.chat-sent .chat-delivery').getAttribute('aria-label'),'Sent');sent.read_at='2026-11-03T13:01:00Z';await chat.refresh();assert.equal(d.querySelector('.chat-sent .chat-delivery').getAttribute('aria-label'),'Read');}finally{chat.destroy();w.close()}});

test('unread filter follows read updates and gives mobile Back a focus target', async () => {
  const {w,d,chat,calls} = setup();
  try {
    await chat.ready;
    const unread = d.querySelector('[data-chat-filter=unread]');
    const all = d.querySelector('[data-chat-filter=all]');
    unread.click();
    assert.equal(unread.getAttribute('aria-pressed'), 'true');
    assert.equal(all.getAttribute('aria-pressed'), 'false');
    assert.equal(d.querySelectorAll('.chat-contact').length, 2);

    d.querySelector('.chat-contact').click();
    await tick();
    assert.equal(calls.read.length, 1);
    assert.equal(d.querySelectorAll('.chat-contact').length, 1);
    assert.match(d.querySelector('.chat-header h3').textContent, /Thandi/);
    d.querySelector('.chat-back').click();
    assert.equal(d.activeElement, unread);

    all.click();
    assert.equal(d.querySelectorAll('.chat-contact').length, 2);
    assert.equal(d.querySelectorAll('.chat-unread').length, 1);
  } finally {
    chat.destroy();
    w.close();
  }
});


test('a photo is edited locally and only the cropped, rotated JPEG is sent', async () => {
  const sent = [];
  const {w,d,chat} = setup({
    media:{
      send:async (thread,kind,blob) => {
        sent.push({thread,kind,blob});
        return {id:12,content:'Photo',media:{id:'edited-photo',kind:'image'},created_at:'2026-11-03T14:00:00Z'};
      }
    }
  });
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage(){}, fillRect(){}, translate(){}, rotate(){}
  });
  const encoded = [];
  w.HTMLCanvasElement.prototype.toBlob = function (callback,type) {
    encoded.push({width:this.width,height:this.height,type});
    callback(new w.Blob(['edited jpeg'],{type}));
  };
  w.createImageBitmap = async () => ({width:100,height:60,close(){}});
  try {
    await chat.ready;
    chat.open('landlord',2);
    d.querySelector('[data-compose-media=image]').click();
    const input = d.querySelector('.chat-media-dialog input[type=file]');
    const original = new w.File(['original'],'original.png',{type:'image/png'});
    Object.defineProperty(input,'files',{value:[original]});
    input.dispatchEvent(new w.Event('change'));
    await tick();
    const left = d.querySelector('[aria-label="Crop left"]');
    left.value = 20;
    left.dispatchEvent(new w.Event('input'));
    d.querySelector('[data-rotate]').click();
    assert.equal(sent.length,0);
    d.querySelector('.chat-media-send').click();
    await tick();
    assert.deepEqual(encoded,[{width:60,height:80,type:'image/jpeg'}]);
    assert.equal(sent.length,1);
    assert.equal(sent[0].kind,'image');
    assert.equal(sent[0].blob.type,'image/jpeg');
    assert.notEqual(sent[0].blob,original);
  } finally {
    chat.destroy();
    w.close();
  }
});
