const { chromium } = require('playwright');
// Motif drawn in a 1024 box, centred around (512,540).
const motif = (mono) => {
  const page = mono ? '#000' : '#FFFFFF', page2 = mono ? '#000' : '#F3EEFF', spine = mono ? 'none' : '#C9BEF7';
  const moon = mono ? '#000' : '#FFE29A', star = mono ? '#000' : '#FFF4C7';
  return `
  <g>
    <!-- glow -->
    ${mono ? '' : '<circle cx="512" cy="420" r="230" fill="#FFFFFF" opacity="0.10"/>'}
    <!-- moon -->
    <path d="M 560 250 a 120 120 0 1 0 110 170 a 96 96 0 1 1 -110 -170 Z" fill="${moon}"/>
    <!-- sparkles -->
    <path d="M 380 300 l 14 34 l 34 14 l -34 14 l -14 34 l -14 -34 l -34 -14 l 34 -14 Z" fill="${star}"/>
    <path d="M 700 230 l 9 22 l 22 9 l -22 9 l -9 22 l -9 -22 l -22 -9 l 22 -9 Z" fill="${star}"/>
    <circle cx="460" cy="230" r="10" fill="${star}"/>
    <!-- open book -->
    <path d="M 512 560 C 440 520 330 512 232 540 L 232 760 C 330 732 440 740 512 790 Z" fill="${page}"/>
    <path d="M 512 560 C 584 520 694 512 792 540 L 792 760 C 694 732 584 740 512 790 Z" fill="${page2}"/>
    ${mono ? '' : '<path d="M 512 560 L 512 790" stroke="'+spine+'" stroke-width="8" stroke-linecap="round"/>'}
    ${mono ? '' : `<g fill="none" stroke="#C9BEF7" stroke-width="10" stroke-linecap="round" opacity="0.9">
      <path d="M 290 600 C 350 586 410 588 460 606"/><path d="M 290 650 C 350 636 410 638 460 656"/><path d="M 290 700 C 340 688 390 690 430 702"/>
      <path d="M 564 606 C 614 588 674 586 734 600"/><path d="M 564 656 C 614 638 674 636 734 650"/></g>`}
  </g>`;
};
const bg = `<defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#4A3FC9"/><stop offset="0.6" stop-color="#7B5FE0"/><stop offset="1" stop-color="#F59BB8"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/>`;
const files = [
  ['icon.png', 1024, `${bg}${motif(false)}`, false],
  ['android-icon-background.png', 512, bg, false],
  // adaptive foreground: motif scaled into the 66% safe zone, transparent
  ['android-icon-foreground.png', 512, `<g transform="translate(512 512) scale(0.62) translate(-512 -512)">${motif(false)}</g>`, true],
  ['android-icon-monochrome.png', 432, `<g transform="translate(512 512) scale(0.62) translate(-512 -512)">${motif(true)}</g>`, true],
  ['splash-icon.png', 1024, `<g transform="translate(512 512) scale(0.8) translate(-512 -512)"><rect x="112" y="112" width="800" height="800" rx="180" fill="url(#g)"/>${motif(false)}</g><defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#4A3FC9"/><stop offset="0.6" stop-color="#7B5FE0"/><stop offset="1" stop-color="#F59BB8"/></linearGradient></defs>`, true],
  ['favicon.png', 48, `${bg}${motif(false)}`, false],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, size, body, transparent] of files) {
    const pg = await b.newPage({ viewport: { width: size, height: size } });
    await pg.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg></body></html>`);
    await pg.screenshot({ path: name, omitBackground: transparent });
    await pg.close();
  }
  await b.close();
})();
