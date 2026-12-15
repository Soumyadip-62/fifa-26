async (page) => {
  await page.goto('http://localhost:14000/learn',{waitUntil:'networkidle'});
  return await page.evaluate(()=>{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const rgb=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};
    const luminance=arr=>arr.map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
    return [...document.querySelectorAll('main a')].filter(el=>/^(Explore guides|View guide)/i.test(el.textContent.trim())).map(el=>{const c=getComputedStyle(el),fg=rgb(c.color),bg=rgb(c.backgroundColor),a=luminance(fg),b=luminance(bg);return {text:el.textContent.trim(),color:c.color,background:c.backgroundColor,fg,bg,fontSize:c.fontSize,contrast:Math.round((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)*100)/100}});
  });
}
