import automator from 'miniprogram-automator';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=process.env.TEST_EVIDENCE_DIR||'docs/implementation/server-development',checks=[];
await fs.mkdir(output,{recursive:true});
const proof=JSON.parse(await fs.readFile('docs/implementation/server-development/api-checks.json','utf8'));
const mp=await automator.connect({wsEndpoint:process.env.TEST_WECHAT_WS||'ws://127.0.0.1:9421'});
async function ready(page){const end=Date.now()+30000;while(Date.now()<end){if(await page.data('loading')===false){assert.equal(await page.data('error'),'');return page;}await new Promise(r=>setTimeout(r,150));}throw Error('Native page load timed out');}
try{
 await mp.evaluate(()=>{for(const key of wx.getStorageInfoSync().keys)if(key.startsWith('cache:')||['token','refreshToken','personaDraft'].includes(key))wx.removeStorageSync(key);wx.setStorageSync('localAccount','party-demo-01');getApp().globalData.result=null;getApp().globalData.offline=false;getApp().globalData.theme='light';});
 let page=await ready(await mp.reLaunch('/pages/home/index'));assert.equal(await page.data('me.user.id'),proof.mainUserId);checks.push('Native login loads the server demo account');await mp.screenshot({path:output+'/home.png'});
 page=await ready(await mp.navigateTo('/pages/history/index'));assert((await page.data('items')).length>=14);checks.push('Native history shows server records');
 page=await ready(await mp.switchTab('/pages/team/index'));assert.equal(await page.data('detail.team.id'),proof.palTeamId);assert.equal((await page.data('detail.members')).length,4);checks.push('Native team loads four server members');await mp.screenshot({path:output+'/team.png'});
 page=await ready(await mp.switchTab('/pages/hall/index'));assert((await page.data('hall.rows')).length>=3);checks.push('Native hall displays server rankings');await mp.screenshot({path:output+'/hall.png'});
 page=await ready(await mp.navigateTo('/pages/report/index?id='+proof.palTeamId));assert(await page.data('report.stats.total')>0);checks.push('Native weekly report loads calculated server result');await mp.screenshot({path:output+'/report.png'});
 page=await ready(await mp.navigateTo('/pages/buddies/index'));assert.equal((await page.data('items')).length,2);checks.push('Native buddies loads actual relationships');
 await ready(await mp.reLaunch('/pages/home/index'));
 await fs.writeFile(output+'/native-checks.json',JSON.stringify({checkedAt:new Date().toISOString(),checks,account:'party-demo-01',scope:'Actual WeChat simulator with server-hosted API/PostgreSQL/Redis; mock identity only; no request stubs'},null,2));console.log(JSON.stringify({passed:checks.length,account:'party-demo-01'}));
}finally{await mp.disconnect();}
