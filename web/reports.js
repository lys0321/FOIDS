import {$,actions,api,button,card,choice,date,esc,exportCSV,field,heading,jump,modal,opts,role,state,table,tag} from './ui.js'

const yuan=cents=>(cents/100).toFixed(2)
const totals=items=>`<div class="ledger-totals">${items.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>`
const exportButton=button('ledgerCSV','导出筛选结果','down')
let view='work',device='',month='',account=''

function labor(list){
  const measured=list.filter(row=>row.work_seconds!=null)
  const seconds=measured.reduce((sum,row)=>sum+row.work_seconds,0)
  const columns=['提交时间','终端编号','事件编号','动作','操作人','用时 / 秒']
  actions.ledgerCSV=()=>exportCSV('复核工时',columns,list.map(r=>[r.time,r.device,r.id,r.action,r.actor,r.work_seconds]))
  return card('复核工时',totals([
    ['复核与补证',list.length+' 次'],['已计时',measured.length+' 次'],['缺少计时',list.length-measured.length+' 次'],
    ['合计用时',measured.length?(seconds/60).toFixed(2)+' 分钟':'—'],
    ['平均每次',measured.length?(seconds/measured.length).toFixed(1)+' 秒':'—']
  ])+table(columns,list.map(r=>[date(r.time),esc(r.device),button('event:'+r.id,r.id,'','text'),r.action,esc(r.actor),r.work_seconds??'未填']),'暂无复核或补证记录')+
    '<p class="ledger-note">按提交月份汇总操作人填报的实际用时。多人或多次投入逐次累计，未填项目不参与均值。点击事件编号可核对处理记录。</p>',list.length?exportButton:'')
}

function costs(list){
  const valid=list.filter(r=>!r.void)
  const subtotal=kind=>{
    const rows=valid.filter(r=>!kind||kind===r.category)
    return rows.length?'¥ '+yuan(rows.reduce((sum,row)=>sum+row.cents,0)):'—'
  }
  actions.ledgerCSV=()=>exportCSV('支出明细',['编号','支出日期','终端编号','点位','分类','金额 / 元','凭据行号','明细','登记人','登记时间','状态','作废人','作废时间','作废原因'],
    list.map(r=>[r.id,r.day,r.device,r.name,r.category,yuan(r.cents),r.reference,r.detail,r.actor,r.created,r.void?'已作废':'有效',r.void?.actor,r.void?.time,r.void?.reason]))
  const controls=(list.length?exportButton:'')+(state.data.devices.length?button('expense','登记支出','plus','primary'):jump('#agents','先登记终端','chip'))
  return card('设备与维护支出',totals([['有效单据行',valid.length+' 项'],['设备支出',subtotal('设备')],['维护支出',subtotal('维护')],['合计',subtotal()]])+
    table(['日期','终端编号','分类','金额 / 元','凭据行号与明细','登记人','状态','操作'],list.map(r=>[
      r.day,esc(r.device),r.category,yuan(r.cents),`<div class="ledger-detail">${esc(r.reference)}<small>${esc(r.detail)}</small></div>`,
      esc(r.actor),tag(r.void?'已作废':'有效',r.void?'':'green'),r.void?button('reason:'+r.id,'查看原因','','text'):button('cancelCost:'+r.id,'作废','','text')
    ]),'暂无支出记录')+'<p class="ledger-note">按实际支出月份统计。作废项保留在明细和导出中，从合计剔除。仅管理员可见。</p>',`<div class="row">${controls}</div>`)
}
actions.expense=()=>{
  const today=state.data.time.slice(0,10)
  modal('登记支出',choice('device','支出所属点位',state.data.devices.map(d=>[d.id,d.name+' · '+d.id]),device||state.device)+
    `<div class="fields">${choice('category','类别',['设备','维护'])}${field('day','支出日期',today,'required max="'+today+'"','date')}</div>`+
    field('amount','支出金额 / 元','','required min="0.01" max="99999999.99" step="0.01"','number')+
    field('reference','凭据行号','','required maxlength="80" placeholder="同一单据多个明细请区分行号"')+
    field('detail','支出明细','','required maxlength="200"')+'<p>按原始凭据登记，提交后可作废重录。请勿填写个人支付信息。</p>',
    async values=>{await api('expenses',values);if(device)device=values.device;if(month)month=values.day.slice(0,7)},'确认登记')
}
actions.cancelCost=id=>{
  const r=state.data.expenses.find(row=>row.id===id)
  modal('作废支出',`<p>${esc(r.reference)}　·　¥ ${yuan(r.cents)}　·　${esc(r.detail)}</p>`+
    field('reason','请填写作废原因','','required maxlength="200"'),values=>api('expenses/'+id+'/void',values),'确认作废')
}
actions.reason=id=>{
  const info=state.data.expenses.find(r=>r.id===id).void
  modal('作废记录',`<p>${esc(info.actor)}　·　${date(info.time)}</p><p>${esc(info.reason)}</p>`)
}

export function reports(canvas){
  const {devices,events,expenses,user}=state.data
  if(account!==user.name||!role()&&view==='cost'){view='work';month=device='';account=user.name}
  const logs=events.flatMap(e=>e.log.filter(log=>['复核','补证'].includes(log.action)).map(log=>({...log,id:e.id,device:e.device})))
    .sort((a,b)=>b.time.localeCompare(a.time))
  canvas.innerHTML=heading('报表管理','按点位、月份核对试用记录，试验效果单独统计。',jump('#runs','连续观测','signal')+jump('/lab#results','效能评估','chart','primary'))+
    `<div class="ledger-filter"><div class="segment ledger-tabs">${button('ledger:work','复核工时')}${role()?button('ledger:cost','设备与维护支出'):''}</div>
      <select aria-label="报表点位" id="ledger-device">${opts([['','全部点位'],...devices.map(d=>[d.id,d.name+' · '+d.id])],device)}</select>
      <input type="month" aria-label="统计月份" id="ledger-month" value="${month}">${button('ledgerReset','重置','refresh','text')}</div><div id="ledger-data"></div>`+
    card('报表目录',table(['报表','内容','入口'],[
      ['事件记录','点位、等级、复核进度',jump('#tasks','导出事件','up')],['试验对照','三路统计、时延与召回率',jump('/lab#results','导出结果','up')],
      ['配对质量','通过、超限、单路、断流区间',jump('#runs','导出区间','up')],['终端台账','注册、位置、心跳',jump('#agents','导出台账','up')]]))
  const select=$('#ledger-device'),dateInput=$('#ledger-month')
  function paint(){
    device=select.value;month=dateInput.value
    const include=r=>(!device||r.device===device)&&(r.day||r.time).startsWith(month)
    for(const tab of document.querySelectorAll('.ledger-tabs button'))tab.classList.toggle('active',tab.dataset.act==='ledger:'+view)
    $('#ledger-data').innerHTML=view==='cost'&&role()?costs(expenses.filter(include)):labor(logs.filter(include))
  }
  actions.ledger=key=>{view=key;paint()}
  actions.ledgerReset=()=>{select.value=dateInput.value='';paint()}
  select.onchange=dateInput.onchange=paint
  paint()
}
