import {$,all,esc,icon,button,tool,jump,img,role,guest,gate,heading,card,state,roles,table,actions,modal,api,field,tag,choice,summary,date,status,stationGate,exportCSV,opts} from './ui.js'
import {eventsList,setupEvents,archive} from './events.js'
export const opsPages={
  health:['signal','运行总览','资源管理'],agents:['chip','终端管理'],locations:['pin','点位与防护图'],
  tasks:['tasks','任务与流程','值守业务'],reports:['chart','报表管理'],resources:['database','证据资源'],
  users:['user','账号与权限','系统配置'],audit:['log','操作审计'],settings:['tuning','基础配置']
}
const locationText=row=>row.lon==null?'未设置':row.lon+' / '+row.lat
const keyFor=row=>esc(row.id)
const findDevice=id=>state.data.devices.find(row=>row.id===id)
function selectDevice(id){
  localStorage.setItem('station',id)
  state.device=id
}
function stats(list){
  return `<div class="stats">${list.map(([symbol,label,value])=>`<div>${icon(symbol)}<span>${label}</span><b>${value}</b></div>`).join('')}</div>`
}
function agents(canvas){
  const {devices}=state.data
  const columns=['在线状态','终端编号','终端名称','线路 / 股道','IP 地址','最后心跳','登记状态','操作']
  const online=devices.filter(row=>row.online).length
  canvas.innerHTML=heading('采集终端','管理双光感知盒的登记、点位绑定和采集状态。',gate(role(),button('device','新增终端','plus','primary')))+
    `<div class="devices-intro"><div class="asset"><img src="${img(5)}" alt="感知盒结构概念"><div><small>EDGE　/　感知设备</small><h2>双光感知盒</h2><p>可见光 + 热像 · 固定机位</p></div></div>
    ${stats([['chip','登记终端',devices.length],['signal','当前在线',online],['zone','已核区',devices.filter(row=>row.zone).length]].map(([symbol,label,value])=>[symbol,label,guest()?'—':value]))}</div>
    <div class="panel"><div class="filter">
      <input id="deviceQuery" placeholder="编号、名称、股道或 IP" type="search" aria-label="搜索终端">
      <select id="registration" aria-label="登记状态">${opts(['全部登记状态','启用','停用'])}</select>
      <select id="health" aria-label="在线状态">${opts(['全部连接状态','在线','未连接'])}</select>
      ${button('deviceSearch','查询','search','primary')}${button('deviceReset','重置')}</div>
      <div class="panel-head"><h2>终端台账</h2><div class="row">${button('deviceCSV','导出','down')}${tool('refresh','刷新','refresh')}</div></div>
      <div id="deviceTable"></div><div id="pager"></div></div>
    <div class="below shortcut">${[['/lab#capture','camera','双光采集','连接同点位的两路输入'],['/lab#algorithms','chip','算法中心','处理入口与默认方案'],['/watch#events','bell','事件追溯','按编号关联证据与复核']].map(([url,symbol,name,desc])=>`<a href="${url}">${icon(symbol)}<div><b>${name}</b><p>${desc}</p></div>${icon('up')}</a>`).join('')}</div>`
  let filtered=devices
  let page=0
  const show=()=>{
    const rows=filtered.slice(page*10,page*10+10).map(row=>[status(row),button('detail:'+keyFor(row),row.id,'','text'),esc(row.name),esc(row.line+' / '+row.track),esc(row.ip||'—'),date(row.heartbeat),tag(row.enabled?'启用':'停用',row.enabled?'green':''),
      `<div class="row">${button('detail:'+row.id,'查看','','text')}${role()?button('device:'+row.id,'编辑','','text')+button('device:'+row.id+':location','位置','','text')+(!row.enabled&&!row.heartbeat?button('remove:devices:'+row.id,'删除','','text danger'):''):''}${button('openLab:'+row.id,'采集','','text')}</div>`])
    $('#deviceTable').innerHTML=table(columns,rows,guest()?'访客模式不展示终端信息。请登录后查看台账。':devices.length?'未找到匹配的终端':'尚未登记采集终端。点击右上角「新增终端」开始。')
    $('#pager').innerHTML=`<span>共 ${filtered.length} 条 · 每页 10 条</span><div class="row">${page?button('paginate:-1','上一页'):''}${tag((page+1)+' / '+Math.max(1,Math.ceil(filtered.length/10)))}${(page+1)*10<filtered.length?button('paginate:1','下一页'):''}</div>`
  }
  actions.paginate=delta=>{page+=Number(delta);show()}
  actions.deviceSearch=()=>{
    const query=$('#deviceQuery').value.toLowerCase().trim()
    const registration=$('#registration').selectedIndex
    const health=$('#health').selectedIndex
    filtered=devices.filter(row=>[row.id,row.name,row.ip,row.line,row.track].join(' ').toLowerCase().includes(query)&&
      (!registration||row.enabled===(registration===1))&&(!health||row.online===(health===1)))
    page=0
    show()
  }
  actions.deviceReset=()=>{$('#deviceQuery').value='';$('#registration').selectedIndex=0;$('#health').selectedIndex=0;actions.deviceSearch()}
  actions.deviceCSV=()=>exportCSV('终端台账',[...columns.slice(0,-1),'经度','纬度','创建时间'],filtered.map(row=>[row.online?'在线':'未连接',row.id,row.name,row.line+' / '+row.track,row.ip,row.heartbeat,row.enabled?'启用':'停用',row.lon,row.lat,row.created]))
  $('#deviceQuery').oninput=$('#registration').onchange=$('#health').onchange=actions.deviceSearch
  show()
}
actions.openLab=id=>{selectDevice(id);location.href='/lab#capture'}
actions.editZones=id=>{selectDevice(id);location.href='/lab#zones'}
actions.detail=id=>{
  const row=findDevice(id)
  modal('终端详情 · '+row.name,summary([['编号',row.id],['登记时间',date(row.created)],['线路',row.line],['股道',row.track],['IP 地址',row.ip||'未设置'],['经度 / 纬度',locationText(row)],['安装信息',row.angle||'未记录'],['防护图',row.zone_id||'待核区'],['最后心跳',date(row.heartbeat)],['当前通道',row.online?[row.rgb?'可见光':'',row.ir?'热像':''].join(' '):'未连接']])+
    `<div class="row">${button('openLab:'+id,'采集管理','camera','primary')}${button('editZones:'+id,'防护图','zone')}</div>`)
}
actions.device=(id,focus)=>{
  const row=findDevice(id)||{}
  modal(id?'修改终端 · '+id:'新增采集终端',`<div class="fields">
    ${field('id','终端编号',id,'required pattern="[A-Za-z0-9_\\-]{2,32}" placeholder="如 RS_01" '+(id?'readonly':''))}
    ${field('name','终端名称',row.name,'required maxlength="40" placeholder="如 检修区一号机位"')}
    ${field('line','场站 / 线路',row.line,'required maxlength="50"')}${field('track','目标股道',row.track,'required maxlength="40"')}
    ${field('ip','IP 地址（选填）',row.ip,'placeholder="仅作台账登记"')}${choice('enabled','登记状态',[['true','启用'],['false','停用']],row.enabled??true)}
    ${field('lon','经度（选填）',row.lon,'step="any" min="-180" max="180"','number')}${field('lat','纬度（选填）',row.lat,'step="any" min="-90" max="90"','number')}</div>
    ${field('angle','安装位置、高度与角度',row.angle,'maxlength="70" placeholder="记录固定机位与参照物"')}
    <p>变更位置、股道、IP 或停用终端后，原防护图保留于档案，需重新标定。</p>`,
    async values=>{await api('devices',{...values,lon:values.lon||null,lat:values.lat||null,version:row.version||0});selectDevice(values.id)},'保存终端',true)
  if(focus)$('[name=lon]').focus()
}
actions.remove=(table,key)=>modal('删除登记',`<p>确认删除 ${esc(key)} 的登记？此操作不能撤销。</p>`,()=>api('remove/'+table+'/'+key,{}),'确认删除')
function accounts(canvas){
  canvas.innerHTML=heading('账号与权限','权限由业务服务校验。停用账号会立即撤销其登录会话。',gate(role(),button('newUser','新增账号','plus','primary')))+
    (role()?card('用户列表',table(['账号','角色','状态','操作'],state.data.users.map(user=>[esc(user.name),roles[user.role],tag(user.enabled?'启用':'停用',user.enabled?'green':''),user.role==='admin'?'首位管理员':button('toggle:'+user.name,user.enabled?'停用':'启用','','text')]))):'')+
    card('角色权限',table(['角色','工作范围'],[['管理员','终端维护、分派和归档、试验管理、用户与审计'],['值守员','查看点位、登记观察、领取和复核本人任务'],['试验员','双路采集、标定核区、算法登记、试次与对照'],['观察员','只读查看终端、采集画面、事件与试验结果'],['访客','仅查看公开项目图例和研究计划']]))
}
actions.newUser=()=>modal('新增账号',field('name','账号','','minlength="2" maxlength="24" required autocomplete="off"')+
  field('password','初始密码','','minlength="8" maxlength="128" required autocomplete="new-password"','password')+
  choice('role','角色',[['reviewer','值守员'],['engineer','试验员'],['viewer','观察员']]),values=>api('users',values),'创建账号')
