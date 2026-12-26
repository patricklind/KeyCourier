// ~/.ssh/config: andre brugere, aliaser og porte må aldrig miste deres opsætning
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert'),{execFileSync}=require('child_process');
const home=fs.mkdtempSync('/tmp/c');process.env.HOME=home;const lib=require('../src/lib'),C=home+'/.ssh/config';
const reset=t=>{fs.rmSync(home+'/.ssh',{recursive:true,force:true});fs.mkdirSync(home+'/.ssh',{mode:0o700});fs.writeFileSync(C,t)};
const G=(...a)=>execFileSync('ssh',['-G','-F',C,...a],{stdio:['ignore','pipe','ignore']}).toString(),agent=(...a)=>(/^identityagent (.*)$/m.exec(G(...a))||[])[1];
const save=(srv,key,sock)=>lib.saveConfig(lib.parseServer(srv),'ssh-ed25519 '+key,{sock}),count=()=>(fs.readFileSync(C,'utf8').match(/>>> SSH/g)||[]).length;
try{
 reset('');save('me@h.dk:2201','AAAA','/a');save('me@h.dk:2202','BBBB','/b');save('me@h.dk','CCCC','/c');
 assert.equal(agent('-p','2201','me@h.dk'),'/a');assert.equal(agent('-p','2202','me@h.dk'),'/b');assert.equal(agent('me@h.dk'),'/c');
 save('me@h.dk:2201','DDDD','/d');assert.equal(agent('-p','2201','me@h.dk'),'/d');assert.equal(agent('-p','2202','me@h.dk'),'/b');assert.equal(agent('me@h.dk'),'/c');assert.equal(count(),3);
 const same=fs.readFileSync(C,'utf8');save('me@h.dk:2201','DDDD','/d');assert.equal(fs.readFileSync(C,'utf8'),same);console.log('ok flere porte');
 reset('Host web1\n  HostName 10.0.0.1\n  User me\n');save('web1','AAAA','/a');save('anden@web1','BBBB','/b');assert.equal(agent('web1'),'/a');assert.equal(agent('anden@web1'),'/b');console.log('ok alias bevares');
 reset('# >>> SSH-nøgle til server: h.dk\nHost h.dk\n  Port 2222\n  IdentityFile ~/.ssh/old.pub\n  IdentitiesOnly yes\n  IdentityAgent "/a"\nMatch all\n# <<< SSH-nøgle til server: h.dk\n');
 save('bob@h.dk','BBBB','/b');assert.equal(agent('alice@h.dk'),'/a');assert(/^port 2222$/m.test(G('alice@h.dk')));assert.equal(agent('bob@h.dk'),'/b');console.log('ok gammel blok bevares');
 reset('# >>> SSH-nøgle til server: me@h.dk\nHost h.dk\n');assert.throws(()=>save('me@h.dk','AAAA','/a'),/slutlinje/);
 assert(/tilbagekaldt/.test(lib.explain('REVOKED HOST KEY',{host:'h'}))&&!/ssh-keygen/.test(lib.explain('REVOKED HOST KEY',{host:'h'})));console.log('CONFIG OK');
}finally{fs.rmSync(home,{recursive:true,force:true})}
