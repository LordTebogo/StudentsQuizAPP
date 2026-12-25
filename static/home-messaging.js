(() => {
  const role=sessionStorage.getItem('studentToken')?'student':'lecturer',token=sessionStorage.getItem(role+'Token');
  let chat,people=[],groups=[];
  const request=async(path,options={})=>{const response=await fetch(path,{...options,cache:'no-store',headers:{...options.headers,[role==='student'?'X-Student-Token':'X-Lecturer-Token']:token}});if(response.ok&&options.rawResponse)return response;const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.detail||'Could not load conversations');return data};
  window.openHomeChats=()=>{
    if(!token)return;
    if(chat){chat.refresh();return}
    chat=ArounusChat.mount(document.getElementById('homeInboxList'),{
      connect:true,
      load:async showPreview=>{
        const [directory,groupData,pinData,summary]=await Promise.all([
          request('/'+role+'/message-people').catch(()=>null),
          request('/'+role+'/chat-groups').catch(()=>null),
          request('/'+role+'/chat-pins').catch(()=>null),
          showPreview.initial?request('/'+role+'/messages?summary=true').catch(()=>[]):Promise.resolve([])
        ]);
        if(Array.isArray(directory))people=directory;
        if(Array.isArray(groupData?.items))groups=groupData.items;
        const contacts=[{type:'admin',id:0,name:'Arounus Admin'},
          ...people.map(p=>({type:p.type,id:p.id,name:p.full_name,image:p.profile_image_url,module_codes:p.module_codes||[]})),
          ...groups.map(g=>({type:'group',id:g.id,name:g.name,member_count:g.member_count,module_codes:g.module_code?[g.module_code]:[],latest:g.latest_created_at?{created_at:g.latest_created_at,content:g.latest_message}:undefined}))];
        if(showPreview.initial)showPreview({rows:summary,contacts,pins:pinData?.items});
        return {rows:await request('/'+role+'/messages'),contacts,pins:pinData?.items};
      },
      setPin:(peer_type,peer_id,pinned)=>request('/'+role+'/chat-pins',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peer_type,peer_id,pinned})}),
      groupDetail:id=>request('/'+role+'/chat-groups/'+id),
      groupSync:(id,revision)=>request('/'+role+'/chat-groups/'+id+'/sync?revision='+encodeURIComponent(revision)),
      groupSend:(id,content)=>request('/'+role+'/chat-groups/'+id+'/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content})}),
      groupSettings:id=>location.assign((role==='student'?'/students/messages':'/lecturers/messages')+'?group='+encodeURIComponent(id)+'&settings=1'),
      openGroups:()=>location.assign((role==='student'?'/students/messages':'/lecturers/messages')+'?groups=1'),
      openRobot:()=>location.assign((role==='student'?'/students/messages':'/lecturers/messages')+'?robot=1'),
      anonymous:role==='student',
      media:ArounusChat.mediaApi(request, '/'+role+'/messages'),
      canReply:t=>['admin','student','lecturer','landlord'].includes(t.type),
      send:(t,content,is_anonymous)=>request('/'+role+'/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recipient_type:t.type,recipient_id:t.id||0,content,is_anonymous})}),
      sync:revision=>request('/'+role+'/messages/sync?revision='+encodeURIComponent(revision)),
      delivered:message_ids=>request('/'+role+'/messages/delivered',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message_ids})}),
      read:(t,rows)=>request('/'+role+'/messages/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message_ids:rows.map(m=>m.id)})}),
      onRead:()=>request('/'+role+'/messages/unread').then(result=>{const badge=document.getElementById('homeMessageCount');badge.textContent=result.count;badge.classList.toggle('hidden',!result.count)})
    });
  };
})();
