import {esc} from './ui.js'

// When an approved zone exists, use the same ground coordinates as the server.
export function groundPlan(zone,events){
  const {width,depth,band,margin}=zone
  const scale=Math.min(690/(depth+2*margin),285/(width+2*margin))
  const ox=430-depth*scale/2,oy=218+width*scale/2
  const xy=(x,y)=>[ox+y*scale,oy-x*scale]
  const region=(padding,color,fill,dash='')=>`<rect x="${ox-padding*scale}" y="${oy-(width+padding)*scale}"
    width="${(depth+padding*2)*scale}" height="${(width+padding*2)*scale}" fill="${fill}" stroke="${color}" stroke-width="2" stroke-dasharray="${dash}"/>`
  const corners=[[0,depth],[width,depth],[width,0],[0,0]]
  const controls=corners.map(([x,y],i)=>{
    const [a,b]=xy(x,y)
    return `<circle cx="${a}" cy="${b}" r="4" fill="#abfff0"/><text x="${a+(y?9:-21)}" y="${b+(x?-7:20)}" fill="#b8ffea">${'ABCD'[i]}</text>`
  }).join('')
  const points=[zone,...(zone.extra_points||[])].map((p,i)=>{
    const [a,b]=xy(p.east,p.north)
    return `<g transform="translate(${a},${b})"><path d="M-7 0H7M0 -7V7" stroke="#ffe18c" stroke-width="2"/><text x="10" y="-6" fill="#ffe18c">${'PQR'[i]}</text></g>`
  }).join('')
  const alerts=events.map(e=>{
    const [a,b]=xy(e.location.x,e.location.y)
    if(a<10||a>850||b<10||b>435)return ''
    const color=e.level==='核心区告警'?'#ff695a':'#ffb855'
    return `<g transform="translate(${a},${b})" data-act="event:${esc(e.id)}" style="cursor:pointer">
      <title>${esc(e.id)} · ${esc(e.location.area)}</title><circle r="15" fill="${color}" opacity=".35"/><circle r="6" fill="${color}" stroke="white"/></g>`
  }).join('')
  return `<svg class="railview ground" viewBox="0 0 860 445" role="img" aria-label="股道地面坐标图，D 点为原点，向右表示纵深，向上表示横距">
    <defs><pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M0 25V0H25" stroke="#24445d" stroke-width="1" fill="none"/></pattern>
      <pattern id="band" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0V7" stroke="#88c7ff" stroke-opacity=".6" stroke-width="3"/></pattern></defs>
    <rect width="860" height="445" fill="#091b2e"/><rect width="860" height="445" fill="url(#grid)"/>
    <g fill="#91c5e8" font-size="16"><text x="30" y="35">${esc(zone.id)}</text><text x="830" y="35" text-anchor="end">纵深 ${depth} m　→</text>
      <text x="30" y="415">↑　横距 ${width} m</text><text x="830" y="415" text-anchor="end">外围 ${margin} m　 /　误差带 ±${band} m</text></g>
    ${region(margin,'#f9b663','#f6bb5e14','7 6')}
    ${region(band,'#7aabcc','url(#band)')}
    ${region(-band,'#54c6c0','#0f3b47')}
    ${region(0,'#5af0d4','none')}
    <g font-size="16" font-weight="600">${controls}${points}${alerts}</g></svg>`
}
