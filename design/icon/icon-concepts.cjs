// Four icon concepts, each a 1024x1024 SVG body.
const grad=(id,a,b,c)=>`<linearGradient id="${id}" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${a}"/>${c?`<stop offset="0.55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/>`:`<stop offset="1" stop-color="${b}"/>`}</linearGradient>`;
const star=(x,y,r,f,o=1)=>`<path d="M ${x} ${y-r} Q ${x+r*0.18} ${y-r*0.18} ${x+r} ${y} Q ${x+r*0.18} ${y+r*0.18} ${x} ${y+r} Q ${x-r*0.18} ${y+r*0.18} ${x-r} ${y} Q ${x-r*0.18} ${y-r*0.18} ${x} ${y-r} Z" fill="${f}" opacity="${o}"/>`;
const I = {
// A: baby dragon peeking over an open book
dragon: `<defs>${grad('g','#6C5CE7','#A66CFF','#FF9EC7')}</defs><rect width="1024" height="1024" fill="url(#g)"/>
 ${star(210,220,46,'#FFF4C7')}${star(820,300,30,'#FFF4C7',.9)}<circle cx="760" cy="170" r="12" fill="#FFF4C7"/>
 <!-- horns -->
 <path d="M 395 330 L 360 215 L 450 300 Z" fill="#FFD37A"/><path d="M 629 330 L 664 215 L 574 300 Z" fill="#FFD37A"/>
 <!-- head -->
 <ellipse cx="512" cy="470" rx="210" ry="190" fill="#7EDC9A"/>
 <ellipse cx="512" cy="540" rx="130" ry="85" fill="#B8F0C8"/>
 <circle cx="470" cy="545" r="12" fill="#3E8E5A"/><circle cx="554" cy="545" r="12" fill="#3E8E5A"/>
 <circle cx="430" cy="440" r="44" fill="#fff"/><circle cx="594" cy="440" r="44" fill="#fff"/>
 <circle cx="440" cy="448" r="26" fill="#2B2547"/><circle cx="604" cy="448" r="26" fill="#2B2547"/>
 <circle cx="450" cy="436" r="9" fill="#fff"/><circle cx="614" cy="436" r="9" fill="#fff"/>
 <ellipse cx="365" cy="510" rx="26" ry="16" fill="#FF9EC7" opacity=".8"/><ellipse cx="659" cy="510" rx="26" ry="16" fill="#FF9EC7" opacity=".8"/>
 <!-- paws -->
 <ellipse cx="380" cy="640" rx="52" ry="36" fill="#7EDC9A"/><ellipse cx="644" cy="640" rx="52" ry="36" fill="#7EDC9A"/>
 <!-- book -->
 <path d="M 512 650 C 430 610 300 600 190 630 L 190 850 C 300 822 430 830 512 875 Z" fill="#fff"/>
 <path d="M 512 650 C 594 610 724 600 834 630 L 834 850 C 724 822 594 830 512 875 Z" fill="#F1ECFF"/>
 <path d="M 512 650 L 512 875" stroke="#C9BEF7" stroke-width="10" stroke-linecap="round"/>
 <ellipse cx="380" cy="640" rx="52" ry="36" fill="#7EDC9A"/><ellipse cx="644" cy="640" rx="52" ry="36" fill="#7EDC9A"/>`,
// B: sleepy smiling moon in a nightcap
moon: `<defs>${grad('g','#1F2A6B','#4B3CA8','#8E5BC9')}</defs><rect width="1024" height="1024" fill="url(#g)"/>
 ${star(220,250,40,'#FFF4C7')}${star(800,760,34,'#FFF4C7',.9)}${star(290,800,22,'#FFF4C7',.8)}<circle cx="190" cy="560" r="10" fill="#FFF4C7"/><circle cx="860" cy="520" r="8" fill="#FFF4C7"/>
 <path d="M 600 210 A 300 300 0 1 0 760 760 A 250 250 0 1 1 600 210 Z" fill="#FFD66B"/>
 <!-- nightcap -->
 <path d="M 470 245 C 560 150 720 120 820 190 C 760 200 720 230 700 290 Z" fill="#FF7FA8"/>
 <path d="M 455 260 C 540 225 640 240 710 300" stroke="#fff" stroke-width="34" stroke-linecap="round" fill="none"/>
 <circle cx="835" cy="195" r="40" fill="#fff"/>
 <!-- face -->
 <path d="M 430 500 q 35 30 70 0" stroke="#5A3A1A" stroke-width="16" stroke-linecap="round" fill="none"/>
 <path d="M 440 620 q 50 45 100 0" stroke="#5A3A1A" stroke-width="16" stroke-linecap="round" fill="none"/>
 <ellipse cx="420" cy="570" rx="34" ry="20" fill="#FF9E7A" opacity=".7"/>
 <text x="620" y="470" font-family="Arial Rounded MT Bold, Arial" font-weight="800" font-size="80" fill="#fff" opacity=".9">z</text>
 <text x="680" y="400" font-family="Arial Rounded MT Bold, Arial" font-weight="800" font-size="56" fill="#fff" opacity=".75">z</text>`,
// C: magic book that shoots a rainbow + stars
rainbow: `<defs>${grad('g','#FFB86B','#FF7FA8','#B86CFF')}</defs><rect width="1024" height="1024" fill="url(#g)"/>
 ${['#FF5E7A','#FFB23F','#FFE45C','#5FD68A','#4FB3FF','#9B7BFF'].map((c,i)=>`<path d="M ${300+i*22} 640 C ${300+i*22} ${360-i*10} ${560-i*0} ${220+i*22} ${800-i*14} ${250+i*22}" stroke="${c}" stroke-width="24" fill="none" stroke-linecap="round"/>`).join('')}
 ${star(820,210,70,'#FFF7D6')}${star(700,140,26,'#fff',.9)}${star(880,360,24,'#fff',.9)}
 <g transform="rotate(-8 512 720)">
 <path d="M 512 620 C 430 580 290 570 170 600 L 170 840 C 290 812 430 820 512 870 Z" fill="#fff"/>
 <path d="M 512 620 C 594 580 734 570 854 600 L 854 840 C 734 812 594 820 512 870 Z" fill="#FFF3F8"/>
 <path d="M 170 840 C 290 812 430 820 512 870 C 594 820 734 812 854 840 L 854 870 C 734 842 594 850 512 900 C 430 850 290 842 170 870 Z" fill="#6C5CE7"/>
 <path d="M 512 620 L 512 870" stroke="#E6D7F5" stroke-width="10"/></g>`,
// D: owl in pyjamas reading (round, very kid)
owl: `<defs>${grad('g','#3DC1D3','#5B8DEF','#6C5CE7')}</defs><rect width="1024" height="1024" fill="url(#g)"/>
 ${star(200,200,36,'#FFF4C7')}${star(840,230,28,'#FFF4C7')}<circle cx="860" cy="420" r="10" fill="#FFF4C7"/>
 <path d="M 512 210 C 700 210 780 360 780 560 C 780 780 660 880 512 880 C 364 880 244 780 244 560 C 244 360 324 210 512 210 Z" fill="#FFB26B"/>
 <path d="M 330 250 L 300 150 L 410 220 Z" fill="#FFB26B"/><path d="M 694 250 L 724 150 L 614 220 Z" fill="#FFB26B"/>
 <ellipse cx="512" cy="640" rx="190" ry="200" fill="#FFE3C2"/>
 <circle cx="410" cy="420" r="100" fill="#fff"/><circle cx="614" cy="420" r="100" fill="#fff"/>
 <circle cx="420" cy="430" r="52" fill="#2B2547"/><circle cx="604" cy="430" r="52" fill="#2B2547"/>
 <circle cx="440" cy="408" r="18" fill="#fff"/><circle cx="624" cy="408" r="18" fill="#fff"/>
 <path d="M 482 520 L 542 520 L 512 570 Z" fill="#FF8A3D"/>
 <ellipse cx="335" cy="545" rx="30" ry="18" fill="#FF8FA8" opacity=".7"/><ellipse cx="689" cy="545" rx="30" ry="18" fill="#FF8FA8" opacity=".7"/>
 <path d="M 512 680 C 450 650 360 645 290 665 L 290 820 C 360 802 450 808 512 840 Z" fill="#fff"/>
 <path d="M 512 680 C 574 650 664 645 734 665 L 734 820 C 664 802 574 808 512 840 Z" fill="#F1ECFF"/>
 <ellipse cx="300" cy="720" rx="48" ry="34" fill="#FFB26B"/><ellipse cx="724" cy="720" rx="48" ry="34" fill="#FFB26B"/>`,
};
module.exports=I;
if (require.main===module){
const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();
 const names=Object.keys(I), labels={dragon:'A · Baby dragon',moon:'B · Sleepy moon',rainbow:'C · Rainbow book',owl:'D · Bedtime owl'};
 for(const n of names){const pg=await b.newPage({viewport:{width:1024,height:1024}});await pg.setContent(`<body style="margin:0"><svg width="1024" height="1024" viewBox="0 0 1024 1024">${I[n]}</svg></body>`);await pg.screenshot({path:`${n}.png`});await pg.close();}
 const fs=require('fs');
 const cell=n=>{const d=fs.readFileSync(`${n}.png`).toString('base64');return `<div style="text-align:center"><img src="data:image/png;base64,${d}" style="width:300px;height:300px;border-radius:68px;box-shadow:0 12px 30px rgba(0,0,0,.18)"><div style="margin-top:14px;display:flex;gap:14px;justify-content:center;align-items:center"><img src="data:image/png;base64,${d}" style="width:60px;border-radius:14px"><img src="data:image/png;base64,${d}" style="width:32px;border-radius:7px"><img src="data:image/png;base64,${d}" style="width:16px;border-radius:3px"></div><div style="font:600 26px system-ui;margin-top:12px;color:#1C1C1E">${labels[n]}</div></div>`};
 const pg=await b.newPage({viewport:{width:1460,height:520},deviceScaleFactor:2});
 await pg.setContent(`<body style="margin:0;background:#F2F2F7;display:flex;gap:40px;padding:40px;justify-content:center">${names.map(cell).join('')}</body>`);
 await pg.screenshot({path:'options.png'});await b.close();})();}
