import struct,os,subprocess,re
def bom(b):
    assert b[:8]==b'BOMStore'
    ver,nb,io,il,vo,vl=struct.unpack('>6I',b[8:32]);n,=struct.unpack('>I',b[io:io+4])
    P=[struct.unpack('>2I',b[io+4+8*i:io+12+8*i]) for i in range(n)]
    blk=lambda i:b[P[i][0]:P[i][0]+P[i][1]]
    c,=struct.unpack('>I',b[vo:vo+4]);p=vo+4;V={}
    for _ in range(c):
        i,l=struct.unpack('>IB',b[p:p+5]);V[b[p+5:p+5+l].decode()]=i;p+=5+l
    t=blk(V['Paths']);assert t[:4]==b'tree';_,ch,bs,cnt=struct.unpack('>4I',t[4:20])
    q=blk(ch)
    while struct.unpack('>H',q[:2])[0]==0: q=blk(struct.unpack('>I',q[12:16])[0])
    ents={}
    while True:
        leaf,k,fw,bw=struct.unpack('>HHII',q[:12])
        for j in range(k):
            i0,i1=struct.unpack('>2I',q[12+8*j:20+8*j]);f=blk(i1);par=struct.unpack('>I',f[:4])[0];name=f[4:].split(b'\0')[0].decode()
            id_,i2=struct.unpack('>2I',blk(i0)[:8]);d=blk(i2)
            ty,_,arch,mode,u,g,mt,sz,_,ck,ll=struct.unpack('>BBHHIIIIBII',d[:31])
            ents[id_]=(par,name,ty,mode,u,g,sz,ck,d[31:31+ll].split(b'\0')[0].decode())
        if not fw: break
        q=blk(fw)
    def full(i):
        p,n=ents[i][:2];return n if not p else full(p)+'/'+n
    assert cnt==len(ents),(cnt,len(ents));return V,{full(i):e for i,e in ents.items()}
for a in('arm64','x64'):
    r=f'app/SSH til server-darwin-{a}/root';V,E=bom(open(f'pkg/{a}.pkg/Bom','rb').read())
    real={'.'}
    for d,ds,fs in os.walk(r):
        for x in ds+fs: real.add('./'+os.path.relpath(os.path.join(d,x),r))
    assert set(E)==real,(len(E),len(real),list(set(E)^real)[:5]);t={1:0,2:0,3:0}
    for p,e in E.items():
        s=os.lstat(os.path.join(r,p));t[e[2]]+=1;assert (e[4],e[5])==(0,80)
        L=os.path.islink(os.path.join(r,p));assert e[2]==(3 if L else 2 if os.path.isdir(os.path.join(r,p)) else 1),p
        if L: assert e[8]==os.readlink(os.path.join(r,p)),(p,e,os.readlink(os.path.join(r,p)))
        else: assert e[3]==s.st_mode&0xffff,(p,oct(e[3]))
        if e[2]==1:
            assert e[6]==s.st_size;assert e[7]==int(subprocess.check_output(['cksum',os.path.join(r,p)]).split()[0]),p
    n=re.search(r'numberOfFiles="(\d+)"',open(f'pkg/{a}.pkg/PackageInfo').read())[1];print(a,list(V),'poster',len(E),'PackageInfo',n,'filer/mapper/links',t);assert int(n)==len(E)
print('BOM OK')
