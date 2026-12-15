async (page) => {
  const results = [];
  const paths = ['/learn','/learn/formation-decoder','/my-library','/checkout/success','/checkout/failed','/matches','/live','/competitions'];
  for (const path of paths) {
    let status, failure;
    try { const response = await page.goto(`http://localhost:14000${path}`,{waitUntil:'networkidle',timeout:20000}); status=response?.status(); }
    catch (error) { failure=error.message.split('\n')[0]; }
    const data = await page.evaluate(() => ({title:document.title,heading:document.querySelector('h1')?.textContent,canonical:document.querySelector('link[rel=canonical]')?.href,mains:document.querySelectorAll('main').length,text:document.querySelector('main')?.innerText.slice(0,800)}));
    const widths=[];
    for(const [width,height] of [[1440,1000],[390,844]]) {
      await page.setViewportSize({width,height});
      widths.push(await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})));
      await page.screenshot({path:`output/playwright/audit${path.replaceAll('/','-')}-${width}.png`,fullPage:true});
    }
    results.push({path,status,failure,...data,widths});
  }
  return results;
}
