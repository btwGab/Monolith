"""Original pixel font for the 16-bit theme: bitmap glyphs -> TrueType (stdlib only)."""
import struct, base64
E="0/0/"
G={
'A':'01110/10001/10001/11111/10001/10001/10001','B':'11110/10001/10001/11110/10001/10001/11110',
'C':'01110/10001/10000/10000/10000/10001/01110','D':'11110/10001/10001/10001/10001/10001/11110',
'E':'1111/1000/1000/1110/1000/1000/1111','F':'1111/1000/1000/1110/1000/1000/1000',
'G':'01110/10001/10000/10011/10001/10001/01110','H':'10001/10001/10001/11111/10001/10001/10001',
'I':'1/1/1/1/1/1/1','J':'0001/0001/0001/0001/0001/1001/0110','K':'10001/10010/10100/11000/10100/10010/10001',
'L':'1000/1000/1000/1000/1000/1000/1111','M':'1000001/1100011/1010101/1001001/1000001/1000001/1000001',
'N':'100001/110001/101001/100101/100011/100001/100001','O':'01110/10001/10001/10001/10001/10001/01110',
'P':'11110/10001/10001/11110/10000/10000/10000','Q':'01110/10001/10001/10001/10101/10010/01101',
'R':'11110/10001/10001/11110/10100/10010/10001','S':'01111/10000/10000/01110/00001/00001/11110',
'T':'11111/00100/00100/00100/00100/00100/00100','U':'10001/10001/10001/10001/10001/10001/01110',
'V':'10001/10001/10001/10001/01010/01010/00100','W':'1000001/1000001/1000001/1001001/1010101/1100011/1000001',
'X':'10001/10001/01010/00100/01010/10001/10001','Y':'10001/10001/01010/00100/00100/00100/00100',
'Z':'11111/00001/00010/00100/01000/10000/11111',
'a':E+'01110/00001/01111/10001/01111','b':'10000/10000/11110/10001/10001/10001/11110',
'c':E+'0111/1000/1000/1000/0111','d':'00001/00001/01111/10001/10001/10001/01111',
'e':E+'01110/10001/11111/10000/01110','f':'0011/0100/1110/0100/0100/0100/0100',
'g':E+'01111/10001/10001/10001/01111/00001/01110','h':'10000/10000/11110/10001/10001/10001/10001',
'i':'1/0/1/1/1/1/1','j':'001/000/001/001/001/001/001/001/110','k':'10000/10000/10010/10100/11000/10100/10010',
'l':'10/10/10/10/10/10/01','m':E+'1110110/1001001/1001001/1001001/1001001','n':E+'11110/10001/10001/10001/10001',
'o':E+'01110/10001/10001/10001/01110','p':E+'11110/10001/10001/10001/11110/10000/10000',
'q':E+'01111/10001/10001/10001/01111/00001/00001','r':E+'1011/1100/1000/1000/1000',
's':E+'0111/1000/0110/0001/1110','t':'0100/0100/1110/0100/0100/0100/0011','u':E+'10001/10001/10001/10001/01111',
'v':E+'10001/10001/10001/01010/00100','w':E+'1001001/1001001/1001001/1001001/0110110',
'x':E+'10001/01010/00100/01010/10001','y':E+'10001/10001/10001/10001/01111/00001/01110','z':E+'11111/00010/00100/01000/11111',
'ı':E+'1/1/1/1/1',
'0':'0110/1001/1001/1001/1001/1001/0110','1':'010/110/010/010/010/010/111','2':'01110/10001/00001/00110/01000/10000/11111',
'3':'11110/00001/00001/01110/00001/00001/11110','4':'00010/00110/01010/10010/11111/00010/00010','5':'11111/10000/11110/00001/00001/10001/01110',
'6':'01110/10000/10000/11110/10001/10001/01110','7':'11111/00001/00010/00010/00100/00100/00100','8':'01110/10001/10001/01110/10001/10001/01110',
'9':'01110/10001/10001/01111/00001/00001/01110',
'.':'0/0/0/0/0/0/1',',':'00/00/00/00/00/00/01/10',':':'0/0/1/0/0/1/0','!':'1/1/1/1/1/0/1','?':'01110/10001/00001/00110/00100/00000/00100',
"'":'1/1/0/0/0/0/0','’':'1/1/0/0/0/0/0','"':'101/101/000/000/000/000/000','-':'0000/0000/0000/1110/0000/0000/0000','–':'00000/00000/00000/11111/00000/00000/00000',
'+':'00000/00100/00100/11111/00100/00100/00000','/':'00001/00001/00010/00100/01000/10000/10000','(':'01/10/10/10/10/10/01',')':'10/01/01/01/01/01/10',
'&':'01100/10010/10100/01000/10101/10010/01101','%':'11001/11001/00010/00100/01000/10011/10011','*':'00000/10101/01110/00100/01110/10101/00000',
'…':'00000/00000/00000/00000/00000/00000/10101','=':'0000/0000/1111/0000/1111/0000/0000',
'✕':'00000/11011/01110/00100/01110/11011/00000','▶':'10000/11000/11100/11110/11100/11000/10000','★':'0001000/0001000/1111111/0111110/0011100/0110110/1100011','☆':'0001000/0001000/1110111/0100010/0010100/0101010/1100011',
}
ACC={'´':['0010','0100'],'`':['0100','0010'],'^':['00100','01010'],'~':['01101','10110'],'"':['01010','00000']}
COMP={}
for ch,(b,a) in {'á':'a´','à':'a`','â':'a^','ã':'a~','é':'e´','ê':'e^','í':'ı´','ó':'o´','ô':'o^','õ':'o~','ú':'u´','ü':'u"','ç':'c,',
 'Á':'A´','À':'A`','Â':'A^','Ã':'A~','É':'E´','Ê':'E^','Í':'I´','Ó':'O´','Ô':'O^','Õ':'O~','Ú':'U´','Ç':'C,'}.items(): COMP[ch]=(b,a)

