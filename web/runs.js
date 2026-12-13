import {$,esc,api,actions,button,card,dialog,exportCSV,field,gate,heading,icon,jump,modal,role,site,state,station,stationGate,summary,table,tag} from './ui.js'

const labels=['通过','超限','单路','断流']
const stamp=t=>new Date(t*1000).toLocaleString('zh-CN',{hour12:false})
const duration=n=>n<60?n.toFixed(1)+' 秒':Math.floor(n/60)+' 分 '+Math.floor(n%60)+' 秒'
const ratio=r=>r.ratio==null?'—':(r.ratio*100).toFixed(1)+'%'
const name=r=>r.stopped?'已结束':'观测中'
const tones=['pass','late','gap','pending']
const timeline=r=>`<div class="run-line" role="img" aria-label="从起点到当前的配对状态">
  ${r.intervals.map(s=>`<span class="${tones[labels.indexOf(s.state)]}" style="flex:${s.seconds} 0 0" title="${stamp(s.start)}  ${s.state}  ${duration(s.seconds)}"></span>`).join('')}</div>
  <div class="run-axis"><span>${stamp(r.started)}</span><span>${r.stopped?stamp(r.stopped):'现在'}</span></div>`
function metrics(r){
  return `<div class="run-overview">
    <div class="ring" style="--ratio:${r.ratio||0}"><div><strong>${ratio(r)}</strong><small>配对通过时长占比</small></div></div>
    <div><div class="run-figures">${labels.map((label,i)=>`<div class="${tones[i]}"><small>${label}</small><b>${duration(r.seconds[label])}</b></div>`).join('')}</div>
    ${timeline(r)}</div></div>`
}
const downloadRun=r=>exportCSV('连续观测_'+r.id,['记录编号','点位','防护图','时差容限ms','观测名称','开始人','状态','区间开始','区间结束','持续秒','结束说明'],
  r.intervals.map(s=>[r.id,r.device,r.zone,r.sync,r.label,r.actor,s.state,new Date(s.start*1000).toISOString(),new Date(s.end*1000).toISOString(),Number(s.seconds.toFixed(3)),r.reason]))

actions.runInfo=async id=>{
  const r=await api('runs/'+id)
  modal(r.label+' · '+name(r),metrics(r)+summary([['终端 / 版本',r.device+' / '+r.zone],['时差容限',r.sync+' ms'],
    ['取样组数',r.samples],['断流次数',r.gaps],['操作人',r.actor],['结束说明',r.reason||'采集中或等待恢复']])+
    `<div class="row">${button('exportInterval','导出区间快照','down')}</div>`+
    table(['开始','结束','状态','时长'],r.intervals.slice(-100).reverse().map(s=>[stamp(s.start),stamp(s.end),s.state,duration(s.seconds)]))+
    '<p>详情显示最后 100 段，CSV 包含本次查看时的全部区间，时间为 UTC。</p>',null,'',true)
  actions.exportInterval=()=>downloadRun(r)
}
actions.finishRun=id=>modal('结束连续观测','<p>结束后保留本次的配对、缺路和断流时长。相机采集可继续运行。</p>',()=>api('runs/'+id+'/finish',{}),'结束观测')
actions.newRun=()=>{
  const d=site()
  modal('开始连续观测',summary([['点位',d.name],['防护图',d.zone_id],['时差容限',d.zone.sync+' ms'],['最近状态',d.quality]])+
    field('label','本次观测名称','','required maxlength="60" placeholder="填写机位、工况或复装轮次"')+
    '<p>计时从提交时开始，直到手动结束或更换核区版本。关闭此页不结束计时。请保持采集页运行。</p>',
    values=>api('runs',{...values,device:d.id,zone:d.zone_id}),'开始观测')
}
export function runs(canvas){
  const d=site()
  canvas.innerHTML=heading('连续观测','按点位核查整个观测时段的双路配对、缺路与断流。',station()+stationGate())+
    '<div id="runs"><div class="empty">正在读取观测记录…</div></div>'
  const target=$('#runs')
  let timer,closed=false
  const guide=card('计时口径',`<div class="run-guide">${[
    ['time','观测时段','从开始到结束，服务重启和采集中断期间仍计时。'],
    ['link','配对通过','两路均有新帧，且浏览器时差未超出当前防护图容限。'],
    ['signal','断流起点','收到最后一帧后，前 6 秒沿用上一状态，超出部分记为断流。']
  ].map(([key,title,note])=>`<div>${icon(key)}<h3>${title}</h3><p>${note}</p></div>`).join('')}</div>`)
  async function update(){
    if(closed)return
    try{
      if(dialog.open||document.hidden)return
      const list=d?await api('runs?latest_detail=true&device='+encodeURIComponent(d.id)):[]
      const current=list[0]
      if(closed||dialog.open)return
      const active=current&&!current.stopped
      const controls=!d?'':!role('engineer')?tag('只读'):active?button('finishRun:'+current.id,'结束观测','time'):!d.zone?jump('/lab#zones','核定防护图','zone'):button('newRun','开始观测','play','primary')
      const metricsView=current?metrics(current)+`<div class="run-footer">${tag(name(current),active?'green':'')}<span>${esc(current.zone)}　·　容限 ${current.sync} ms</span><span>${duration(current.elapsed)}　/　${current.samples} 组　/　断流 ${current.gaps} 次</span>${button('runInfo:'+current.id,'区间详情','up','text')}</div>`:
        `<div class="run-empty">${icon('signal')}<div><b>${d?'尚未开始观测':'等待接入双路采集'}</b><p>登记终端、连接双路并核区后，可在这里开始计时。</p></div>${jump('/lab#capture','查看采集','arrow')}</div>`
      target.innerHTML=card(current?esc(current.label):'配对质量',metricsView,controls)+guide+
        card('观测历史',table(['名称','防护图','开始时间','时长','通过占比','断流时长','状态','操作'],list.map(r=>[
          esc(r.label),esc(r.zone),stamp(r.started),duration(r.elapsed),ratio(r),duration(r.seconds['断流']),name(r),button('runInfo:'+r.id,'查看与导出','down','text')
        ]),'暂无观测记录'))+'<p class="fine">按服务器收帧时间估算。此比例只描述两路取样的时间配对，不能衡量硬件曝光同步精度、画质或检出率。</p>'
    }catch(problem){
      if(!closed)target.innerHTML=card('暂时无法更新','<div class="empty">'+esc(problem.message)+'</div>',button('refresh','重新加载','refresh'))
    }finally{if(!closed&&d)timer=setTimeout(update,3000)}
  }
  state.cleanup=()=>{closed=true;clearTimeout(timer)}
  update()
}
