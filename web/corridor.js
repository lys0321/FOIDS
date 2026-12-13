// Perspective illustration for orientation and rehearsal. Never used for field measurements.
const series=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const railX=(x,y)=>430+x*(.1+.9*(y-66)/379)
const path=(d,c,w,opacity=1)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" opacity="${opacity}"/>`
const quad=(x1,x2,top,bottom)=>`M${railX(x1,top)} ${top}H${railX(x2,top)}L${railX(x2,bottom)} ${bottom}H${railX(x1,bottom)}Z`
function track(offset){
  const tie=series(36,i=>{
    const y=66+382*(i/35)**2.3
    const h=1+12*((y-66)/379)
    return `<path d="${quad(offset-125,offset+125,y,y+h)}" fill="url(#wood)" stroke="#6e98b3" stroke-opacity=".18"/>
      ${[-1,1].map(dir=>`<path d="${quad(offset+dir*75-14,offset+dir*75+14,y,y+h)}" fill="#132a3d"/>`).join('')}`
  })
  const rails=[-75,75].map(x=>`<path d="${quad(x+offset-7,x+offset+7,66,450)}" fill="#061121"/>
      <path d="${quad(x+offset-5,x+offset+5,66,450)}" fill="url(#steel)"/>`).join('')
  return `<g opacity="${offset?.83:1}"><path d="${quad(offset-141,offset+141,66,450)}" fill="url(#bed)"/>${tie}${rails}</g>`
}
function gantry(t){
  const y=66+379*t,s=.1+.9*t
  return `<g transform="translate(430,${y}) scale(${s})" stroke="#668ca8" stroke-width="3" opacity="${.35+.6*t}">
    <path d="M-516 0V-427H516V0M-506 0V-410H506V0" stroke-width="6" stroke="#244763" fill="none"/>
    <path d="M-520 0V-432H520V0M-511 -407H511M-516 -336L-447 -407M516 -336L447 -407" fill="none"/>
    ${series(26,i=>path(`M${-507+i*39} -407l19 -23 19 23`,'#4a6a82',2))}
    ${[-326,0,326].map(x=>`<path d="M${x-32} -407v20l32 42 32 -42v-20M${x-25} -345h50" fill="none"/>
      <path d="M${x} -407v62" stroke-width="5"/>`).join('')}
    <path d="M-497 -351h38M497 -351h-38" stroke="#90e3ff" stroke-width="9"/>
  </g>`
}
function surroundings(scene){
  const city=series(80,i=>{
    const h=7+(i*71%61)*(.2+Math.abs(i-40)/58)
    return `<rect x="${i*11}" y="${79-h}" width="${7+i%8}" height="${h}" fill="#0d2941"/>
    ${i%3?'':`<path d="M${i*11+2} ${82-h}h6m-6 5h5" stroke="#e3c697" stroke-width=".9" opacity=".55"/>`}`
  })
  const poles=series(9,i=>{
    const y=70+270*(i/8)**2
    const x=railX(scene===1?-463:550,y)
    const h=30+(y-70)*.82
    return `<path d="M${x} ${y}v-${h}" stroke="#345472" stroke-width="${h/62}"/>
      <circle cx="${x}" cy="${y-h}" r="${h/9}" fill="url(#lamp)"/>
      <circle cx="${x}" cy="${y-h}" r="${h/56}" fill="#fbf7e5"/>`
  })
  const platform=scene===1?`<path d="M0 108L385 68L217 445H0Z" fill="#304c5f"/>
    <path d="M384 70L212 445" stroke="#f8c762" stroke-width="6"/><path d="M383 72L192 445" stroke="#cbdeea" stroke-width="3" stroke-dasharray="10 5"/>`:''
  return `<path d="M0 8L120 48 173 33 262 56 345 44 422 63 518 49 590 55 694 29 772 43 860 15V79H0Z" fill="#143453" opacity=".68"/>
    ${city}<rect y="72" width="860" height="373" fill="url(#grade)"/>
    ${series(45,i=>path(`M${railX((i-22)*63,72)} 72L${430+(i-22)*63} 445`,'#456b8a',.65,.44))}
    ${series(30,i=>path(`M0 ${72+373*(i/30)**2}H860`,'#456b8a',.65,.4))}
    ${platform}${poles}`
}
const plate=(x,y,name,accent='#c7e0f7')=>`<g transform="translate(${x} ${y})">
  <rect x="-53" y="-15" width="106" height="31" rx="5" fill="#041428" fill-opacity=".94" stroke="${accent}" stroke-opacity=".46"/>
  <text text-anchor="middle" y="6" font-size="16" font-weight="600" fill="${accent}">${name}</text></g>`

