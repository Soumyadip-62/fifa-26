async (page) => {
  await page.route('**/football/snapshot*',route=>route.abort());
  await page.evaluate(()=>localStorage.setItem('football:preferences:v1',JSON.stringify({version:1,teamIds:['fbda40d4-3701-5d4f-8bdd-90e745a3d42d'],playerIds:[],competitionIds:[],matchIds:[],reminders:{},notifications:{enabled:false,kickoff30:true,kickoff10:false,finalScore:true}})));
  await page.reload({waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Open profile settings'}).click();
  const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('football:preferences:v1')).teamIds);
  const toggle=page.locator('button').filter({hasText:'30 min kickoff'});
  const semantics=await toggle.evaluate(el=>({role:el.getAttribute('role'),checked:el.getAttribute('aria-checked'),pressed:el.getAttribute('aria-pressed')}));
  await toggle.click();
  const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('football:preferences:v1')).teamIds);
  await page.screenshot({path:'output/playwright/audit-settings-data-loss.png'});
  return {before,after,semantics};
}
