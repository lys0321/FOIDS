import {$,icon,opts,esc,tag,button,card,heading,jump,choice,field,table,actions,modal,api,state,site,station,role,gate,exportCSV,summary} from './ui.js'
function bindingOptions(device){
  const events=state.data.events.filter(t=>t.device===device.id&&t.zone===device.zone_id)
  const clips=state.data.recordings.filter(c=>c.device===device.id&&c.source===device.zone.source&&c.started*1000>=Date.parse(device.zone.created))
  const ids=[...new Set(clips.map(c=>c.id))]
  const options=(key,label,choices)=>`<label>${label}<select name="${key}">${opts([['','不关联'],...choices])}</select></label>`
  return options('event_id','同版本事件（可选）',events.map(e=>[e.id,e.id+' · '+e.kind+' · '+e.created.slice(5,19).replace('T',' ')]))+
    options('clip_id','同源录像（可选）',ids.map(id=>{
      const group=clips.filter(c=>c.id===id)
      return [id,new Date(group[0].started*1000).toLocaleString('zh-CN')+' · '+group.map(c=>c.channel.toUpperCase()).join(' / ')+' · '+id.slice(0,6)]
    }))
}
function evidenceLinks(t){
  return `<div class="row">${t.clip_id?button('replay:'+t.clip_id,'回放关联录像','play'):''}${t.event_id?button('event:'+t.event_id,'查看关联事件','bell'):''}${t.zone?button('zoneInfo:'+t.zone,'核对防护图','zone'):''}</div>`
}
const methods=['可见光','热像','双光']
const routes=['界外通过','近界折返','越界停留']
const lights=['正常光','真实弱光']
const trialState=trial=>trial.scores?'已计分':trial.truth==='不可判'?'不可判':trial.truth?'已冻结真值':'待执行'
export function trials(canvas){
  const list=state.data.trials
  const fixed=list.find(t=>t.truth)
  const done=list.filter(entry=>entry.truth).length
  const renderRow=(light,route)=>list.filter(trial=>trial.light===light&&trial.route===route).map(trial=>button('trial:'+trial.id,trial.id,'',trial.scores?'done':trial.truth?'started':'')).join('')
  canvas.innerHTML=heading('10 m 人员主试　·　第 '+state.data.batch+' 批','正常光与真实弱光，各执行三类动作，每组 5 次。计划的 10 次侵限、20 次负例不作为实测真值。',station()+jump('#results','效能评估','chart'))+
    `<div class="batch-bar">${icon('lock')}${fixed?`本批已锁定　${esc(fixed.zone)}　/　匹配窗 ${fixed.window} ms`:'首条真值将锁定本批次的点位、防护图和匹配时间窗'}${done&&role()?button('archiveBatch','封存并新建批次','database'):''}</div>`+
    card('主试进度',`<div class="padded"><div class="progress"><span style="width:${done/30*100}%"></span></div><div class="matrix">
    ${lights.map(light=>`<div><h3>${light}<small>15 次计划</small></h3>${routes.map(route=>`<div><span>${route}</span>${renderRow(light,route)}</div>`).join('')}</div>`).join('')}</div>
    <div class="row">${tag('待执行')}${tag('已标注','amber')}${tag('已计分','green')}<small>点击试次编号登记参考记录或查看结果</small></div></div>`,tag(done+' / 30 已标注'))+
    `<div class="split-cards below">${card('独立真值与同场对照','<div class="padded"><p>使用参考录像和量测边界先冻结真值与匹配时间窗。真值清楚、程序断流仍算漏报。不可判需说明原因。调参试次不填入此表。</p></div>')}
    ${card('分阶段验证',summary([['双光台架','3–5 m'],['人员扩距','20 / 30 m'],['常温小件','5 / 10 m'],['持续占用','放置、离场、移除']]),tag('研究计划'))}</div>`
}
actions.archiveBatch=()=>{
  const {batch,trials}=state.data
  const count=trials.filter(t=>t.truth).length
  modal('封存第 '+batch+' 批',`<p>已标注 ${count} / 30 次。封存后这些记录只读，可在效能评估中按批次查看，余下槽位不再录入。新批次重新锁定试验条件。</p>`,
    ()=>api(`batches/${batch}?count=${count}`,{}),'确认封存')
}
actions.trial=key=>{
  const fixed=state.data.trials.find(t=>t.truth)
  const batch=state.data.batch
  const trial=state.data.trials.find(entry=>entry.id===key)
  const title=trial.id+' · '+trial.light+' · '+trial.route
  const info=summary([['点位',trial.device||site()?.name],['区域版本',trial.zone||site()?.zone_id],['真值',trial.truth],['状态',trialState(trial)]])
  if(trial.scores||trial.truth==='不可判'||!role('engineer')){
    modal(title,info+`<p>${esc(trial.reference)}</p>`+(trial.scores?scoreTable(trial):gate(role('engineer'),''))+evidenceLinks(trial),null,'',true)
    return
  }
  if(!trial.truth){
    if(fixed&&fixed.zone!==site()?.zone_id)return modal(title,info+'<p>本批次已锁定 '+esc(fixed.zone)+'。请选择原点位，或由管理员封存本批次。</p>')
    if(!site()?.zone)return modal(title,info+jump('/lab#zones','先核定防护图','zone','primary'))
    modal(title,info+choice('truth','独立真值',[['','请选择'],'侵限','未侵限','不可判'])+
      field('reference','参考录像索引、出入时刻或不可判原因','','required maxlength="200"')+
      field('seconds','有效观察时间 / 秒（故障时可为 0）','','required min="0" step="any"','number')+
      field('window','预定匹配时间窗 / 毫秒',fixed?.window,'required min="1" max="60000" '+(fixed?'readonly':''),'number')+
      bindingOptions(site())+'<p>核对后冻结，不可覆盖。请勿填入调参记录。</p>',
      values=>api('truth/'+key,{...values,batch,device:site().id}),'冻结真值')
  }else{
    const positive=trial.truth==='侵限'
    modal(title,info+`<p>${esc(trial.reference)}　匹配窗 ${trial.window} ms。仅命中时填首告时延。解除偏差为解除时刻减实际退出时刻，可为负数。录像中途结束时勾选截断。</p>`+
      methods.map((mode,i)=>`<div class="score-input"><b>${mode}</b>
        ${positive?field('delay'+i,'首告 / ms','','min="0" step="any" max="'+trial.window+'" placeholder="漏报留空"','number'):''}
        ${field('false'+i,'核心误报次数','','required min="0"','number')}
        ${positive?field('repeats'+i,'重复起报次数',0,'min="0" required','number')+field('release'+i,'解除偏差 / ms','','step="any" placeholder="未测留空"','number')+
          `<label class="inline"><input type="checkbox" name="cut${i}">截断</label><label class="miss-cause">漏报原因<select name="issue${i}">${opts([['','未记录'],'断流','仅待复核','程序失效','未起报','超出时间窗','其他'])}</select></label>`:''}</div>`).join(''),
      values=>api('scores/'+key+'?batch='+batch,Object.fromEntries(methods.map((mode,i)=>[mode,{
        issue:values['issue'+i]||'',delay:values['delay'+i]||null,false:values['false'+i],repeats:values['repeats'+i]||0,
        release:values['release'+i]||null,truncated:Boolean(values['cut'+i])
      }]))),'提交三路对照',true)
  }
}
function scoreTable(trial){
  return table(['方法','匹配首告 / ms','核心误报','重复起报','解除偏差 / ms','漏报原因'],methods.map(name=>{
    const s=trial.scores[name]
    return [name,s.delay??(trial.truth==='侵限'?'漏报':'—'),s.false,s.repeats??'—',s.truncated?'截断':s.release??'—',esc(s.issue||'—')]
  }))
}

