async (page) => {
  const results=[];
  for(const section of ['players','stadiums']){
    await page.goto(`http://localhost:14000/${section}`,{waitUntil:'networkidle'});
    const href=await page.locator(`main a[href^="/${section}/"]`).first().getAttribute('href');
    if(href){const response=await page.goto(`http://localhost:14000${href}`,{waitUntil:'networkidle'});results.push({path:href,status:response.status(),heading:await page.locator('h1').first().textContent()});await page.screenshot({path:`output/playwright/audit-${section}-detail-390.png`,fullPage:true})}
  }
  const response=await page.goto('http://localhost:14000/news/audit-missing-article',{waitUntil:'networkidle'});
  results.push({path:'/news/audit-missing-article',status:response.status(),text:(await page.locator('main').innerText()).slice(0,200)});
  await page.goto('http://localhost:14000/learn/formation-decoder',{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Buy now — ₹49'}).click();
  results.push({emptyEmail:await page.getByRole('status').allTextContents()});
  await page.screenshot({path:'output/playwright/audit-empty-email.png'});
  return results;
}
