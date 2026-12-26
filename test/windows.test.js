// Kører ens i Linux (simuleret) og i Windows (exe'en som Node)
if (process.platform !== 'win32') Object.defineProperty(process, 'platform', { value: 'win32' });
const path=require('path'),fs=require('fs'),net=require('net'),os=require('os'),assert=require('assert');
const APP=process.env.APPSRC;const R=m=>require(path.join(APP,m));
(async()=>{try{
const {Server,utils,AgentProtocol}=require(fs.existsSync(path.join(APP,'node_modules/ssh2'))?path.join(APP,'node_modules/ssh2'):'ssh2'),lib=R('lib.js'),win=R('win.js');
const ks=['Første nøgle','Server nøgle','Tredje'].map(n=>({n,k:utils.parseKey(utils.generateKeyPairSync('ed25519').private)}));
let l=await lib.listKeys();assert.equal(l.keys.length,0);assert.equal(l.vaults[0].agent,false);console.log('ok ingen agent');
const ag=net.createServer(s=>{const p=new AgentProtocol(false);s.on('error',()=>{});p.on('error',()=>{});p.on('identities',q=>p.getIdentitiesReply(q,ks.map(x=>({pubKey:{pubKey:x.k,comment:x.n}}))));p.on('sign',(q,pub,data,o)=>{const x=ks.find(y=>y.k.getPublicSSH().equals(pub.getPublicSSH()));p.signReply(q,x.k.sign(data,o.hash))});s.pipe(p).pipe(s)});
await new Promise((r,j)=>ag.once('error',j).listen(win.PIPE,r));
l=await lib.listKeys();assert.deepEqual(l.keys.map(k=>k.name),ks.map(x=>x.n));console.log('ok nøgler via pipe',l.keys.map(k=>k.name).join(', '));
assert.equal(lib.sockPath('$env:SSH_AUTH_SOCK="\\\\.\\pipe\\keeper-agent"'),'\\\\.\\pipe\\keeper-agent');assert(/ingen agent/.test(await lib.addAgent('\\\\.\\pipe\\findesikke')));assert(/ligner ikke/.test(await lib.addAgent('hej')));
for(const v of [[],['1password'],['system'],['bitwarden','system'],['strongbox']]){lib.setSettings({vaults:v});}assert.deepEqual(lib.getSettings().vaults,[]);assert.equal(lib.vaultChoices().length,5);assert.equal((await lib.listKeys()).keys.length,3);
let auth=[],stored='',kbd=false,hk=utils.generateKeyPairSync('ed25519').private;
const mk=port=>new Promise(r=>{const srv=new Server({hostKeys:[hk]},c=>{c.on('error',()=>{});c.on('authentication',x=>{auth.push(x.method);
 if(x.method==='password'&&!kbd&&x.password==='p w$1æ')return x.accept();
 if(x.method==='keyboard-interactive'&&kbd)return x.prompt([{prompt:'Password: ',echo:false}],a=>a[0]==='p w$1æ'?x.accept():x.reject(['keyboard-interactive']));
 if(x.method==='publickey'&&stored.includes(x.key.data.toString('base64'))){if(!x.signature)return x.accept();if(utils.parseKey(x.key.algo+' '+x.key.data.toString('base64')).verify(x.blob,x.signature,x.hashAlgo)===true)return x.accept();}
 x.reject(kbd?['keyboard-interactive']:['password','publickey'])});
 c.on('ready',()=>c.on('session',a=>a().on('exec',(ok,n,i)=>{const s=ok();if(i.command==='exit 0'){s.exit(0);return s.end()}let b='';s.on('data',d=>b+=d);s.on('end',()=>{assert(/authorized_keys/.test(i.command));const had=stored.includes(b.split(' ')[1]);if(!had)stored+=b;s.write(had?'FANDTES\n':'TILFOEJET\n');s.exit(0);s.end()})})))});srv.listen(port,'127.0.0.1',()=>r(srv))});
let srv=await mk(0);const port=srv.address().port,server='me@127.0.0.1:'+port,k=l.keys[1];
const go=async(ans,o={})=>{const ps=[],st=[];const j=new lib.Job(async p=>{ps.push(p);const a=ans.shift();if(a==='CANCEL'){setTimeout(()=>j.cancel(),50);return new Promise(()=>{})}return a===undefined?null:a});const r=await lib.copyKey(j,{key:k.key,server,setup:true,agent:k.agent,...o},(...a)=>st.push(a.join('|')));return{r,ps,st}};
let x=await go([null]);assert(/ikke godkendt/.test(x.r.message),JSON.stringify(x));console.log('ok afvist server');
x=await go(['yes','CANCEL']);assert(x.r.cancelled);console.log('ok annuller');
x=await go(['forkert','p w$1æ']);assert(x.r.ok,JSON.stringify(x));assert(x.ps[1].retry&&x.ps.every(p=>p.kind==='password'));console.log('ok kopieret',x.st.join(' / '));
x=await go(['p w$1æ']);assert(x.r.ok&&/lå der allerede/.test(x.st.join()));console.log('ok ingen dublet');
stored='';x=await go(['x','x','x']);assert(/afviste login/.test(x.r.message),JSON.stringify(x));kbd=true;auth=[];x=await go(['x','p w$1æ'],{setup:false});assert(x.r.copied||x.r.ok,JSON.stringify(x));console.log('ok keyboard-interactive',auth.join());kbd=false;
srv.close();hk=utils.generateKeyPairSync('ed25519').private;srv=await mk(port);x=await go(['p w$1æ']);assert(/ny identitet/.test(x.r.message),JSON.stringify(x));console.log('ok ændret servernøgle afvises');
x=await go([],{server:'me@127.0.0.1:1'});assert(/tager ikke imod/.test(x.r.message),JSON.stringify(x));x=await go([],{server:'me@findes.ikke.invalid'});console.log('ok fejl:',x.r.message);
const cfg=fs.readFileSync(path.join(os.homedir(),'.ssh','config'),'utf8');assert.equal((cfg.match(/>>> SSH/g)||[]).length,1);console.log(cfg);assert(lib.listServers().includes(server));console.log('WIN OK');process.exit(0)}catch(e){console.error(e);process.exit(1)}})();
