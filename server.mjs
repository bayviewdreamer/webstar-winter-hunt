import { Server, Room, ServerError } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { randomBytes,randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { World,bases } from './world.mjs'

// A spoken code names a live room on this single free instance. A link
// uses a separate persistent-for-this-match ID, so reusing a word never
// sends an old invitation to a different class.
const codes=new Map()
const normalize=v=>typeof v==='string'?v.normalize('NFKC').trim().toUpperCase():''
const valid=v=>/^[A-Z0-9\p{Script=Han}]{2,8}$/u.test(v)
function freeNumber(){
  const first=randomInt(9000)
  for(let i=0;i<9000;i++){
    const v=String(1000+(first+i)%9000)
    if(!codes.has(v))return v
  }
  throw new ServerError(503,'请稍后再建房')
}
class Forest extends Room {
  maxClients=5
  maxMessagesPerSecond=36
  onCreate(opts){
    const code=normalize(opts.word)||freeNumber()
    if(!valid(code))throw new ServerError(400,'房间码格式不对')
    if(codes.has(code))throw new ServerError(409,'该房间码正在使用')
    this.roomId=randomBytes(10).toString('hex').toUpperCase()
    this.word=code
    codes.set(code,this.roomId)
    this.setPrivate(true)
    this.users=new Map()
    this.running=false
    this.world=new World((to,type,from,k)=>{
      this.users.get(to)?.send('notice',[type,from,k||0])
    })
    this.onMessage('pick',(client,i)=>{
      if(client.userData.i!==undefined||!Number.isInteger(i)||i<0||i>4)return
      if(this.users.has(i)){client.send('busy',i);return}
      client.userData.i=i
      this.users.set(i,client)
      this.world.setUser(i,client.userData.nick)
      client.send('seat',[i,bases,this.world.goal])
      this.lobby()
    })
    this.onMessage('begin',client=>{
      if(client===this.users.values().next().value&&!this.running){this.running=true;this.lobby()}
    })
    this.onMessage('act',(client,v)=>{
      if(this.running&&client.userData.i!==undefined&&Array.isArray(v)&&typeof v[0]==='string')
        this.world.command(client.userData.i,v[0],v[1])
    })
    this.setTimestep(()=>{
      if(!this.users.size||!this.running||this.world.winner>=0)return
      this.world.step()
      if(this.world.tick%2===0||this.world.winner>=0)this.broadcast('frame',this.world.snapshot())
    },50)
  }
  onDispose(){
    if(codes.get(this.word)===this.roomId)codes.delete(this.word)
  }
  onAuth(client,o){
    const nick=typeof o?.nick==='string'?o.nick.trim():''
    if(!/^[\p{L}\p{N}_-]{1,12}$/u.test(nick)||nick==='电脑')throw new ServerError(400,'昵称需为 1–12 个字母、汉字或数字')
    return {nick}
  }
  onJoin(client){
    client.userData={nick:client.auth.nick}
    this.lobby()
    if(this.world.winner>=0)client.send('frame',this.world.snapshot())
  }
  lobby(){
    this.broadcast('seats',[this.world.teams.map(t=>t.online?t.name:''),this.running,this.users.keys().next().value??-1,this.word])
  }
  onDrop(client){
    if(client.userData?.i!==undefined&&this.world.winner<0)this.allowReconnection(client,20)
  }
  onReconnect(client){
    const i=client.userData.i
    this.users.set(i,client)
    client.send('seat',[i,bases,this.world.goal])
    this.lobby()
    if(this.running)client.send('frame',this.world.snapshot())
  }
  onLeave(client){
    const i=client.userData?.i
    if(i!==undefined&&this.users.get(i)===client){
      this.users.delete(i);this.world.setUser(i,null);this.lobby()
    }
  }
}
const file=name=>fileURLToPath(new URL(name,import.meta.url))
const server=new Server({
  greet:false,transport:new WebSocketTransport({maxPayload:4096,pingInterval:7000,pingMaxRetries:4}),
  express:app=>{
    app.get('/',(req,res)=>res.set('Cache-Control','no-cache').sendFile(file('index.html')))
    app.get('/colyseus.js',(req,res)=>res.sendFile(file('node_modules/@colyseus/sdk/dist/colyseus.js')))
    app.get('/room-code',(req,res)=>{
      res.set('Cache-Control','no-store')
      const code=normalize(req.query.code)
      const id=valid(code)&&codes.get(code)
      if(!id)return res.status(404).json({found:false})
      res.json({id})
    })
    app.get('/health' ,(req,res)=>res.json({ok:true}))
  }
})
server.define('forest',Forest)
await server.listen(Number(process.env.PORT||2567),'0.0.0.0')
