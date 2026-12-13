const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const net=require('node:net')
const {spawnSync}=require('node:child_process')
const root=path.resolve(__dirname,'..')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'foids-ui-'))
console.log('Temporary test output',temp)
let url
async function reservePort(){
  const socket=net.createServer()
  await new Promise((resolve,reject)=>socket.once('error',reject).listen(0,'127.0.0.1',resolve))
  const port=socket.address().port
  await new Promise(resolve=>socket.close(resolve))
  return port
}
function launcher(option){
  const result=spawnSync(process.env.PYTHON||'python',['-X','utf8','launcher.py',option],{
    cwd:root,stdio:'inherit',env:{...process.env,RAIL_PORT:new URL(url).port,RAIL_DB:path.join(temp,'test.sqlite3')}
  })
  assert.equal(result.status,0,'launcher failed')
}
const shots=['01_统一登录','02_监测预警','03_感知试验','04_运维管理','05_效能评估']
const error=[]
async function exercise(){
  const b=await chromium.launch({channel:'msedge',headless:true,args:['--use-fake-device-for-media-stream=device-count=2','--use-fake-ui-for-media-stream']})
  const ctx=await b.newContext({viewport:{width:1440,height:900},locale:'zh-CN'})
  ctx.on('page',p=>p.on('pageerror',e=>error.push(e.stack)))
  const p=await ctx.newPage()
  p.setDefaultTimeout(4500)
  const go=async path=>{await p.goto(url+path);await p.waitForSelector(path==='/'?'.gateway':'#canvas h1');await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>null))))}
  const shot=async name=>p.screenshot({path:path.join(temp,name+'.png'),fullPage:true})
  const act=key=>p.locator('[data-act="'+key+'"]').first().click()
  const fill=async data=>{for(const [k,v] of Object.entries(data))await p.locator('[name='+k+']').fill(String(v))}
  const submit=async()=>{await p.locator('dialog button[type=submit]').click();await p.locator('dialog[open]').waitFor({state:'hidden',timeout:2000}).catch(async()=>{throw Error(await p.locator('#feedback').innerText())})}
  try{
    if(!process.env.ONLY_FLOW){
      const paths=['/','/watch','/lab','/ops','/lab#results','/lab#capture','/lab#trials','/lab#algorithms','/watch#training','/watch#live','/watch#events',...['agents','locations','tasks','reports','resources','users','audit','settings'].map(t=>'/ops#'+t)]
      for(const [width,height] of [[1440,900],[390,844],[1024,768]]){
        await p.setViewportSize({width,height})
        for(const [idx,path] of paths.entries()){
          await go(path)
          const size=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight])
          if(size[0]>width+1)error.push([width,path,size])
          if(idx<5&&width===1440)await shot(shots[idx])
          if(idx<5&&width===390)await shot('m'+idx)
        }
        console.log(width,paths.length,error)
      }
    }
    await p.setViewportSize({width:1440,height:900})
    await go('/')
    await fill({name:'QA_Admin',password:require('crypto').randomUUID()})
    await p.locator('#login .primary').click()
    await p.waitForURL('**/watch')
    await go('/ops#agents')
    await act('device')
    await fill({id:'QA01',name:'联调机位',line:'测试',track:'模拟股道'})
    await submit()
    await go('/lab#capture')
    await act('discover')
    await p.waitForFunction(()=>document.querySelector('#source-ir').value!=='')
    await act('connect')
    await p.waitForFunction(()=>document.querySelector('#capture-state').textContent.includes('双路'))
    console.log(await p.locator('#capture-state').textContent())
    await act('record')
    await p.waitForTimeout(1700)
    await act('record')
    await p.waitForFunction(()=>document.querySelector('#toast')?.innerText.includes('录像已保存'))
    console.log('saved recording')
    const other=await ctx.newPage()
    other.setDefaultTimeout(5000)
    await other.goto(url+'/lab#zones')
    await other.locator('[data-act=freeze]').click()
    await other.locator('[data-act=publish]').waitFor()
    for(const ch of ['rgb','ir']){
      await other.locator('[data-act="channel:'+ch+'"]').click()
      for(const [x,y] of [[.2,.1],[.8,.1],[.8,.9],[.2,.9],[.5,.74],[.5,.5],[.5,.26]]){
        const box=await other.locator('#editor .picture img').boundingBox()
        await other.mouse.click(box.x+box.width*x,box.y+box.height*y)
      }
    }
    await other.locator('[data-act=publish]').click()
    for(const [k,v] of Object.entries({east0:2,north0:2,east1:2,north1:5,east2:2,north2:8,width:4,depth:10,limit:.3,band:.35,margin:1,sync:1500,dwell:1,notes:'UI QA'}))await other.locator('[name='+k+']').fill(String(v))
    await other.locator('[name=confirmed]').check()
    await other.locator('dialog button[type=submit]').click()
    await other.locator('[data-act^="zoneInfo"]').waitFor().catch(async()=>{throw Error(await other.locator('#feedback').innerText())})
    await other.locator('[data-act^="zoneInfo"]').click()
    assert((await other.locator('dialog').innerText()).includes('R'))
    await p.waitForFunction(()=>document.querySelector('#detector').innerText.includes('QA01-V02'))
    await other.goto(url+'/ops#resources')
    await other.locator('[data-act^="replay:"]').click()
    await other.waitForFunction(()=>document.querySelectorAll('dialog video').length===2&&[...document.querySelectorAll('dialog video')].every(v=>v.readyState>=2))
    await other.locator('[data-act=togglePlay]').click()
    await other.waitForFunction(()=>document.querySelector('dialog video').currentTime>.15)
    console.log('dual playback OK')
    await other.goto(url+'/watch')
    await other.waitForSelector('.ground')
    await other.waitForSelector('.stack img')
    await other.screenshot({path:path.join(temp,'qa-spot.png'),fullPage:true})
    await other.locator('[data-act="mapView:scene"]').click()
    await other.waitForSelector('#moving',{state:'attached'})
    await other.goto(url+'/watch#live')
    await other.locator('[data-act="observe"]').click()
    await other.locator('#marking img').click()
    await other.fill('[name=note]','QA')
    await other.locator('dialog button[type=submit]').click()
    await other.waitForSelector('dialog[open]',{state:'hidden'})
    await other.goto(url+'/watch#events')
    await other.locator('[data-act^="event:"]').click()
    const dl=other.waitForEvent('download')
    await other.locator('[data-act^="bundle:"]').click()
    const file=await dl
    assert.equal(await file.failure(),null)
    console.log('bundle',file.suggestedFilename())
    await other.close()
    await act('stopCamera')
    await go('/lab#trials')
    await act('trial:T11')
    await p.selectOption('[name=truth]','侵限')
    await fill({reference:'QA',seconds:55,window:500})
    await submit()
    await act('trial:T11')
    await fill({false0:0,false1:0,false2:0,delay1:130,delay2:110,release2:-28})
    await p.check('[name=cut1]')
    await submit()
    await go('/lab#results')
    assert((await p.locator('#report').innerText()).includes('双光补回 1 次'))
    await act('scored:T11')
    await act('close')
    await go('/lab#trials')
    await act('archiveBatch')
    await submit()
    await go('/lab#results')
    await p.selectOption('#batch','1')
    await p.waitForSelector('[data-act="scored:T11"]')
    await act('light:真实弱光')
    assert(!(await p.locator('#report').innerText()).includes('T11'))
    await go('/ops')
    await p.waitForFunction(()=>document.body.innerText.includes('已断流'),null,{timeout:12500})
    await go('/watch')
    await p.waitForSelector('.signal-loss')
    assert.equal(await p.locator('.reference').count(),0)
    console.log('PASS',error)
    if(error.length)process.exitCode=1
  }catch(e){console.error(e,error);await shot('qa-err');for(const page of ctx.pages())console.log(page.url(),(await page.locator('body').innerText()).slice(-450));process.exitCode=1}
  finally{await b.close()}
}

async function main(){
  url='http://127.0.0.1:'+await reservePort()
  launcher('--no-browser')
  try{await exercise()}
  finally{launcher('--stop')}
}
main().catch(err=>{console.error(err);process.exitCode=1})
