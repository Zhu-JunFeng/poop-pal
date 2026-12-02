const { shapeLook } = require('../shared/index');
const { paintShape } = require('./shapes');
const { paintCharacter } = require('./mascot');
const { crest } = require('../shared/index');
const light = { paper: '#F7F8FA', ink: '#25242B', primary: '#F8E69A', lemon: '#F8E69A', muted: '#62636E' };
function wrap(ctx, text, x, y, width, size, lineHeight, maxLines) { ctx.font = `600 ${size}px sans-serif`; let line = '', lines = 0; for (const char of Array.from(text)) {
    if (ctx.measureText(line + char).width > width) {
        ctx.fillText(line, x, y + lines * lineHeight);
        line = char;
        lines++;
        if (lines >= maxLines)
            return;
    }
    else
        line += char;
} if (lines < maxLines)
    ctx.fillText(line, x, y + lines * lineHeight); }
function drawBean(ctx,x,y,pose='smug',skin,hat) { paintCharacter(ctx,pose,x-140,y-140,280,skin,hat); }
function drawShape(ctx, id) { paintShape(ctx, id, 270, 240, 216); }
async function draw(canvas, card) {
    if(card.kind==='personal')return drawPersonal(canvas,card);
    canvas.width = 750;
    canvas.height = 1000;
    const ctx = canvas.getContext('2d');
    const look=card.appearance||{},catalog=require('../shared/rewards-v1');
    const palette={...light,lemon:(catalog.items.find(x=>x.id===(card.kind==='report'?look.report:look.card))||{}).color||light.lemon};
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, 750, 1000);
    ctx.fillStyle = palette.ink;
    ctx.font = '600 24px sans-serif';
    ctx.fillText('通通派对  /  日常小事，认真庆祝', 48, 60);
    ctx.fillStyle = palette.lemon; ctx.fillRect(0, 92, 750, 370); ctx.fillStyle = palette.ink;
    const p = card.payload;
    wrap(ctx, p.title, 48, 164, 650, 54, 68, 2);
    if (p.crestSeed !== undefined) {
        ctx.fillStyle = palette.lemon;
        ctx.fillRect(267, 246, 216, 216);
        ctx.fillStyle = palette.ink;
        crest(p.crestSeed).cells.forEach(([x, y]) => ctx.fillRect(267 + x * 18, 246 + y * 18, 18, 18));
    }
    else if (p.shape) {
        drawShape(ctx, shapeLook(p.shape, p.shapeVariant).artId || p.shape);
    }
    else if(card.kind==='couple'){paintCharacter(ctx,'heart',180,230,210,look.skin,look.hat);paintCharacter(ctx,'buddy',380,230,210);}
    else {
        drawBean(ctx, 300, 330, card.kind==='buddy'?'heart':['achievement','tier','champion'].includes(card.kind)?'cheer':'smug',look.skin,look.hat);
    }
    if (p.crestSeed !== undefined || p.shape) paintCharacter(ctx, p.crestSeed !== undefined ? 'buddy' : 'hello', 530, 285, 145,look.skin,look.hat);
    ctx.fillStyle = palette.ink;
    if(card.kind==='report'&&look.report==='report-journal'){ctx.save();ctx.strokeStyle='#DDE6BD';ctx.lineWidth=1;for(let y=510;y<810;y+=55){ctx.beginPath();ctx.moveTo(45,y);ctx.lineTo(705,y);ctx.stroke();}ctx.restore();}
    if (card.kind === 'report') {
        const r = p.report;
        wrap(ctx, r.summary, 48, 485, 650, 30, 44, 2);
        r.awards.forEach((a, i) => wrap(ctx, `${a.name} · ${a.nickname}`, 48, 610 + i * 52, 650, 26, 40, 1));
    }
    else {
        wrap(ctx, p.text || '', 48, 505, 650, 34, 48, 3);
        if (p.stats) {
            ctx.font = '800 52px sans-serif';
            p.stats.forEach((v, i) => { ctx.fillText(String(v), 48 + i * 210, 720); ctx.font = '20px sans-serif'; ctx.fillText((card.kind === 'team' ? ['赛季积分'] : ['连续天数', '个人战力', '累计记录'])[i] || '', 48 + i * 210, 755); ctx.font = '800 52px sans-serif'; });
        }
    }
    if(p.caption){ctx.fillStyle=palette.muted;wrap(ctx,p.caption,48,778,650,20,26,1);}
    ctx.fillStyle = palette.ink;
    ctx.fillRect(48, 810, 654, 2);
    if (card.code.image) {
        const image = canvas.createImage();
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = 'data:image/png;base64,' + card.code.image; });
        ctx.drawImage(image, 538, 834, 160, 160);
    }
    else {
        ctx.strokeStyle = palette.muted;
        ctx.strokeRect(548, 844, 130, 130);
        ctx.fillStyle = palette.muted;
        wrap(ctx, '本地测试码', 558, 884, 110, 18, 28, 1);
        wrap(ctx, '不可扫描', 558, 912, 110, 18, 28, 1);
    }
    ctx.fillStyle = palette.muted;
    wrap(ctx, '今天，也要轻轻松松。', 48, 880, 440, 24, 36, 2);
    return canvas;
}
async function drawPersonal(canvas,card){
    canvas.width=750;canvas.height=1700;const ctx=canvas.getContext('2d'),r=card.payload.report;
    const date=s=>new Date(new Date(s).getTime()+8*3600000).toISOString().slice(0,16).replace('T',' ');
    ctx.fillStyle=light.paper;ctx.fillRect(0,0,750,1700);ctx.fillStyle=light.lemon;ctx.fillRect(0,0,750,420);ctx.fillStyle=light.ink;
    wrap(ctx,'通通派对 · '+r.period,48,70,650,26,34,1);wrap(ctx,r.title,48,150,650,52,66,2);paintCharacter(ctx,'heart',470,170,220,(card.appearance||{}).skin,(card.appearance||{}).hat);
    wrap(ctx,date(r.from)+' 至 '+date(r.to),48,460,650,23,32,2);
    wrap(ctx,r.partial?'当前为部分年度记录，未覆盖完整一年。':'按注明区间生成的个人快照。',48,525,650,24,34,2);
    wrap(ctx,'记录 '+r.sampleCount+' 次  ·  留下痕迹 '+r.recordedDays+' 天',48,610,650,32,44,1);
    wrap(ctx,'计分 '+r.counted+' 次  ·  补记 '+r.backfills+' 次',48,665,650,24,34,1);
    r.shapes.forEach((item,i)=>{const y=720+i*80;paintShape(ctx,item.shape,48,y-38,65);ctx.fillStyle=light.lemon;ctx.fillRect(140,y-15,Math.max(2,r.sampleCount?item.count/r.sampleCount*430:2),20);ctx.fillStyle=light.ink;wrap(ctx,String(item.count)+' 次',600,y+4,100,24,32,1);});
    wrap(ctx,r.averageDurationSeconds===null?'时长尚未填写，无平均值。':'已填写时长 '+r.durationSamples+' 条，平均 '+r.averageDurationSeconds+' 秒。',48,1330,650,24,34,2);
    wrap(ctx,r.disclaimer,48,1400,650,23,32,2);wrap(ctx,'快照 '+date(r.snapshotAt),48,1490,430,22,30,2);
    if(card.code.image){const img=canvas.createImage();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src='data:image/png;base64,'+card.code.image;});ctx.drawImage(img,552,1500,150,150);}else{ctx.strokeStyle=light.muted;ctx.strokeRect(552,1500,150,150);wrap(ctx,'本地测试码',562,1550,130,20,30,1);wrap(ctx,'不可扫描',562,1590,130,20,30,1);}
    return canvas;
}
module.exports = { draw };
