export function drawHelix(canvas) {
  if (!canvas) return;
  const {width,height}=canvas.getBoundingClientRect();
  if (!width || !height) return;
  const scale=Math.min(devicePixelRatio || 1, 2), ctx=canvas.getContext('2d');
  canvas.width=width*scale; canvas.height=height*scale; ctx.scale(scale,scale);
  const originX=width*.71, originY=height*.46;
  const glow=ctx.createRadialGradient(originX,originY,10,originX,originY,width*.47);
  glow.addColorStop(0,'#45c2b530');glow.addColorStop(1,'#35869800');
  ctx.fillStyle=glow;ctx.fillRect(0,0,width,height);
  const fade=ctx.createLinearGradient(width*.08,0,width*.7,0);
  fade.addColorStop(0,'#73b4cd00');fade.addColorStop(1,'#73b4cd46');
  ctx.fillStyle=fade;
  for(let x=12;x<width;x+=16) for(let y=9;y<height;y+=16){ctx.beginPath();ctx.arc(x,y,.75,0,Math.PI*2);ctx.fill();}
  ctx.save();ctx.translate(originX,originY);ctx.rotate(-.58);
  const length=Math.max(height*.72,width*.38);
  const amplitude=Math.min(height*.37,width*.17);
  const point=(u,side)=>{
    const phase=u*Math.PI*2.65+.75;
    const z=Math.cos(phase)*side;
    return {x:u*length,y:Math.sin(phase)*amplitude*side,z};
  };
  for(let i=0;i<=34;i+=1){
    const u=i/17-1,a=point(u,1),b=point(u,-1);
    ctx.strokeStyle=i%3===0?'#a1e4db76':'#6abdc33c';ctx.lineWidth=i%3===0?1.4:.85;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
  }
  for(const side of [-1,1]){
    for(let i=1;i<=144;i+=1){
      const a=point((i-1)/72-1,side),b=point(i/72-1,side);
      ctx.strokeStyle=side===1?'rgba(122,238,206,'+(.42+a.z*.28)+')':'rgba(129,192,248,'+(.43+a.z*.30)+')';
      ctx.lineWidth=2+a.z*.9;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    for(let i=0;i<=34;i+=1){
      const p=point(i/17-1,side), r=2.35+p.z*.95;
      if(i%3===0){ctx.shadowColor=side===1?'#7ee9c6':'#6cbff3';ctx.shadowBlur=10;}
      ctx.fillStyle=side===1?'rgba(167,249,222,'+(.67+p.z*.28)+')':'rgba(150,211,255,'+(.64+p.z*.32)+')';
      ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    }
  }
  ctx.restore();
}
