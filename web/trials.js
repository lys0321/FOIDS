import {$,esc,tag,button,card,heading,jump,choice,field,table,actions,modal,api,state,site,station,role,gate,exportCSV,summary} from './ui.js'
const methods=['可见光','热像','双光']
const routes=['界外通过','近界折返','越界停留']
const lights=['正常光','真实弱光']
const trialState=trial=>trial.scores?'已计分':trial.truth==='不可判'?'不可判':trial.truth?'已冻结真值':'待执行'
export function trials(canvas){
  const list=state.data.trials
  const done=list.filter(entry=>entry.truth).length
  const renderRow=(light,route)=>list.filter(trial=>trial.light===light&&trial.route===route).map(trial=>button('trial:'+trial.id,trial.id,'',trial.scores?'done':trial.truth?'started':'')).join('')
  canvas.innerHTML=heading('10 m 人员主试','正常光与真实弱光，各执行三类动作，每组 5 次。计划的 10 次侵限、20 次负例不作为实测真值。',station()+jump('#results','效能评估','chart'))+
    card('主试进度',`<div class="padded"><div class="progress"><span style="width:${done/30*100}%"></span></div><div class="matrix">
    ${lights.map(light=>`<div><h3>${light}<small>15 次计划</small></h3>${routes.map(route=>`<div><span>${route}</span>${renderRow(light,route)}</div>`).join('')}</div>`).join('')}</div>
    <div class="row">${tag('待执行')}${tag('已标注','amber')}${tag('已计分','green')}<small>点击试次编号登记参考记录或查看结果</small></div></div>`,tag(done+' / 30 已标注'))+
    `<div class="split-cards below">${card('独立真值与同场对照','<div class="padded"><p>使用参考录像和量测边界先冻结真值与匹配时间窗。真值清楚、程序断流仍算漏报。不可判需说明原因。调参试次不填入此表。</p></div>')}
    ${card('分阶段验证',summary([['双光台架','3–5 m'],['人员扩距','20 / 30 m'],['常温小件','5 / 10 m'],['持续占用','放置、离场、移除']]),tag('研究计划'))}</div>`
}
actions.trial=key=>{
  const trial=state.data.trials.find(entry=>entry.id===key)
  const title=trial.id+' · '+trial.light+' · '+trial.route
  const info=summary([['点位',trial.device||site()?.name],['区域版本',trial.zone||site()?.zone_id],['真值',trial.truth],['状态',trialState(trial)]])
  if(trial.scores||trial.truth==='不可判'||!role('engineer')){
    modal(title,info+`<p>${esc(trial.reference)}</p>`+(trial.scores?table(['路线','匹配首告 / ms','额外误报'],methods.map(name=>[name,trial.scores[name].delay??'未匹配',trial.scores[name].false])):gate(role('engineer'),'')))
    return
  }
  if(!trial.truth){
    if(!site()?.zone)return modal(title,info+jump('/lab#zones','先核定防护图','zone','primary'))
    modal(title,info+choice('truth','独立真值',[['','请选择'],'侵限','未侵限','不可判'])+
      field('reference','参考录像索引、出入时刻或不可判原因','','required maxlength="200"')+
      field('seconds','有效观察时间 / 秒（故障时可为 0）','','required min="0" step="any"','number')+
      field('window','预定匹配时间窗 / 毫秒','','required min="1" max="60000"','number')+
      '<p>核对后冻结，不可覆盖。请勿填入调参记录。</p>',
      values=>api('truth/'+key,{...values,device:site().id}),'冻结真值')
  }else{
    modal(title,info+`<p>${esc(trial.reference)}　时间窗 ${trial.window} ms。未命中时延留空。未侵限不填时延。</p>`+
      methods.map((mode,index)=>`<h3>${mode}</h3><div class="fields">${field('delay'+index,'首告时延 / ms','','min="0" step="any" '+(trial.truth!=='侵限'?'disabled':''),'number')}${field('false'+index,'额外误报次数','','required min="0"','number')}</div>`).join(''),
      values=>api('scores/'+key,Object.fromEntries(methods.map((mode,index)=>[mode,{delay:values['delay'+index]||null,false:values['false'+index]}]))),'提交三路对照')
  }
}
const columns=['光照','判定方法','命中 / 侵限','召回率','Wilson 95% 区间','误报 / 有效小时','时延中位数 / ms','范围 / ms','P95 / ms']
const metrics=row=>[row.light,row.mode,row.hits+' / '+row.positives,row.positives?(row.hits/row.positives*100).toFixed(1)+'%':'—',row.interval?row.interval.join('–')+'%':'—',row.rate??'—',row.median??'—',row.range?.join('–')??'—',row.p95??'—']
export function evaluation(canvas){
  const trials=state.data.trials
  canvas.innerHTML=heading('效能评估','仅使用已提交的同场对照试次。无有效分母时不估算结果。',button('trialCSV','导出试次','down')+button('metricsCSV','导出统计','down','primary'))+
    card('事件级结果',table(columns,state.data.metrics.map(metrics)),tag(trials.filter(trial=>trial.scores).length+' / 30 计分'))+
    `<div class="split-cards below">${card('统计口径','<div class="padded"><p>真实越界至值守端首条匹配提示，按一次真实侵限至多一次命中。小样本仅报中位数和范围。此处暂以至少 20 个有效命中为 P95 显示条件。</p></div>')}
      ${card('验证边界',summary([['前期设备','单可见光样机'],['试用时长','2 小时'],['当次最远检出','120 m'],['单帧平均处理','390 ms']]),tag('历史资料 · 非本轮结果','amber'))}</div>`
}
actions.metricsCSV=()=>exportCSV('三路评估',columns,state.data.metrics.map(metrics))
actions.trialCSV=()=>exportCSV('主试记录',['试次','光照','路线','状态','点位','版本','真值','参考记录','有效秒','匹配窗口ms',...methods.flatMap(mode=>[mode+'时延ms',mode+'误报'])],
  state.data.trials.map(row=>[row.id,row.light,row.route,trialState(row),row.device,row.zone,row.truth,row.reference,row.seconds,row.window,...methods.flatMap(mode=>[row.scores?.[mode].delay,row.scores?.[mode].false])]))
