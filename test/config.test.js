// ~/.ssh/config: other users, aliases and ports must never lose their setup
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert'),{execFileSync}=require('child_process');
const home=fs.mkdtempSync('/tmp/c');process.env.HOME=home;process.env.APPDATA=home+'/ad';const GL=home+'/Library/Application Support/SSH-noegle';fs.mkdirSync(GL,{recursive:true});fs.writeFileSync(GL+'/servere.txt','root@old.dk\n');fs.writeFileSync(GL+'/indstillinger.json','{"user":"pat"}');
const lib=require('../src/lib'),C=home+'/.ssh/config';
const reset=t=>{fs.rmSync(home+'/.ssh',{recursive:true,force:true});fs.mkdirSync(home+'/.ssh',{mode:0o700});fs.writeFileSync(C,t)};
const G=(...a)=>execFileSync('ssh',['-G','-F',C,...a],{stdio:['ignore','pipe','ignore']}).toString(),agent=(...a)=>(/^identityagent (.*)$/m.exec(G(...a))||[])[1];
const save=(srv,key,sock)=>lib.saveConfig(lib.parseServer(srv),'ssh-ed25519 '+key,{sock}),count=()=>(fs.readFileSync(C,'utf8').match(/>>> (KeyCourier|SSH-nøgle til server)/g)||[]).length;
try{
 assert.deepEqual(lib.saved().servers,['root@old.dk']);assert.equal(lib.getSettings().user,'pat');lib.forget('server',null);lib.setSettings({user:''});assert(fs.existsSync(GL+'/servere.txt'));
 for(const k of Object.keys(require.cache))if(/src.lib/.test(k))delete require.cache[k];assert.deepEqual(require('../src/lib').saved().servers,[]);console.log('ok data from the old name');
 reset('');save('me@h.dk:2201','AAAA','/a');save('me@h.dk:2202','BBBB','/b');save('me@h.dk','CCCC','/c');
 assert.equal(agent('-p','2201','me@h.dk'),'/a');assert.equal(agent('-p','2202','me@h.dk'),'/b');assert.equal(agent('me@h.dk'),'/c');
 save('me@h.dk:2201','DDDD','/d');assert.equal(agent('-p','2201','me@h.dk'),'/d');assert.equal(agent('-p','2202','me@h.dk'),'/b');assert.equal(agent('me@h.dk'),'/c');assert.equal(count(),3);
 const same=fs.readFileSync(C,'utf8');save('me@h.dk:2201','DDDD','/d');assert.equal(fs.readFileSync(C,'utf8'),same);console.log('ok several ports');
 reset('Host web1\n  HostName 10.0.0.1\n  User me\n');save('web1','AAAA','/a');save('other@web1','BBBB','/b');assert.equal(agent('web1'),'/a');assert.equal(agent('other@web1'),'/b');
 for(const first of ['me@web1:2201','other@web1']){reset('Host web1\n  HostName 10.0.0.1\n');save(first,'BBBB','/b');save('web1','AAAA','/a');assert.equal(agent(...(first.includes(':')?['-p','2201']:[]),first.split(':')[0]),'/b',first);assert.equal(agent('web1'),'/a')}
 reset('Host web1\n  HostName 10.0.0.1\n  Port 2222\n');save('me@web1:2222','BBBB','/b');assert.equal(agent('me@web1'),'/b');assert.equal(agent('-p','2222','me@web1'),'/b');
 reset('Host web1\n  HostName 10.0.0.1\n');fs.writeFileSync(C,'# >>> SSH-nøgle til server: web1\nHost web1\n  Port 2222\nMatch all\n# <<< SSH-nøgle til server: web1\n'+fs.readFileSync(C,'utf8'));save('web1','AAAA','/a');assert(/^port 2222$/m.test(G('web1')));assert.equal(count(),1);save('web1','CCCC','/c');assert(/^port 2222$/m.test(G('web1')));console.log('ok aliases are kept');
 for(const [q,k] of [["The authenticity of host 'h (1.2.3.4)' can't be established.",'hostkey'],["me@h's password: ",'password'],["Enter passphrase for key '/x': ",'passphrase'],["(me@h) Enter passphrase for key '1Password'",'server'],['(me@h) yes/no?','server']])assert.equal(lib.promptKind(q),k,q);
 reset('# >>> SSH-nøgle til server: h.dk\nHost h.dk\n  Port 2222\n  IdentityFile ~/.ssh/old.pub\n  IdentitiesOnly yes\n  IdentityAgent "/a"\nMatch all\n# <<< SSH-nøgle til server: h.dk\n');
 save('bob@h.dk','BBBB','/b');assert.equal(agent('alice@h.dk'),'/a');assert(/^port 2222$/m.test(G('alice@h.dk')));assert.equal(agent('bob@h.dk'),'/b');console.log('ok old block is kept');
 reset('# >>> SSH-nøgle til server: me@h.dk\nHost h.dk\n');assert.throws(()=>save('me@h.dk','AAAA','/a'),/end line/);
 // a new key must win over an older block for the same port, also when the port comes from the user's own settings
 reset('');save('me@h.dk:22','AAAA','/old');save('me@h.dk','BBBB','/new');assert.equal(agent('me@h.dk'),'/new');
 reset('Host web1\n  HostName 10.0.0.1\n  Port 2222\n');save('me@web1:2222','AAAA','/old');save('me@web1','BBBB','/new');assert.equal(agent('me@web1'),'/new');
 // moving a block must not hand the user's global lines to the Host above it
 for(const eol of ['\n','\r\n'])for(const again of ['me@h.dk','h.dk']){reset(['ServerAliveInterval 30','User globaluser',''].join(eol));save('me@h.dk','AAAA','/a');fs.writeFileSync(C,'Host foo'+eol+'  User root'+eol+fs.readFileSync(C,'latin1'),'latin1');
  if(again==='h.dk')fs.appendFileSync(C,'Host h.dk'+eol+'  Port 22'+eol);save(again,'BBBB','/b');assert(/^serveraliveinterval 30$/m.test(G('x.dk')));assert(/^user globaluser$/m.test(G('x.dk')));assert(/^user root$/m.test(G('foo')));const t=fs.readFileSync(C,'latin1');save(again,'BBBB','/b');assert.equal(fs.readFileSync(C,'latin1'),t)}
 console.log('ok newest key wins and global settings stay');
 reset('Host=web9\nHost web1 # prod\n');assert(!lib.parseServer('web9').error);assert(!lib.listServers().includes('prod'));
 assert(lib.explain('Host key for [10.0.0.1]:2222 has changed and you have requested strict checking.\nIDENTIFICATION HAS CHANGED',{host:'web1',port:''}).includes("ssh-keygen -R '[10.0.0.1]:2222'"));
 assert(/network/.test(lib.explain('connect: Network is unreachable',{host:'h'})));assert(/closed the connection/.test(lib.explain('',{host:'h'})));
 assert(/revoked/.test(lib.explain('REVOKED HOST KEY',{host:'h'}))&&!/ssh-keygen/.test(lib.explain('REVOKED HOST KEY',{host:'h'})));console.log('CONFIG OK');
}finally{fs.rmSync(home,{recursive:true,force:true})}
