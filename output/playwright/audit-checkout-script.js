async (page) => {
  await page.goto('http://127.0.0.1:14002/learn/formation-decoder',{waitUntil:'networkidle'});
  const results=await page.evaluate(()=>({razorpayPresent:typeof window.Razorpay,buttons:[...document.querySelectorAll('button')].filter(e=>/Buy now|Pay now/i.test(e.textContent)).map(e=>({text:e.textContent,disabled:e.disabled})),status:[...document.querySelectorAll('[role=status]')].map(e=>e.textContent),scripts:[...document.scripts].filter(e=>e.src.includes('razorpay')).map(e=>({src:e.src})),loaded:performance.getEntriesByType('resource').filter(e=>e.name.includes('checkout.razorpay.com')).map(e=>({name:e.name,duration:e.duration,transfer:e.transferSize}))}));
  await page.screenshot({path:'output/playwright/audit-production-guide-390.png',fullPage:true});
  return results;
}
