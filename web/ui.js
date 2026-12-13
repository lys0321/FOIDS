const paths = {
  pause:'M8 5v14M16 5v14', print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1',
  back:'M19 12H5m6-6-6 6 6 6', next:'M5 12h14m-6-6 6 6-6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6', up: 'M5 19 19 5M6 5h13v13', chevron:'m6 9 6 6 6-6',
  watch:'M3 4h18v13H3zM8 21h8M12 17v4M6 11h3l2-4 3 7 2-3h2',
  lab:'M8 3h8m-6 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  ops:'m3 7 9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  apps:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  bell:'M12 3a6 6 0 0 0-6 6v4l-2 4h16l-2-4V9a6 6 0 0 0-6-6M10 20q2 3 4 0',
  tasks:'M8 5H4v16h16V5h-4M8 3h8v4H8zM8 14l3 3 5-6',
  chart:'M3 3v18h18M8 16v-4M13 16V5M18 16V9',
  tuning:'M3 6h4m4 0h10M7 4h4v4H7zM3 12h10m4 0h4m-8-2h4v4h-4zM3 18h5m4 0h9M8 16h4v4H8z',
  guide:'M12 6q-5-4-10-2v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6', lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  play:'M6 4v16l13-8z', zone:'M4 4h4v4H4zM16 16h4v4h-4zM8 6h10v10M6 8v10h10',
  camera:'M2 5h13v14H2zM15 10l7-4v12l-7-4', time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  signal:'M2 12h5l3-8 4 16 3-8h5', close:'M5 5l14 14M19 5 5 19', search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  refresh:'M20 9A8 8 0 1 0 20 15M20 3v6h-6', down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  plus:'M4 12h16M12 4v16', eye:'M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  pin:'M19 10q0 5-7 12-7-7-7-12a7 7 0 1 1 14 0M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  rails:'M9 3 4 21M15 3l5 18M6 6h12M5 11h14M3 17h18', check:'m4 13 5 5L20 6',
  scan:'M2 8V3h5m10 0h5v5m0 8v5h-5M7 21H2v-5m2-4h16', menu:'M4 6h16M4 12h16M4 18h16',
  database:'M4 6a8 3 0 1 1 16 0 8 3 0 1 1-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  image:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h1', link:'M9 15l6-6M12 6l2-2a4.3 4.3 0 0 1 6 6l-3 3M12 18l-2 2a4.3 4.3 0 0 1-6-6l3-3',
  log:'M5 3h10l4 4v14H5zM9 9h3m-3 4h6m-6 4h5', exit:'M11 4H4v16h7m-2-8h12m-5-5 5 5-5 5'
}
export const $ = (selector, root=document) => root.querySelector(selector)
export const all = (selector, root=document) => [...root.querySelectorAll(selector)]
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => '&#'+char.charCodeAt(0)+';')
export const img = number => '/web/media/image'+number+([13,14,15,17,19].includes(number)?'.jpeg':'.png')
export const icon = key => key ? `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>` : ''
export const brand = `<a href="/" class="brand"><img src="${img(6)}" alt=""><span>轨界哨兵<small>RAIL SENTINEL</small></span></a>`
export const systems = {watch:'监测预警系统',lab:'感知试验系统',ops:'运维管理系统'}
export const roles = {guest:'访客',admin:'管理员',reviewer:'值守员',engineer:'试验员',viewer:'观察员'}
export const system = location.pathname.slice(1)
export const state = {data:null,device:localStorage.getItem('station') || '', page:'', cleanup:()=>{}}
export const site = () => state.data.devices.find(device=>device.id===state.device)
export const role = (...allowed) => ['admin',...allowed].includes(state.data.user.role)
export const guest = () => state.data.user.role==='guest'
export const date = value => value ? value.slice(0,19).replace('T',' ') : '—'
export const pad = value => String(value).padStart(2,'0')
export const tag = (label,color='') => `<span class="tag ${color}">${esc(label)}</span>`
export const button = (act,label,symbol='',kind='') => `<button type="button" data-act="${esc(act)}" class="${kind}">${icon(symbol)}${esc(label)}</button>`
export const tool = (act,title,symbol) => `<button type="button" data-act="${esc(act)}" class="tool" title="${title}" aria-label="${title}">${icon(symbol)}</button>`
export const jump = (url,label,symbol='',cls='') => `<a href="${url}" class="btn ${cls}">${icon(symbol)}${esc(label)}</a>`
export const field = (name,label,value='',attrs='required',type='text') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`
export const opts = (items,value) => items.map(item=>{
  const [code,label] = Array.isArray(item)?item:[item,item]
  return `<option value="${esc(code)}" ${String(code)===String(value)?'selected':''}>${esc(label)}</option>`
}).join('')
export const choice = (name,label,list,value) => `<label>${label}<select name="${name}" required>${opts(list,value)}</select></label>`
export const station = () => `<div class="station">${icon('pin')}<select id="station" aria-label="选择点位" ${site()?'':'disabled'}>${opts(site()?state.data.devices.map(row=>[row.id,row.name+' · '+row.track]):['未接入点位'],state.device)}</select></div>`
export const card = (title,body,extra='',cls='') => `<section class="panel ${cls}"><div class="panel-head"><h2>${title}</h2>${extra}</div>${body}</section>`
export const table = (columns,rows,empty='暂无记录') => `<div class="scroll"><table><thead><tr>${columns.map(column=>`<th>${column}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${columns.length}" class="empty">${empty}</td></tr>`}</tbody></table></div>`
export const heading=(title,note,tools='')=>`<div class="heading"><div><h1>${title}</h1><p>${note}</p></div><div class="row">${tools}</div></div>`
export const actions={}
export const dialog=$('#modal')
export const signin = () => '/?next='+system+'&tab='+encodeURIComponent(state.page)
export const gate = (allowed,content) => allowed ? content : guest()?jump(signin(),state.data.setup?'初始化管理员':'登录后操作','user','primary'):tag('当前角色只读')
export const stationGate = () => !site() ? gate(role(),jump('/ops#agents','登记采集终端','plus','primary')) : jump('/lab#capture','采集管理','camera')
export const summary = items => `<dl>${items.map(([title,value])=>`<div><dt>${title}</dt><dd>${esc(value ?? '—')}</dd></div>`).join('')}</dl>`

let toastTimer
export function notify(message) {
  const target=$('#toast')
  clearTimeout(toastTimer)
  target.textContent=message
  target.hidden=false
  toastTimer=setTimeout(()=>target.hidden=true,3500)
}
export function error(message) {
  if(dialog.open) $('#feedback',dialog).textContent=message
  else notify(message)
}
export function modal(title,body,submit,caption='保存',wide=false) {
  dialog.className=wide?'wide':''
  dialog.innerHTML=`<div class="panel-head"><h2 id="modal-title">${esc(title)}</h2>${tool('close','关闭','close')}</div><form>${body}<div id="feedback" role="alert"></div>${submit?`<div class="form-actions">${button('close','取消')}<button type="submit" class="primary">${caption}</button></div>`:''}</form>`
  if(!dialog.open)dialog.showModal()
  $('form',dialog).onsubmit=async event=>{
    event.preventDefault()
    if(!submit)return
    const form=event.target
    const save=$('button[type=submit]',form)
    if(save.disabled)return
    save.disabled=true
    try{
      const values=Object.fromEntries(new FormData(form))
      await submit(values)
      try{
        await reload()
        notify('操作已保存')
      }catch{
        notify('已保存，列表暂未更新，请刷新查看')
      }
      if(form.isConnected)dialog.close()
    }catch(problem){error(problem.message)}
    finally{save.disabled=false}
  }
}
export async function api(path,body){
  const response=await fetch('/api/'+path,body===undefined?{signal:AbortSignal.timeout(6000)}:{method:'POST',headers:{'Content-Type':'application/json','X-Rail-Client':'workbench'},body:JSON.stringify(body)})
    .catch(()=>{throw Error('未能连接本机服务，请检查工作台是否已启动')})
  if(!response.ok){
    const detail=(await response.json().catch(()=>({}))).detail
    const first=Array.isArray(detail)?detail[0]:null
    const field=first?.loc?.slice(1).join('.')
    const message=field?'请检查 '+field+' 的格式与数值范围':'请检查必填项、编号格式和数值范围'
    throw Error(typeof detail==='string'?detail:message)
  }
  return response.headers.get('Content-Type')?.includes('application/zip')?response.blob():response.json()
}
export async function sync(){
  state.data=await api('state')
  if(!site())state.device=state.data.devices[0]?.id||''
}
export async function reload(){
  await sync()
  state.render()
}
export function download(name,blob){
  const anchor=document.createElement('a')
  anchor.download=name
  anchor.href=URL.createObjectURL(blob)
  anchor.click()
  setTimeout(()=>URL.revokeObjectURL(anchor.href),10000)
}
export function exportCSV(name,header,rows){
  const content=[header,...rows].map(row=>row.map(value=>{
    const raw=String(value??'')
    return '"'+(typeof value==='string'&&/^\s*[=+@-]/.test(raw)?"'":'')+raw.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
  download('轨界哨兵_'+name+'.csv',new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}))
}
export function openPhoto(number,caption='项目图例'){
  modal(caption,`<img class="photo" src="${img(number)}" alt="${esc(caption)}"><p>来源：轨界哨兵路演材料 · 仅作方案说明</p>`,null,'',true)
}
export function status(device){
  return device?.online?tag('在线','green'):device?.enabled?tag(device.heartbeat?'已断流':'未连接',device.heartbeat?'amber':''):tag('停用')
}
export const frameImage = (frame,channel) => frame?.[channel]?`<img src="data:image/jpeg;base64,${frame[channel]}" alt="${channel==='rgb'?'可见光':'热像'}">`:`<div class="blank">${icon('camera')}无通道信号</div>`
export const pointXY = event=>{
  const bounds=event.currentTarget.getBoundingClientRect()
  return [(event.clientX-bounds.left)/bounds.width,(event.clientY-bounds.top)/bounds.height]
}
export const marks = (points,check,spot) => `<svg class="overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none">${points.length>1?`<polygon points="${points.map(([left,top])=>left*1000+','+top*1000).join(' ')}"/>`:''}</svg>${[...points,check,spot].map((point,index)=>!point?'':`<b class="mark ${point===check?'check':point===spot?'spot':''}" style="left:${point[0]*100}%;top:${point[1]*100}%">${point===check?'P':point===spot?'＋':'ABCD'[index]}</b>`).join('')}`