actions.toggle=name=>modal('修改账号状态',`<p>确认更改 ${esc(name)} 的可用状态？停用后该用户的所有会话将失效。</p>`,()=>api('users/'+encodeURIComponent(name)+'/toggle',{}),'确认修改')
const auditFields=['时间','操作人','操作','详情']
const logRow=entry=>[date(entry.timestamp),entry.actor,entry.action,entry.detail]
actions.auditCSV=()=>exportCSV('操作审计',auditFields,state.data.audit.map(logRow))
export function ops(canvas){
  const {devices,events,audit}=state.data
  const page=state.page
  if(page==='agents')return agents(canvas)
  if(page==='users')return accounts(canvas)
  if(page==='tasks'){
    canvas.innerHTML=heading('任务与流程','建档 → 领取或指派 → 人工复核 → 清空确认 → 归档。',jump('/watch#live','进入值守','watch'))+card('待办与历史',eventsList())
    setupEvents()
  }
  if(page==='locations')canvas.innerHTML=heading('点位与防护图','按固定机位管理防护范围，复装或移位后需重新核定。',jump('#agents','终端台账','chip'))+
    card('登记点位',table(['点位','目标股道','经纬度','安装信息','生效版本','操作'],devices.map(device=>[esc(device.name),esc(device.track),esc(locationText(device)),esc(device.angle||'—'),esc(device.zone_id||'待核定'),button('editZones:'+device.id,'核区与历史','','text')]),'登记终端后将自动创建对应点位'))
  if(page==='health')return healthDashboard(canvas)
  if(page==='audit')canvas.innerHTML=heading('操作审计','仅显示最近 500 条操作记录。',gate(role(),button('auditCSV','导出记录','down')))+
    (role()?card('操作日志',table(auditFields,audit.map(entry=>logRow(entry).map(value=>esc(value))))):card('操作日志','<div class="empty">仅管理员可查看</div>'))
  if(page==='reports')canvas.innerHTML=heading('报表管理','试验指标与值守事件独立统计。')+stats([['bell','已登记事件',events.length],['tasks','已归档',events.filter(row=>row.status==='已归档').length],['lab','已计分试次',state.data.trials.filter(row=>row.scores).length]])+
    card('报表目录',table(['报表','内容','入口'],[['事件记录','点位、等级、复核进度',jump('#tasks','导出事件','up')],['试验对照','三路统计、时延与召回率',jump('/lab#results','导出结果','up')],['终端台账','注册、位置、心跳',jump('#agents','导出台账','up')]]))
  if(page==='resources')canvas.innerHTML=heading('证据资源','按编号保存采样帧、历史防护图和复核记录。')+card('同步录像',archive(),jump('/lab#capture','新建录像','camera','text'))+card('采样证据',table(['事件编号','点位','防护图','采样帧数','来源','操作'],events.map(row=>[row.id,esc(row.name),esc(row.zone||'未核区'),row.count,esc(row.origin),button('event:'+row.id,'回看','','text')]),'暂无已留存的事件证据'))
  if(page==='settings')canvas.innerHTML=heading('基础配置','三个系统共用账号、点位、事件编号和防护图版本。')+card('运行配置',summary([['部署','本机服务'],['会话有效期','8 小时'],['时间依据','浏览器画面取样'],['默认测试方案',state.data.default.algorithm],['防护图','逐点核定 · 版本留存'],['存储','SQLite · 本地']]))+
    card('管理入口',`<div class="padded row">${jump('/lab#algorithms','算法与默认方案','chip')}${jump('#users','权限设置','user')}${jump('/lab#zones','防护图与时差容限','zone')}</div>`)
}
function healthDashboard(canvas){
  const {devices,service,events,storage,recordings,trials,time}=state.data
  const hours=Math.floor(service.uptime/3600)
  const minutes=Math.floor(service.uptime/60)%60
  const linked=devices.filter(d=>d.online)
  const good=devices.filter(d=>d.quality==='配对通过')
  const open=events.filter(e=>e.status!=='已归档')
  const counter=n=>guest()?'—':n
  const resources=storage?`<div class="disk"><span>数据库　${(storage.db/1048576).toFixed(2)} MB</span><span>可用空间　${(storage.free/1073741824).toFixed(1)} GB</span>
    <progress value="${storage.total-storage.free}" max="${storage.total}" aria-label="磁盘已用空间"></progress></div>`:''
  const rows=devices.map(d=>{
    const line=d.samples.map(v=>`<i title="${v===null?'单路':v.toFixed(1)+' ms'}" class="${v===null?'gap':!d.zone?'pending':v>d.zone.sync?'late':'pass'}"></i>`).join('')
    const quality=tag(d.quality,d.quality==='配对通过'?'green':['已断流','时差超限'].includes(d.quality)?'red':'amber')
    const action=d.online&&!d.zone?'editZones':'openLab'
    return [button('detail:'+d.id,d.name,'','text'),quality,`<div class="sample-track">${line}</div>`,
      d.passed!=null&&d.samples.length?d.passed+' / '+d.samples.length:'—',d.offset!=null?d.offset.toFixed(1)+' ms':'—',
      d.armed?tag('已启动','green'):d.baseline?'空场已采':'未启动',d.online?d.age.toFixed(1)+' 秒前':date(d.heartbeat),
      button(action+':'+d.id,action==='editZones'?'核定区域':'采集管理','up','text')]
  })
  const next=!devices.length?['/ops#agents','登记首台终端']:!linked.length?['/lab#capture','接入采集']:!good.length?['/lab#zones','核查双路配对']:['/watch#live','进入值守']
  const checklist=[
    ['chip','采集终端','登记位置、股道与机位',devices.length,'#agents'],
    ['zone','防护图','核对最新版本与独立测点',devices.filter(d=>d.zone).length,'#locations'],
    ['tasks','未归档任务','领取、复核与清空确认',open.length,'#tasks'],
    ['database','现场录像','按录制批次回放双路画面',new Set(recordings.map(c=>c.id)).size,'#resources'],
    ['lab','本批已计分','查看三种方法同场结果',trials.filter(t=>t.scores).length,'/lab#results']
  ]
  canvas.innerHTML=heading('运行总览','每 3 秒更新一次，超过 6 秒未收到新帧标记为断流。',tag('更新于 '+date(time).slice(-8))+gate(!guest(),jump(next[0],next[1],'arrow','primary')))+
    `<div class="ops-top"><section class="ops-hero"><div><span class="online-chip"><i></i>本机服务已连接　/　v${service.version}</span><h2>双光感知工作台</h2><p>已连续运行 ${hours} 小时 ${minutes} 分钟</p></div><img src="${img(5)}" alt="感知盒结构概念图"></section>
    ${stats([['signal','在线终端',counter(linked.length)],['link','当前配对通过',counter(good.length)],['tasks','待领取',counter(open.filter(e=>!e.owner).length)]])}</div>`+
    card('双路采集状态',rows.length?table(['点位','状态','最近 16 组取样','通过 / 取样','最新时差','占用判定','最后心跳','操作'],rows):
      `<div class="health-empty">${icon('camera')}<div><h3>${guest()?'访客未接入现场数据':'尚无终端'}</h3><p>${guest()?'使用已授权账号查看采集状态与现场记录。':'登记终端后连接相机，这里将显示各点位的实时配对情况。'}</p></div>${guest()?jump('/lab#zones','练习核区','zone'):gate(role(),jump('#agents','登记终端','plus'))}</div>`,
      '<div class="track-key"><span class="pass">通过</span><span class="late">超限</span><span class="gap">单路</span><span class="pending">未核区</span></div>','below')+
    `<div class="ops-flow below">${card('值守与试验',`<div class="work-links">${checklist.map(([key,title,hint,n,url])=>`<a href="${url}">${icon(key)}<b>${title}</b><span>${hint}</span><strong>${counter(n)}</strong>${icon('up')}</a>`).join('')}</div>`)}
    ${card('运行环境',`<div class="env-info">${[['应用服务','本机回环'],['SQLite','读取正常'],['采样时标','浏览器端'],['存储目录','本机工作台']].map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join('')}${resources}</div>`,jump('#settings','配置','tuning','text'))}</div>`
}
