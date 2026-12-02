import automator from 'miniprogram-automator';
const mp=await automator.connect({wsEndpoint:'ws://127.0.0.1:9442'});
try{
 await mp.callWxMethod('navigateTo',{url:'/pages/settings/index'});
 await new Promise(r=>setTimeout(r,1800));const p=await mp.currentPage();
 if(p.path!=='pages/settings/index')throw Error('Settings page not ready');
 if(await p.$('[data-ui="settings-clearRecords-12"]'))throw Error('Removed control still present');
 await mp.callWxMethod('pageScrollTo',{scrollTop:850,duration:0});
 await new Promise(r=>setTimeout(r,300));
 await mp.screenshot({path:'docs/implementation/chat-reminder-settings-20261113/settings-native.png'});
 console.log('PASS native settings: removed data controls; screenshot saved');
}finally{await mp.disconnect();}
