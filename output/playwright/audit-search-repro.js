async (page) => {
  await page.route('**/football/search?*',async route=>{await new Promise(resolve=>setTimeout(resolve,3000));await route.fulfill({json:{items:[]}}).catch(()=>{});});
  const input=page.getByRole('textbox',{name:'Search football',exact:true});
  await input.fill('Arsenal');
  await page.waitForTimeout(500);
  const pending=await page.locator('main').innerText();
  await input.fill('');
  await page.waitForTimeout(500);
  const cleared=await page.locator('main').innerText();
  await page.screenshot({path:'output/playwright/audit-search-cleared.png'});
  return {pending,cleared};
}
