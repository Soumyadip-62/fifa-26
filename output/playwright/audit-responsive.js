async (page) => {
  const results = [];
  for (const [width, height] of [[390,844], [768,1024], [1440,1000]]) {
    await page.setViewportSize({width,height});
    const data = await page.evaluate(() => ({
      width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      canonical: document.querySelector('link[rel=canonical]')?.href,
      mainCount: document.querySelectorAll('main').length,
      title: document.title,
      overflowing: [...document.querySelectorAll('header,nav,main,footer')].filter(el=>el.getBoundingClientRect().right > innerWidth+2).map(el=>({tag:el.tagName,right:el.getBoundingClientRect().right})),
      navigation: performance.getEntriesByType('navigation').map(n=>({ttfbMs: Math.round(n.responseStart-n.requestStart),domContentLoadedMs:Math.round(n.domContentLoadedEventEnd),type:n.type}))
    }));
    await page.screenshot({path:`output/playwright/audit-home-${width}.png`,fullPage:true});
    results.push(data);
  }
  return results;
}
