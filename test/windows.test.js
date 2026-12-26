// Runs the same on Linux (simulated) and on Windows (the exe as Node)
if (process.platform !== 'win32') Object.defineProperty(process, 'platform', { value: 'win32' });
const path=require('path'),fs=require('fs'),net=require('net'),os=require('os'),assert=require('assert');
const APP=process.env.APPSRC;const R=m=>require(path.join(APP,m));
(async()=>{try{
const {Server,utils,AgentProtocol}=require(fs.existsSync(path.join(APP,'node_modules/ssh2'))?path.join(APP,'node_modules/ssh2'):'ssh2'),lib=R('lib.js'),win=R('win.js');
const ks=['First kéy','Server key','Third'].map(n=>({n,k:utils.parseKey(utils.generateKeyPairSync('ed25519').private)}));
let l=await lib.listKeys();assert.equal(l.keys.length,0);assert.equal(l.vaults[0].agent,false);console.log('ok no agent');
const ag=net.createServer(s=>{const p=new AgentProtocol(false);s.on('error',()=>{});p.on('error',()=>{});p.on('identities',q=>p.getIdentitiesReply(q,ks.map(x=>({pubKey:{pubKey:x.k,comment:x.n}}))));p.on('sign',(q,pub,data,o)=>{const x=ks.find(y=>y.k.getPublicSSH().equals(pub.getPublicSSH()));p.signReply(q,x.k.sign(data,o.hash))});s.pipe(p).pipe(s)});
await new Promise((r,j)=>ag.once('error',j).listen(win.PIPE,r));
l=await lib.listKeys();assert.deepEqual(l.keys.map(k=>k.name),ks.map(x=>x.n));console.log('ok keys over the pipe',l.keys.map(k=>k.name).join(', '));
assert.equal(lib.sockPath('$env:SSH_AUTH_SOCK="\\\\.\\pipe\\keeper-agent"'),'\\\\.\\pipe\\keeper-agent');assert(/No agent/.test(await lib.addAgent('\\\\.\\pipe\\notthere')));assert(/does not look/.test(await lib.addAgent('hello')));
for(const v of [[],['1password'],['system'],['bitwarden','system'],['strongbox']]){lib.setSettings({vaults:v});}assert.deepEqual(lib.getSettings().vaults,[]);assert.equal(lib.vaultChoices().length,5);assert.equal((await lib.listKeys()).keys.length,3);
let auth=[],stored='',kbd=false,hk=utils.generateKeyPairSync('ed25519').private;
const mk=port=>new Promise(r=>{const srv=new Server({hostKeys:[hk]},c=>{c.on('error',()=>{});c.on('authentication',x=>{auth.push(x.method);
 if(x.method==='password'&&!kbd&&x.password==='p w$1æ')return x.accept();
 if(x.method==='keyboard-interactive'&&kbd)return x.prompt([{prompt:'Password: ',echo:false}],a=>a[0]==='p w$1æ'?x.accept():x.reject(['keyboard-interactive']));
 if(x.method==='publickey'&&stored.includes(x.key.data.toString('base64'))){if(!x.signature)return x.accept();if(utils.parseKey(x.key.algo+' '+x.key.data.toString('base64')).verify(x.blob,x.signature,x.hashAlgo)===true)return x.accept();}
 x.reject(kbd?['keyboard-interactive']:['password','publickey'])});
 c.on('ready',()=>c.on('session',a=>a().on('exec',(ok,n,i)=>{const s=ok();if(i.command==='exit 0'){s.exit(0);return s.end()}let b='';s.on('data',d=>b+=d);s.on('end',()=>{assert(/authorized_keys/.test(i.command));const had=stored.includes(b.split(' ')[1]);if(!had)stored+=b;s.write(had?'KEY_EXISTS\n':'KEY_ADDED\n');s.exit(0);s.end()})})))});srv.listen(port,'127.0.0.1',()=>r(srv))});
let srv=await mk(0);const port=srv.address().port,server='me@127.0.0.1:'+port,k=l.keys[1];
const go=async(ans,o={})=>{const ps=[],st=[];const j=new lib.Job(async p=>{ps.push(p);const a=ans.shift();if(a==='CANCEL'){setTimeout(()=>j.cancel(),50);return new Promise(()=>{})}return a===undefined?null:a});const r=await lib.copyKey(j,{key:k.key,server,setup:true,agent:k.agent,...o},(...a)=>st.push(a.join('|')));return{r,ps,st}};
let x=await go([null]);assert(/not approved/.test(x.r.message),JSON.stringify(x));console.log('ok server declined');
x=await go(['yes','CANCEL']);assert(x.r.cancelled);console.log('ok cancel');
x=await go(['wrong','p w$1æ']);assert(x.r.ok,JSON.stringify(x));assert(x.ps[1].retry&&x.ps.every(p=>p.kind==='password'));console.log('ok copied',x.st.join(' / '));
x=await go(['p w$1æ']);assert(x.r.ok&&/already there/.test(x.st.join()));console.log('ok no duplicate');
stored='';x=await go(['x','x','x']);assert(/refused the login/.test(x.r.message),JSON.stringify(x));kbd=true;auth=[];x=await go(['x','p w$1æ'],{setup:false});assert(x.r.copied||x.r.ok,JSON.stringify(x));assert.equal(x.ps[0].kind,'server');assert(/^\(me@127\.0\.0\.1\) Password/.test(x.ps[0].text));console.log('ok keyboard-interactive',auth.join());kbd=false;
srv.close();hk=utils.generateKeyPairSync('ed25519').private;srv=await mk(port);x=await go(['p w$1æ']);assert(/new identity/.test(x.r.message),JSON.stringify(x));console.log('ok changed server key is refused');
{ // a server with two keys, where known_hosts only has the second one
 const KH=path.join(os.homedir(),'.ssh','known_hosts'),b4=fs.readFileSync(KH,'utf8'),ec=utils.generateKeyPairSync('ecdsa',{bits:256}).private,s2=new Server({hostKeys:[hk,ec]},c=>{c.on('error',()=>{});c.on('authentication',x=>x.reject(['password']))});await new Promise(r=>s2.listen(0,'127.0.0.1',r));const p2=s2.address().port,pub=b=>{const k=utils.parseKey(b).getPublicSSH();return k.toString('latin1',4,4+k.readUInt32BE(0))+' '+k.toString('base64')},H2='[127.0.0.1]:'+p2+' ',one=async(t,a)=>{fs.writeFileSync(KH,b4+t+'\n');return go(a,{server:'me@127.0.0.1:'+p2})};
 x=await one(H2+pub(ec),[null]);assert.equal(x.ps[0]&&x.ps[0].kind,'password',JSON.stringify(x));
 x=await one('@revoked * '+pub(hk),['yes']);assert(!x.ps.length&&/revoked/.test(x.r.message)&&!/ssh-keygen/.test(x.r.message),JSON.stringify(x));
 x=await one('@cert-authority '+H2+pub(ec),['yes']);assert(!x.ps.length&&/certificate/.test(x.r.message),JSON.stringify(x));
 fs.writeFileSync(KH,b4);s2.close();console.log('ok known key type is preferred, revoked keys and certificates')}
x=await go([],{server:'me@127.0.0.1:1'});assert(/refused the connection/.test(x.r.message),JSON.stringify(x));x=await go([],{server:'me@not.there.invalid'});console.log('ok error:',x.r.message);
const cfg=fs.readFileSync(path.join(os.homedir(),'.ssh','config'),'utf8');assert.equal((cfg.match(/>>> KeyCourier/g)||[]).length,1);console.log(cfg);assert(lib.listServers().includes(server));console.log('WIN OK');process.exit(0)}catch(e){console.error(e);process.exit(1)}})();
