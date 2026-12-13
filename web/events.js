import {$,esc,field,button,tag,role,guest,api,state,modal,dialog,table,actions,summary,choice,date,marks,frameImage,gate,exportCSV,download} from './ui.js'

const severity = level => tag(level,level==='核心区告警'?'red':'amber')
const columns=['事件编号','点位 / 股道','事件等级','对象','防护图','建档时间','负责人','进度']
export function eventsTable(entries,small=false){
  if(small)return table(['事件编号','点位','级别','对象','时间','进度'],entries.slice(0,4).map(row=>[
    button('event:'+row.id,row.id,'','text'),esc(row.name),severity(row.level),esc(row.kind),date(row.created),tag(row.status)
  ]),'暂无事件 · 接入点位后显示占用提示与复核进度')
  return table([...columns,'操作'],entries.map(row=>[
    esc(row.id),esc(row.name+' / '+row.track),severity(row.level),esc(row.kind),esc(row.zone||'未核区'),date(row.created),
    esc(row.owner||'—'),tag(row.status),button('event:'+row.id,'查看与复核','','text')
  ]),guest()?'访客模式不显示现场记录':'未找到符合条件的事件')
}
export function eventsList(){
  return `<div class="filter"><input id="event-text" type="search" placeholder="事件编号、点位、股道或负责人"><select aria-label="事件状态" id="event-status"><option>全部状态</option>${['待领取','复核中','待补证','待清空确认','待归档','已归档'].map(name=>`<option>${name}</option>`).join('')}</select>${button('mine','我的任务','user')}${button('exportEvents','导出清单','down')}</div><div id="event-table"></div>`
}
let showing=[],mine=false,search='',statusFilter=0
export function setupEvents(){
  const query=$('#event-text'), filter=$('#event-status')
  query.value=search
  filter.selectedIndex=statusFilter
  $('[data-act=mine]').classList.toggle('active',mine)
  function update(){
    search=query.value
    statusFilter=filter.selectedIndex
    showing=state.data.events.filter(row=>(!mine||row.owner===state.data.user.name)&&
      [row.id,row.track,row.name,row.owner].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())&&
      (filter.selectedIndex===0||filter.value===row.status))
    $('#event-table').innerHTML=eventsTable(showing)
  }
  actions.mine=()=>{mine=!mine;$('[data-act=mine]').classList.toggle('active',mine);update()}
  query.oninput=update
  filter.onchange=update
  update()
}
actions.exportEvents=()=>exportCSV('事件',columns,showing.map(row=>[row.id,row.name+' / '+row.track,row.level,row.kind,row.zone,row.created,row.owner,row.status]))
actions.bundle=async id=>{
  const control=$('[data-act="bundle:'+id+'"]')
  control.disabled=true
  try{download(id+'.zip',await api('package/'+id,{}))}
  finally{control.disabled=false}
}
actions.event=async id=>{
  const fresh=await api('state')
  const entry=fresh.events.find(item=>item.id===id)
  if(!entry)throw Error('此事件已不可用，请刷新或重新登录')
  state.data=fresh
  const mine=entry.owner===state.data.user.name
  const manager=role()
  const controls=[]
  if(!entry.owner&&role('reviewer'))controls.push(['领取','领取任务'])
  if(manager)controls.push(['指派','指派任务'])
  if(mine&&['待补证','复核中'].includes(entry.status))controls.push(['复核','提交复核'])
  if(mine&&entry.status==='待补证')controls.push(['补证','补充说明'])
  if(mine&&entry.status==='待清空确认')controls.push(['确认清空','确认已核查清空'])
  if(manager&&entry.cleared)controls.push(['归档','归档'])
  const recordings=state.data.recordings.filter(clip=>clip.device===entry.device&&clip.source===entry.source&&clip.started<=entry.first&&clip.ended>=entry.first)
  const body=`<div class="row">${severity(entry.level)}${tag(entry.status)}<b>${esc(entry.name)} · ${esc(entry.track)}</b><small>${esc(entry.origin)}</small></div>
    <div class="pair" id="proof"></div><div class="proof-tools"><div class="row">${button('stepFrame:-1','上一帧','back')}${button('stepFrame:1','下一帧','next')}<span id="proof-label"></span>${button('anchor','建档帧','time')}</div><input type="range" min="0" max="${entry.count-1}" value="${entry.anchor}" id="proof-index" aria-label="证据帧"><div id="proof-rail"></div></div>
    ${summary([['区域版本',entry.zone||'未核区'],['接触位置',entry.location.area+(entry.zone?' · '+entry.location.x+' / '+entry.location.y+' m':'')],['配对时差',entry.paired?'在容限内':'未验证或超限'],['首帧取样',new Date(entry.first*1000).toLocaleString()],['负责人',entry.owner||'待分派'],['对象',entry.kind]])}
    <div class="row evidence-actions">${role('reviewer','engineer')?button('bundle:'+id,'导出证据包','down'):''}${recordings.length?button('replay:'+recordings[0].id,'查看同期录像','play'):'<p>无同期录像，当前为事件取样帧。</p>'}</div><h3>处理记录</h3><div class="history">${entry.log.map(log=>`<p>${esc(date(log.time))}　<b>${esc(log.actor)} · ${esc(log.action)}</b>　${esc(log.note)}${log.work_seconds?'　·　用时 '+log.work_seconds+' 秒':''}</p>`).join('')}</div>`
  const canEdit=entry.status!=='已归档'&&controls.length
  modal('事件追溯　'+id,body+(canEdit?`<div class="fields">${choice('action','处理动作',controls)}<div id="choice"></div></div><label id="note-field">说明<textarea name="note" maxlength="500" rows="2"></textarea></label>`:''),
    canEdit?values=>api('actions/'+id,{...values,work_seconds:values.work_seconds||null,version:entry.version}):null,'确认提交',true)
  const range=$('#proof-index')
  const zone=state.data.zones.find(item=>item.id===entry.zone)
  function drawRail(){
    $('#proof-rail').innerHTML=Array.from({length:entry.count},(_,i)=>button('pickFrame:'+i,i===entry.anchor?'建档':String(i-entry.anchor),'',i===Number(range.value)?'selected':i===entry.anchor?'anchor':'')).join('')
    $('[data-act="stepFrame:-1"]').disabled=range.value==='0'
    $('[data-act="stepFrame:1"]').disabled=Number(range.value)===entry.count-1
  }
  const step=delta=>{range.value=Number(range.value)+Number(delta);show()}
  actions.stepFrame=step
  actions.pickFrame=i=>{range.value=i;show()}
  function keyframe(event){
    if(range!==$('#proof-index')||event.target.matches('input,select,textarea'))return
    if(['ArrowLeft','ArrowRight'].includes(event.key)){
      event.preventDefault()
      step(event.key==='ArrowLeft'?-1:1)
    }
  }
  dialog.addEventListener('keydown',keyframe)
  dialog.addEventListener('close',()=>dialog.removeEventListener('keydown',keyframe),{once:true})
  async function show(){
    drawRail()
    const seq=range.value
    $('#proof-label').textContent='加载中…'
    $('#proof').style.opacity='.35'
    const frame=await api('evidence/'+id+'/'+seq).catch(problem=>{
      if(range===$('#proof-index')&&seq===range.value)$('#proof-label').textContent=problem.message
    })
    if(!frame){if(range===$('#proof-index')&&seq===range.value)$('#proof').replaceChildren();return}
    if(range!==$('#proof-index')||seq!==range.value)return
    $('#proof').style.opacity='1'
    $('#proof').innerHTML=['rgb','ir'].map(channel=>`<div class="picture">${frameImage(frame,channel)}${frame[channel]?marks(zone?.[channel]||[],null,Number(seq)===entry.anchor&&channel==='rgb'?entry.point:null):''}</div>`).join('')
    const delta=frame.ir&&frame.rgb?Math.abs(frame.rgb_ms-frame.ir_ms).toFixed(1)+' ms':'单路'
    $('#proof-label').textContent=`${Number(seq)===entry.anchor?'建档帧':'取样'} ${Number(seq)+1}/${entry.count}　${(frame.received-entry.first).toFixed(2)} s　${delta}`
  }
  range.oninput=show
  actions.anchor=()=>{range.value=entry.anchor;show()}
  if(canEdit){
    const selector=$('[name=action]')
    selector.onchange=()=>{
      $('#note-field').hidden=['领取','指派','归档'].includes(selector.value)
      $('#choice').innerHTML=selector.value==='指派'?choice('owner','指派给',state.data.users.filter(user=>user.enabled&&['admin','reviewer'].includes(user.role)).map(user=>user.name)):selector.value==='复核'?choice('result','结论',[['','选择复核结论'],'确认占用','误报','无法判断']):''
      if(['复核','补证'].includes(selector.value))$('#choice').insertAdjacentHTML('beforeend',
        field('work_seconds','本次实际用时 / 秒（选填）','','min="1" max="86400" step="1" placeholder="仅填本次投入，未计时请留空"','number'))
    }
    selector.onchange()
  }
  await show()
}
export function archive(){
  const recordings=state.data.recordings
  const ids=[...new Set(recordings.map(clip=>clip.id))]
  return table(['终端','开始时间','通道','时长','大小','操作'],ids.map(id=>{
    const group=recordings.filter(clip=>clip.id===id)
    const first=group[0]
    return [esc(first.device),new Date(first.started*1000).toLocaleString(),group.map(item=>item.channel.toUpperCase()).join(' / '),
      (first.ended-first.started).toFixed(1)+' s',(group.reduce((sum,clip)=>sum+clip.bytes,0)/1048576).toFixed(2)+' MB',button('replay:'+id,'视频回放','play','text')]
  }),'暂无录像 · 请在双光采集页开始录制')
}
actions.replay=async id=>{
  const clips=state.data.recordings.filter(clip=>clip.id===id)
  const {device,started}=clips[0]
  modal('视频回放 · '+device,`<p>${new Date(started*1000).toLocaleString()} · 两路按录制起点同步，非曝光级对时。</p>
    <div class="pair playback">${clips.map(clip=>`<div><video playsinline muted></video><a class="btn text" href="/api/record/${id}/${clip.channel}" download="${id}_${clip.channel}.webm">下载 ${clip.channel.toUpperCase()}</a></div>`).join('')}</div>
    <div class="row">${button('togglePlay','播放 / 暂停','play')}<input id="scrub" type="range" min="0" max="${clips[0].ended-started}" step=".01" value="0" aria-label="回放时间" style="flex:1"><span id="elapsed"></span></div>`,null,'',true)
  const players=[...dialog.querySelectorAll('video')]
  const urls=[]
  const scrub=$('#scrub')
  dialog.addEventListener('close',()=>{players.forEach(player=>player.pause());urls.forEach(url=>URL.revokeObjectURL(url))},{once:true})
  await Promise.all(clips.map(async(clip,index)=>{
    const response=await fetch('/api/record/'+id+'/'+clip.channel)
    if(!response.ok)throw Error('片段无法读取')
    const blob=await response.blob()
    if(!dialog.open)return
    const url=URL.createObjectURL(blob)
    urls.push(url)
    players[index].src=url
  }))
  players[0].ontimeupdate=()=>{
    if(!dialog.open)return
    scrub.value=players[0].currentTime
    $('#elapsed').textContent=players[0].currentTime.toFixed(2)+' s'
    if(players[1]&&Math.abs(players[1].currentTime-players[0].currentTime)>.25)players[1].currentTime=players[0].currentTime
  }
  actions.togglePlay=async()=>{
    if(players[0].paused)await Promise.all(players.map(player=>player.play()))
    else players.forEach(player=>player.pause())
  }
  scrub.oninput=()=>players.forEach(player=>player.currentTime=Number(scrub.value))
}
