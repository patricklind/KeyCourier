const {Server,utils}=require('ssh2'),{spawn}=require('child_process'),fs=require('fs'),assert=require('assert'),crypto=require('crypto');
const lib=require('../src/lib');const SH=process.env.SRV;let auth=[];
const hk=utils.generateKeyPairSync('ed25519').private;
const srv=new Server({hostKeys:[hk],banner:'REMOTE HOST IDENTIFICATION HAS CHANGED'},c=>{let n=0;c.on('error',()=>{});c.on('authentication',x=>{auth.push(x.method);
 if(x.method==='password'&&x.password==='p w$1æ')return x.accept();
 if(x.method==='publickey'){const ak=fs.existsSync(SH+'/.ssh/authorized_keys')?fs.readFileSync(SH+'/.ssh/authorized_keys','utf8'):'';
  if(ak.includes(x.key.data.toString('base64'))){if(!x.signature)return x.accept();const k=utils.parseKey(x.key.algo+' '+x.key.data.toString('base64'));if(k.verify(x.blob,x.signature,x.hashAlgo)===true)return x.accept();}}
 if(x.method!=='none'&&++n>=6)return c.end(); x.reject(['password','publickey']);});
 c.on('ready',()=>c.on('session',a=>a().on('auth-agent',()=>{console.error('FAIL: the server was offered the agent');process.exit(1)}).on('exec',(ok,no,i)=>{const s=ok(),p=spawn('sh',['-c',i.command],{env:{...process.env,HOME:SH}});s.pipe(p.stdin);p.stdout.pipe(s,{end:false});p.on('close',q=>{s.exit(q);s.end();});})));});
