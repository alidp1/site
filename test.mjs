import {openWall} from './server.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
const folder=mkdtempSync('./wall-test-')
const secret='sample-test-password'
let wall=openWall(folder,secret)
try{
 const msg={action:'add',guest:'Test',message:'خاطره 💚'}
 assert.deepEqual(wall.run(msg),{})
 assert.equal(wall.run(msg).error,429)
 wall.close()
 wall=openWall(folder,secret)
 const {id}=wall.run({action:'list'}).items[0]
 for(const action of ['delete','hide','export'])assert.equal(wall.run({action,target:id}).error,401)
 assert.deepEqual(wall.run({action:'hide',target:id,secret}),{id,action:'hide'})
 const note=wall.run({action:'export',secret}).items[0]
 assert.equal(note.name,'')
 assert.equal(note.body,msg.message)
 assert.deepEqual(wall.run({action:'delete',target:id,secret}),{id,action:'delete'})
 assert.equal(wall.run({action:'list'}).total,0)
 console.log('Passed')
}finally{wall.close();rmSync(folder,{recursive:true,force:true})}
