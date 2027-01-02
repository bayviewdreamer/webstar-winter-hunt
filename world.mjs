// The server owns all positions, combat, borders and scores. Fixed 50 ms steps.
const tau=2*Math.PI, arc=tau/5, len=Math.hypot, dist=(a,b)=>len(a.x-b.x,a.z-b.z)
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const polar=(a,d,o={x:0,z:0})=>({x:o.x+Math.sin(a)*d,z:o.z-Math.cos(a)*d})
const trees=[]
let seed=733
const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
for(let i=0;i<185;i++){
  const a=rand()*tau,d=13+rand()*52,x=Math.cos(a)*d,z=Math.sin(a)*d
  if(trees.every(t=>len(t.x-x,t.z-z)>=5.7))trees.push({x,z,r:.7*(.79+rand()*.64)})
}
export const bases=Array.from({length:5},(_,i)=>{
  for(const r of [43,40,47,37,50])for(const a of [0,.09,-.09,.18,-.18,.27,-.27]){
    const p=polar(i*arc+a,r)
    if(trees.every(t=>dist(t,p)>3.2))return p
  }
  return polar(i*arc,43)
})
trees.push({x:0,z:0,r:2.1})
const grid=new Map()
for(const t of trees)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
  const key=(Math.floor(t.x/5)+i)*100+Math.floor(t.z/5)+j
  if(!grid.has(key))grid.set(key,[])
  grid.get(key).push(t)
}
export function owner(p){
  if(len(p.x,p.z)<9)return -1
  return (Math.floor(Math.atan2(p.x,-p.z)/arc+.5)+5)%5
}
function move(p,x,z){
  let a=p.x+x,b=p.z+z
  for(const t of grid.get(Math.floor(a/5)*100+Math.floor(b/5))||[]){
    const d=len(a-t.x,b-t.z),r=t.r+.38
    if(d>=r)continue
    const nx=(a-t.x)/(d||1),nz=(b-t.z)/(d||1)
    a=t.x+nx*r;b=t.z+nz*r
    if(!p.human&&len(a-p.x,b-p.z)<len(x,z)*.55){
      const side=(x*nz-z*nx>=0?1:-1)*len(x,z)
      a+=nz*side;b-=nx*side
    }
  }
  const f=Math.min(1,66/(len(a,b)||1))
  p.x=a*f;p.z=b*f
}
function go(p,t,s,near=0){
  const dx=t.x-p.x,dz=t.z-p.z,d=len(dx,dz)
  if(d<=near+.015)return
  const k=Math.min(s*.05,d-near)/d
  move(p,dx*k,dz*k)
}
export class World{
  constructor(send=()=>{}){
    this.send=send;this.tick=0;this.winner=-1;this.goal=800
    this.teams=bases.map((base,i)=>({i,base,food:0,hp:500,order:'hunt',target:(i+1)%5,
      guestUntil:[0,0,0,0,0],alerts:[-200,-200,-200,-200,-200],name:'电脑',online:false}))
    this.cats=this.teams.flatMap(t=>Array.from({length:8},(_,k)=>({
      ...polar(k*tau/7,k?3.5:0,t.base),i:t.i,k,hp:k?84:160,cd:0,down:0,job:0,
      human:false,land:t.i,bag:0,haul:[0,0,0],lastKind:-1,input:{x:0,z:0},dash:0,jump:0,hit:0,away:0})))
    this.prey=Array.from({length:35},(_,i)=>this.animal(i%5))
  }
  animal(i){
    const p={...polar((i+Math.random()*.7-.35)*arc,16+Math.random()*44),
      type:Math.floor(Math.random()*3),angle:Math.random()*tau,sleep:0,i}
    move(p,0,0);return p
  }
  setUser(i,name){
    const t=this.teams[i],p=this.cats[i*8]
    t.name=name||'电脑';t.online=p.human=!!name;p.input={x:0,z:0}
    if(!name)t.order='hunt'
  }
  command(i,a,v){
    const t=this.teams[i],p=this.cats[i*8]
    if(!t.online||this.winner>=0)return
    if(a==='walk'){
      if(!Array.isArray(v)||!Number.isFinite(v[0])||!Number.isFinite(v[1]))return
      const d=Math.max(1,len(v[0],v[1]))
      p.input={x:v[0]/d,z:v[1]/d,last:this.tick,sneak:v[2]===1}
    }else if(a==='claw'&&p.hp>0&&p.cd<=this.tick){
      this.strike(p,32,3.45);p.cd=this.tick+9
    }else if(a==='dash'&&p.hp>0&&p.jump<=this.tick){
      // The server determines both distance and capture. A tap from rest
      // launches along the camera, even before the next movement packet.
      const yaw=Number.isFinite(v)?v:0
      p.dx=-Math.sin(yaw);p.dz=-Math.cos(yaw)
      p.dash=this.tick+6;p.jump=this.tick+58
      this.grab(p,2.35)
    }else if(['hunt','follow','guard','raid','home'].includes(a)){
      if(a==='raid'){
        if(!Number.isInteger(v)||v<0||v>4||v===i)return
        t.target=v;t.guestUntil[v]=0;this.teams[v].guestUntil[i]=0
      }
      t.order=a
    }else if(['ask','allow','warn','pass','peace'].includes(a)&&Number.isInteger(v)&&v>=0&&v<5&&v!==i){
      if(t.chat>this.tick)return
      t.chat=this.tick+24
      if(a==='allow')t.guestUntil[v]=this.tick+900
      if(a==='warn')t.guestUntil[v]=0
      this.send(v,a,i)
    }
  }
  hurt(q,dmg,i){
    if(q.away>this.tick||q.hp<=0)return
    const t=this.teams[q.i]
    if(t.guestUntil[i]>this.tick){t.guestUntil[i]=0;this.send(q.i,'warn',i)}
    q.hp=Math.max(0,q.hp-dmg);q.hit=this.tick+4
    if(!q.hp){q.bag=0;q.haul.fill(0);q.lastKind=-1;q.down=this.tick+(q.k?220:140);q.job=6}
  }
  strike(p,dmg,r){
    const team=this.teams[p.i]
    let best=r,victim
    for(const q of this.cats){
      if(q.i===p.i||q.hp<=0||q.away>this.tick)continue
      const d=dist(p,q)
      if(d<best){victim=q;best=d}
    }
    if(victim){this.hurt(victim,dmg,p.i);return}
    for(const t of this.teams)if(t.i!==p.i&&dist(p,t.base)<r+1){
      t.hp=Math.max(0,t.hp-dmg)
      if(t.hp===0)this.winner=p.i
      return
    }
    this.grab(p,r)
  }
  store(p,q,delay){
    const points=[10,15,25][q.type]
    p.bag+=points;p.haul[q.type]++;p.lastKind=q.type
    q.sleep=this.tick+delay
    if(p.human)this.send(p.i,'caught',q.type,points)
  }
  grab(p,r,quiet=false){
    let best
    for(const q of this.prey){
      if(q.sleep||(quiet&&q.flee))continue
      const d=dist(p,q)
      if(d<r){best=q;r=d}
    }
    if(best)this.store(p,best,240)
  }
  drive(p,t){
    const lead=this.cats[p.i*8],raid=t.order==='raid',hunt=t.order==='hunt'
    let target=null,best=raid?7.5:9
    for(const q of this.cats){
      if(q.i===p.i||!q.hp||q.away>this.tick||t.guestUntil[q.i]>this.tick)continue
      if(q.land!==p.i&&!(raid&&q.i===t.target)&&!(t.order==='follow'&&dist(q,lead)<4))continue
      const d=dist(p,q)
      if(d<best){best=d;target=q}
    }
    if(target){
      p.job=4;go(p,target,6.4,2.52)
      if(best<2.99&&p.cd<=this.tick){this.hurt(target,10,p.i);p.cd=this.tick+18}
      return
    }
    const formation=p.k*tau/7
    if(raid){
      p.job=5;const b=bases[t.target]
      go(p,polar(formation,2.84,b),6.9,.22)
      if(dist(p,b)<3.2&&p.cd<=this.tick){this.strike(p,9,2.5);p.cd=this.tick+19}
    }else if(t.order==='follow'&&lead.hp){
      p.job=2;go(p,polar(formation,3.95,lead),8.5,.38)
    }else if(hunt&&!p.bag){
      let min=100,food
      for(const q of this.prey)if(!q.sleep&&owner(q)===p.i){
        const d=dist(p,q)+(q.claim===this.tick?37:0)
        if(d<min){min=d;food=q}
      }
      if(food){
        food.claim=this.tick;p.job=1;go(p,food,t.online?4.85:3.85,1)
        if(dist(p,food)<1.6)this.store(p,food,260)
      }else{p.job=0;go(p,polar(formation,5,t.base),3,.28)}
    }else{
      const home=p.bag||t.order==='home'
      p.job=home?3:0
      go(p,polar(formation+(home?0:this.tick*.005),home?3.5:6,t.base),6,.2)
    }
  }
  step(){
    if(this.winner>=0)return
    this.tick++
    for(const q of this.prey){
      if(q.sleep){
        if(q.sleep<=this.tick)Object.assign(q,this.animal(q.i))
        continue
      }
      let a,best=6
      for(const p of this.cats){
        if(!p.hp)continue
        const d=dist(q,p)
        if(d<best&&(!p.human||!p.input.sneak||d<3)){best=d;a=p}
      }
      if(a)q.angle=Math.atan2(q.x-a.x,q.z-a.z)
      else if(Math.random()<.018)q.angle+=Math.random()*2-1
      if(len(q.x,q.z)>63)q.angle=Math.atan2(-q.x,-q.z)+.45
      q.flee=!!a
      const d=a?[.132,.156,.17][q.type]:.035
      move(q,Math.sin(q.angle)*d,Math.cos(q.angle)*d)
    }
    for(const p of this.cats){
      const t=this.teams[p.i]
      if(!p.hp){
        if(this.tick<p.down)continue
        Object.assign(p,t.base,{hp:p.k?84:160,away:this.tick+40,land:p.i})
      }
      if(p.human){
        const u=p.input,leap=this.tick<=p.dash
        if(leap){
          move(p,p.dx*.91,p.dz*.91)
          this.grab(p,2.35)
        }else if(u.last+8>=this.tick){
          const d=u.sneak?.174:.39
          move(p,u.x*d,u.z*d)
          this.grab(p,u.sneak?1.8:1.48,!u.sneak)
        }
        p.job=7
      }else this.drive(p,t)
      if(this.winner>=0)return
      const area=owner(p)
      if(area>=0&&area!==p.i&&area!==p.land){
        const host=this.teams[area]
        if(host.alerts[p.i]+100<this.tick){
          host.alerts[p.i]=this.tick;this.send(area,'border',p.i,p.k)
        }
      }
      p.land=area
      if(dist(p,t.base)<4.5){
        if(p.human&&p.bag)this.send(p.i,'banked',p.haul.slice(),p.bag)
        t.food+=p.bag;p.bag=0;p.haul.fill(0);p.lastKind=-1
        if(t.food>=this.goal){this.winner=p.i;return}
        if(this.tick%20===0)p.hp=Math.min(p.k?84:160,p.hp+4)
      }
    }
    this.spaceCats()
  }
  spaceCats(){
    // Solve contacts on the authority, including enemies, before snapshots.
    // The largest relative step is 1.82 m, shorter than one contact diameter.
    for(let pass=0;pass<9;pass++){
      let crowded=false
      for(let i=0;i<this.cats.length;i++)for(let j=0;j<i;j++){
        const p=this.cats[i],q=this.cats[j]
        if(!p.hp||!q.hp||Math.abs(p.x-q.x)>2.85||Math.abs(p.z-q.z)>2.85)continue
        const d=dist(p,q),gap=(p.i===q.i?2.76:2.59)-d
        if(gap<.001)continue
        const angle=(i*13+j*7)*2.4
        const nx=d?(p.x-q.x)/d:Math.cos(angle),nz=d?(p.z-q.z)/d:Math.sin(angle)
        const share=p.human===q.human?.5:p.human?.14:.86
        move(p,nx*gap*share,nz*gap*share)
        move(q,-nx*gap*(1-share),-nz*gap*(1-share))
        crowded=true
      }
      if(!crowded)break
    }
  }
  snapshot(){
    const n=x=>Math.round(x*100)
    return [this.tick,this.winner,
      this.teams.map(t=>[t.name,t.online,t.food,t.hp,t.order,t.target]),
      this.cats.map(p=>[n(p.x),n(p.z),p.hp,p.job,p.bag,Math.max(0,p.down-this.tick),+(p.hit>this.tick),p.lastKind,p.bag?p.haul.slice():null]),
      this.prey.map(p=>p.sleep?null:[n(p.x),n(p.z),p.type,+p.flee])]
  }
}
