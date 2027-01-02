// Lightweight offline QR Code SVG generator (ISO/IEC 18004, Byte mode, ECC Level M, Versions 1-10).
// Zero external dependencies. Supports up to 213 UTF-8 bytes (ideal for UPI payment URIs).
(function(g){
'use strict';
const EXP=new Uint8Array(512),LOG=new Uint8Array(256);
for(let x=1,i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d}
for(let i=255;i<512;i++)EXP[i]=EXP[i-255];
const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
function rsGen(deg){
  let p=[1];
  for(let i=0;i<deg;i++){
    const q=new Array(p.length+1).fill(0);
    for(let j=0;j<p.length;j++){q[j]^=p[j];q[j+1]^=mul(p[j],EXP[i])}
    p=q;
  }
  return p;
}
function rsEnc(data,deg){
  const gen=rsGen(deg),rem=new Uint8Array(deg);
  for(let i=0;i<data.length;i++){
    const f=data[i]^rem[0];
    rem.copyWithin(0,1);rem[deg-1]=0;
    for(let j=0;j<deg;j++)rem[j]^=mul(gen[j+1],f);
  }
  return rem;
}
// [ecPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW, alignCoords]
const SPECS=[null,
  [10,1,16,0,0,[]],
  [16,1,28,0,0,[6,18]],
  [26,1,44,0,0,[6,22]],
  [18,2,32,0,0,[6,26]],
  [24,2,43,0,0,[6,30]],
  [16,4,27,0,0,[6,34]],
  [18,4,31,0,0,[6,22,38]],
  [22,2,38,2,39,[6,24,42]],
  [22,3,36,2,37,[6,26,46]],
  [26,4,43,1,44,[6,28,50]]
];
function bch(val,bits,poly,mask){
  let d=val<<bits;
  const shift=bits-1;
  while(d>=(1<<bits)){
    let hi=31-Math.clz32(d);
    d^=poly<<(hi-bits);
  }
  return ((val<<bits)|d)^mask;
}
const fmtBits=m=>bch(m,10,0x537,0x5412); // ECC M = 00 -> (00 << 3) | mask = mask
const verBits=v=>bch(v,12,0x1f25,0);

function encodeMatrix(text){
  const bytes=new TextEncoder().encode(String(text));
  let ver=0,sp;
  for(let v=1;v<SPECS.length;v++){
    sp=SPECS[v];
    const totalCW=sp[1]*sp[2]+sp[3]*sp[4];
    const hdrBits=4+(v>=10?16:8);
    if(hdrBits+bytes.length*8<=totalCW*8){ver=v;break}
  }
  if(!ver)throw new Error('QR text too long');
  const [ecLen,g1,d1,g2,d2,align]=sp;
  const totalCW=g1*d1+g2*d2;

  // Build data bit stream: mode(0100) + length + payload + terminator + padding
  const bits=[];
  const push=(val,n)=>{for(let i=n-1;i>=0;i--)bits.push((val>>>i)&1)};
  push(4,4);
  push(bytes.length,ver>=10?16:8);
  for(const b of bytes)push(b,8);
  const maxBits=totalCW*8;
  for(let i=0;i<4&&bits.length<maxBits;i++)bits.push(0);
  while(bits.length%8)bits.push(0);
  const dataCW=new Uint8Array(totalCW);
  let idx=0;
  for(let i=0;i<bits.length;i+=8){let b=0;for(let j=0;j<8;j++)b=(b<<1)|bits[i+j];dataCW[idx++]=b}
  for(let p=0;idx<totalCW;p++)dataCW[idx++]=p%2?0x11:0xec;

  // Split into RS blocks & interleave
  const dBlocks=[],eBlocks=[];
  let off=0;
  for(let i=0;i<g1;i++){const blk=dataCW.slice(off,off+d1);off+=d1;dBlocks.push(blk);eBlocks.push(rsEnc(blk,ecLen))}
  for(let i=0;i<g2;i++){const blk=dataCW.slice(off,off+d2);off+=d2;dBlocks.push(blk);eBlocks.push(rsEnc(blk,ecLen))}
  const finalCW=[];
  const maxD=Math.max(d1,d2);
  for(let i=0;i<maxD;i++)for(const b of dBlocks)if(i<b.length)finalCW.push(b[i]);
  for(let i=0;i<ecLen;i++)for(const b of eBlocks)finalCW.push(b[i]);

  // Function modules setup
  const size=ver*4+17;
  const base=Array.from({length:size},()=>new Int8Array(size).fill(-1)); // -1=free, 0=light, 1=dark
  const setF=(r,c,v)=>{if(r>=0&&c>=0&&r<size&&c<size)base[r][c]=v?1:0};
  const finder=(r0,c0)=>{
    for(let r=-1;r<=7;r++)for(let c=-1;c<=7;c++){
      const inBox=r>=0&&r<=6&&c>=0&&c<=6;
      const on=inBox&&(r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4));
      setF(r0+r,c0+c,on);
    }
  };
  finder(0,0);finder(0,size-7);finder(size-7,0);
  // Timing patterns
  for(let i=8;i<size-8;i++){setF(6,i,(i+1)&1);setF(i,6,(i+1)&1)}
  // Alignment patterns
  for(const r of align)for(const c of align){
    if(base[r][c]!==-1)continue;
    for(let dr=-2;dr<=2;dr++)for(let dc=-2;dc<=2;dc++)
      setF(r+dr,c+dc,Math.max(Math.abs(dr),Math.abs(dc))!==1);
  }
  // Reserve format info + dark module
  for(let i=0;i<=8;i++){if(base[8][i]===-1)base[8][i]=0;if(base[i][8]===-1)base[i][8]=0}
  for(let i=0;i<8;i++){base[8][size-1-i]=0;base[size-1-i][8]=0}
  base[4*ver+9][8]=1;
  // Version info (V7+)
  if(ver>=7){
    const vb=verBits(ver);
    for(let i=0;i<18;i++){
      const bit=(vb>>>i)&1,r=Math.floor(i/3),c=size-11+(i%3);
      setF(r,c,bit);setF(c,r,bit);
    }
  }

  // Place data bits in zig-zag order
  const dataBits=[];
  for(const cw of finalCW)for(let i=7;i>=0;i--)dataBits.push((cw>>>i)&1);
  const raw=base.map(r=>Int8Array.from(r));
  let bi=0,up=true;
  for(let c=size-1;c>=1;c-=2){
    if(c===6)c--;
    for(let step=0;step<size;step++){
      const r=up?size-1-step:step;
      for(let k=0;k<2;k++){
        const cc=c-k;
        if(base[r][cc]===-1)raw[r][cc]=bi<dataBits.length?dataBits[bi++]:0;
      }
    }
    up=!up;
  }

  const maskFn=[
    (r,c)=>((r+c)&1)===0,
    (r,c)=>(r&1)===0,
    (r,c)=>c%3===0,
    (r,c)=>(r+c)%3===0,
    (r,c)=>((Math.floor(r/2)+Math.floor(c/3))&1)===0,
    (r,c)=>((r*c)%2+(r*c)%3)===0,
    (r,c)=>(((r*c)%2+(r*c)%3)&1)===0,
    (r,c)=>(((r+c)%2+(r*c)%3)&1)===0
  ];
  function applyMask(m){
    const M=raw.map(r=>Int8Array.from(r));
    const fn=maskFn[m];
    for(let r=0;r<size;r++)for(let c=0;c<size;c++)if(base[r][c]===-1&&fn(r,c))M[r][c]^=1;
    // Write format info
    const fb=fmtBits(m);
    const put=(r,c,i)=>M[r][c]=(fb>>>i)&1;
    for(let i=0;i<=5;i++)put(8,i,14-i);
    put(8,7,8);put(8,8,7);put(7,8,6);
    for(let i=0;i<6;i++)put(5-i,8,5-i);
    for(let i=0;i<7;i++)put(size-1-i,8,14-i);
    for(let i=0;i<8;i++)put(8,size-8+i,7-i);
    M[4*ver+9][8]=1;
    return M;
  }
  function penalty(M){
    let s=0;
    const scanLine=get=>{
      let run=1,prev=get(0);
      for(let i=1;i<size;i++){
        const v=get(i);
        if(v===prev)run++;
        else{if(run>=5)s+=run-2;run=1;prev=v}
      }
      if(run>=5)s+=run-2;
    };
    for(let i=0;i<size;i++){scanLine(j=>M[i][j]);scanLine(j=>M[j][i])}
    for(let r=0;r<size-1;r++)for(let c=0;c<size-1;c++){
      const v=M[r][c];
      if(v===M[r][c+1]&&v===M[r+1][c]&&v===M[r+1][c+1])s+=3;
    }
    const p1=[1,0,1,1,1,0,1,0,0,0,0],p2=[0,0,0,0,1,0,1,1,1,0,1];
    const findPat=get=>{
      for(let i=0;i<=size-11;i++){
        let m1=1,m2=1;
        for(let k=0;k<11;k++){const v=get(i+k);if(v!==p1[k])m1=0;if(v!==p2[k])m2=0}
        if(m1||m2)s+=40;
      }
    };
    for(let i=0;i<size;i++){findPat(j=>M[i][j]);findPat(j=>M[j][i])}
    let dark=0;for(let r=0;r<size;r++)for(let c=0;c<size;c++)if(M[r][c])dark++;
    const pct=Math.floor(Math.abs(dark*100/(size*size)-50)/5);
    return s+pct*10;
  }
  let best=null,bestScore=1e9;
  for(let m=0;m<8;m++){const M=applyMask(m),sc=penalty(M);if(sc<bestScore){bestScore=sc;best=M}}
  return best;
}

function qrSvg(text,px=240,quiet=4){
  const M=encodeMatrix(text),n=M.length,tot=n+quiet*2;
  let d='';
  for(let r=0;r<n;r++){
    let c=0;
    while(c<n){
      if(!M[r][c]){c++;continue}
      const start=c;
      while(c<n&&M[r][c])c++;
      d+=`M${start+quiet} ${r+quiet}h${c-start}v1h-${c-start}z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tot} ${tot}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${tot}" height="${tot}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
g.AutoParkQR={encodeMatrix,svg:qrSvg};
})(window);
