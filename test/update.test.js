// Updates: only a newer version with the right signature and the right contents may be accepted
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),assert=require('assert'),u=require('../src/update');
const k=crypto.generateKeyPairSync('ed25519'),pub=k.publicKey.export({type:'spki',format:'der'}).toString('base64'),file=crypto.randomBytes(3e6);
const sign=(version,o={},key=k.privateKey)=>{const data=JSON.stringify({version,files:{darwin:{sha256:crypto.createHash('sha256').update(file).digest('hex'),size:file.length,...o}}});return JSON.stringify({data,sig:crypto.sign(null,Buffer.from(data),key).toString('base64')})};
let feed='',body=file,code=200;const srv=http.createServer((q,r)=>{if(q.url==='/latest/download/update.json'){r.writeHead(code);return r.end(feed)}if(q.url==='/download/v3.10.0/KeyCourier.pkg')return r.end(body);r.writeHead(404);r.end()});
srv.listen(0,'127.0.0.1',async()=>{const dir=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'upd')),'update');try{
 const o={platform:'darwin',base:'http://127.0.0.1:'+srv.address().port,pub},check=v=>u.check(v,fetch,o);
 feed=sign('3.10.0');const n=await check('3.9.9');assert.equal(n.version,'3.10.0');for(const v of ['3.10.0','3.10.1','4.0.0'])assert.equal(await check(v),null,v);console.log('ok only newer versions');
 let seen=0;const f=await u.download(n,dir,fetch,p=>seen=p);assert(fs.readFileSync(f).equals(file));assert.equal(seen,1);assert.equal(fs.statSync(dir).mode&0o77,0);console.log('ok download');
 const kept=fs.readdirSync(dir);assert(await u.same(n,f));for(const b of [Buffer.concat([file,Buffer.from('x')]),file.subarray(1),Buffer.from(file).fill(0,0,1)]){body=b;await assert.rejects(u.download(n,dir,fetch));assert.deepEqual(fs.readdirSync(dir),kept)}console.log('ok changed files are refused and deleted');
 feed=sign('3.10.0',{},crypto.generateKeyPairSync('ed25519').privateKey);await assert.rejects(check('3.0.0'),/signature/);
 feed=sign('3.10.0').replace('3.10.0','9.10.0');await assert.rejects(check('3.0.0'),/signature/);feed=sign('../../x');await assert.rejects(check('3.0.0'),/version/);feed=sign('3.10.0',{sha256:'x'});await assert.rejects(check('3.0.0'),/details/);
 {body=file;const c=new AbortController();await assert.rejects(u.download(n,dir,fetch,()=>c.abort(),c.signal));assert.deepEqual(fs.readdirSync(dir),kept);
  fs.appendFileSync(f,'x');assert(!await u.same(n,f));u.clean(dir);assert(fs.existsSync(f));fs.utimesSync(path.dirname(f),1,1);fs.writeFileSync(dir+'/other','x');fs.utimesSync(dir+'/other',1,1);u.clean(dir);assert.deepEqual(fs.readdirSync(dir),['other']);fs.rmSync(dir+'/other');u.clean(dir+'/none');console.log('ok cancel, recheck and cleanup')}
 feed='x'.repeat(2e5);await assert.rejects(check('3.0.0'),/too large/);feed=JSON.stringify({data:[1],sig:'x'});await assert.rejects(check('3.0.0'),/signature/);
 feed='<html>';await assert.rejects(check('3.0.0'));code=404;await assert.rejects(check('3.0.0'),/404/);console.log('ok false updates are refused');
 assert.throws(()=>u.read(sign('3.10.0')),/signature/);console.log('UPDATE OK');srv.close();srv.closeAllConnections();
}catch(e){console.error(e);process.exit(1)}finally{fs.rmSync(path.dirname(dir),{recursive:true,force:true})}});
