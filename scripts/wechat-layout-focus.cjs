// Read-only UI verification. Local setData fixtures never persist profile/team changes.
const automator = require('miniprogram-automator');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
(async () => {
  const mp = await automator.connect({wsEndpoint:'ws://127.0.0.1:9428'});
  const system = await mp.systemInfo(), width = system.windowWidth, checks = [];
  const out = 'docs/implementation/ui-layout-review-20261113/after';
  const original = await mp.evaluate(() => ({theme:getApp().globalData.theme, reduceMotion:getApp().globalData.reduceMotion}));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function open(name) {
    console.log('open',width,name);
    const p = await mp.reLaunch('/pages/'+name+'/index');
    await wait(200);
    for(let i=0;i<100 && await p.data('loading');i++) await wait(100);
    assert(!await p.data('loading'), name+' load timeout');
    assert(!await p.data('error'), name+' load error');
    await mp.callWxMethod('pageScrollTo',{scrollTop:0,duration:0});await wait(250);
    return p;
  }
  async function invoke(method, ...args) {
    await mp.evaluate(({method,args}) => {getCurrentPages().slice(-1)[0][method](...args);}, {method,args});
    await wait(120);
  }
  async function rect(el) {return {...await el.offset(), ...await el.size()};}
  async function shot(name) {await wait(150);await mp.screenshot({path:out+'/'+width+'-'+name+'.png'});}
  try {
    await fs.mkdir(out,{recursive:true});
    for(const theme of ['light','dark']) {
      await mp.evaluate(theme => Object.assign(getApp().globalData,{theme,reduceMotion:theme==='dark'}),theme);
      let p = await open('home');
      await mp.callWxMethod('pageScrollTo',{scrollTop:100000,duration:0});
      const arrow = await rect(await p.$('.team-peek .entry-arrow'));
      const copy = await rect(await p.$('.peek-copy'));
      assert(arrow.width<=24 && arrow.height<=24 && copy.width>=180, 'home entry copy squeezed');
      checks.push({theme,check:'home arrow and text width',arrowWidth:arrow.width,textWidth:copy.width});
      await shot(theme+'-home-entry');

      p = await open('test');
      const question = await rect(await p.$('.question'));
      assert(question.height<80,'short question keeps unnecessary fixed height');
      await (await p.$('.option')).tap();await wait(200);assert.equal(await p.data('index'),1);
      await invoke('previous');assert.equal(await p.data('index'),0);
      await shot(theme+'-quiz-compact');checks.push({theme,check:'question compact, answer/back works',height:question.height});

      p = await open('team-create');
      const buttons = await p.$$('.grid button');
      const left = await rect(buttons[0]), right = await rect(buttons[1]);
      assert(Math.abs(left.top-right.top)<1 && Math.abs(left.height-right.height)<1,'team choices staggered');
      await buttons[1].tap();await wait(200);assert.equal(await p.data('type'),'couple');
      await buttons[0].tap();await wait(200);assert.equal(await p.data('type'),'pal');
      checks.push({theme,check:'team choices aligned and selection works',left,right});await shot(theme+'-team-options');

      p = await open('medals');
      await (await p.$('.medal')).tap();await wait(150);
      assert(await p.data('selected'),'medal tap did not select');
      const panel = await rect(await p.$('.medal-sheet'));
      const close = await rect(await p.$('[data-ui="medals-close-02"]'));
      assert(panel.top>=0 && panel.top+panel.height<=system.windowHeight+1,'medal detail outside viewport');
      assert(close.width>=44 && close.height>=44,'medal close target too small');
      await shot(theme+'-medal-detail');
      await (await p.$('[data-ui="medals-close-02"]')).tap();await wait(200);assert(!await p.data('selected'));
      const locked = (await p.data('items')).find(item=>!item.unlockedAt);
      await invoke('detail',{currentTarget:{dataset:{code:locked.code}}});
      assert.equal((await p.$$('[data-ui="medals-card-03"]')).length,0,'locked medal exposes card action');
      await shot(theme+'-medal-locked');await invoke('close');
      checks.push({theme,check:'medal detail opens immediately, closes, locked card absent',panel,close});

      p = await open('hall');
      const hall = await p.data('hall');
      if(hall.rows.length) {
        hall.rows[0].name='今天也要轻轻松松小分队';
        await p.setData({hall});await shot(theme+'-hall-long-name');
        const name = await rect(await p.$('.team-name'));
        assert(name.width>=100 && name.height<70,'rank name squeezed');
        checks.push({theme,check:'long rank name readable',name});
      }
    }
    await fs.writeFile(out+'/focus-'+width+'.json',JSON.stringify({width,checks},null,2));
    console.log(JSON.stringify({width,checks:checks.length,status:'passed'}));
  } finally {
    await mp.evaluate(original=>Object.assign(getApp().globalData,original),original);
    await open('home');await mp.disconnect();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
