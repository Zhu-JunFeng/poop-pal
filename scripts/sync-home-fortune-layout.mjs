// Only sync the requested presentation change; keep release login and fortune APIs intact.
import fs from 'node:fs';
const source='apps/miniapp/pages/home/';
const css=fs.readFileSync(source+'index.wxss','utf8');
for(const root of ['output/miniapp-direct-release/miniapp','output/miniapp-direct-local/miniapp']){
 const file=root+'/pages/home/index.wxml';let w=fs.readFileSync(file,'utf8');
 if(!w.includes('fortune-heading')){
  const old=w.match(/ <view wx:if="\{\{fortune\}\}" class="fortune"[^\n]+\n/);if(!old)throw Error('Missing fortune block: '+file);
  w=w.replace(old[0],'');
  const card='<view wx:if="{{fortune}}" class="fortune" bindtap="fortuneCard" hover-class="fortune-pressed" aria-role="button" aria-label="今日吉便，{{fortune.text}}，查看签卡"><view class="fortune-heading"><text class="fortune-icon">签</text><text class="mini-label">今日吉便</text><text class="fortune-star" aria-hidden="true">✦</text></view><view class="fortune-copy">{{fortune.text}}</view></view>';
  w=w.replace('<view class="home-stage">','<view class="home-stage">'+card);fs.writeFileSync(file,w);
 }
 fs.writeFileSync(root+'/pages/home/index.wxss',css);
}
console.log('Home fortune layout synced to local and release packages.');
