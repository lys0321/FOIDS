import {$,all,esc,icon,button,tool,jump,img,tag,gate,role,guest,heading,card,station,stationGate,site,state,table,choice,opts,actions,marks,pointXY,frameImage,api,reload,field,modal,notify,summary,date,exportCSV} from './ui.js'
import {capture} from './capture.js'
import { trials, evaluation } from './trials.js'
export const labPages={zones:['zone','标定核区'],capture:['camera','双光采集'],algorithms:['chip','算法中心'],trials:['tasks','试次管理'],results:['chart','效能评估']}
const zoneInputs=[['width','防护宽度 / m'],['depth','防护纵深 / m'],['east','检核点横距 / m'],['north','检核点纵距 / m'],['limit','检核容限 / m'],['band','边界误差带 / m'],['margin','外围宽度 / m'],['sync','时差容限 / ms'],['dwell','持续时间 / s']]
const sample=[[.506,.54],[.562,.54],[.625,.94],[.35,.94]]
function zones(canvas){
  let frame=null,activePoint=-1,magnify=true
  let channel='rgb',count=7
  const labels=['A','B','C','D','P','Q','R']
  const device=site()
  const points={rgb:[],ir:[]}
  let drawing=sample.map(point=>point.slice())
  const versions=state.data.zones.filter(entry=>entry.device===device?.id)
  canvas.innerHTML=heading('股道防护图核定','四角确定地面映射，独立测点检验误差。每次核定生成新版本。',station()+stationGate())+
    `<div class="calibration">
    ${card('控制点编辑器',`<div class="editor" id="editor"></div><div class="editor-coords"><span id="coordinates">选点后可用方向键逐像素微调</span>${button('lens','3× 放大镜','search','active')}</div><div class="editorTools"><div class="row">${button('undo','撤销上点')}${button('clear','重新标点','refresh')}</div><span id="markCount"></span></div>`,'<span id="editorMode"></span>','editor-panel')}
    ${card('核区流程',`<div class="process">${[
        ['01','固定机位与共视检查','确认双路可用，校正镜头畸变。'],
        ['02','四个控制点','左远 A → 右远 B → 右近 C → 左近 D。'],
        ['03','独立检核','按近、中、远顺序标记 P、Q、R，或使用单点 P。'],
        ['04','冻结防护图','记录误差带、时差容限及盲区。']
      ].map(([number,title,note])=>`<div><b>${number}</b><div><h3>${title}</h3><p>${note}</p></div></div>`).join('')}</div>
      <div id="point-guide" aria-live="polite"></div>
      <div class="padded"><div class="segment point-mode">${button('pointMode:7','近中远三点','','active')}${button('pointMode:5','单点检核')}</div><div id="zone-buttons" class="row">${device?gate(role('engineer'),button('freeze','获取双路标定帧','camera','primary block')):''}</div><p id="zone-note">当前为 PPT 示意底图，可练习选点，不可发布。</p></div>`,tag(device?.zone_id||'未核区'),'checklist')}</div>
    <div class="split-cards below">${card('防护图版本',table(['版本','最大平面残差 RGB / IR','核定人','操作'],versions.map(entry=>[esc(entry.id),entry.checks.rgb.plane+' / '+entry.checks.ir.plane+' m',esc(entry.author),button('zoneInfo:'+entry.id,'详情','','text')]),'尚无核定版本'))}
    ${card('现场核验参考',`<div class="ref-strip">${[[19,'双光标定'],[25,'股道掩膜'],[24,'脚点标注']].map(([number,label])=>`<button data-act="photo:${number}"><img src="${img(number)}" alt="">${label}</button>`).join('')}</div>`,tag('项目图例'))}</div>`
  function renderEditor(){
    const list=frame?points[channel]:drawing
    const n=list.length,other=channel==='rgb'?'ir':'rgb'
    const hint=['远端左角','远端右角','近端右角','近端左角',count===7?'近端检核点':'独立检核点','中段检核点','远端检核点']
    const next=n<count?'下一点 '+labels[n]+' · '+hint[n]:!frame?'练习完成':points[other].length<count?'请切换至 '+other.toUpperCase():'双路已就绪'
    const instruction=n<count?(n<4?'按同一方向标记矩形四角，两路对应同一组地面位置。':'选择四角以外的独立测点，按实测纵距由近到远排列。'):
      !frame?'可重新标点，或在登记终端并接入双光后核定现场版本。':points[other].length<count?'按相同顺序标记另一路画面中的对应位置。':'检查两路标点，随后录入现场量测值。'
    $('#point-guide').innerHTML=`<div class="row"><strong>${next}</strong><b>${n} / ${count}</b></div>
      <div class="point-line">${labels.slice(0,count).map((_,i)=>`<i class="${i<n?'done':i===n?'next':''}"></i>`).join('')}</div>
      <p>${instruction}</p><p>点选下方字母后，用方向键微调。按住 Shift 每次移动 10 像素。</p>`
    $('#editorMode').innerHTML=frame?`<div class="row">${button('channel:rgb','RGB · '+points.rgb.length+'/'+count,'',channel==='rgb'?'active':'')}${button('channel:ir','IR · '+points.ir.length+'/'+count,'',channel==='ir'?'active':'')}</div>`:tag('练习区 · 非实测','amber')
    const checks=list.slice(4).map(([x,y],i)=>`<b class="mark check" style="left:${x*100}%;top:${y*100}%">${labels[i+4]}</b>`).join('')
    $('#editor').innerHTML=`<div class="picture" tabindex="0" aria-label="标点区，方向键微调当前点">${frame?frameImage(frame,channel):`<img src="${img(14)}" alt="PPT 并行股道示意">`}${marks(list.slice(0,4))}${checks}<div id="lens" hidden></div></div>`
    const picture=$('#editor .picture'),source=$('img',picture),lens=$('#lens')
    if(activePoint<0||activePoint>=list.length)activePoint=list.length-1
    function highlight(){
      all('.mark',picture).forEach((mark,i)=>mark.classList.toggle('selected-mark',activePoint===i))
      $('#markCount').innerHTML=labels.slice(0,count).map((name,i)=>`<button type="button" data-act="focusPoint:${i}" class="${i<list.length?'done':i===list.length?'next':''} ${activePoint===i?'selected':''}" ${i<list.length?'':'disabled'}>${name}</button>`).join('')+`<small>${list.length===count?'本路完成':'下一点 '+labels[list.length]}</small>`
    }
    highlight()
    function coords(point){
      if(source.naturalWidth&&point)$('#coordinates').textContent=`X  ${Math.min(source.naturalWidth-1,Math.round(point[0]*source.naturalWidth))}　Y  ${Math.min(source.naturalHeight-1,Math.round(point[1]*source.naturalHeight))} px　/　方向键微调${labels[activePoint]?' '+labels[activePoint]:''}`
    }
    const inspect=point=>{
      coords(point)
      if(!magnify||!point)return
      const w=picture.clientWidth,h=picture.clientHeight,x=point[0]*w,y=point[1]*h
      lens.hidden=false
      lens.style.backgroundImage=`url("${source.src}")`
      lens.style.backgroundSize=`${w*3}px ${h*3}px`
      lens.style.backgroundPosition=`${54-x*3}px ${54-y*3}px`
      lens.style.left=`${x>w/2?10:w-122}px`
      lens.style.top=`${y>h/2?10:h-122}px`
    }
    picture.onpointermove=e=>inspect(pointXY(e))
    picture.onpointerleave=()=>{lens.hidden=true;coords(list[activePoint])}
    picture.onkeydown=e=>{
      const offset={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
      if(!offset||!list[activePoint]||!source.naturalWidth)return
      e.preventDefault()
      list[activePoint]=list[activePoint].map((v,i)=>Math.min(1,Math.max(0,v+offset[i]*(e.shiftKey?10:1)/(i?source.naturalHeight:source.naturalWidth))))
      const point=list[activePoint]
      const mark=all('.mark',picture)[activePoint]
      mark.style.left=point[0]*100+'%';mark.style.top=point[1]*100+'%'
      const shape=$('polygon',picture)
      if(shape)shape.setAttribute('points',list.slice(0,4).map(([x,y])=>x*1000+','+y*1000).join(' '))
      inspect(point)
    }
    picture.onblur=()=>lens.hidden=true
    actions.focusPoint=i=>{activePoint=Number(i);highlight();picture.focus({preventScroll:true});inspect(list[activePoint])}
    actions.lens=()=>{
      magnify=!magnify;lens.hidden=true
      $('[data-act=lens]').classList.toggle('active',magnify)
    }
    $('#editor .picture').onclick=event=>{
      if(list.length>=count)return notify('本路标点已完成，可撤销或重新标点')
      list.push(pointXY(event));activePoint=list.length-1;renderEditor();actions.focusPoint(activePoint)
    }
    actions.undo=()=>{list.pop();renderEditor()}
    actions.clear=()=>{list.length=0;renderEditor()}
  }
  actions.pointMode=number=>{
    count=Number(number)
    for(const list of [points.rgb,points.ir,drawing])list.splice(count)
    all('.point-mode button').forEach(tab=>tab.classList.toggle('active',tab.dataset.act==='pointMode:'+number))
    renderEditor()
  }
  actions.channel=next=>{channel=next;activePoint=-1;renderEditor()}
  actions.freeze=async()=>{
    const value=await api('freeze/'+device.id,{})
    if(!value.rgb||!value.ir)throw Error('请先接入两路有效画面')
    frame=value;channel='rgb'
    points.rgb=[];points.ir=[]
    renderEditor()
    $('#zone-note').textContent='已锁定两路画面。时差 '+Math.abs(frame.rgb_ms-frame.ir_ms).toFixed(1)+' ms，15 分钟内提交。'
    $('#zone-buttons').innerHTML=button('publish','检核并保存','check','primary')+button('freeze','重新采样')
  }
  actions.publish=()=>{
    if(points.rgb.length!==count||points.ir.length!==count)return notify('请完成两路 A–D 及独立检核点标记')
    const coordinates=labels.slice(4,count).map((name,i)=>`<div class="fields">${['east','north'].map((key,j)=>field(key+i,name+(count===7?' · '+['近','中','远'][i]+'端':'')+(j?'纵距 / m':'横距 / m'),'','required step="any"','number')).join('')}</div>`).join('')
    modal('核定矩形地面区域',`<p>以 D 为原点，D→C 为横向、D→A 为纵向。仅适用已校正、共视的平整矩形区域。请按实测值填写。</p>
      ${coordinates}<div class="fields">${zoneInputs.filter(([key])=>!['east','north'].includes(key)).map(([key,label])=>field(key,label,'','required step="any" min="0"','number')).join('')}</div>
      <label>盲区及现场检核记录<textarea name="notes" required maxlength="300"></textarea></label>
      <label class="inline"><input type="checkbox" name="confirmed" required>已核实机位、双路畸变校正、共视与检核点</label>`,
      values=>{
        const checks=labels.slice(4,count).map((name,i)=>{
          const point={rgb:points.rgb[i+4],ir:points.ir[i+4],east:values['east'+i],north:values['north'+i]}
          delete values['east'+i];delete values['north'+i]
          return point
        })
        const [p,...extra_points]=checks
        return api('zones/'+device.id,{...values,confirmed:true,rgb:points.rgb.slice(0,4),ir:points.ir.slice(0,4),
          east:p.east,north:p.north,rgb_check:p.rgb,ir_check:p.ir,extra_points,revision:device.version,frame_id:frame.id})
      },'核定并冻结',true)
  }
  renderEditor()
}
actions.zoneInfo=key=>{
  const zone=state.data.zones.find(value=>value.id===key)
  const points=[{east:zone.east,north:zone.north,rgb:zone.rgb_check,ir:zone.ir_check},...(zone.extra_points||[])]
  const report=table(['检核点','实测横距 / 纵距','RGB 平面残差','IR 平面残差'],points.map((p,i)=>[
    'PQR'[i],p.east+' / '+p.north+' m',...['rgb','ir'].map(ch=>(zone.checks[ch].points?.[i]||zone.checks[ch]).plane+' m')
  ]))
  modal('防护图 · '+key,report+summary([...zoneInputs.filter(([k])=>!['east','north'].includes(k)).map(([code,label])=>[label,zone[code]]),['核定时间',date(zone.created)],['RGB 最大横向残差',zone.checks.rgb.lateral+' m'],['IR 最大横向残差',zone.checks.ir.lateral+' m']])+`<p>${esc(zone.notes)}</p>`+
    table(['点位','RGB 归一化坐标','IR 归一化坐标'],Array.from({length:points.length+4},(_,index)=>['ABCDPQR'[index],...['rgb','ir'].map(channel=>(index>=4?points[index-4][channel]:zone[channel][index]).map(value=>value.toFixed(4)).join(', '))])),null,'',true)
}
let algorithmTab='registry'
function algorithms(canvas){
  const {algorithms,engines}=state.data
  canvas.innerHTML=heading('算法中心','登记受支持的处理入口和版本，在已接入画面上进行图像测试。',station()+gate(role('engineer'),button('algorithm','登记算法','plus','primary')))+
    `<div class="tabs">${[['registry','算法库'],['default','默认方案'],['pose','目标与关键点']].map(([key,label])=>button('algoPage:'+key,label,'',key===algorithmTab?'active':'')).join('')}</div><div id="algorithms"></div>`
  const output=$('#algorithms')
  if(algorithmTab==='default'){
    const config=state.data.default
    output.innerHTML=card('默认图像测试方案',`<div class="padded narrow">${choice('engine','运行方案',algorithms.filter(item=>item.enabled).map(item=>[item.id,item.name]),config.algorithm)}
      ${field('weight','融合时可见光权重',config.weight,'step=".05" min="0" max="1" required','number')}
      <div class="row">${gate(role('engineer'),button('saveDefault','保存默认方案','check','primary')+button('tryDefault','运行测试','play'))}</div>
      <p>该方案仅用于手动图像测试。融合前按 A–D 标记映射地面区域；双三次插值不恢复真实细节。</p></div>`)
    return
  }
  if(algorithmTab==='pose'){
    output.innerHTML=card('脚点与接触位置',`<div class="padded"><p>人员依据可辨脚点，小件依据底部接触范围。下图是 PPT 标注示例，未接入姿态模型。</p>
      <div class="gallery">${[29,30,24,31,32,33].map((number,index)=>`<button data-act="photo:${number}"><img src="${img(number)}" alt="">${['站台邻线','并行股道','人员横穿','夜间近距','夜间远距','夜间过轨'][index]}</button>`).join('')}</div>
      ${jump('/watch#live','前往值守标注','up')}</div>`,tag('人工复核'))
    return
  }
  output.innerHTML=`<div class="panel"><div class="filter"><input type="search" id="query" placeholder="算法名称或编号"><select id="engine" aria-label="处理类型">${opts([['','全部类型'],...Object.entries(engines)])}</select>
    <select id="enabled" aria-label="启用状态">${opts(['全部状态','启用','停用'])}</select>${button('filterAlgo','查询','search','primary')}${button('resetAlgo','清空')}</div>
    <div id="algorithm-table"></div></div><p class="fine">图像增强仅辅助查看。变化与运动候选不代表已识别人员类别或完成跨帧身份跟踪。</p>`
  actions.filterAlgo=()=>{
    const entries=algorithms.filter(entry=>(entry.name+entry.id).toLowerCase().includes($('#query').value.trim().toLowerCase())&&
      (!$('#engine').value||entry.engine===$('#engine').value)&&(!$('#enabled').selectedIndex||entry.enabled===($('#enabled').selectedIndex===1)))
    $('#algorithm-table').innerHTML=table(['算法名称','编号','版本','运行入口','状态','操作'],entries.map(entry=>[
      '<b>'+esc(entry.name)+'</b>',esc(entry.id),esc(entry.version),engines[entry.engine],tag(entry.enabled?'启用':'停用',entry.enabled?'green':''),
      `<div class="row">${role('engineer')?((entry.enabled?button('try:'+entry.id,'图像测试','','text'):'')+button('algorithm:'+entry.id,'修改','','text')+(role()&&!Object.hasOwn(engines,entry.id)?button('remove:algorithms:'+entry.id,'删除','','danger text'):'')):tag('只读')}</div>`]))
  }
  actions.resetAlgo=()=>{$('#query').value='';$('#engine').selectedIndex=0;$('#enabled').selectedIndex=0;actions.filterAlgo()}
  $('#query').oninput=$('#engine').onchange=$('#enabled').onchange=actions.filterAlgo
  actions.filterAlgo()
}
actions.algoPage=key=>{algorithmTab=key;state.render()}
actions.algorithm=key=>{
  const current=state.data.algorithms.find(entry=>entry.id===key)
  modal(key?'修改算法':'登记算法',field('name','算法名称',current?.name,'required maxlength="50"')+field('id','算法编号',key,'required pattern="[A-Za-z0-9_\\-]{2,32}" '+(key?'readonly':''))+field('version','版本',current?.version||'1.0')+
    choice('engine','运行入口',Object.entries(state.data.engines),current?.engine)+choice('enabled','启用状态',[['true','启用'],['false','停用']],current?.enabled??true),
    values=>api('algorithms',{...values,edit:Boolean(key)}))
}
actions.saveDefault=async()=>{
  await api('default/'+$('[name=engine]').value+'?weight='+$('[name=weight]').value,{})

  await reload()
  notify('方案已更新')
}
actions.tryDefault=()=>actions.try($('[name=engine]').value,$('[name=weight]').value)
actions.try=async(key,weight=state.data.default.weight)=>{
  if(!site())throw Error('请先登记终端并连接采集页')
  const result=await api('process/'+site().id+'/'+key+'?weight='+weight,{})
  modal('图像测试 · '+key,`<img class="photo" src="data:image/jpeg;base64,${result.image}" alt="测试结果"><p>${result.size.join(' × ')} 像素　${result.points.length?'变化候选 '+result.points.length+' 处，标记为底部中心估计。':''}仅辅助观察，不触发告警。</p>`,null,'',true)
}
export function lab(canvas){
  const pages={zones,capture,algorithms,trials,results:evaluation}
  pages[state.page](canvas)
}
