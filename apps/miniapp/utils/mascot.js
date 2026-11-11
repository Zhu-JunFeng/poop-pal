// Original Tongtong v4.1 poop character artwork. SVG assets and Canvas use this same geometry.
const colors = { ink: '#82583F', yellow: '#D39B70', shade: '#BC8058', blue: '#E5BC96', blueShade: '#D5A47C', blueInk: '#91674C', face: '#4B3428', blush: '#EBA6AA', light: '#FFFBEA', pink: '#F3B8C7' };
function character(pose, skin,hat) {
    const blue = pose === 'buddy', fill = ({'skin-pink':'#DEA6AD','skin-cream':'#E5BC96','skin-cocoa':'#AF795D','skin-matcha':'#B7C49A','skin-lavender':'#C0A9CC','skin-peach':'#E9B399'}[skin]||(blue ? colors.blue : colors.yellow)), ink = blue ? colors.blueInk : colors.ink;
    const art = [];
    const path = (d, color = fill, stroke = ink, width = 2.4) => art.push({ kind: 'path', d, fill: color, stroke, width });
    const ellipse = (cx, cy, rx, ry, color, opacity = 1) => art.push({ kind: 'ellipse', cx, cy, rx, ry, fill: color, opacity });
    ellipse(140, 249, 76, 9, '#807767', .10);
    // Tiny feet and soft, short arms. No shoes or pointed extremities.
    path([['M',96,221],['C',89,230,88,241,101,244],['C',114,247,124,237,121,225],['Z']]);
    path([['M',163,225],['C',160,238,171,246,184,242],['C',197,238,189,226,183,220],['Z']]);
    if (pose === 'hello' || pose === 'cheer') {
        path([['M',63,158],['C',43,153,34,134,40,125],['C',47,118,55,126,59,135],['C',67,136,71,144,70,154],['Z']]);
    } else {
        path([['M',62,160],['C',41,158,37,175,48,181],['C',58,185,66,175,69,168],['Z']]);
    }
    if (pose === 'cheer') {
        path([['M',216,158],['C',236,153,245,134,239,125],['C',232,118,224,126,220,135],['C',212,136,208,144,209,154],['Z']]);
    } else {
        path([['M',217,161],['C',239,160,244,176,231,182],['C',221,186,213,175,211,168],['Z']]);
    }
    // Three stacked coils, a curled tip and a broad base: recognisable even in silhouette.
    path([['M',65,161],['C',45,169,36,188,45,208],['C',52,231,90,238,140,236],['C',190,238,228,231,236,210],['C',244,188,229,166,213,161],['C',231,142,215,118,191,111],['C',202,92,184,73,164,68],['C',151,62,148,49,155,34],['C',125,35,121,59,115,68],['C',89,70,75,91,86,110],['C',58,120,50,143,65,161],['Z']]);
    path([['M',48,203],['C',85,230,197,233,233,201],['C',228,228,194,239,140,234],['C',91,239,55,225,48,203],['Z']], blue ? colors.blueShade : colors.shade, null);
    // Short coil creases stay away from the eyes and mouth.
    path([['M',86,110],['C',112,120,160,120,185,112]],null,ink,2.4);
    path([['M',65,161],['Q',77,167,92,166],['M',190,166],['Q',204,167,213,161]],null,ink,2.4);
    path([['M',99,93],['Q',104,83,116,81]],null,colors.light,5);
    path([['M',63,190],['Q',64,181,71,177]],null,colors.light,5);
    ellipse(94,174,15,8,colors.blush,.55); ellipse(185,174,15,8,colors.blush,.55);
    const face = colors.face;
    if (pose === 'sleep') {
        path([['M',104,153],['Q',114,160,123,153],['M',157,153],['Q',166,160,175,153]],null,face,3.2);
        ellipse(140,180,4,5,face);
    } else if (pose === 'smug' || pose === 'cheer' || pose === 'heart') {
        path([['M',103,155],['Q',113,141,124,155],['M',156,155],['Q',166,141,177,155]],null,face,3.2);
        if(pose==='cheer') {
            path([['M',127,175],['Q',140,178,153,175],['C',152,195,129,195,127,175],['Z']],face,null);
            ellipse(140,186,7,3.5,colors.pink);
        } else path([['M',130,176],['Q',134,183,140,177],['Q',146,183,150,176]],null,face,2.8);
    } else {
        ellipse(114,154,6.2,8,face); ellipse(166,154,6.2,8,face);
        ellipse(112,151,2,2,colors.light); ellipse(164,151,2,2,colors.light);
        if(pose==='wonder') ellipse(140,179,4.5,5.5,face);
        else path([['M',131,176],['Q',135,183,140,177],['Q',145,183,149,176]],null,face,2.8);
    }
    if(pose==='cool') {
        path([['M',99,145],['Q',112,141,128,145],['L',126,158],['Q',113,169,102,158],['Z']],'#CAE6F4',face,2.2);
        path([['M',152,145],['Q',166,141,181,145],['L',178,158],['Q',166,169,155,158],['Z']],'#CAE6F4',face,2.2);
        path([['M',128,148],['Q',140,144,152,148]],null,face,2.2);
    }
    if(pose==='heart') path([['M',220,80],['C',206,61,185,83,220,104],['C',254,82,233,61,220,80],['Z']],colors.pink,null);
    if(pose==='hello'||pose==='cheer') {
        path([['M',221,68],['L',223,76],['L',231,78],['L',223,80],['L',221,88],['L',219,80],['L',211,78],['L',219,76],['Z']],colors.pink,null);
    }
    if(pose==='buddy') { path([['M',189,108],['Q',201,98,204,113],['Q',218,104,218,119],['Q',204,128,204,116],['Q',193,124,189,108],['Z']], '#CAE6F4', '#607D92', 1.8); }
    if(hat==='hat-beret'){
        path([['M',139,49],['C',143,30,177,22,192,37],['C',205,48,186,58,163,56],['Z']],'#B7D8C4',ink,2.4);
        path([['M',144,49],['Q',168,60,193,47]],null,ink,2.4);
        path([['M',172,30],['Q',170,22,177,21]],null,ink,3);
    }
    if(hat==='hat-flower'){
        path([['M',168,65],['Q',177,48,184,41]],null,'#78916D',3);
        for(const [cx,cy] of [[178,29],[190,31],[197,42],[187,50],[176,44]])ellipse(cx,cy,9,9,'#F3B8C7');
        ellipse(185,40,7,7,'#F8E69A');
    }
    return art;
}
function paintCharacter(ctx,pose,x,y,size,skin,hat) {
    ctx.save(); ctx.translate(x,y); ctx.scale(size/280,size/280);ctx.lineCap='round';ctx.lineJoin='round';
    character(pose,skin,hat).forEach(shape=>{
        ctx.globalAlpha=shape.opacity === undefined ? 1 : shape.opacity;ctx.beginPath();
        if(shape.kind==='ellipse') ctx.ellipse(shape.cx,shape.cy,shape.rx,shape.ry,0,0,Math.PI*2);
        else shape.d.forEach(([op,...args])=>{const method={M:'moveTo',L:'lineTo',C:'bezierCurveTo',Q:'quadraticCurveTo',Z:'closePath'}[op];ctx[method](...args);});
        if(shape.fill){ctx.fillStyle=shape.fill;ctx.fill();}if(shape.stroke){ctx.strokeStyle=shape.stroke;ctx.lineWidth=shape.width;ctx.stroke();}
    });ctx.restore();
}
module.exports={character,paintCharacter};
