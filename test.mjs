import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {Client} from '@colyseus/sdk'
import {World,bases,owner} from './world.mjs'
const events=[],w=new World((...v)=>events.push(v))
bases.forEach((b,i)=>{assert.equal(owner(b),i);w.setUser(i,'猫'+i)})
assert.equal(owner({x:0,z:0}),-1)
const p=w.cats[0]
w.command(0,'walk',[100,0]);w.step()
assert.ok(p.x<=.391)
w.command(0,'walk',[0,0]);Object.assign(p,bases[1]);w.step()
assert.ok(events.some(([i,a,f])=>i===1&&a==='border'&&f===0))
w.command(1,'allow',0);assert.ok(w.teams[1].guestUntil[0]>0)
w.command(0,'raid',1);assert.equal(w.teams[1].guestUntil[0],0)
w.command(0,'follow');w.step();assert.equal(w.cats[1].job,2)
p.bag=25;Object.assign(p,bases[0]);w.step();assert.equal(w.teams[0].food,25)
w.prey[0]={...bases[0],type:2,sleep:0,i:0,angle:0}
w.command(0,'claw');w.step();assert.equal(w.teams[0].food,50)
w.teams[0].food=799;p.bag=10;w.step();assert.equal(w.winner,0)
const siege=new World()
siege.setUser(0,'族长')
const enemy=siege.teams[1]
Object.assign(siege.cats[0],enemy.base)
for(const defender of siege.cats.slice(8,16))defender.hp=0
enemy.hp=32;siege.command(0,'claw')
assert.equal(enemy.hp,0);assert.equal(siege.winner,0)
console.log('world: bounds, command validation, hunting, return, borders, diplomacy, summons, victory OK')
const delay=n=>new Promise(r=>setTimeout(r,n))
async function wait(f){
  for(let i=0;i<150;i++){if(await f())return;await delay(100)}
  throw Error('Timeout: '+f)
}
const url=process.env.TEST_ORIGIN||'http://127.0.0.1:27654'
const child=process.env.TEST_ORIGIN?null:spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:27654},stdio:'inherit'})
const rooms=[],frames=[],seats=[],notices=[]
try{
  await wait(()=>fetch(url+'/health').then(x=>x.ok,()=>false))
  const lookup=async code=>(await fetch(url+'/room-code?code='+encodeURIComponent(code),{cache:'no-store'})).json()
  const create=word=>new Client(url).create('forest',{nick:'测试',word})
  const word='松'+String(Math.floor(10000+Math.random()*90000))
  let old
  for(const code of [word,word,'Cat'+word.slice(1),'']){
    const room=await create(code)
    let display=''
    room.onMessage('*',(t,v)=>{if(t==='seats')display=v[3]})
    await wait(()=>!!display)
    if(code)assert.equal(display,code.toUpperCase())
    else assert.match(display,/^[1-9][0-9]{3}$/)
    assert.equal((await lookup(code||display)).id,room.roomId)
    assert.notEqual(room.roomId,old);old=room.roomId
    await assert.rejects(create(display.toLowerCase()),e=>Number(e.code)===409)
    assert.equal((await lookup(display)).id,old)
    await room.leave()
    await wait(async()=>!(await lookup(display)).found)
  }
  console.log('Chinese, case folding, unique codes, 4 digits, reuse and expiry OK')
  for(let i=0;i<5;i++){
    const c=new Client(url),o={nick:'测试'+i,word}
    const r=i?await c.joinById(i===1?(await lookup(word)).id:rooms[0].roomId,o):await c.create('forest',o)
    rooms.push(r)
    r.onMessage('*',(t,v)=>{
      if(t==='seat')seats[i]=v[0]
      if(t==='frame')frames[i]=v
      if(t==='notice')notices.push(v)
      if(t==='busy')seats[i]=-1
    })
    if(i===1){r.send('pick',0);await wait(()=>seats[i]===-1)}
    r.send('pick',i);await wait(()=>seats[i]===i)
  }
  await assert.rejects(new Client(url).joinById(rooms[0].roomId,{nick:'测试6'}))
  rooms[1].send('begin');await delay(250);assert.equal(frames.length,0)
  rooms[0].send('begin');await wait(()=>frames.filter(Boolean).length===5)
  rooms[0].send('act',['ask',2]);rooms[1].send('act',['raid',3])
  rooms[3].send('act',['walk',[1,0,0]])
  await wait(()=>notices.some(v=>v[0]==='ask')&&frames.every(x=>x[2][1][4]==='raid'&&x[3][24][0]>bases[3].x*100+5))
  for(const f of frames){assert.equal(f[3].length,40);assert.equal(f[4].length,35);assert.ok(f[2].every(t=>t[1]))}
  let back=false
  rooms[3].onReconnect(()=>{back=true})
  rooms[3].reconnection.minUptime=0;rooms[3].leave(false)
  await wait(()=>back)
  rooms[3].send('act',['follow'])
  await wait(()=>frames[2][2][3][4]==='follow')
  console.log('reconnected with original seat and command authority OK')
  await rooms.pop().leave();await wait(()=>!frames[0][2][4][1])
  console.log('5 WebSocket clients, duplicate seat, 6th blocked, host, chat, movement, attack orders and CPU substitution OK')
}finally{
  await Promise.all(rooms.map(r=>r.leave()));child?.kill()
}

// Hunt from rest, capture exactly once and preserve species through delivery.
for (const [method,kind,yaw] of [['claw',1,0],['dash',1,0],['dash',2,-Math.PI/2],['sneak',0,0]]){
 const events=[],w=new World((...e)=>events.push(e)),p=w.cats[0]
 w.setUser(0,'A')
 for(const q of w.cats.slice(1))q.down=500,q.hp=0
 Object.assign(p,{x:0,z:0})
 const r=method==='dash'?5:1
 const q={x:-Math.sin(yaw)*r,z:-Math.cos(yaw)*r,angle:0,type:kind,sleep:0,i:0}
 w.prey=[q]
 if(method==='sneak')w.command(0,'walk',[0,-1,1]);else w.command(0,method,yaw)
 for(let i=0;i<7;i++)w.step()
 const score=[10,15,25][kind]
 assert.equal(p.bag,score,method+' missed')
 const row=w.snapshot()[3][0]
 assert.equal(row[7],kind);assert.equal(row[8][kind],1)
 assert.equal(events.filter(v=>v[1]==='caught').length,1)
 Object.assign(p,bases[0]);w.step();w.step()
 assert.equal(p.bag,0);assert.equal(w.teams[0].food,score)
 assert.equal(events.filter(v=>v[1]==='banked').length,1)
}
console.log('hunt OK')

// Opposing pounces and crowded spawns.
{
 const w=new World(),a=w.cats[0],b=w.cats[8]
 w.setUser(0,'A');w.setUser(1,'B')
 w.teams.forEach(t=>t.order='home')
 Object.assign(a,{x:-3,z:0});Object.assign(b,{x:3,z:0})
 w.command(0,'dash',-Math.PI/2);w.command(1,'dash',Math.PI/2)
 for(let i=0;i<9;i++){w.step();assert.ok(b.x-a.x>2.54)}
 const group=w.cats.slice(1,8)
 group.forEach(p=>Object.assign(p,{x:0,z:12}))
 for(let i=0;i<3;i++)w.spaceCats()
 for(const a of group)for(const b of group)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>2.68)
 console.log('contacts OK')
}