def pixels(ch,bold=False):
    base,acc=(ch,None) if ch in G else COMP[ch]
    rows=G[base].split('/'); w=max(map(len,rows))
    px={(x,y) for y,r in enumerate(rows) for x,c in enumerate(r) if c=='1'}
    if bold: px|={(x+1,y) for x,y in px}; w+=1
    if acc==',':
        c=w//2; px|={(c,7),(c-1,8)}
    elif acc:
        a=ACC[acc]; aw=max(map(len,a)); top=(-1 if '1' in a[1] else 0) if base.islower() or base=='ı' else -3  # one empty row above the letter
        ox=(w-aw)//2
        if base in 'ıI': ox=-1
        px|={(x+ox,y+top) for y,r in enumerate(a) for x,c in enumerate(r) if c=='1'}
        m=min(x for x,_ in px)
        if m<0: px={(x-m,y) for x,y in px}
        w=max(w,max(x for x,_ in px)+1)
    return px,w

U=128
def build(bold=False):
    chars=[' ']+list(G)+list(COMP); glyphs=[(b'',5*U,0)]; glyf=b''; loca=[0,0]; metrics=[(5*U,0)]
    xs=[0];ys=[0]; mp=mc=0
    for ch in chars:
        if ch==' ': metrics.append((4*U,0)); loca.append(len(glyf)); continue
        px,w=pixels(ch,bold)
        rects=[]; open_={}
        for y in range(min(y for _,y in px),max(y for _,y in px)+2):
            runs=set(); x=0
            while x<=w:
                if (x,y) in px:
                    s=x
                    while (x,y) in px: x+=1
                    runs.add((s,x))
                else: x+=1
            for r in list(open_):
                if r not in runs: rects.append((r[0],open_.pop(r),r[1],y))
            for r in runs: open_.setdefault(r,y)
        pts=[];ends=[]
        for x0,y0,x1,y1 in rects:
            t,b=(7-y0)*U,(7-y1)*U
            pts+=[(x0*U,b),(x0*U,t),(x1*U,t),(x1*U,b)]; ends.append(len(pts)-1)
        X=[p[0] for p in pts];Y=[p[1] for p in pts]
        d=struct.pack('>hhhhh',len(ends),min(X),min(Y),max(X),max(Y))+b''.join(struct.pack('>H',e) for e in ends)+b'\0\0'+b'\x01'*len(pts)
        lx=ly=0;dx=b'';dy=b''
        for a,c in pts: dx+=struct.pack('>h',a-lx);dy+=struct.pack('>h',c-ly);lx,ly=a,c
        d+=dx+dy; d+=b'\0'*(-len(d)%4); glyf+=d; loca.append(len(glyf))
        metrics.append(((w+1)*U,min(X))); xs+=X;ys+=Y; mp=max(mp,len(pts));mc=max(mc,len(ends))
    n=len(chars)+1; asc,desc=10*U,-2*U
    codes=sorted((ord(c),i+1) for i,c in enumerate(chars))+[(0xFFFF,0)]
    k=len(codes); import math; e=int(math.log2(k)); sr=2*2**e
    sub=struct.pack('>HHHHHHH',4,16+8*k,0,2*k,sr,e,2*k-sr)+b''.join(struct.pack('>H',c) for c,_ in codes)+b'\0\0'+b''.join(struct.pack('>H',c) for c,_ in codes)+b''.join(struct.pack('>H',(g-c)&0xFFFF if c!=0xFFFF else 1) for c,g in codes)+b'\0\0'*k
    names=[(1,'Monolith Pixel'),(2,'Bold' if bold else 'Regular'),(3,'MonolithPixel'+str(bold)),(4,'Monolith Pixel'),(5,'Version 1.0'),(6,'MonolithPixel-'+('Bold' if bold else 'Regular'))]
    st=b'';rec=b''
    for i,v in names:
        v=v.encode('utf-16-be'); rec+=struct.pack('>HHHHHH',3,1,0x409,i,len(v),len(st)); st+=v
    wt=700 if bold else 400
    T={'OS/2':struct.pack('>HhHHHhhhhhhhhhhh10sLLLL4sHHHhhhHHLLhhHHH',4,5*U,wt,5,0,512,512,0,64,512,512,0,384,128,384,0,b'\0'*10,1,0,0,0,b'MONO',0x20 if bold else 0x40,32,0x2606,asc,desc,0,asc,-desc,1,0,5*U,7*U,0,32,1),
     'cmap':struct.pack('>HHHHL',0,1,3,1,12)+sub,'glyf':glyf,
     'head':struct.pack('>LLLLHHqqhhhhHHhhh',0x10000,0x10000,0,0x5F0F3CF5,3,1024,0,0,min(xs),min(ys),max(xs),max(ys),1 if bold else 0,8,2,1,0),
     'hhea':struct.pack('>LhhhHhhhhhhhhhhhH',0x10000,asc,desc,0,max(m[0] for m in metrics),0,0,max(xs),1,0,0,0,0,0,0,0,n),
     'hmtx':b''.join(struct.pack('>Hh',*m) for m in metrics),'loca':b''.join(struct.pack('>L',l) for l in loca),
     'maxp':struct.pack('>LHHHHHHHHHHHHHH',0x10000,n,mp,mc,0,0,1,0,0,0,0,0,0,0,0),
     'name':struct.pack('>HHH',0,len(names),6+12*len(names))+rec+st,'post':struct.pack('>LLhhLLLLL',0x30000,0,-128,64,0,0,0,0,0)}
    cs=lambda b:sum(struct.unpack('>%dL'%(len(b+b'\0'*(-len(b)%4))//4),b+b'\0'*(-len(b)%4)))&0xFFFFFFFF
    nt=len(T);e=int(math.log2(nt));out=struct.pack('>LHHHH',0x10000,nt,16*2**e,e,16*nt-16*2**e);off=12+16*nt;body=b''
    for tag in sorted(T):
        b=T[tag]; out+=tag.encode().ljust(4)+struct.pack('>LLL',cs(b),off+len(body),len(b)); 
        if tag=='head': ho=off+len(body)
        body+=b+b'\0'*(-len(b)%4)
    f=bytearray(out+body); f[ho+8:ho+12]=struct.pack('>L',(0xB1B0AFBA-cs(bytes(f)))&0xFFFFFFFF)
    return bytes(f)
if __name__ == "__main__":
    # Regenerates web/fonts/. Run from anywhere: python tools/render_pixel_font.py
    from pathlib import Path

    out = Path(__file__).resolve().parent.parent / "web" / "fonts"
    out.mkdir(parents=True, exist_ok=True)
    for bold, name in ((False, "monolith-pixel-400.ttf"), (True, "monolith-pixel-700.ttf")):
        data = build(bold)
        (out / name).write_bytes(data)
        print(name, len(data), "bytes")
