import {$,esc,icon,tag,button,tool,jump,card,heading,station,stationGate,img,site,state,role,guest,gate,api,actions,modal,marks,frameImage,pointXY,choice,summary,opts,notify} from './ui.js'
import {eventsList,setupEvents,eventsTable} from './events.js'

import {groundPlan} from './plan.js'
let view='plan'
export const watchPages={overview:['apps','综合态势'],live:['camera','双光值守'],events:['bell','事件追溯'],training:['play','模拟训练']}
const sceneNames=['并行股道','站台邻线','夜间检修']
let scene=0
function trackDrawing(){
  const rail=(horizontal,near=450)=>`M${430+horizontal*.11} 45 L${430+horizontal} ${near}`
  const rows=Array.from({length:31},(_,number)=>(number/30)**2)
  const tracks=[-340,0,340].map(offset=>{
    const left=offset-73,right=offset+73
    return `<g opacity="${offset===0?1:.56}">
      <path d="M${430+(offset-115)*.11} 45L${430+offset-115} 450H${430+offset+115}L${430+(offset+115)*.11} 45Z" fill="url(#bed)"/>
      ${rows.map(fraction=>{
        const scale=.11+.89*fraction
        return `<path d="M${430+(offset-110)*scale} ${45+405*fraction}h${220*scale}" stroke="#3d627b" stroke-width="${2+fraction*8}"/>`
      }).join('')}
      ${[left,right].map(pos=>`<path d="${rail(pos)}" stroke="#081527" stroke-width="11"/><path d="${rail(pos)}" stroke="${offset?'#517da3':'#819fb7'}" stroke-width="5"/><path d="${rail(pos-3)}" stroke="#c6eaff" stroke-width="1.3"/>`).join('')}
    </g>`
  }).join('')
  const poles=[.15,.34,.64].map(fraction=>{
    const width=548*(.11+.89*fraction)
    const pos=45+405*fraction
    const rise=350*(.11+.89*fraction)
    return `<g transform="translate(430 ${pos})" stroke="#41709a" fill="none" opacity=".48"><path d="M-${width} 0v-${rise}h${2*width}v${rise}" stroke-width="${2+fraction*5}"/><path d="M-${width} -${rise*.9}h${2*width}M-${width} -${rise*.63}l${rise*.35} -${rise*.35}M${width} -${rise*.63}l-${rise*.35} -${rise*.35}" stroke-width="2"/></g>`
  }).join('')
  const label=(left,top,value,color='#98bad5')=>`<g transform="translate(${left} ${top})"><rect x="-44" y="-15" width="88" height="30" fill="#071a2d" stroke="${color}" stroke-opacity=".55" rx="4"/><text fill="${color}" text-anchor="middle" y="5" font-size="14">${value}</text></g>`
  return `<svg class="railview" preserveAspectRatio="none" viewBox="0 0 860 445" role="img" aria-label="目标股道、相邻股道、四控制点和外围误差带方案示意">
    <defs><linearGradient id="bed" x2="0" y2="1"><stop stop-color="#213e55"/><stop offset="1" stop-color="#142839"/></linearGradient>
    <radialGradient id="sky" cx="50%" cy="10%" r="82%"><stop stop-color="#245780"/><stop offset=".4" stop-color="#102a44"/><stop offset="1" stop-color="#08182a"/></radialGradient>
    <linearGradient id="hot" x2="0" y2="1"><stop stop-color="#37cbe5" stop-opacity=".15"/><stop offset="1" stop-color="#2bedd6" stop-opacity=".34"/></linearGradient></defs>
    <rect width="860" height="445" fill="url(#sky)"/>
    <g stroke="#42729a" opacity=".35">${Array.from({length:33},(_,index)=>`<path d="${rail((index-16)*65)}"/>`).join('')}
    ${rows.map(fraction=>`<path d="M0 ${45+405*fraction}H860"/>`).join('')}</g>
    <path d="M430 45 0 73H860Z" fill="#3d7aa0" opacity=".22"/>
    ${tracks}${poles}
    <path d="M396 102H464L573 396H287Z" fill="#ffb353" fill-opacity=".14" stroke="#e6aa59" stroke-dasharray="7 6" stroke-width="2"/>
    <path d="M404 126H456L529 362H331Z" fill="url(#hot)" stroke="#52f0da" stroke-width="2.8"/>
    <path d="M404 126H456L529 362H331Z" fill="none" stroke="#76f7df" stroke-opacity=".25" stroke-width="12"/>
    <path d="M430 73V399" stroke="#6bddff" stroke-width="1.3" stroke-dasharray="5 8" opacity=".8"/>
    ${[[404,126],[456,126],[529,362],[331,362]].map(([left,top],idx)=>`<circle cx="${left}" cy="${top}" r="6" stroke="#bcfff3" stroke-width="2" fill="#0f8f8b"/><text fill="#abfff0" font-size="17" font-weight="bold" x="${left+(left>430?12:-22)}" y="${top-5}">${'ABCD'[idx]}</text>`).join('')}
    <path d="M473 181 574 115H662" stroke="#5aead8" fill="none"/><circle cx="473" cy="181" r="4" fill="#5aead8"/>
    <path d="M326 294 230 242H164" stroke="#f2b968" fill="none"/><circle cx="326" cy="294" r="4" fill="#f2b968"/>
    ${label(619,114,'核心区','#67f9de')}${label(190,241,'外围预警区','#ffd08b')}
    ${label(430,409,'目标股道','#65f9df')}${label(140,409,scene===1?'站台侧':'相邻股道')}${label(720,409,scene===2?'检修通道':'相邻股道')}
    <g id="moving"></g></svg>`
}
function reference(){
  return `<div class="reference"><button class="image-tile split" data-act="photo:22"><img src="${img(22)}" alt="双光感知同场方案示意"><span>RGB　可见光</span><span>IR　红外热像</span></button>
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
function brief(){
  const [scenario,route,target]=sceneGoals[scene]
  return `<div class="meters scenario">${[['rails','场景',scenario,'#training'],['play','演练动作',route,'#training'],['scan','复核重点',target,'/lab#zones'],['chart','主试计划','10 m · 30 次','/lab#trials']].map(([key,label,val,url])=>
    `<a href="${url}">${icon(key)}<div><small>${label}</small><b>${val}</b></div>${icon('up')}</a>`).join('')}</div>`
}
function pointSteps(d){
  const steps=[['chip','终端登记','/ops#agents',d?.enabled],['camera','双路采集','/lab#capture',d?.online&&d.rgb&&d.ir],['zone','防护图','/lab#zones',d?.zone],['signal','占用判定','/lab#capture',d?.armed]]
  return `<div class="steps">${steps.map(([key,label,url,ok])=>`<a class="${ok?'ready':''}" href="${url}">${icon(key)}<span>${label}</span></a>`).join('')}</div>`
}
actions.mapView=mode=>{view=mode;state.render()}
function overview(canvas){
  const {devices,events}=state.data
  const total=devices.length
  const counts=[devices.filter(row=>row.online).length,devices.filter(row=>row.zone).length,events.filter(row=>!row.cleared).length,events.filter(row=>row.status==='待领取').length]
  const entries=site()?events.filter(row=>row.device===site().id):events
  const d=site()
  const zone=d?.zone
  const active=entries.filter(entry=>!entry.cleared&&entry.zone===zone?.id)
  const plan=zone&&view==='plan'
  const useLive=d?.online
  const switcher=zone?`<div class="segment">${button('mapView:plan','实测平面','',plan?'active':'')}${button('mapView:scene','透视示意','',plan?'':'active')}</div>`:jump('#training','路线演练','play','text')
  const stale=`<div class="signal-loss">${icon('camera')}<h2>${esc(d?.quality)}</h2><p>${d?.heartbeat?'最近心跳　'+esc(d.heartbeat.slice(0,19).replace('T',' ')):'当前点位尚无现场画面'}</p>${jump('/lab#capture','查看采集状态','arrow')}</div>`
  canvas.innerHTML=`<div class="watch-head"><div><h1>轨道侵线监测</h1>${total?station()+tag(d.quality,d.quality==='配对通过'?'green':'amber'):tag('方案视图 · 非实时','amber')}</div><div class="row">${!total?sceneNames.map((name,number)=>button('scene:'+number,name,'',number===scene?'active':'' )).join(''):''}${jump('/ops#agents','终端管理','chip')}</div></div>
   ${guest()?brief():`<div class="meters">${['在线终端','已核定点位','未清空事件','待领取任务'].map((label,index)=>`<a href="${['/ops#agents','/lab#zones','#events','/ops#tasks'][index]}">${icon(['signal','zone','bell','tasks'][index])}<span>${label}</span><strong>${guest()?'—':counts[index]}</strong><small>${index<2&&!guest()?'/ '+total:''}</small></a>`).join('')}</div>`}
   <div class="screen-grid">
    ${card(plan?'核定防护图':'股道防护态势',`<div class="model">${plan?groundPlan(zone,active):trackDrawing()}</div><div class="legend"><span>核心区</span><span>外围预警区</span><span>边界误差带</span><small>${plan?'地面坐标 · 米':'示意图 · 不作测量'}</small></div>`,switcher,'track')}
    ${card(d?'现场通道':'双光感知图例',useLive?'<div id="pair" class="stack"></div>':d?stale:reference(),d?'<span id="feed-state">'+tag(d.online?'正在连接':d.quality,'amber')+'</span>':tag('项目图例 · 非直播'),'wall')}
    ${card('事件队列',eventsTable(entries.slice().sort((a,b)=>Number(a.cleared)-Number(b.cleared)),true),jump('#events','全部事件','arrow','text'),'queue')}
    ${card('点位核验',pointSteps(d),d?tag(d.zone_id||'待核区'):stationGate(),'readiness')}
   </div>`
  if(useLive)connect()
  if(zone&&!plan)$('#moving').innerHTML=active.map(entry=>{
    const depth=Math.max(0,Math.min(1,1-entry.location.y/zone.depth))
    const left=Math.max(35,Math.min(825,430+(entry.location.x/zone.width-.5)*(52+depth*146)))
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
  canvas.innerHTML=heading('模拟训练','按研究报告三类路线演练区属变化。仅用于教学，不写入事件、任务或实测统计。',tag('独立演练','amber'))+
    `<div class="training">${card('路线推演',`<div class="model">${trackDrawing()}</div>`)}
    ${card('动作脚本',`<div class="padded">${choice('route','选择路线',['界外通过','近界折返','越界停留','小件留置'])}
    <div class="row">${button('run','开始演练','play','primary')}${button('resetRun','复位','refresh')}</div>
    <label>演练进度<input type="range" id="progress" min="0" max="100" value="0"></label><div id="result"></div></div>`)}</div>`
  const slider=$('#progress')
  const route=$('[name=route]')
  let timer
  function paint(){
    const progress=Number(slider.value)/100
    const left=[190+progress*50,220+133*Math.sin(progress*Math.PI),200+230*Math.min(1,progress*1.5),610-180*Math.min(1,progress*2)][route.selectedIndex]
    const delta=Math.abs(left-430)
    const text=delta<53?'核心区占用':delta<67?'误差带 · 待复核':delta<87?'外围预警':'区外通行'
    $('#moving').innerHTML=`<g transform="translate(${left},260)" stroke="white" stroke-width="4"><circle r="14" fill="#1289f3"/><circle r="25" fill="none" opacity=".4"/></g>`
    $('#result').innerHTML=`<h2>${text}</h2><p>${['界外经过不应计为核心区告警。','邻近边界时复核接触位置，折返不等于跨入。','进入核心区后核查驻留时长、画质与事件号。','人员退出后继续复核留下的小件，确认清空再解除。'][route.selectedIndex]}</p>`
  }
  actions.resetRun=()=>{clearInterval(timer);slider.value=0;paint()}
  actions.run=()=>{actions.resetRun();timer=setInterval(()=>{slider.value=Number(slider.value)+1;paint();if(slider.value==='100')clearInterval(timer)},65)}
  slider.oninput=()=>{clearInterval(timer);paint()}
  route.onchange=actions.resetRun
  route.value=sceneGoals[scene][1]
  state.cleanup=()=>clearInterval(timer)
  paint()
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
