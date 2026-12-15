async (page) => {
  await page.context().route('**/*', route => ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://localhost:14000', { waitUntil: 'domcontentloaded' });
}
