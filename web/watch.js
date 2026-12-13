import {$,esc,icon,tag,button,tool,jump,card,heading,station,stationGate,img,site,state,role,guest,gate,api,actions,modal,marks,frameImage,pointXY,choice,summary,opts,notify} from './ui.js'
import {eventsList,setupEvents,eventsTable} from './events.js'

import {groundPlan} from './plan.js'
let view='plan'
export const watchPages={overview:['apps','综合态势'],live:['camera','双光值守'],events:['bell','事件追溯'],training:['play','模拟训练']}
const sceneNames=['并行股道','站台邻线','夜间检修']
let scene=0,requestedRoute=null
import {corridor} from './corridor.js'
const trackDrawing=()=>corridor(scene)
function reference(){
  return `<div class="reference"><button class="image-tile split" data-act="compare"><img src="${img(22)}" alt="双光感知同场方案示意"><span>RGB　可见光</span><span>IR　红外热像</span><em>${icon('scan')} 滑动对照</em></button>
    ${[ [30,29,33][scene],18 ].map((number,index)=>`<button class="image-tile" data-act="photo:${number}"><img src="${img(number)}" alt="项目图例"><span>${index?'常温小件':'人员脚点'}</span></button>`).join('')}</div>`
}
function pair(frame,zone){
  return ['rgb','ir'].map(channel=>`<div class="picture">${frameImage(frame,channel)}${zone&&frame?.[channel]?marks(zone[channel]):''}<span class="caption">${channel==='rgb'?'RGB · 可见光':'IR · 热像'}</span></div>`).join('')
}
function feedStats(frame){
  return summary([['时源',frame?.clock||'—'],['两路时差',frame?.ir&&frame.rgb?Math.abs(frame.ir_ms-frame.rgb_ms).toFixed(1)+' ms':'—'],['核区版本',frame?.zone?.id||site()?.zone_id||'未核定'],['持续占用',frame?.armed?'已启用':'未启用']])
}
function offsetChart(frames,limit){
  const valid=frames.filter(value=>value!==null)
  if(!valid.length)return '<div class="empty">接入同一终端的两路画面后，显示最近 16 组取样时差。</div>'
  const peak=Math.max(1,...valid)
  return `<div class="delta"><div>峰值 <b>${peak===1?Math.max(...valid):peak} ms</b><small>有效配对 ${valid.length} / ${frames.length}</small></div>
   <div class="bars">${frames.map(value=>`<span class="${value==null?'no-frame':limit&&value>limit?'over':''}" title="${value===null?'缺路':value+' ms'}"><i style="height:${value===null?0:Math.max(3,value/peak*100)}%"></i></span>`).join('')}</div></div>`
}
function connect(){
  if(!site()||guest())return
  const output=$('#pair')
  const device=site()
  const second=$('#second')
  let stopped=false
  let timeout
  async function tick(){
    try{
      const frame=await api('live/'+device.id)
      if(stopped)return
      output.innerHTML=pair(frame,frame.zone)
      for(const picture of output.querySelectorAll('.picture')){
        const image=picture.querySelector('img')
        if(!image)continue
        const overlay=document.createElement('div')
        overlay.className='fitted-frame'
        for(const child of [...picture.children])if(!child.matches('.caption'))overlay.append(child)
        overlay.style.setProperty('--frame-height',picture.clientHeight+'px')
        picture.append(overlay)
      }
      if($('#offsets'))$('#offsets').innerHTML=offsetChart(frame.offsets,frame.zone?.sync)
      if($('#feed-stats'))$('#feed-stats').innerHTML=feedStats(frame)
      const dual=frame.ir&&frame.rgb
      const offset=Math.abs(frame.ir_ms-frame.rgb_ms)
      $('#feed-state').innerHTML=!dual?tag('单路可用','amber'):frame.zone&&offset>frame.zone.sync?tag('时差超限','red'):frame.zone?tag('配对通过','green'):tag('双路 · 未核区','amber')
    }catch{
      if(stopped)return
      output.innerHTML=pair(null,null)
      if($('#offsets'))$('#offsets').innerHTML=offsetChart([])
      if($('#feed-stats'))$('#feed-stats').innerHTML=feedStats(null)
      $('#feed-state').innerHTML=tag('等待信号','amber')
    }
    if(second?.value){
      const key=second.value
      const other=await api('live/'+key).catch(()=>null)
      if(stopped)return
      if(second.value===key)$('#other').innerHTML=pair(other,other?.zone)
    }
    timeout=setTimeout(tick,650)
  }
  tick()
  state.cleanup=()=>{stopped=true;clearTimeout(timeout)}
}
const sceneGoals=[
  ['邻线通过','近界折返','脚点与区属','相邻股道'],
  ['站台通行','界外通过','邻线误报','站台边缘'],
  ['弱光作业','越界停留','双光互补','检修通道']
]
actions.compare=()=>{
  modal('双光同场对照',`<div class="compare" style="--cut:50%">
    <div class="visible-half"><img src="${img(22)}" alt="可见光图例"></div>
    <div class="heat-half"><img src="${img(22)}" alt="热像图例"></div>
    <div class="division"></div><input id="wipe" type="range" min="0" max="100" value="50" aria-label="双光分界线">
    <span>RGB · 可见光</span><span>IR · 热像</span></div>
    <p>拖动分界线对照两路画面。素材取自路演图例，仅供观察，未做像素级配准。</p>
    <div class="row">${button('wipe:100','可见光')}${button('wipe:50','并排对照')}${button('wipe:0','热像')}${button('photo:22','原图','image','text')}</div>`,null,'',true)
  const input=$('#wipe')
  input.oninput=()=>$('.compare').style.setProperty('--cut',input.value+'%')
  actions.wipe=value=>{input.value=value;input.oninput()}
}
const routes=['界外通过','近界折返','越界停留','小件留置']
const notes=['核对相邻股道通行是否误入本线。','观察脚点接近误差带后折返的过程。','核查越界时刻和持续占用时长。','核实人员离开后物件是否仍在区内。']
// Intersections of the corridor outlines with the contact line at SVG y=260.
const inner=20+69*(260-132)/223,outer=32+77*(260-120)/249,warning=35+111*(260-105)/289
function stage(index,progress){
  const x=[170+progress*82,220+128*Math.sin(progress*Math.PI),210+220*Math.min(1,progress*1.55),636-206*Math.min(1,progress*2)][index]
  const d=Math.abs(430-x)
  const status=d<inner?'核心区占用':d<=outer?'误差带 · 待复核':d<warning?'外围预警':'区外通行'
  return {x,status}
}
function drawRoute(index,progress,blind=false){
  const {x,status}=stage(index,progress)
  const d=Math.abs(430-x)
  const color=blind?'#daeeff':d<inner?'#ff907e':d<=outer?'#d1bafe':d<warning?'#ffc263':'#7ee4ff'
  const start=index===3?636:index===0?170:index===1?220:210
  const walkX=index===3?x+Math.max(0,Math.min(1,(progress-.5)*3))*196:x
  const stride=Math.round(5*Math.sin(progress*Math.PI*14))
  const subject=`<g transform="translate(${walkX},260)" stroke="#e4f5ff" stroke-linecap="round" stroke-linejoin="round" stroke-width="4" fill="none">
    <circle cy="-44" r="5" fill="#d6e8f8" stroke-width="2"/>
    <path d="M0 -35V-17M-9 -21L-6 -32H6L9 -21M${-7-stride} 0L0 -17L${7+stride} 0"/>
    <path d="M-5 -29H5V-19H-5Z" stroke="#ffbf50" fill="#ffc359"/>
    </g>`
  const item=index===3?`<g transform="translate(${x},260)"><rect x="-13" y="-12" width="26" height="13" rx="2" fill="#ffd06e" stroke="#784932" stroke-width="2"/><path d="M-5 -12v-4H5v4" stroke="white" fill="none" stroke-width="2"/></g>`:''
  $('#moving').innerHTML=`<path d="M${start} 260H${x}" stroke="${color}" stroke-width="3" stroke-dasharray="5 4"/>
    <g transform="translate(${x},260)"><circle r="18" fill="${color}" opacity=".3" stroke="white"/>
    <circle r="5" fill="${color}" stroke="white" stroke-width="2"/></g>${subject}${item}`
  return status
}
function showcase(canvas){
  const route=sceneGoals[scene][1]
  const shortcuts=[
    ['zone','标定核区','检验近、中、远三点','/lab#zones'],
    ['camera','双光采集','接入可见光与热像','/lab#capture'],
    ['signal','连续观测','核对配对与断流时长','/ops#runs'],
    ['chart','效能评估','10 m 主试 · 30 次计划','/lab#results']
  ]
  canvas.innerHTML=`<div class="watch-head"><div><h1>轨道侵线监测</h1>${tag('方案演示 · 非实时','amber')}</div><div class="row"><div class="segment scenes">${sceneNames.map((name,i)=>button('scene:'+i,name,'',scene===i?'active':'')).join('')}</div>${jump('/ops#agents','终端管理','chip')}</div></div>
    <div class="screen-grid showcase">
      ${card('股道防护态势',`<div class="model">${trackDrawing()}</div>
        <div class="legend"><span>核心区</span><span>外围预警区</span><span>边界误差带</span><small>透视示意 · 不作测量</small></div>
        <div class="quick-run">${button('demo','开始演练','play','primary')}<select aria-label="演练路线" id="quick-route">${opts(routes,route)}</select>
        <input aria-label="演练进度" type="range" id="demo-time" value="0" min="0" max="100"><b id="demo-status">${sceneGoals[scene][2]}</b>${tool('rewind','复位','refresh')}</div>`,`<div class="row">${button('layers','隐藏标注','eye','text')}${tool('enlarge','放大态势','full')}</div>`,'track')}
      ${card('双光感知',reference()+`<div class="scene-readout"><small>场景 0${scene+1}</small><div><b>${sceneGoals[scene][0]}</b><p>${notes[routes.indexOf(route)]}</p></div>${button('toLesson','推演','arrow','text')}</div>`,tag('项目图例 · 非直播'),'wall')}
    </div>
    <section class="workflow">${shortcuts.map(([key,title,hint,url],i)=>`<a href="${url}"><span>${icon(key)}</span><div><b>${title}</b><small>${hint}</small></div>${icon('up')}</a>`).join('')}</section>`
  const slider=$('#demo-time'),select=$('#quick-route'),start=$('[data-act=demo]')
  let timer
  const paint=()=>{$('#demo-status').textContent=drawRoute(select.selectedIndex,slider.value/100)}
  function pause(){
    clearInterval(timer);timer=null
    start.innerHTML=icon('play')+(Number(slider.value)>0&&Number(slider.value)<100?'继续演练':'开始演练')
  }
  actions.toLesson=()=>{requestedRoute=select.selectedIndex;location.hash='training'}
  actions.demo=()=>{
    if(timer)return pause()
    if(slider.value==='100')slider.value=0
    start.innerHTML=icon('pause')+'暂停演练'
    timer=setInterval(()=>{slider.value=Number(slider.value)+1;paint();if(slider.value==='100')pause()},70)
  }
  actions.rewind=()=>{
    slider.value=0;pause();$('#moving').replaceChildren()
    $('#demo-status').textContent='等待演练'
  }
  slider.oninput=()=>{pause();paint()}
  select.onchange=()=>{actions.rewind();$('.scene-readout p').textContent=notes[select.selectedIndex];$('.scene-readout b').textContent=select.value}
  actions.layers=()=>{
    const hide=$('.scenic').classList.toggle('hide-labels')
    $('[data-act=layers]').innerHTML=icon('eye')+(hide?'显示标注':'隐藏标注')
  }
  actions.enlarge=()=>{
    const track=$('.track')
    if(document.fullscreenElement===track)return document.exitFullscreen()
    return track.requestFullscreen()
  }
  state.cleanup=pause
}
function pointSteps(d){
  const steps=[['chip','终端登记','/ops#agents',d?.enabled],['camera','双路采集','/lab#capture',d?.online&&d.rgb&&d.ir],['zone','防护图','/lab#zones',d?.zone],['signal','占用判定','/lab#capture',d?.armed]]
  return `<div class="steps">${steps.map(([key,label,url,ok])=>`<a class="${ok?'ready':''}" href="${url}">${icon(key)}<span>${label}</span></a>`).join('')}</div>`
}
actions.mapView=mode=>{view=mode;state.render()}
function overview(canvas){
  const {devices,events}=state.data
  if(guest()||!devices.length)return showcase(canvas)
  const total=devices.length
  const counts=[devices.filter(row=>row.online).length,devices.filter(row=>row.zone).length,events.filter(row=>!row.cleared).length,events.filter(row=>row.status==='待领取').length]
  const d=site()||devices[0]
  const entries=events.filter(row=>row.device===d.id)
  const zone=d?.zone
  const active=entries.filter(entry=>!entry.cleared&&entry.zone===zone?.id)
  const plan=zone&&view==='plan'
  const useLive=d?.online
  const switcher=zone?`<div class="segment">${button('mapView:plan','实测平面','',plan?'active':'')}${button('mapView:scene','透视示意','',plan?'':'active')}</div>`:jump('#training','路线演练','play','text')
  const stale=`<div class="signal-loss">${icon('camera')}<h2>${esc(d?.quality)}</h2><p>${d?.heartbeat?'最近心跳　'+esc(d.heartbeat.slice(0,19).replace('T',' ')):'当前点位尚无现场画面'}</p>${jump('/lab#capture','查看采集状态','arrow')}</div>`
  canvas.innerHTML=`<div class="watch-head"><div><h1>轨道侵线监测</h1>${station()+tag(d.quality,d.quality==='配对通过'?'green':'amber')}</div><div class="row">${jump('/ops#agents','终端管理','chip')}</div></div>
   <div class="meters">${['在线终端','已核定点位','未清空事件','待领取任务'].map((label,index)=>`<a href="${['/ops#agents','/lab#zones','#events','/ops#tasks'][index]}">${icon(['signal','zone','bell','tasks'][index])}<span>${label}</span><strong>${counts[index]}</strong><small>${index<2?'/ '+total:''}</small></a>`).join('')}</div>
   <div class="screen-grid">
    ${card(plan?'核定防护图':'股道防护态势',`<div class="model">${plan?groundPlan(zone,active):trackDrawing()}</div><div class="legend"><span>核心区</span><span>外围预警区</span><span>边界误差带</span><small>${plan?'地面坐标 · 米':'示意图 · 不作测量'}</small></div>`,switcher,'track')}
    ${card('现场通道',useLive?'<div id="pair" class="stack"></div>':stale,'<span id="feed-state">'+tag(d.online?'正在连接':d.quality,'amber')+'</span>','wall')}
    ${card('事件队列',eventsTable(entries.slice().sort((a,b)=>Number(a.cleared)-Number(b.cleared)),true),jump('#events','全部事件','arrow','text'),'queue')}
    ${card('点位核验',pointSteps(d),tag(d.zone_id||'待核区'),'readiness')}
   </div>`
  if(useLive)connect()
  if(zone&&!plan)$('#moving').innerHTML=active.map(entry=>{
    const depth=1-entry.location.y/zone.depth
    const left=430+(entry.location.x/zone.width-.5)*(52+depth*146)
    if(depth<0||depth>1||left<20||left>840)return ''
    return `<g transform="translate(${left} ${126+236*depth})" data-act="event:${entry.id}" style="cursor:pointer"><title>${entry.id}</title><circle r="14" fill="#ff643b" opacity=".4"/><circle r="7" fill="#ff663b" stroke="white"/></g>`
  }).join('')
}
function live(canvas){
  const others=state.data.devices.filter(item=>item.id!==site()?.id)
  const extra=others.length?`<select id="second" aria-label="四画面第二点位">${opts([['','单点双路'],...others.map(item=>[item.id,'四画面 · '+item.name])])}</select>`:''
  canvas.innerHTML=heading('双光值守','主点位用于登记观察。可追加一个点位组成四画面；超过 6 秒无新帧时隐藏画面。',station()+extra+stationGate())+
    card('同步取样',`<div class="pair live-pair" id="pair">${pair(null,null)}</div><div id="other" class="pair live-pair" hidden></div><div id="feed-stats">${feedStats(null)}</div>`,'<span id="feed-state">'+tag('未连接')+'</span>')+
    `<div class="heading"><div><h2>接触位置与事件</h2><p>在可见光画面标记脚点或小件底部。未核区、时差超限或缺少热像时转入待复核。</p></div>${gate(role('reviewer','engineer'),button('observe','登记观察','plus','primary'))}</div>`
  canvas.insertAdjacentHTML('beforeend',card('双路取样时差','<div id="offsets">'+offsetChart([])+'</div>',tag('浏览器时钟 · 橙色为超限')))
  if($('#second'))$('#second').onchange=()=>{
    $('#other').hidden=!$('#second').value
    $('#other').innerHTML=pair(null,null)
  }
  connect()
}
actions.observe=async()=>{
  if(!site())return notify('请先登记终端')
  const frame=await api('observe/'+state.device,{})
  if(!frame.rgb)return notify('需要可见光画面')
  let point
  const device=site()
  modal('登记现场观察',`<p>点击脚点或物件底部，选取接触位置。请在 2 分钟内提交。</p><div id="marking" class="picture">${frameImage(frame,'rgb')}<div class="layer">${marks(device.zone?.rgb||[])}</div></div>
    ${choice('kind','观察对象',['人员','工具或材料','未定类占用','遮挡或断流'])}<label>观察说明<textarea name="note" required maxlength="500" placeholder="区属、可辨性与持续情况"></textarea></label>`,
    fields=>{
      if(!point)throw Error('请先选取接触位置')
      return api('events/'+device.id,{...fields,point,frame_id:frame.id,revision:frame.revision})
    },'登记并留证')
  $('#marking').onclick=event=>{point=pointXY(event);$('#marking .layer').innerHTML=marks(device.zone?.rgb||[],null,point)}
}
function training(canvas){
  const answers=['区外通行','外围预警','误差带 · 待复核','核心区占用']
  const reasons=[
    '接触点仍在外围线之外。邻线通行不能直接记为本线侵限。',
    '接触点进入虚线范围，但还没有触及边界误差带。',
    '接触点靠近核定边界。需要复核原片及独立测点误差。',
    '接触点已经进入核心区。现场还需核查持续时间和证据质量。'
  ]
  const cues=[[0,25,50,75,100],[0,30,41,50,60,76,100],[0,38,45,48,65,100],[0,29,34,40,50,84,100]]
  const names=['区外','外围','误差带','核心区']
  const hint=['沿邻线移动','接近后折返','进入后停留','留物后离场']
  canvas.innerHTML=heading('模拟训练','在固定股道上练习区属判读，拖动时间轴或逐段查看接触位置。',tag('独立演练 · 不计入实测','amber')+jump('#overview','返回态势','back'))+
    `<div class="lesson-tabs">${routes.map((name,i)=>`<button type="button" data-act="lesson:${i}"><span>0${i+1}</span><div><b>${name}</b><small>${hint[i]}</small></div>
      <svg viewBox="0 0 74 48" aria-hidden="true"><rect x="29" y="3" width="28" height="42" rx="3" stroke="#5bb6aa" fill="#184451"/><path d="M24 4V44M62 4V44" stroke="#e8af70" stroke-dasharray="4 3"/><path d="${['M7 40L15 7','M7 40L26 24 7 7','M7 40L43 23V12','M71 38L44 24 71 10'][i]}" stroke="#9fd3f5" stroke-width="2.5" fill="none" stroke-linecap="round"/><circle cx="${[15,26,43,44][i]}" cy="${[7,24,12,24][i]}" r="3.5" fill="#ffd281"/></svg></button>`).join('')}</div>
    <div class="training lesson-grid">
    ${card('路线推演',`<div class="model">${trackDrawing()}</div>
      <div class="lesson-player">
        <div class="phase" id="phase"></div>
        <input type="range" id="progress" aria-label="演练进度" min="0" max="100" value="0">
        <div class="row">${button('run','开始演练','play','primary')}${tool('stepLesson:-1','上一阶段','back')}${tool('stepLesson:1','下一阶段','next')}${tool('resetRun','复位','refresh')}
          <span id="elapsed-demo"></span><select id="rate" aria-label="播放速度">${opts([[.25,'0.25 ×'],[.5,'0.5 ×'],[1,'1 ×'],[2,'2 ×']],1)}</select></div>
      </div>`,tag('位置示意 · 非现场画面'),'lesson-player-panel')}
    ${card('判读练习',`<div class="padded"><div class="segment">${button('practice:free','跟随讲解','','active')}${button('practice:quiz','自主判读')}</div>
      <div id="result" aria-live="polite"></div>
      <div id="quiz" hidden></div><div id="cues"></div>
      <p class="lesson-tip">演练只看接触位置。实际复核还需要检查点位、时差与证据可用性。</p></div>`,icon('guide'))}</div>`
  const slider=$('#progress'),run=$('[data-act=run]'),rate=$('#rate')
  let index=requestedRoute??routes.indexOf(sceneGoals[scene][1]),timer,blind=false,question=0,right=0,answered=false
  requestedRoute=null
  const questions=[[2,0],[1,39],[2,46],[3,86],[0,89],[1,50]]
  function stop(){
    clearInterval(timer);timer=null
    run.innerHTML=icon('play')+(slider.value==='0'?'开始演练':slider.value==='100'?'重新演练':'继续演练')
  }
  function paint(){
    const p=Number(slider.value),answer=answers.indexOf(drawRoute(index,p/100,blind&&!answered))
    $('#elapsed-demo').textContent=(p*.08).toFixed(2)+' / 8.00 s'
    if(blind&&!answered)return
    const result=$('#result')
    const title=answers[answer]
    if(result.dataset.status!==title||result.dataset.late!==String(index===3&&p>=70)){
      result.dataset.status=title;result.dataset.late=String(index===3&&p>=70)
      result.innerHTML=`<small>${blind?'本题依据':'当前区属'}</small><h2 class="answer-${answer}">${title}</h2><p>${index===3&&p>=70?'人员离开后仍需跟进遗留物。':''}${reasons[answer]}</p>`
    }
    for(const b of document.querySelectorAll('#cues button'))b.classList.toggle('active',Number(b.dataset.act.split(':')[1])===p)
  }
  function update(){
    stop()
    document.querySelectorAll('.lesson-tabs button').forEach((b,i)=>{b.classList.toggle('active',i===index);b.disabled=blind})
    document.querySelectorAll('.lesson-player button,.lesson-player input,.lesson-player select').forEach(el=>el.disabled=blind)
    $('#phase').innerHTML=blind?'':Array.from({length:101},(_,i)=>`<i class="phase-${answers.indexOf(stage(index,i/100).status)}"></i>`).join('')
    $('#cues').hidden=blind
    $('#cues').innerHTML=`<h3>关键位置</h3>${cues[index].map(p=>button('seek:'+p,(p*.08).toFixed(2)+' s　'+names[answers.indexOf(stage(index,p/100).status)],'next','text')).join('')}`
    $('#quiz').hidden=!blind
    delete $('#result').dataset.status
    if(blind){
      $('#result').innerHTML=`<small>第 ${question+1} / ${questions.length} 题　·　已答对 ${right} 题</small><h2>接触点在哪个区域？</h2><p>观察画面中的落点，选择最符合的判断。</p>`
      $('#quiz').innerHTML=answers.map((a,i)=>button('answer:'+i,a,'','block')).join('')
    }
    paint()
  }
  actions.answer=value=>{
    if(answered||!blind)return
    answered=true
    const correct=answers.indexOf(stage(index,slider.value/100).status)
    const ok=Number(value)===correct
    if(ok)right++
    paint()
    const end=question===questions.length-1
    $('#quiz').innerHTML=`<p>${ok?'判断正确':'选择了「'+answers[Number(value)]+'」'}　·　${end?'本轮':'目前'}答对 ${right} / ${question+1}</p>${button('nextQuestion',end?'再练一轮':'下一题','arrow','primary block')}`
  }
  function ask(){
    answered=false
    index=questions[question][0];slider.value=questions[question][1];update()
  }
  actions.nextQuestion=()=>{question=(question+1)%questions.length;if(!question)right=0;ask()}
  actions.practice=mode=>{
    blind=mode==='quiz'
    document.querySelectorAll('[data-act^="practice:"]').forEach(b=>b.classList.toggle('active',b.dataset.act==='practice:'+mode))
    if(blind){question=0;right=0;ask()}
    else{slider.value=0;update()}
  }
  actions.lesson=i=>{index=Number(i);slider.value=0;update()}
  actions.resetRun=()=>{slider.value=0;stop();paint()}
  actions.run=()=>{
    if(timer)return stop()
    if(slider.value==='100')slider.value=0
    run.innerHTML=icon('pause')+'暂停演练'
    let step=Number(slider.value)
    timer=setInterval(()=>{step+=Number(rate.value);slider.value=step;paint();if(step>=100)stop()},80)
  }
  actions.seek=p=>{slider.value=p;stop();paint()}
  actions.stepLesson=dir=>{
    const points=cues[index],p=Number(slider.value)
    actions.seek(dir==='1'?points.find(t=>t>p)??100:points.findLast(t=>t<p)??0)
  }
  slider.oninput=()=>{stop();paint()}
  state.cleanup=stop
  update()
}
actions.scene=number=>{scene=Number(number);state.render()}
export function watch(canvas){
  if(state.page==='overview')overview(canvas)
  if(state.page==='live')live(canvas)
  if(state.page==='training')training(canvas)
  if(state.page==='events'){
    canvas.innerHTML=heading('事件追溯','按事件编号回查防护图、建档帧、前后取样与处理记录。',jump('#live','双光值守','camera'))+card('事件档案',eventsList())
    setupEvents()
  }
}
