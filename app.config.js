// Generate deterministic native branding assets without external dependencies.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
function chunk(type, data) {
  const name = Buffer.from(type), body = Buffer.concat([name,data]);
  let crc = 0xffffffff;
  for (const b of body) { crc ^= b; for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0); }
  const len=Buffer.alloc(4), end=Buffer.alloc(4);
  len.writeUInt32BE(data.length); end.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([len,body,end]);
}
function makeIcon(file, transparent) {
  const n=1024, raw=Buffer.alloc(n*(n*4+1));
  const seg=(x,y,a,b,c,d)=>{const t=Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2)));return Math.hypot(x-a-t*(c-a),y-b-t*(d-b));};
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    const u=x/n*120,v=y/n*120;
    const moon=Math.hypot(u-57,v-61)<35 && Math.hypot(u-73,v-48)>31;
    const w=[[45,56,52,76],[52,76,61,60],[61,60,70,76],[70,76,78,56]].some(s=>seg(u,v,...s)<1.8);
    const star=Math.abs(u-85)/6+Math.abs(v-32)/9<1;
    const p=y*(n*4+1)+1+x*4;
    const color=moon||w||star?[212,154,128,255]:[36,19,41,transparent?0:255];
    raw.set(color,p);
  }
  const h=Buffer.alloc(13);h.writeUInt32BE(n,0);h.writeUInt32BE(n,4);h[8]=8;h[9]=6;
  fs.writeFileSync(file,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",h),chunk("IDAT",zlib.deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]));
}
module.exports=({config})=>{
  const dir=path.join(__dirname,"assets");fs.mkdirSync(dir,{recursive:true});
  makeIcon(path.join(dir,"breadwinner-icon.png"),false);
  makeIcon(path.join(dir,"breadwinner-foreground.png"),true);
  return {...config,icon:"./assets/breadwinner-icon.png",splash:{image:"./assets/breadwinner-foreground.png",resizeMode:"contain",backgroundColor:"#241329"},android:{...config.android,adaptiveIcon:{...config.android.adaptiveIcon,foregroundImage:"./assets/breadwinner-foreground.png",backgroundColor:"#241329"}}};
};
