import { $,all,esc,icon,brand,systems,roles,system,state,site,role,guest,button,tool,jump,img,actions,dialog,modal,api,sync,reload,notify,error,openPhoto } from './ui.js'
import { watch, watchPages } from './watch.js'
import { lab, labPages } from './lab.js'
import { ops, opsPages } from './ops.js'

const registry={watch:[watchPages,watch],lab:[labPages,lab],ops:[opsPages,ops]}
const params=new URLSearchParams(location.search)
let destination=Object.hasOwn(systems,params.get('next'))?params.get('next'):'watch'
const root=$('#app')
const time=()=>new Date().toLocaleTimeString('zh-CN',{hour12:false})
const account=()=>`<button type="button" class="account" data-act="account"><span>${guest()?icon('user'):esc(state.data.user.name.slice(0,1))}</span>${guest()?'访客预览':esc(state.data.user.name)}${icon('chevron')}</button>`
const portalUrl=()=>'/'+destination+(Object.hasOwn(registry[destination][0],params.get('tab'))?'#'+params.get('tab'):'')
const descriptions=['股道态势、值守与留证','双光标定、算法与主试','终端、工单与权限']
const systemLinks=()=>Object.entries(systems).map(([key,label],number)=>`<a href="/${key}" class="system-link">${icon(key)}<span><b>${label}</b><small>${descriptions[number]}</small></span>${icon('up')}</a>`).join('')
function portal(){
  const {setup,user}=state.data
  root.innerHTML=`<div class="gateway">
    <header>${brand}<span class="official">轨道交通异物侵线多模态感知与智能预警系统</span><time>${time()}</time></header>
    <div class="welcome">
      <section class="hero">
        <div class="eyebrow"><i></i> RAIL SENTINEL　 /　 双光感知平台</div>
        <h1>轨界哨兵</h1>
        <p>让每次侵线告警有据可查</p>
        <div class="hardware"><div class="orbit"></div><div class="orbit second"></div>
          <img src="${img(5)}" alt="双光感知盒结构概念图">
          <span class="device-label">RGB　/　可见光</span><span class="device-label ir">IR　/　红外热像</span>
          <small>双光感知盒　·　结构概念</small></div>
      </section>
      <div class="login-card">
        <div class="eyebrow">统一身份认证</div>
        <h2>${guest()?setup?'初始化工作台':'欢迎登录':'选择工作系统'}</h2>
        <p>${guest()?setup?'首次使用，请为本机创建管理员账号。':'使用已登记的账号进入指定系统。':esc(user.name)+' · '+roles[user.role]}</p>
        ${guest()?`<form id="login">
          <div class="access-tabs">${Object.keys(systems).map(key=>button('choose:'+key,systems[key].slice(0,4),key,key===destination?'active':'')).join('')}</div>
          <label>账号<div class="input-icon">${icon('user')}<input name="name" required autocomplete="username" minlength="2" maxlength="24" placeholder="请输入账号"></div></label>
          <label>密码<div class="input-icon">${icon('lock')}<input name="password" required type="password" autocomplete="${setup?'new-password':'current-password'}" minlength="8" maxlength="128" placeholder="${setup?'设置至少 8 位密码':'请输入密码'}">${tool('reveal','显示或隐藏密码','eye')}</div></label>
          <div id="login-error" role="alert"></div>
          <button class="primary block">${setup?'创建管理员并进入':'登录'}${icon('arrow')}</button>
          ${button('explore','访客预览','','block soft')}
        </form>`:`<div class="system-links">${systemLinks()}</div>${button('logout','退出登录','exit','text')}`}
      </div>
    </div>
    <footer><a class="online-chip" href="/ops#health"><i></i>本机服务已连接　v${state.data.service.version}</a><span>郑州大学　/　计算机与人工智能学院</span></footer></div>`
  if(!guest())return
  $('#login').onsubmit=async event=>{
    event.preventDefault()
    const submit=$('#login .primary')
    submit.disabled=true
    try{
      await api(setup?'setup':'login',Object.fromEntries(new FormData(event.target)))
      location.href=portalUrl()
    }catch(problem){$('#login-error').textContent=problem.message;submit.disabled=false}
  }
}
function render(){
  state.cleanup()
  state.cleanup=()=>{}
  clearInterval(state.poll)
  document.body.className=Object.hasOwn(registry,system)?system:'portal'
  if(!Object.hasOwn(registry,system))return portal()
  const [pages,build]=registry[system]
  if(matchMedia('(max-width:880px)').matches)document.body.classList.remove('compact')
  state.page=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):Object.keys(pages)[0]
  document.title=pages[state.page][1]+' · '+systems[system]+' | 轨界哨兵'
  const navigation=Object.entries(pages).map(([key,[symbol,label,group]])=>
    `${group?`<small class="group">${group}</small>`:''}<a ${key===state.page?'aria-current="page"':''} class="${key===state.page?'active':''}" href="#${key}">${icon(symbol)}<span>${label}</span></a>`).join('')
  const title=`${brand}<span class="system-title">${systems[system]}</span>`
  const tools=`<div class="tools">${system==='watch'?`<time>${time()}</time>`:tool('find','搜索功能','search')}${tool('refresh','重新加载','refresh')}${tool('full','全屏','full')}${button('switch','切换系统','apps','switch')}${account()}</div>`
  if(system==='ops'){
    root.innerHTML=`<aside class="sidebar"><div>${title}</div><nav>${navigation}</nav><a class="side-bottom" href="/watch">${icon('watch')}<span>监测大屏</span>${icon('up')}</a></aside>
      <div class="office"><header class="bar"><div class="crumb">${tool('collapse','展开或收起侧栏','menu')}<span>运维管理　/　</span>${pages[state.page][1]}</div>${tools}</header>
      <div id="canvas"></div></div>`
  }else{
    root.innerHTML=`<header class="bar"><div class="bar-brand">${title}</div><nav>${navigation}</nav>${tools}</header><div id="canvas"></div>`
  }
  build($('#canvas'))
  const station=$('#station')
  if(station)station.onchange=()=>{state.device=station.value;localStorage.setItem('station',station.value);render()}
  const realtime=system==='ops'&&state.page==='health'
  if(realtime||(!guest()&&((system==='watch'&&['overview','events'].includes(state.page))||system==='ops'&&state.page==='tasks'))){
    let pending=false
    const signature=()=>JSON.stringify([state.data.user,state.data.devices.map(row=>[row.id,row.version,row.quality,row.baseline,row.armed]),state.data.events])
    const canvas=$('#canvas')
    state.poll=setInterval(async()=>{
      if(pending||dialog.open||document.hidden||document.activeElement.matches('input,select,textarea'))return
      const before=signature()
      pending=true
      try{
        const data=await api('state')
        if(canvas!==$('#canvas')||dialog.open||canvas?.querySelector('.navigating'))return
        state.data=data
        if(!site())state.device=data.devices[0]?.id||''
        if(realtime||before!==signature())render()
      }catch{$('#outage').hidden=false}
      finally{pending=false}
    },3000)
  }
}
Object.assign(actions,{
  close:()=>dialog.close(),
  refresh:async()=>{
    if(!state.capturing)return reload()
    await sync()
    notify('已更新点位信息，采集继续')
  },
  choose:key=>{
    destination=key
    all('.access-tabs button').forEach(tab=>tab.classList.toggle('active',tab.dataset.act==='choose:'+key))
  },
  explore:()=>{location.href=portalUrl()},
  reveal:()=>{const field=$('[name=password]');field.type=field.type==='password'?'text':'password'},
  switch:()=>modal('切换系统',`<div class="system-links">${systemLinks()}</div>`),
  full:()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen(),
  logout:async()=>{await api('logout',{});location.href='/'},
  account:()=>{
    if(guest()){location.href='/?next='+system+'&tab='+state.page;return}
    modal(roles[state.data.user.role]+' · '+state.data.user.name,`<div class="system-links">${systemLinks()}</div>${button('logout','退出登录','exit','block')}`)
  },
  photo:number=>openPhoto(Number(number)),
  collapse:()=>document.body.classList.toggle('compact'),
  find:()=>{
    modal('查找功能',`<input type="search" id="finder" placeholder="输入功能名称"><div class="results">${Object.entries(registry).map(([key,[pages]])=>Object.entries(pages).map(([code,[symbol,title]])=>jump('/'+key+'#'+code,title+'　·　'+systems[key],symbol,'text')).join('')).join('')}</div>`)
    $('#finder').oninput=event=>all('.results a').forEach(link=>link.hidden=!link.textContent.includes(event.target.value.trim()))
    $('#finder').focus()
  }
})
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-act]')
  if(event.target.closest('a')&&dialog.open)dialog.close()
  if(!target||target.disabled)return
  const [action,...args]=target.dataset.act.split(':')
  try{await actions[action](...args)}catch(problem){error(problem.message)}
})
let navigation=0
window.addEventListener('hashchange',async()=>{
  const token=++navigation
  dialog.close()
  clearInterval(state.poll)
  state.cleanup()
  state.cleanup=()=>{}
  const canvas=$('#canvas')
  if(canvas)canvas.innerHTML='<div class="empty navigating">正在同步最新记录…</div>'
  try{
    const data=await api('state')
    if(navigation!==token)return
    state.data=data
    if(!site())state.device=data.devices[0]?.id||''
    render()
    window.scrollTo(0,0)
  }catch{$('#outage').hidden=false}
})
window.addEventListener('pageshow',event=>{if(event.persisted)reload().catch(()=>$('#outage').hidden=false)})
window.addEventListener('pagehide',()=>state.cleanup())
setInterval(()=>{if($('time'))$('time').textContent=time()},1000)
document.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&system&&!dialog.open){
    event.preventDefault()
    actions.find()
  }
})
document.addEventListener('click',event=>{
  const link=event.target.closest('a')
  if(state.capturing&&link&&!link.download&&link.target!=='_blank'&&link.origin===location.origin){
    event.preventDefault()
    window.open(link.href,'_blank','noopener')
  }
},true)
let probing=false,latestEvent
actions.dismissNotice=()=>$('#notice').hidden=true
actions.openNotice=async id=>{
  actions.dismissNotice()
  await actions.event(id)
}
function announce(entry){
  const notice=$('#notice')
  if(latestEvent===undefined)latestEvent=state.data.events[0]?.id||''
  if(!entry||entry.cleared){notice.hidden=true;return}
  if(entry.id===latestEvent||dialog.open)return
  latestEvent=entry.id
  notice.className=entry.level==='核心区告警'?'urgent':''
  notice.innerHTML=`${icon('bell')}<div><b>${esc(entry.level)}　${esc(entry.name)}</b><small>${esc(entry.id)} · ${esc(entry.status)}</small></div>
    ${button('openNotice:'+entry.id,'查看','arrow','text')}${tool('dismissNotice','关闭提示','close')}`
  notice.hidden=false
}
async function heartbeat(){
  if(probing||document.hidden)return
  probing=true
  const banner=$('#outage')
  try{
    const report=await api('pulse')
    if(report.service!=='rail-sentinel')throw Error()
    if(state.data){
      if(report.user.name!==state.data.user.name||report.user.role!==state.data.user.role){
        dialog.close()
        actions.dismissNotice()
        state.cleanup()
        latestEvent=undefined
        await reload()
        notify(guest()?'会话已结束，请重新登录':'登录账号已变更，工作台已同步')
      }
      if((system==='watch'||system==='ops')&&!guest())announce(report.latest)
    }
    if(!banner.hidden&&!dialog.open&&!state.capturing){
      await reload()
      notify('本机服务已恢复，请重新核实采集状态')
    }
    banner.hidden=true
  }catch{banner.hidden=false}
  finally{probing=false}
}
setInterval(heartbeat,3000)
document.addEventListener('visibilitychange',heartbeat)
state.render=render
reload().then(()=>{latestEvent=state.data.events[0]?.id||''}).catch(problem=>{$('#outage').hidden=false;root.innerHTML=`<div class="boot">连接服务失败：${esc(problem.message)}${button('refresh','重试')}</div>`})