const columns=['光照','判定方法','命中 / 侵限','召回率','Wilson 95% 区间','误报负例 / 负例','负例误报比例','核心误报次数','误报 / 有效小时','首告中位 / ms','范围 / ms','P95 / ms','重复起报','解除中位 / ms','有效解除','提前解除','截断','有效秒']
const percent=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
const metrics=r=>[r.light,r.mode,r.hits+' / '+r.positives,percent(r.hits,r.positives),r.interval?r.interval.join('–')+'%':'—',r.negative_fp+' / '+r.negatives,percent(r.negative_fp,r.negatives),r.false,r.rate??'—',r.median??'—',r.range?.join('–')??'—',r.p95??'—',r.repeats,r.release??'—',r.release_n,r.early,r.truncated,Math.round(r.hours*3600000)/1000]
const comparisons=[['事件召回率','hits','positives'],['负例误报比例','negative_fp','negatives']]
function chart(rows,[title,field,base]){
  return card(title,`<div class="bars-compare">${rows.map(r=>`<div><b>${r.mode}</b><div class="scale"><i style="width:${r[base]?100*r[field]/r[base]:0}%"></i></div><small>${r[field]} / ${r[base]}</small><strong>${percent(r[field],r[base])}</strong></div>`).join('')}</div>`,
    tag(rows[0][base]?'同场对照':'等待有效样本'))
}
export function evaluation(canvas){
  let report=state.data,light='全部'
  const options=[[state.data.batch,'第 '+state.data.batch+' 批 · 当前'],...state.data.history.map(b=>[b.id,`第 ${b.id} 批 · 已封存 ${b.count} 次`])]
  canvas.innerHTML=heading('效能评估','按同一批次、同一真值比较三种方法。无分母时保留空值。',`<select id="batch" aria-label="试验批次">${opts(options)}</select>`+button('trialCSV','导出试次','down')+button('metricsCSV','导出统计','down')+button('printReport','打印报告','print','primary'))+'<div id="report"></div>'
  const host=$('#report')
  const select=$('#batch')
  function paint(){
    const rows=report.metrics.filter(r=>r.light===light)
    const list=report.trials.filter(t=>light==='全部'||t.light===light)
    const scored=list.filter(t=>t.scores)
    const fixed=report.trials.find(t=>t.truth)
    const missed=scored.filter(t=>t.truth==='侵限'&&methods.some(m=>t.scores[m].delay==null))
    const gained=missed.filter(t=>t.scores['可见光'].delay==null&&t.scores['双光'].delay!=null)
    const lost=missed.filter(t=>t.scores['可见光'].delay!=null&&t.scores['双光'].delay==null)
    host.innerHTML=`<section class="research-band"><div><small>同场试次　/　第 ${report.batch} 批</small><h2>${scored.length} <small>/ ${list.length} 次已计分</small></h2></div>
      <div><small>已冻结 · 待计分</small><h2>${list.filter(t=>t.truth&&!t.scores&&t.truth!=='不可判').length}</h2></div>
      <div><small>真值不可判</small><h2>${list.filter(t=>t.truth==='不可判').length}</h2></div>
      <div><small>防护图 / 时间窗</small><h2>${fixed?esc(fixed.zone)+' / '+fixed.window+' ms':'尚未锁定'}</h2></div></section>
      <div class="row report-filter"><div class="segment">${['全部',...lights].map(name=>button('light:'+name,name,'',name===light?'active':'')).join('')}</div>${jump('#trials','试次管理','tasks','text')}</div>
      <div class="split-cards">${comparisons.map(config=>chart(rows,config)).join('')}</div>`+
      card('首告与解除',table(['方法','漏报','首告中位 / ms','首告范围 / ms','重复起报','解除中位 / ms','提前解除','截断'],rows.map(r=>[r.mode,r.misses,r.median??'—',r.range?.join('–')??'—',r.repeats,r.release??'—',r.early,r.truncated])),tag('解除偏差允许负值'),'below')+
      card('同场差异复盘',`<div class="padded"><p>以可见光为基准，双光补回 ${gained.length} 次，新增漏报 ${lost.length} 次。点选试次查看三路记录。</p><div class="row">${scored.map(t=>button('scored:'+t.id,t.id,'',missed.includes(t)?'warn-trial':'')).join('')||jump('#trials','查看 30 次主试计划','arrow')}</div></div>`,tag('橙色标记含漏报的试次'))+
      card('分母与区间',table(['方法','Wilson 95% 区间','核心误报','有效时长 / s','误报 / 有效小时','有效解除数','P95 / ms'],rows.map(r=>[r.mode,r.interval?r.interval.join('–')+'%':'—',r.false,Number((r.hours*3600).toFixed(3)),r.rate??'—',r.release_n,r.p95??'—'])))+
      '<p class="fine">同一负例多次误报只计一个误报负例。真值明确但系统断流仍计漏报，截断与未测项不计入解除中位数。首告至少 20 次有效命中才显示 P95。小时率只覆盖录入的有效时段。</p>'
  }
  actions.scored=id=>{
    const t=report.trials.find(t=>t.id===id)
    modal(t.id+' · '+t.light+' · '+t.route,summary([['真值',t.truth],['版本',t.zone],['真值记录人',t.author],['计分人',t.scorer]])+`<p>${esc(t.reference)}</p>`+scoreTable(t)+evidenceLinks(t),null,'',true)
  }
  actions.printReport=()=>printReport(report,light)
  actions.light=value=>{light=value;paint()}
  select.onchange=async()=>{
    select.disabled=true
    try{
      report=Number(select.value)===state.data.batch?state.data:await api('batches/'+select.value)
      paint()
    }catch(problem){select.value=report.batch;modal('读取失败',esc(problem.message))}
    finally{select.disabled=false}
  }
  actions.metricsCSV=()=>exportCSV('第'+report.batch+'批_三路评估',columns,report.metrics.map(metrics))
  actions.trialCSV=()=>exportCSV('第'+report.batch+'批_主试记录',['试次','光照','路线','状态','点位','版本','真值','参考记录','有效秒','匹配窗口ms','事件编号','录像编号','真值记录人','冻结时间','计分人','计分时间',...methods.flatMap(m=>['时延ms','核心误报','重复起报','解除偏差ms','截断','漏报原因'].map(s=>m+s))],
    report.trials.map(t=>[t.id,t.light,t.route,trialState(t),t.device,t.zone,t.truth,t.reference,t.seconds,t.window,t.event_id,t.clip_id,t.author,t.created,t.scorer,t.scored_at,...methods.flatMap(m=>{
      const s=t.scores?.[m]
      return [s?.delay,s?.false,s?.repeats,s?.release,s?.truncated,s?.issue]
    })]))
  paint()
}