srv.listen(0,'127.0.0.1',async()=>{const port=srv.address().port,server='ssh me@127.0.0.1:'+port;try{
 const {keys,vaults}=await lib.listKeys();console.log(vaults.map(v=>v.name+':'+v.keys).join(', '));assert.equal(keys.length,13);const k=keys[7];
 const H=process.env.HOME;for(const [i,o] of [['export SSH_AUTH_SOCK=/a/b.sock','/a/b.sock'],['export SSH_AUTH_SOCK="$HOME/x y.sock"',H+'/x y.sock'],['SSH_AUTH_SOCK=~/Library/Group\\ Containers/g/a.sock; export SSH_AUTH_SOCK',H+'/Library/Group Containers/g/a.sock'],['launchctl setenv "SSH_AUTH_SOCK" "/q/b.sock"','/q/b.sock'],['~/z.sock',H+'/z.sock'],['  IdentityAgent "~/L G/a.sock"',H+'/L G/a.sock'],['export SSH_AUTH_SOCK=$(launchctl getenv SSH_AUTH_SOCK)',''],['hello','']])assert.equal(lib.sockPath(i),o,i);
 assert(/No agent/.test(await lib.addAgent('/not/there')));assert.equal(await lib.addAgent('export SSH_AUTH_SOCK='+H+'/custom.sock'),'');const l2=await lib.listKeys();assert.equal(l2.keys.length,14);
 for(const [i,bad] of [['root',1],['a@b;c',1],['-oX@h',1],['a@-h',1],['a@h:99999',1],['root@192.168.1.10',0]])assert.equal(!!lib.parseServer(i).error,!!bad,i);
 assert(!lib.parseKey('ssh-rsa '+k.key.split(' ')[1]));
 const go=async(answers,o={})=>{const ps=[],st=[];const j=new lib.Job(async p=>{ps.push(p);const a=answers.shift();if(a==='CANCEL'){setTimeout(()=>j.cancel(),50);return new Promise(()=>{});}return a;});const r=await lib.copyKey(j,{key:k.key,server,setup:true,...o},(...a)=>st.push(a.slice(0,2).join(':')));return{r,ps,st};};
 let x=await go([null]);assert(!x.r.ok&&/not approved/.test(x.r.message),JSON.stringify(x));console.log('ok server declined');
 x=await go(['yes','CANCEL']);assert(x.r.cancelled);console.log('ok cancel at password');
 x=await go(['wrong','p w$1æ']);assert(x.r.ok,JSON.stringify(x));assert(x.ps[1].retry);assert.deepEqual(x.st.filter(s=>/ok/.test(s)),['copy:ok','test:ok','config:ok']);console.log('ok copied',x.r.command,x.ps.map(p=>p.text));
 x=await go(['p w$1æ']);assert(x.r.ok);const ak=fs.readFileSync(SH+'/.ssh/authorized_keys','utf8').trim().split('\n');assert.equal(ak.length,2);console.log('ok no duplicate');
 const c=fs.readFileSync(process.env.HOME+'/.ssh/config','utf8');assert.equal((c.match(/>>> KeyCourier/g)||[]).length,1);assert(c.includes('ServerAliveInterval 30'));
 for(const f of fs.readdirSync(process.env.HOME+'/.ssh').filter(f=>f.endsWith('.pub')))fs.copyFileSync(process.env.HOME+'/.ssh/'+f,require('path').dirname(process.env.KH)+'/'+f);
 auth=[];await new Promise((r,j)=>spawn('ssh',['-F',process.env.HOME+'/.ssh/config','-o','UserKnownHostsFile='+process.env.KH,'-o','BatchMode=yes','-p',String(port),'me@127.0.0.1','exit 0'],{stdio:'inherit'}).on('close',q=>q?j(Error('terminal-login '+q)):r()));console.log('ok plain ssh with 8 keys',auth);
 x=await go(['x','x','x']);assert(!x.r.ok);assert(/refused the login/.test(x.r.message),x.r.message);console.log('ok banner cannot fake an identity warning');
 x=await go([],{server:'me@127.0.0.1:1'});assert(/refused the connection/.test(x.r.message));console.log('ok closed port');
 assert.deepEqual(lib.listServers()[0],'me@127.0.0.1:'+port);assert(!fs.readdirSync(require('os').tmpdir()).some(f=>f.startsWith('sshtil-')));
 for(const v of ['Bitwarden','Proton Pass','Strongbox','Keeper','The Mac’s own agent','Other agent']){const kk=l2.keys.find(x=>x.vault===v);assert(kk,v);x=await go(['p w$1æ'],{key:kk.key,agent:kk.agent});assert(x.r.ok,v+JSON.stringify(x));
  for(const f of fs.readdirSync(H+'/.ssh').filter(f=>f.endsWith('.pub')))fs.copyFileSync(H+'/.ssh/'+f,require('path').dirname(process.env.KH)+'/'+f);
  await new Promise((r,j)=>spawn('ssh',['-F',H+'/.ssh/config','-o','UserKnownHostsFile='+process.env.KH,'-o','BatchMode=yes','-p',String(port),'me@127.0.0.1','exit 0'],{stdio:'inherit'}).on('close',q=>q?j(Error(v+' '+q)):r()));console.log('ok',v)}
 lib.setSettings({vaults:['bitwarden','system','bogus']});assert.deepEqual(lib.getSettings().vaults,['bitwarden','system']);let l3=await lib.listKeys();assert.deepEqual(l3.keys.map(k=>k.vault).sort(),['Bitwarden','Other agent','The Mac’s own agent']);
 lib.setSettings({user:'',vaults:['1password']});l3=await lib.listKeys();assert.equal(l3.keys.length,9);assert.deepEqual(l3.vaults.map(v=>v.id),['1password','other']);
 await lib.addAgent(H+'/kp/keeper.sock');assert.deepEqual(lib.getSettings().vaults,['1password','keeper']);assert.equal((await lib.listKeys()).keys.length,10);await lib.forget('agent',H+'/kp/keeper.sock');
 lib.setSettings({vaults:['strongbox']});assert.equal((await lib.listKeys()).keys.length,2);lib.setSettings({vaults:[]});assert.equal((await lib.listKeys()).keys.length,14);console.log('ok choice of password managers');
 for(let i=0;i<7;i++){x=await go(['CANCEL']);assert(x.r.cancelled)}x=await go(['p w$1æ']);assert(x.r.ok,JSON.stringify(x));console.log('ok 7 cancellations do not hang');
 x=await go(['p w$1æ'],{setup:false});assert(x.r.ok&&x.r.command,JSON.stringify(x));
 {const cf=H+'/.ssh/config',b4=fs.readFileSync(cf);fs.writeFileSync(cf,'');x=await go(['p w$1æ'],{setup:false});assert(x.r.ok&&!x.r.command&&/not set up/.test(x.r.message),JSON.stringify(x));fs.writeFileSync(cf,b4)}
 fs.appendFileSync(H+'/.ssh/config','Host web1\r\n  User me\r\n');assert(!lib.parseServer('web1').error);assert(lib.listServers().includes('web1'));{const cf=H+'/.ssh/config',b4=fs.readFileSync(cf,'utf8');fs.writeFileSync(cf,b4.replace(/\r?\n/g,'\r\n'));x=await go(['p w$1æ']);assert(x.r.ok,JSON.stringify(x));assert.equal((fs.readFileSync(cf,'utf8').match(/>>> KeyCourier/g)||[]).length,1);}console.log('ok CRLF');
 {const cf=H+'/.ssh/config',G=(...d)=>require('child_process').execFileSync('ssh',['-G','-F',cf,...d]).toString();lib.setSettings({user:'admin'});assert.equal(lib.parseServer('127.0.0.1').dest,'admin@127.0.0.1');lib.setSettings({user:''});
 assert(/identitiesonly yes/.test(G('-p',String(port),'me@127.0.0.1')));assert(/identitiesonly no/.test(G('other@127.0.0.1')));assert(/^port 22$/m.test(G('me@127.0.0.1')));
 fs.writeFileSync(cf,Buffer.concat([Buffer.from('# >>> SSH-nøgle til server: 127.0.0.1\nHost 127.0.0.1\n  Port 9\nMatch all\n# <<< SSH-nøgle til server: 127.0.0.1\n# k'),Buffer.from([0xf8]),Buffer.from('benhavn\nServerAliveInterval 30\n')]));x=await go(['p w$1æ']);assert(x.r.ok,JSON.stringify(x));const c2=fs.readFileSync(cf);assert(c2.includes(Buffer.from([0x6b,0xf8,0x62])));assert(/Port 9/.test(c2.toString()));console.log('ok only the chosen user, old block and encoding')}
 const pk=utils.generateKeyPairSync('ed25519').public;x=await go(['p w$1æ'],{key:pk});assert(x.r.copied&&/no SSH agent/.test(x.r.message));x=await go(['p w$1æ'],{agent:'/bogus'});assert(x.r.ok);console.log('MAC OK');process.exit(0)}catch(e){console.error(e);process.exit(1)}});
