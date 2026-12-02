// Original record artwork, in a 120 × 120 coordinate space. SVG and Canvas share every path.
const palette = { body: '#D39B70', light: '#E5BC96', ink: '#82583F', face: '#4B3428', blush: '#EBA6AA' };
function shapeArt(id) {
    const art = [];
    const path = (d, fill = palette.body, stroke = palette.ink, width = 2.8) => art.push({ d, fill, stroke, width });
    const oval = (x,y,rx,ry,fill,stroke=null) => path([['M',x-rx,y],['C',x-rx,y-ry*1.333,x+rx,y-ry*1.333,x+rx,y],['C',x+rx,y+ry*1.333,x-rx,y+ry*1.333,x-rx,y],['Z']],fill,stroke);
    const crease = d => path(d,null,palette.ink,2.2);
    let face = [60,72];
    switch (id) {
    case 1:
        path([['M',35,23],['C',49,19,55,31,51,44],['C',44,67,58,79,78,68],['C',91,61,104,67,101,80],['C',98,100,64,108,43,95],['C',18,80,16,50,23,32],['Q',26,25,35,23],['Z']]);
        crease([['M',24,48],['Q',33,54,47,50],['M',27,72],['Q',34,78,44,75],['M',66,99],['Q',72,90,69,80]]); face=[57,85]; break;
    case 2:
        oval(46,39,18,17,palette.light,palette.ink); oval(79,52,18,19,palette.body,palette.ink);
        oval(35,80,20,19,palette.body,palette.ink); oval(77,88,21,18,palette.light,palette.ink); face=[35,80]; break;
    case 3:
        path([['M',14,86],['C',9,76,20,69,32,67],['C',22,56,40,48,49,48],['C',43,36,60,29,69,29],['C',62,42,83,42,88,54],['Q',93,61,88,66],['C',111,67,114,85,104,93],['C',90,104,28,104,14,86],['Z']]);
        crease([['M',49,48],['Q',64,55,80,52],['M',32,67],['Q',47,73,58,68],['M',89,88],['Q',98,88,103,84]]); face=[67,83]; break;
    case 4:
        path([['M',27,57],['C',17,36,39,25,52,36],['C',63,18,88,30,86,47],['C',108,47,113,72,99,82],['C',103,103,75,111,61,99],['C',44,112,20,99,24,83],['C',10,77,13,61,27,57],['Z']],palette.light);
        crease([['M',27,57],['Q',40,53,43,65],['M',52,36],['Q',60,43,58,50],['M',86,47],['Q',78,49,78,57],['M',61,99],['Q',63,90,57,88]]); face=[63,72]; break;
    case 5:
        path([['M',49,20],['C',68,15,87,30,83,47],['L',76,87],['C',73,106,43,109,34,92],['C',27,80,35,65,34,52],['C',31,36,34,24,49,20],['Z']]);
        oval(49,37,5,7,'#F8E69A'); oval(70,48,4,6,'#F8E69A'); oval(44,85,4,6,'#F8E69A'); oval(65,92,4,5,'#F8E69A'); face=[57,65]; break;
    case 6:
        path([['M',29,66],['C',19,54,28,43,42,40],['C',36,28,49,24,55,21],['Q',65,17,65,9],['C',80,17,69,30,81,38],['C',96,43,101,57,92,66],['C',113,77,108,96,91,101],['C',74,107,42,107,25,101],['C',8,95,8,76,29,66],['Z']]);
        crease([['M',42,40],['Q',58,47,77,41],['M',29,66],['Q',44,72,52,67],['M',83,68],['Q',90,69,92,66]]); face=[61,84]; break;
    case 8:
        path([['M',24,35],['C',29,23,44,25,44,38],['C',39,66,61,83,84,62],['C',96,52,108,64,100,78],['C',77,111,30,99,20,70],['Q',14,49,24,35],['Z']]);
        crease([['M',21,56],['Q',29,61,42,56],['M',39,88],['Q',47,86,48,77]]); face=[66,85]; break;
    case 9:
        oval(38,84,24,21,palette.body,palette.ink); oval(81,84,23,21,palette.light,palette.ink); oval(59,49,24,23,palette.body,palette.ink); face=[59,49]; break;
    case 10:
        path([['M',13,82],['C',12,72,25,69,34,70],['C',30,58,48,53,57,59],['C',69,45,87,57,86,69],['C',105,66,116,83,102,92],['C',83,104,19,103,13,82],['Z']]);
        crease([['M',34,70],['Q',48,78,58,69],['M',79,81],['Q',91,87,102,81]]); face=[59,85]; break;
    case 11:
        path([['M',19,65],['C',13,45,32,38,43,44],['C',43,22,75,24,78,43],['C',101,32,112,56,99,72],['C',111,89,91,107,76,99],['C',59,114,40,102,40,94],['C',19,104,7,79,19,65],['Z']],palette.light);
        crease([['M',43,44],['Q',53,48,51,58],['M',78,43],['Q',72,55,80,61],['M',40,94],['Q',46,86,38,78]]); face=[63,76]; break;
    case 12:
        path([['M',29,49],['C',38,24,80,24,94,46],['C',108,67,92,99,68,102],['C',38,110,16,87,26,68],['C',31,57,45,62,45,73],['C',45,89,76,90,79,68],['C',82,47,57,43,50,57],['C',42,70,23,63,29,49],['Z']]);
        oval(43,43,4,6,'#F8E69A'); oval(90,60,4,6,'#F8E69A'); oval(63,96,5,3,'#F8E69A'); face=[57,72]; break;
    case 13:
        path([['M',28,70],['C',19,56,31,45,45,44],['C',35,29,58,23,71,14],['Q',78,12,83,17],['C',70,24,72,31,84,41],['C',98,50,96,61,89,70],['C',113,80,104,102,85,105],['L',33,105],['C',10,103,8,79,28,70],['Z']]);
        crease([['M',45,44],['Q',64,51,84,41],['M',28,70],['Q',59,79,89,70]]); face=[59,89]; break;
    case 14:
        path([['M',27,51],['C',16,27,47,20,59,42],['C',70,58,58,71,42,70],['C',28,70,34,91,52,84],['C',69,77,72,44,91,52],['C',107,59,91,90,82,97],['C',60,119,16,103,18,81],['C',18,66,34,57,46,58],['Q',50,48,43,45],['Q',33,58,27,51],['Z']]);
        face=[57,88]; path([['M',94,23],['C',95,14,108,15,108,23],['Q',108,28,101,32]],null,palette.ink,3); oval(101,39,2,2,palette.ink); break;
    default:
        path([['M',25,66],['C',15,53,28,39,44,43],['C',37,31,48,19,62,24],['C',58,36,81,34,83,48],['C',84,61,67,63,72,70],['C',90,59,106,72,100,88],['C',94,105,70,103,55,98],['C',35,108,16,98,18,85],['Q',18,73,25,66],['Z']]);
        crease([['M',44,43],['Q',53,51,63,47],['M',25,66],['Q',39,73,48,66]]); face=[49,85];
        path([['M',94,27],['C',95,17,110,18,109,27],['C',108,33,101,31,101,38]],null,palette.ink,3.5); oval(101,45,2,2,palette.ink);
    }
    const [x,y]=face;
    oval(x-15,y+5,5,3,palette.blush); oval(x+15,y+5,5,3,palette.blush);
    oval(x-9,y,2.7,3.2,palette.face); oval(x+9,y,2.7,3.2,palette.face);
    path([['M',x-3,y+7],['Q',x,y+10,x+3,y+7]],null,palette.face,1.8);
    return art;
}
function shapeSvg(id) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" stroke-linecap="round" stroke-linejoin="round">${shapeArt(id).map(s=>`<path d="${s.d.map(a=>a.join(' ')).join(' ')}" fill="${s.fill||'none'}" stroke="${s.stroke||'none'}" stroke-width="${s.width}"/>`).join('')}</svg>`;
}
function paintShape(ctx,id,x,y,size) {
    ctx.save(); ctx.translate(x,y); ctx.scale(size/120,size/120); ctx.lineCap='round'; ctx.lineJoin='round';
    shapeArt(id).forEach(s=>{ctx.beginPath(); s.d.forEach(([op,...args])=>ctx[{M:'moveTo',C:'bezierCurveTo',Q:'quadraticCurveTo',L:'lineTo',Z:'closePath'}[op]](...args));
        if(s.fill){ctx.fillStyle=s.fill;ctx.fill();} if(s.stroke){ctx.strokeStyle=s.stroke;ctx.lineWidth=s.width;ctx.stroke();}
    }); ctx.restore();
}
module.exports={shapeArt,shapeSvg,paintShape};
