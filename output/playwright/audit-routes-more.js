async (page) => {
  const results=[];
  const paths=['/competitions/premier-league','/teams','/players','/statistics','/standings','/stadiums','/news','/search','/favourites','/settings/notifications','/admin','/matches/565894','/teams/fbda40d4-3701-5d4f-8bdd-90e745a3d42d','/audit-missing-route','/history','/points-table','/matches/knockout-matches'];
  for(const path of paths){
    let status,failure;
    try{status=(await page.goto(`http://localhost:14000${path}`,{waitUntil:'networkidle',timeout:15000}))?.status()}catch(error){failure=error.message.split('\n')[0]}
    const data=await page.evaluate(()=>({title:document.title,heading:document.querySelector('h1')?.textContent,canonical:document.querySelector('link[rel=canonical]')?.href,mains:document.querySelectorAll('main').length,text:document.querySelector('main')?.innerText.slice(0,260),width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
    await page.screenshot({path:`output/playwright/audit${path.replaceAll('/','-')}-390.png`,fullPage:true});
    results.push({path,status,failure,...data});
  }
  return results;
}