export function corridor(scene=0){
  const light=['#76b9e1','#ebad83','#30518a'][scene]
  return `<svg class="railview scenic" preserveAspectRatio="none" viewBox="0 0 860 445" role="img" aria-label="股道透视示意，双侧邻线，中央为核区范围">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#081932"/><stop offset=".16" stop-color="${light}"/><stop offset=".25" stop-color="#10253a"/></linearGradient>
      <linearGradient id="grade" x2="0" y2="1"><stop stop-color="#224460"/><stop offset=".45" stop-color="#102e48"/><stop offset="1" stop-color="#07162a"/></linearGradient>
      <linearGradient id="wood" x2="0" y2="1"><stop stop-color="#5b7a93"/><stop offset=".25" stop-color="#34526b"/><stop offset="1" stop-color="#192e45"/></linearGradient>
      <linearGradient id="bed" x2="0" y2="1"><stop stop-color="#3b607b"/><stop offset="1" stop-color="#0c2034"/></linearGradient>
      <linearGradient id="steel"><stop stop-color="#274362"/><stop offset=".25" stop-color="#b5daea"/><stop offset=".45" stop-color="#f0faff"/><stop offset=".66" stop-color="#729fc2"/><stop offset="1" stop-color="#304f69"/></linearGradient>
      <linearGradient id="hot" x2="0" y2="1"><stop stop-color="#29e5cd" stop-opacity=".13"/><stop offset="1" stop-color="#28fbd2" stop-opacity=".36"/></linearGradient>
      <radialGradient id="lamp"><stop stop-color="#fffcd1"/><stop offset=".14" stop-color="#ffcc87" stop-opacity=".6"/><stop offset="1" stop-color="#ffab61" stop-opacity="0"/></radialGradient>
      <radialGradient id="mist"><stop stop-color="${light}" stop-opacity=".62"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>
      <radialGradient id="shade" r=".7"><stop offset=".46" stop-color="#011023" stop-opacity="0"/><stop offset="1" stop-color="#011023" stop-opacity=".6"/></radialGradient>
      <pattern id="stripe" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(40)"><path d="M0 0V6" stroke="#97deff" stroke-width="2"/></pattern>
    </defs>
    <rect width="860" height="445" fill="url(#sky)"/>
    ${surroundings(scene)}
    ${[-326,326,0].map(track).join('')}
    ${[.015,.062,.14,.26,.47,.76].map(gantry).join('')}
    ${[-326,0,326].map(x=>path(`M${430+x*.1} 32Q${430+x*.5} 27 ${430+x} 100`,'#85a6c4',1.2,.66)).join('')}
    <ellipse cx="430" cy="69" rx="340" ry="73" fill="url(#mist)"/>
    <rect width="860" height="445" fill="url(#shade)"/>
    ${scene===2?'<rect width="860" height="445" fill="#040d25" opacity=".44"/>':''}
    <g class="region">
      <path d="M395 105H465L576 394H284Z" stroke="#ffc16b" stroke-width="2" stroke-dasharray="8 5" fill="#ffb54e" fill-opacity=".115"/>
      <path d="M398 120H462L539 369H321ZM410 132H450L519 355H341Z" fill-rule="evenodd" fill="url(#stripe)" opacity=".78"/>
      <path d="M404 126H456L529 362H331Z" fill="url(#hot)" stroke="#5bffe0" stroke-width="2.8"/>
      <path d="M430 103V395" stroke="#9feafa" stroke-width="1.2" stroke-dasharray="5 6"/>
      ${[[404,126],[456,126],[529,362],[331,362]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="5.5" stroke="#e3fff9" stroke-width="2.2" fill="#12aa9e"/>
        <text x="${x+(x<430?-23:12)}" y="${y+2}" font-size="19" font-weight="bold" fill="#99fff0" stroke="#082b43" stroke-width="3" paint-order="stroke">${'ABCD'[i]}</text>`).join('')}
      <g class="callouts">
        <path d="M478 195 567 142H630" stroke="#6ffad9" stroke-width="1.4" fill="none"/>
        <circle cx="478" cy="195" r="4" fill="#6ffad9"/>${plate(633,142,'核心区','#73ffe0')}
        <path d="M328 275 234 170H184" stroke="#ffbd67" stroke-width="1.4" fill="none"/>
        <circle cx="328" cy="275" r="4" fill="#ffbd67"/>${plate(181,170,'外围预警区','#ffd48b')}
        ${plate(430,409,'目标股道','#74f5dc')}${plate(124,409,scene===1?'站台侧':'相邻股道')}${plate(736,409,scene===2?'检修通道':'相邻股道')}
      </g>
    </g>
    <g id="moving"></g></svg>`
}
