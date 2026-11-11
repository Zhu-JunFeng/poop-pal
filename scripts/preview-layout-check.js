async (page) => {
 await page.goto('http://127.0.0.1:3200/?page=home');await page.waitForFunction(()=>window.__previewReady);
 const checks=[];
 for(const width of [390,375]){
  if(width===375)await page.locator('#width').click();
  for(const theme of ['light','dark']){
   if(theme==='dark'||(width===375&&theme==='light'))await page.locator('#theme').click();
   for(const route of ['home','team','play','collection','wardrobe','personal-report','shop','ops-tasks']){
    await page.locator('[data-route="'+route+'"]').click();await page.waitForFunction(r=>document.querySelector('[data-route="'+r+'"]').classList.contains('chosen'),route);
    await page.waitForFunction(()=>[...document.querySelectorAll('#viewport img')].every(i=>i.complete));
    const result=await page.evaluate(()=>({width:document.querySelector('.phone').getBoundingClientRect().width,theme:document.querySelector('.phone').className,overflow:document.querySelector('#viewport').scrollWidth>document.querySelector('#viewport').clientWidth+1,broken:[...document.querySelectorAll('#viewport img')].filter(i=>!i.naturalWidth).map(i=>i.getAttribute('src'))}));
    if(result.width!==width||!result.theme.includes(theme)||result.overflow||result.broken.length)throw Error(JSON.stringify({route,width,theme,...result}));
    checks.push({route,width,theme});
    if(['home','collection'].includes(route))await page.locator('.phone').screenshot({animations:'disabled',path:'output/playwright/'+route+'-'+width+'-'+theme+'.png'});
   }
   await page.locator('[data-route="home"]').click();await page.locator('.record-button').click();await page.locator('.sheet-footer button').waitFor();
   for(let shape=1;shape<=7;shape++){await page.locator('.choice[data-id="'+shape+'"]').click();if(!await page.locator('.choice[data-id="'+shape+'"]').evaluate(e=>e.classList.contains('selected')))throw Error('shape selection');}
   if((await page.locator('.more-button').innerText()).includes('再加'))await page.locator('.more-button').click();
   const button=await page.locator('.sheet-footer button').boundingBox(),phone=await page.locator('.phone').boundingBox();
   if(button.y<phone.y||button.y+button.height>phone.y+phone.height+1)throw Error('save outside phone');
   await page.locator('.phone').screenshot({animations:'disabled',path:'output/playwright/record-sheet-'+width+'-'+theme+'.png'});
   await page.getByRole('button',{name:'关闭记录'}).click();checks.push({width,theme,sevenShapes:true,saveReachable:true});
  }
 }
 return {passed:checks.length,checks};
}
