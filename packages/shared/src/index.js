const content = require('./content.json');
const SHAPES = ['完美香蕉','倔强石头','泥石流','棉花糖','玉米粒','冰淇淋','神秘生物'].map((name,i)=>({id:i+1,name,code:['banana','stone','debris','marshmallow','corn','icecream','mystery'][i]}));
const RARITY=[.6,.5,.4,.7,.5,.9,1];
function dayKeyOf(date,cutoff=4){return new Date(new Date(date).getTime()+(8-cutoff)*3600000).toISOString().slice(0,10);}
function addDays(day,n){return new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
function weekKeyOf(day){const d=new Date(day+'T00:00:00Z');return addDays(day,-((d.getUTCDay()+6)%7));}
function dayStart(day){return new Date(day+'T04:00:00+08:00');}
function reportWindow(date){const d=new Date(new Date(date).getTime()+8*3600000);const day=d.toISOString().slice(0,10);let end=new Date(addDays(day,-d.getUTCDay())+'T20:00:00+08:00');if(end>new Date(date))end=new Date(+end-7*86400000);return {start:new Date(+end-7*86400000),end,key:end.toISOString().slice(0,10)};}
function rescueAvailable(user,now){if(!user.lastRecordDay||user.streak<1)return false;const broken=+dayStart(addDays(user.lastRecordDay,2));return +now>=broken&&+now<broken+86400000&&(!user.rescueUsedAt||+now-+new Date(user.rescueUsedAt)>=30*86400000);}
function visibleStreak(user,now){return user.lastRecordDay&&user.lastRecordDay>=addDays(dayKeyOf(now),-1)?user.streak:0;}
function teamIndex(members,fullAttendance){if(!members.length)return {s:0,k:1,memberScores:[],fullAttendance:false};const k=1+.02*Math.min(...members.map(m=>Math.min(m.streak,10)));const scores=members.map(m=>({...m,m:100*(.3*m.A+.25*m.R+.2*m.I+.15*m.D+.1*m.C)}));return {s:Math.min(128,Math.round((scores.reduce((a,b)=>a+b.m,0)/scores.length*k+(fullAttendance?8:0))*100)/100),k,memberScores:scores,fullAttendance};}
const PERSONAL=[0,100,300,700,1500,3000],TEAM=[0,400,700,1000,1300,1700];
function tierOf(kind,value){const a=kind==='personal'?PERSONAL:TEAM;const n=kind==='personal'?['青铜蹲坑','白银小马扎','黄金坐便器','铂金智能盖','钻石黄金马桶','王者屁屁']:['纸糊','青铜隔间','白银马桶','黄金水箱','铂金便座','王者坑位'];let i=a.length-1;while(i>0&&value<a[i])i--;return {name:n[i],code:i,next:a[i+1]||null,progress:i===a.length-1?1:(value-a[i])/(a[i+1]-a[i])};}
function persona(answers){if(!Array.isArray(answers)||answers.length!==8||answers.some((a,i)=>!Number.isInteger(a)||a<0||a>=content.questions[i].options.length))throw Error('请选择全部题目');const scores=Array(8).fill(0);answers.forEach((a,i)=>scores[content.questions[i].weights[a]]+=i===0?2:1);const win=scores.indexOf(Math.max(...scores));return {...content.personas[win],bars:['早起','规律','随性','社交','专注'].map((name,i)=>({name,value:Math.min(100,20+scores[[0,4,5,6,3][i]]*20)})),traits:['日常由自己定义','记录只是小小仪式','有人陪着也不错']};}
function crest(seed){let x=(seed+1)*2654435761>>>0;const cells=[];for(let y=0;y<12;y++)for(let col=0;col<6;col++){x^=x<<13;x^=x>>>17;x^=x<<5;if((x>>>0)%3===0){cells.push([col,y],[11-col,y]);}}return {cells,seed};}
module.exports={content,SHAPES,RARITY,dayKeyOf,addDays,weekKeyOf,dayStart,reportWindow,rescueAvailable,visibleStreak,teamIndex,tierOf,persona,crest};

const personaV2Content = require('./persona-v2.json');
function personaV2(answers) {
 if(!Array.isArray(answers)||answers.length!==12||answers.some(a=>a!==0&&a!==1))throw Error('请完成12道题');
 const sums=[0,0,0,0];answers.forEach((a,i)=>sums[personaV2Content.questions[i].axis]+=a);
 const bits=sums.map(n=>n>=2?1:0);const index=bits.reduce((n,b)=>n*2+b,0);const type=personaV2Content.types[index];
 return {version:personaV2Content.version,typeCode:bits.map((b,i)=>personaV2Content.axes[i].letters[b]).join(''),typeName:type.typeName,tagline:type.tagline,bestBuddy:personaV2Content.types[type.buddyIndex].typeName,matching:type.matching,bars:sums.map((n,i)=>({name:personaV2Content.axes[i].name,value:Math.round((3-n)/3*100)})),traits:['只是一点日常娱乐','相处方式可以慢慢磨合','今天的答案不定义永远的你']};
}
module.exports.personaV2=personaV2;
module.exports.personaV2Content=personaV2Content;

module.exports.homeCopy=require('./home-copy-v2.json');

const SHAPE_VARIANTS = require('./shape-variants-v1.json').items;
function shapeLook(shape, variant) { return SHAPE_VARIANTS.find(v => v.id === variant && v.shape === shape) || SHAPES[shape - 1] || SHAPES[6]; }
module.exports.SHAPE_VARIANTS = SHAPE_VARIANTS;
module.exports.shapeLook = shapeLook;
