async (page) => {
  await page.getByRole('button',{name:'Buy now — ₹49'}).click();
  const validation=await page.getByRole('status').allTextContents();
  await page.screenshot({path:'output/playwright/audit-empty-email.png'});
  await page.locator('summary').filter({has:page.locator('[class]')}).first().click();
  return {validation,menu:await page.locator('header').innerText()};
}
