const { chromium } = require('playwright');
const I=require('./icon-concepts.cjs');
const full=I.owl;
// split: defs+rect (bg), stars, owl motif (starts at the body path)
const iBody=full.indexOf('<path d="M 512 210');
const bgPart=full.slice(0, full.indexOf('<rect')+full.slice(full.indexOf('<rect')).indexOf('/>')+2);
const stars=full.slice(bgPart.length, iBody);
const owl=full.slice(iBody);
const mono=owl.replace(/fill="#F1ECFF"/g,'fill="#fff"').replace(/fill="#(?!F1ECFF)[0-9A-Fa-f]{6}"/g,'fill="#000"').replace(/<circle cx="(410|614|440|624)"[^>]*fill="#000"\/>/g,'');
const scaled=(body,s)=>`<g transform="translate(512 545) scale(${s}) translate(-512 -545)">${body}</g>`;
const files=[
 ['icon.png',1024,full,false],
 ['android-icon-background.png',512,bgPart+stars,false],
 ['android-icon-foreground.png',512,scaled(owl,0.62),true],
 ['android-icon-monochrome.png',432,scaled(mono,0.62),true],
 ['splash-icon.png',1024,`<g transform="translate(512 512) scale(0.8) translate(-512 -512)"><clipPath id="r"><rect x="0" y="0" width="1024" height="1024" rx="230"/></clipPath><g clip-path="url(#r)">${full}</g></g>`,true],
 ['favicon.png',48,full,false],
];
(async()=>{const b=await chromium.launch();
 for(const [n,sz,body,t] of files){const pg=await b.newPage({viewport:{width:sz,height:sz}});
  await pg.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}" viewBox="0 0 1024 1024">${body}</svg></body></html>`);
  await pg.screenshot({path:'out/'+n,omitBackground:t});await pg.close();}
 await b.close();})();
