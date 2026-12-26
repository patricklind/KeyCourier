import struct,zlib,hashlib,subprocess,os,xml.etree.ElementTree as E,filecmp
f=open('SSH til server.pkg','rb');m,hs,v,cl,ul,ck=struct.unpack('>IHHQQI',f.read(28));z=f.read(cl);t=zlib.decompress(z);assert len(t)==ul;base=28+cl
assert f.read(20)==hashlib.sha1(z).digest();got={}
def w(n,p):
    q=p+'/'+n.findtext('name')
    d=n.find('data')
    if d is not None:
        f.seek(base+int(d.findtext('offset')));b=f.read(int(d.findtext('length')));assert hashlib.sha1(b).hexdigest()==d.findtext('archived-checksum');got[q]=b
    for c in n.findall('file'): w(c,q)
for n in E.fromstring(t).find('toc').findall('file'): w(n,'')
E.fromstring(got['/Distribution']);print({k:len(v) for k,v in got.items()})
for a in('arm64','x64'):
    pi=E.fromstring(got[f'/{a}.pkg/PackageInfo']);x=f'x_{a}';subprocess.run(['rm','-rf',x]);os.mkdir(x)
    subprocess.run(f'cd {x} && gzip -dc | cpio -idm --quiet --no-preserve-owner',shell=True,input=got[f'/{a}.pkg/Payload'],check=True)
    subprocess.run(['diff','-r','--no-dereference',x,f'app/SSH til server-darwin-{a}/root'],check=True)
    assert int(subprocess.check_output(f'find {x} | wc -l',shell=True))==int(pi.find('payload').get('numberOfFiles')); print(a,'indhold ens med appen')
print('PAKKE OK')
