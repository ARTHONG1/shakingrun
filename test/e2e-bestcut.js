// playwright-cli run-code --filename=test/e2e-bestcut.js · 교사 창에서 결승 전후를 확인한다.
async page => {
  const base = 'http://localhost:5180/';
  const label = base.startsWith('http:') ? 'local' : 'live';
  const log = [], errors = [];
  for (const calm of [false,true]) {
    const ctx = await page.context().browser().newContext({viewport:{width:1280,height:720},
      reducedMotion:calm ? 'reduce' : 'no-preference'});
    try {
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(e.message));
      const shot = name => p.screenshot({path:`.playwright-cli/cut-${label}-${calm?'calm':'motion'}-${name}.jpg`,quality:94});
      await p.goto(`${base}?demo&mode=${calm?'solo':'team'}&n=${calm?1:40}&teams=8&items=1`);
      await p.getByRole('button',{name:'시범 경기 시작'}).click();
      await p.evaluate(calm => {
        const {sim,items} = __game;
        if (__game.director.reduced !== calm) throw Error('편안한 시점 설정 오류');
        sim.duration = 15;
        if (calm) sim.online = true; // 입력 없는 경기, 마지막 기록도 비운다.
        window.delivered = 0;
        items.listen(e => { if (e.type === 'gift') window.delivered = e.gifts.length; });
        sim.resume('race',calm ? 13 : 6);
      },calm);
      if (calm) {
        await p.waitForFunction(() => __game.sim.stateTime > 13.25);
        await p.evaluate(() => { __game.highlights.reset(); __game.sim.stateTime = 15; });
      } else {
        await p.waitForFunction(() => window.delivered === 40,null,{timeout:6000});
        await shot('gift');
        await p.locator('#movie[data-phase=photo]').waitFor({timeout:12000});
      }
      const title = p.locator('#movie[data-phase=freeze] .finish-print b');
      await title.waitFor({timeout:4000});
      if (await title.innerText() !== '오늘의 베스트컷') throw Error('베스트컷 제목 누락');
      await p.waitForFunction(() => __game.sim.stateTime > 1.1);
      await shot('freeze');
      await p.locator('#podium.show #reviewCut').click({timeout:17000});
      const dialog = p.getByRole('dialog',{name:'오늘의 베스트컷'});
      await dialog.waitFor({timeout:3000});
      const image = await dialog.locator('canvas').evaluate(c => {
        const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const colors = new Set();
        for (let i=0;i<pixels.length;i+=400) colors.add(pixels[i]);
        return {size:[c.width,c.height],colors:colors.size};
      });
      if (image.colors < 32 || Math.max(...image.size) > 1920) throw Error('사진 캡처 이상');
      await shot('review');
      await dialog.getByRole('button',{name:'닫기'}).click();
      await p.locator('#btnReset').click();
      await p.waitForFunction(() => !document.querySelector('#reviewCut') && !document.querySelector('#bestCut canvas').width,null,{timeout:3000});
      log.push([calm ? '정지·기록 없음·편안한 시점' : '40명 팀전 선물·촬영',image]);
    } finally { await ctx.close(); }
  }
  if (errors.length) throw Error(errors.join());
  return log;
}
