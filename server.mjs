import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync, readFileSync} from 'node:fs'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=dirname(fileURLToPath(import.meta.url))
const html=readFileSync(join(root,'index.html'))
const hash=value=>createHash('sha256').update(value).digest()
export function openWall(folder,password){
 if(!password||password.length<16)throw Error('WALL_ADMIN must be at least 16 characters.')
 mkdirSync(folder,{recursive:true})
 const db=new DatabaseSync(join(folder,'wall.sqlite'))
 db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,body TEXT NOT NULL,time INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS recent ON notes(name COLLATE NOCASE,time);`)
 function run(data){
  const {action,secret,target}=data??{}
  if(['export','hide','delete'].includes(action)){
   if(typeof secret!=='string'||!timingSafeEqual(hash(password),hash(secret)))return {error:401}
   if(action!=='export'){
    if(!Number.isSafeInteger(target))return {error:400}
    const sql=action==='hide'?"UPDATE notes SET name='' WHERE id=? RETURNING id":"DELETE FROM notes WHERE id=? RETURNING id"
    return db.prepare(sql).get(target)?.id===target?{id:target,action}:{error:404}
   }
  }
  if(action==='list'||action==='export'){
   const older=Number.isSafeInteger(data.older)?data.older:Number.MAX_SAFE_INTEGER
   const limit=Math.min(500,Math.max(1,Math.floor(Number(data.amount)||20)))
   const items=db.prepare('SELECT * FROM notes WHERE id<? ORDER BY id DESC LIMIT ?').all(older,limit)
   return {items,total:db.prepare('SELECT COUNT(*) AS total FROM notes').get().total}
  }
  if(action!=='add')return {error:400}
  const name=typeof data.guest==='string'?data.guest.trim().replace(/^@/,''):''
  const body=typeof data.message==='string'?data.message.replace(/[\u202a-\u202e\u2066-\u2069]/g,'').trim():''
  if(!/^[a-z0-9_-]{1,25}$/i.test(name)||!body||body.length>300)return {error:400}
  const now=Date.now()
  const result=db.prepare('INSERT INTO notes(name,body,time) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM notes WHERE name=? COLLATE NOCASE AND time>?)').run(name,body,now,name,now-15000)
  return result.changes?{}:{error:429}
 }
 return {run,close:()=>db.close()}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const pass=process.env.WALL_ADMIN?.trim()||randomBytes(24).toString('base64url')
 const wall=openWall(process.env.DATA_DIR||join(root,'data'),pass)
 const port=Number(process.env.PORT||3000)
 createServer(async(req,res)=>{
  function send(code,value,type='application/json'){
   res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
   res.end(value)
  }
  try{
   const path=new URL(req.url,'http://localhost').pathname
   if(path!=='/api/messages'){
    if(req.method==='GET'&&['/','/index.html'].includes(path))return send(200,html,'text/html; charset=utf-8')
    return send(404,'{}')
   }
   if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json')return send(400,'{}')
   let raw=''
   req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>6000)return send(413,'{}')}
   send(200,JSON.stringify(wall.run(JSON.parse(raw))))
  }catch{send(500,'{}')}
 }).listen(port,process.env.HOST||'127.0.0.1',()=>{
  console.log('http://localhost:'+port+'/')
  if(!process.env.WALL_ADMIN?.trim())console.log('Temporary admin password (private): '+pass)
 })
}
