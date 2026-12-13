import {$,all,esc,icon,card,button,jump,heading,role,gate,station,stationGate,site,api,notify,actions,tag,summary,opts,state,sync} from './ui.js'
let streams=[],timer,run=0
let linked='',originId='',recorders=[],recordTimer,saving=false
const video=channel=>$('#camera-'+channel)
const channels=['rgb','ir']
const timing=new Map()
function monitorFrames(player){
  if(!player.requestVideoFrameCallback)return
  const record={presented:0,used:0}
  const tick=(now,meta)=>{
    record.presented=meta.presentationTime || now
    record.id=player.requestVideoFrameCallback(tick)
  }
  record.id=player.requestVideoFrameCallback(tick)
  timing.set(player,record)
}
export function stop(){
  if(recorders.length)finishRecording()
  run++
  clearTimeout(timer)
  for(const [player,record] of timing)player.cancelVideoFrameCallback(record.id)
  timing.clear()
  state.capturing=false
  for(const stream of streams)stream.getTracks().forEach(track=>track.stop())
  for(const channel of channels)if(video(channel))video(channel).srcObject=null
  streams=[]
  linked=''
  if($('#capture-state'))$('#capture-state').textContent='采集已停止'
  if($('#detector'))$('#detector').innerHTML=detector()
}
window.addEventListener('pagehide',stop)
function feedback(message){
  if($('#capture-state'))$('#capture-state').textContent=message
}
function snapshot(channel){
  const player=video(channel)
  if(!player?.srcObject||player.readyState<2||!player.videoWidth||player.srcObject.getVideoTracks()[0].readyState!=='live')return ['',0]
  const canvas=document.createElement('canvas')
  canvas.width=Math.min(960,player.videoWidth)
  canvas.height=Math.round(player.videoHeight*canvas.width/player.videoWidth)
  const record=timing.get(player)
  if(record&&(!record.presented||record.used===record.presented||performance.now()-record.presented>1800))return ['',0]
  const timestamp=performance.timeOrigin+(record?.presented??performance.now())
  if(record)record.used=record.presented
  canvas.getContext('2d').drawImage(player,0,0,canvas.width,canvas.height)
  return [canvas.toDataURL('image/jpeg',.88).split(',')[1],timestamp]
}
actions.discover=async()=>{
  if(!navigator.mediaDevices)throw Error('当前浏览器不支持相机接口，请在本机 Edge 或 Chrome 中打开')
  const permission=await navigator.mediaDevices.getUserMedia({video:true,audio:false})
  permission.getTracks().forEach(track=>track.stop())
  const devices=(await navigator.mediaDevices.enumerateDevices()).filter(item=>item.kind==='videoinput')
  for(const [index,channel] of channels.entries()){
    const list=$('#source-'+channel)
    list.innerHTML=opts([['','不接入'],...devices.map((device,position)=>[device.deviceId||'default',device.label||'相机 '+(position+1)])],devices[index]?.deviceId||(index===0?'default':''))
  }
  feedback(devices.length?'可用视频输入 '+devices.length+' 路，确认通道对应后开始采集':'未检测到视频输入，检查连接后重新扫描')
}
actions.connect=async()=>{
  if(saving||recorders.length)throw Error('请先等待当前录像保存')
  if(!navigator.mediaDevices?.getUserMedia)throw Error('当前浏览器不支持视频采集，请用 Edge 或 Chrome')
  if(!site()?.enabled)throw Error('请先在运维管理系统登记并启用终端')
  const ids=channels.map(channel=>$('#source-'+channel).value)
  if(!ids.some(Boolean)||ids[0]===ids[1])throw Error('请选择有效且不重复的相机通道')
  stop()
  channels.forEach(channel=>video(channel).srcObject=null)
  const token=run
  linked=site().id
  state.capturing=true
  const stationId=linked
  const labels=['-','-']
  try{
    for(const [position,id] of ids.entries()){
      if(!id)continue
      const stream=await navigator.mediaDevices.getUserMedia({video:id==='default'?true:{deviceId:{exact:id}},audio:false})
      if(token!==run){stream.getTracks().forEach(track=>track.stop());return}
      streams.push(stream)
      const player=video(channels[position])
      const track=stream.getVideoTracks()[0]
      labels[position]=(track.getSettings().deviceId||track.label).slice(0,24)
      player.srcObject=stream
      monitorFrames(player)
      await player.play()
    }
    if(labels[0]===labels[1])throw Error('两路不能使用同一视频输入')
    if(token!==run)return
    originId='USB:'+labels.join('/')
    let lastFresh=performance.now()
    const clock=timing.size===streams.length?'浏览器呈现':'浏览器取样'
    const send=async()=>{
      if(token!==run)return
      try{
        const [rgb,rgb_ms]=snapshot('rgb'),[ir,ir_ms]=snapshot('ir')
        if(!rgb&&!ir){
          if(performance.now()-lastFresh>6000)throw Error('连续 6 秒没有新帧，请检查窗口可见性和输入后重新连接')
          feedback('等待新的画面帧，请保持采集窗口可见')
          timer=setTimeout(send,250)
          return
        }
        lastFresh=performance.now()
        const {status}=await api('capture/'+stationId,{rgb,ir,rgb_ms,ir_ms,source:originId,clock})
        if(token!==run)return
        if(site()?.id===stationId){
          const changed=['armed','baseline','online','quality','zone_id'].some(k=>site()[k]!==status[k])
          Object.assign(site(),status)
          if(changed&&$('#detector'))$('#detector').innerHTML=detector()
        }
        feedback(stationId+' · '+clock+'　'+(ir&&rgb?'双路 Δt '+Math.abs(rgb_ms-ir_ms).toFixed(1)+' ms':rgb?'缺少热像新帧':'缺少可见光新帧'))
        timer=setTimeout(send,700)
      }catch(problem){if(token===run){stop();feedback(problem.message)}}
    }
    await send()
  }catch(problem){
    if(token!==run)return
    stop()
    feedback(problem.message)
    throw problem
  }
}
actions.stopCamera=stop
actions.sensor=async action=>{
  if(!site())throw Error('未选择点位')
  await api('sensor/'+site().id+'/'+action,{})
  await sync()
  if($('#detector'))$('#detector').innerHTML=detector()
  notify('采集设置已更新')
}
function detector(){
  const active=site()?.armed&&site()?.online
  return `<div class="row">${tag(site()?.zone_id||'未核区')}${tag(site()?.baseline?'已采空场':'空场未采集')}${tag(active?'判定已启动':'判定未启动',active?'green':'')}</div>
   <p>先核定双光防护图，确认区域清空后固定可见光参考帧。持续占用采用差分候选和底部中心估计，结果需人工复核。</p>
   <div class="row">${gate(role('engineer'),button('sensor:baseline','采集空场','camera')+button(site()?.armed?'sensor:stop':'sensor:arm',site()?.armed?'暂停判定':'启动判定','signal','primary'))}</div>`
}
export function capture(canvas){
  canvas.innerHTML=heading('双光采集','在本机连接可见光和热像 UVC 输入。保持本页打开，另开工作窗口核区或值守。',station()+jump('/ops#agents','终端管理','chip'))+
    `<div class="pair capture-pair">${channels.map((channel,index)=>`<div class="panel"><div class="panel-head"><h2>${index?'IR · 红外热像':'RGB · 可见光'}</h2><select id="source-${channel}" aria-label="选择${channel}相机"><option value="">未扫描</option></select></div>
    <div class="monitor"><div class="blank">${icon('camera')}等待授权接入</div><video id="camera-${channel}" muted playsinline></video></div></div>`).join('')}</div>
    <div class="connect-bar panel"><span id="capture-state">未采集 · 仅在主动授权后使用相机</span><div class="row">${site()?gate(role('engineer'),button('discover','扫描输入','refresh')+button('connect','开始采集','play','primary')+button('record','录制 30 秒','camera')+button('stopCamera','停止采集')):stationGate()}</div></div>
    <div class="split-cards">${card('持续占用支路','<div class="padded" id="detector">'+detector()+'</div>')}
    ${card('同步与留证',`<div class="padded"><p>优先使用浏览器帧呈现时间。取样时差不代表硬件曝光时差。保持窗口可见，另开窗口核区或值守，录像保存在运维系统的证据资源中。</p><div class="row"><a class="btn" target="_blank" href="/lab#zones">新窗口核区 ${icon('up')}</a><a class="btn" target="_blank" href="/watch#live">新窗口值守 ${icon('up')}</a></div></div>`)}</div>`
  state.cleanup=stop
  if($('#station'))$('#station').addEventListener('change',stop)
}
function finishRecording(){
  clearTimeout(recordTimer)
  recorders.forEach(recorder=>{if(recorder.state!=='inactive')recorder.stop()})
}
actions.record=async()=>{
  if(!linked||!streams.length)throw Error('请先开始采集')
  if(recorders.length){finishRecording();return}
  if(saving)throw Error('请等待录像写入')
  if(!window.MediaRecorder||!MediaRecorder.isTypeSupported('video/webm'))throw Error('请使用支持 WebM 录制的浏览器')
  const key=linked
  const source=originId
  const started=Date.now()/1000
  const id=crypto.randomUUID().replaceAll('-','')
  const button=$('[data-act=record]')
  const inputs=channels.filter(channel=>video(channel).srcObject)
  recorders=inputs.map(channel=>new MediaRecorder(video(channel).srcObject,{mimeType:'video/webm',videoBitsPerSecond:2200000}))
  button.textContent='结束并保存'
  button.disabled=true
  setTimeout(()=>button.disabled=false,1000)
  button.classList.add('danger')
  const tasks=recorders.map((recorder,position)=>new Promise((resolve,reject)=>{
    const chunks=[]
    recorder.ondataavailable=event=>chunks.push(event.data)
    recorder.onerror=()=>reject(Error('相机录制失败'))
    recorder.onstop=async()=>{
      saving=true
      try{
        const query=new URLSearchParams({started,ended:Date.now()/1000,source})
        const response=await fetch(`/api/record/${key}/${id}/${inputs[position]}?${query}`,{
          method:'POST',headers:{'X-Rail-Client':'workbench'},body:new Blob(chunks,{type:'video/webm'})
        })
        if(!response.ok)throw Error('录像未保存，请检查采集状态和存储空间')
        resolve()
      }catch(problem){reject(problem)}
    }
    recorder.start(1000)
  }))
  recordTimer=setTimeout(finishRecording,30000)
  const results=await Promise.allSettled(tasks)
  clearTimeout(recordTimer)
  recorders=[]
  saving=false
  button.textContent='录制 30 秒'
  button.classList.remove('danger')
  notify(results.some(item=>item.status==='rejected')?'部分通道未写入。请保持采集窗口可见，检查空间后重录。':'录像已保存至证据资源')
}
window.addEventListener('beforeunload',event=>{
  if(recorders.length||saving){event.preventDefault();event.returnValue=true}
})
