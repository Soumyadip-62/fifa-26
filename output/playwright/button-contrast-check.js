async (page) => {
  await page.context().route('**/*', route => ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
  await page.goto('http://localhost:14000/learn', {waitUntil:'networkidle'});
  const skip=page.getByRole('button',{name:'Skip',exact:true});
  if(await skip.isVisible()) await skip.click();
  const results=[];
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    const links=page.getByRole('link',{name:'View guide',exact:true});
    await links.first().scrollIntoViewIfNeeded();
    const colors=await page.evaluate(()=>{
      const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      const rgb=c=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=c;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};
      const l=a=>a.map(v=>{v/=255;return v<=0.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
      return [...document.querySelectorAll('main a')].filter(el=>/^(Explore guides|View guide)/i.test(el.textContent.trim())).map(el=>{const s=getComputedStyle(el),a=l(rgb(s.color)),b=l(rgb(s.backgroundColor));return {text:el.textContent.trim(),color:s.color,contrast:Math.round((Math.max(a,b)+.05)/(Math.min(a,b)+.05)*100)/100}});
    });
    await page.screenshot({path:`output/playwright/button-contrast-${width}.png`});
    results.push({width,colors});
  }
  await page.getByRole('link',{name:'View guide',exact:true}).first().hover();
  results.push({hover:await page.getByRole('link',{name:'View guide',exact:true}).first().evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}))});
  return results;
}
