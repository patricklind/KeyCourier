import os,sys,subprocess,hashlib,zlib,struct,gzip,shutil,plistlib,datetime
from xml.sax.saxutils import escape
V=os.environ['VERSION'];BYG=os.path.dirname(os.path.abspath(__file__));ID='local.patrick.ssh-til-server'
def comp(a):
    root=f'app/SSH til server-darwin-{a}/root'; app='SSH til server.app'
    if not os.path.isdir(root): os.mkdir(root); os.rename(f'app/SSH til server-darwin-{a}/{app}',f'{root}/{app}')
    for d,ds,fs in os.walk(root):
        os.chmod(d,0o755)
        for f in fs:
            p=os.path.join(d,f)
            if not os.path.islink(p): os.chmod(p,0o755 if os.stat(p).st_mode&0o100 else 0o644)
    n=kb=0
    for d,ds,fs in os.walk(root):
        n+=1
        for f in fs: n+=1; kb+=(os.lstat(os.path.join(d,f)).st_size+1023)//1024
    n+=sum(os.path.islink(os.path.join(d,x)) for d,ds,_ in os.walk(root) for x in ds)
    out=f'pkg/{a}.pkg'; os.makedirs(out)
    subprocess.run(f'cd "{root}" && find . | LC_ALL=C sort | cpio -o --format odc --owner 0:80 --quiet | gzip -9n > "{os.path.abspath(out)}/Payload"',shell=True,check=True)
    subprocess.run([os.environ.get('MKBOM','mkbom'),'-u','0','-g','80',root,out+'/Bom'],check=True)
    open(out+'/PackageInfo','w').write(f'<?xml version="1.0" encoding="utf-8"?>\n<pkg-info format-version="2" identifier="{ID}.{a}" version="{V}" install-location="/Applications" auth="root" overwrite-permissions="true"><payload numberOfFiles="{n}" installKBytes="{kb}"/><bundle path="./{app}" id="{ID}" CFBundleShortVersionString="{V}" CFBundleVersion="{V}"/><bundle-version><bundle id="{ID}"/></bundle-version></pkg-info>')
    return kb
shutil.rmtree('pkg',ignore_errors=True);os.makedirs('pkg')
kb={a:comp(a) for a in('arm64','x64')}
def ch(a,cond): return f'''<choice id="{a}" title="SSH til server" visible="false" start_selected="{cond}" selected="{cond}"><pkg-ref id="{ID}.{a}"/></choice>
<pkg-ref id="{ID}.{a}" version="{V}" installKBytes="{kb[a]}" auth="root">#{a}.pkg</pkg-ref>'''
open('pkg/Distribution','w').write(f'''<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="1"><title>SSH til server</title>
<options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/><domains enable_localSystem="true"/>
<allowed-os-versions><os-version min="13.0"/></allowed-os-versions>
<welcome file="welcome.html" mime-type="text/html"/><conclusion file="conclusion.html" mime-type="text/html"/>
<script>function arm() {{ return system.sysctl('hw.optional.arm64') == 1; }}</script>
<choices-outline><line choice="arm64"/><line choice="x64"/></choices-outline>
{ch('arm64','arm()')}
{ch('x64','!arm()')}
</installer-gui-script>''')
# xar-arkiv
heap=[];off=20;fid=0
def node(p,name):
    global off,fid; fid+=1; i=fid; s=f'<file id="{i}"><name>{escape(name)}</name>'
    if os.path.isdir(p): return s+'<type>directory</type><mode>0755</mode>'+''.join(node(os.path.join(p,x),x) for x in sorted(os.listdir(p)))+'</file>'
    b=open(p,'rb').read(); h=hashlib.sha1(b).hexdigest(); o=off; off+=len(b); heap.append(b)
    return s+f'<type>file</type><mode>0644</mode><data><length>{len(b)}</length><offset>{o}</offset><size>{len(b)}</size><encoding style="application/octet-stream"/><archived-checksum style="sha1">{h}</archived-checksum><extracted-checksum style="sha1">{h}</extracted-checksum></data></file>'
shutil.copytree(BYG+'/pkg','pkg/Resources')
body=''.join(node('pkg/'+x,x) for x in('Distribution','Resources','arm64.pkg','x64.pkg'))
toc=f'<?xml version="1.0" encoding="UTF-8"?>\n<xar><toc><creation-time>{datetime.datetime.utcnow():%Y-%m-%dT%H:%M:%S}</creation-time><checksum style="sha1"><offset>0</offset><size>20</size></checksum>{body}</toc></xar>'.encode()
z=zlib.compress(toc,9)
with open('SSH til server.pkg','wb') as f:
    f.write(struct.pack('>IHHQQI',0x78617221,28,1,len(z),len(toc),1)+z+hashlib.sha1(z).digest())
    for b in heap: f.write(b)
