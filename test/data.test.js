// Saved servers, agents and settings must survive read errors and a full disk
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'d')));process.env.HOME=home;process.env.APPDATA=home+'/ad';
const lib=require('../src/lib'),D=path.join(process.platform==='win32'?home+'/ad':home+'/Library/Application Support','KeyCourier'),H=D+'/servers.txt',S=D+'/settings.json';
const failing=(name,code,f)=>{const o=fs[name];fs[name]=(p,...a)=>{if(String(p).startsWith(D)){if(name==='writeFileSync')o(p,'');throw Object.assign(Error(code),{code})}return o(p,...a)};try{assert.throws(f,{code})}finally{fs[name]=o}};
try{
 fs.mkdirSync(D,{recursive:true});fs.writeFileSync(H,'a@1\nb@2\nc@3\n');lib.setSettings({user:'pat'});const s=fs.readFileSync(S,'utf8');
 for(const [n,c] of [['readFileSync','EMFILE'],['writeFileSync','ENOSPC']]){failing(n,c,()=>lib.forget('server','a@1'));failing(n,c,()=>lib.setSettings({theme:'dark'}));assert.equal(fs.readFileSync(H,'utf8'),'a@1\nb@2\nc@3\n');assert.equal(fs.readFileSync(S,'utf8'),s)}
 assert.deepEqual(lib.forget('server','b@2').servers,['a@1','c@3']);assert.deepEqual(lib.forget('server',null).servers,[]);lib.setSettings({theme:'dark'});assert.equal(lib.getSettings().user,'pat');
 fs.writeFileSync(S,'broken');assert.equal(lib.setSettings({theme:'dark'}).theme,'dark');assert.deepEqual(fs.readdirSync(D).filter(x=>x.endsWith('.new')),[]);if(process.platform!=='win32'){const real=home+'/list';fs.writeFileSync(real,'a@1\nb@2\n');fs.chmodSync(real,0o640);fs.rmSync(H);fs.symlinkSync(real,H);lib.forget('server','a@1');assert(fs.lstatSync(H).isSymbolicLink());assert.equal(fs.readFileSync(real,'utf8'),'b@2\n');assert.equal(fs.statSync(real).mode&0o777,0o640)}console.log('DATA OK');
}finally{fs.rmSync(home,{recursive:true,force:true})}