function printReport(report,light){
  const trials=report.trials.filter(t=>t.truth&&(light==='全部'||t.light===light))
  const complete=trials.filter(t=>t.scores)
  const rows=report.metrics.filter(r=>r.light===light)
  const cases=trials.map(t=>{
    const value=m=>{
      const s=t.scores?.[m]
      return !s?'—':s.delay!=null?s.delay+' ms':t.truth==='侵限'?'漏报'+(s.issue?' · '+s.issue:''):s.false?'误报 × '+s.false:'无误报'
    }
    return [t.id,t.light,t.route,t.truth,...methods.map(value),esc(t.event_id||t.clip_id?.slice(0,8)||t.reference?.slice(0,14))]
  })
  const page=document.createElement('article')
  page.id='print-report'
  page.innerHTML=`<header><b>轨界哨兵　/　同场对照报告</b><span>第 ${report.batch} 批　·　${light}　·　${report.batch===state.data.batch?'当前批次':'已封存'}</span></header>
    <h1>10 m 人员主试</h1><p>生成于 ${new Date().toLocaleString('zh-CN')}　·　防护图 ${esc(trials[0]?.zone||'尚未锁定')}　·　匹配窗 ${trials[0]?.window?trials[0].window+' ms':'—'}</p>
    <div class="print-summary">${complete.length?'已计分 '+complete.length+' 次':'尚无已计分数据，本页仅展示试验设计与登记进度'}　 /　真值不可判 ${trials.filter(t=>t.truth==='不可判').length} 次　 /　待计分 ${trials.filter(t=>t.truth!=='不可判'&&!t.scores).length} 次</div>
    <h2>事件级结果</h2>
    ${table(['方法','命中 / 侵限','召回率','Wilson 95% 区间','误报负例 / 负例','首告中位数','解除中位数','截断'],rows.map(r=>[r.mode,r.hits+' / '+r.positives,percent(r.hits,r.positives),r.interval?r.interval.join('–')+'%':'—',r.negative_fp+' / '+r.negatives,r.median==null?'—':r.median+' ms',r.release==null?'—':r.release+' ms',r.truncated]))}
    <h2>试次明细</h2>${table(['试次','光照','动作','独立真值',...methods,'事件 / 录像 / 索引摘要'],cases,'本分组暂无已标注试次')}
    <p>三种方法共用同一真值。正例列首条匹配告警的时延，负例列核心误报次数。真值明确但系统失效按漏报计。解除偏差为解除时刻减实际退出时刻，负值表示提前解除，截断单列。此表依据人工登记记录生成。</p>
    <footer>轨界哨兵　·　v${state.data.service.version}　／　内部研究记录</footer>`
  $('#print-report')?.remove()
  document.body.append(page)
  window.addEventListener('afterprint',()=>page.remove(),{once:true})
  window.print()
}
