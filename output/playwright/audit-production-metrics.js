async (page) => {
  await page.context().addInitScript(()=>{
    window.__auditVitals={lcp:0,cls:0};
    new PerformanceObserver(list=>{for(const e of list.getEntries())window.__auditVitals.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});
    new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__auditVitals.cls+=e.value}).observe({type:'layout-shift',buffered:true});
  });
  await page.setViewportSize({width:390,height:844});
  const response=await page.goto('http://127.0.0.1:14002/',{waitUntil:'networkidle'});
  await page.waitForTimeout(2000);
  const metrics=await page.evaluate(()=>{
    const n=performance.getEntriesByType('navigation')[0];
    const resources=performance.getEntriesByType('resource');
    const scripts=resources.filter(r=>r.name.includes('/_next/static/')&&r.name.split('?')[0].endsWith('.js'));
    return {url:location.href,viewport:{width:innerWidth,height:innerHeight},ttfbMs:Math.round(n.responseStart-n.requestStart),domContentLoadedMs:Math.round(n.domContentLoadedEventEnd),loadEventMs:Math.round(n.loadEventEnd),lcpMs:Math.round(window.__auditVitals.lcp),cls:window.__auditVitals.cls,scriptResources:scripts.length,scriptEncodedBytes:scripts.reduce((s,r)=>s+r.encodedBodySize,0),scriptDecodedBytes:scripts.reduce((s,r)=>s+r.decodedBodySize,0),scriptTransferBytes:scripts.reduce((s,r)=>s+r.transferSize,0),resourceCount:resources.length,scrollWidth:document.documentElement.scrollWidth};
  });
  const headers=response.headers();
  await page.screenshot({path:'output/playwright/audit-production-home-390.png'});
  return {...metrics,status:response.status(),headers:Object.fromEntries(['content-security-policy','x-frame-options','x-content-type-options','referrer-policy','strict-transport-security','cache-control','x-nextjs-cache'].map(k=>[k,headers[k]||null]))};
}
