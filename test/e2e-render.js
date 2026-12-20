// playwright-cli run-code --filename=test/e2e-render.js (Vite, 전경 창)
async page => {
  const errors = [];
  const onError = e => errors.push(e.message);
  const onLog = e => { if (e.type() === 'error') errors.push(e.text().slice(0,600)); };
  page.on('pageerror',onError); page.on('console',onLog);
  try {
    await page.bringToFront();
    await page.setViewportSize({width:1440,height:900});
    await page.goto('http://localhost:5180/?demo&n=40&items=0');
    await page.locator('#demoRun').click();
    await page.locator('#btnStart').click();
    await page.waitForFunction(() => window.__game.sim.state === 'race');
    const result = await page.evaluate(async () => {
      const {renderer, director, sim} = window.__game, {info} = renderer;
      const auto = info.autoReset, shots = [];
      info.autoReset = false;
      const frame = () => new Promise(requestAnimationFrame);
      try {
        for (const mode of ['chase','front','top','fpv']) {
          director.manual(mode);
          for(let i=0;i<35;i++) await frame();
          const timings=[], counts=[], triangles=[];
          let last=await frame();
          for(let i=0;i<120;i++) {
            info.reset();
            const now=await frame();
            timings.push(now-last); last=now;
            counts.push(info.render.calls); triangles.push(info.render.triangles);
          }
          const mean = xs => xs.reduce((a,b)=>a+b,0)/xs.length;
          shots.push({mode,fps:Math.round(1000/mean(timings)),p95ms:+timings.sort((a,b)=>a-b)[113].toFixed(1),calls:Math.round(mean(counts)),triangles:Math.round(mean(triangles)),pr:renderer.getPixelRatio()});
        }
        return {players:sim.players.length,shots};
      } finally { info.autoReset=auto; director.auto=true; }
    });
    if(errors.length || result.players!==40 || result.shots.some(x=>!x.triangles)) throw Error(JSON.stringify({errors,result}));
    // 아이템을 끈 비교 측정 이후 새 경기를 열어 산타 → 낙하 → 지급 → 사용까지 검사한다.
    await page.goto('http://localhost:5180/?demo&n=40&items=1');
    await page.locator('#demoRun').click();
    await page.locator('#btnStart').click();
    await page.waitForFunction(() => window.__game.director.shot === 'santa');
    result.santa = await page.evaluate(async () => {
      const {sim,fx,renderer} = window.__game;
      const times = [];
      let last, gifts=0, popups=0;
      while (sim.state === 'race' && sim.stateTime < 19) {
        const now = await new Promise(requestAnimationFrame);
        if (last) times.push(now-last);
        last = now;
        if (fx.box.count !== fx.ribbon.count) throw Error('리본과 상자 수 불일치');
        gifts = Math.max(gifts, fx.box.count);
        popups = Math.max(popups, fx.popups.list.filter(o => o.s.visible).length);
      }
      return {fps:Math.round(1000*times.length/times.reduce((a,b)=>a+b,0)),
        p95ms:+times.sort((a,b)=>a-b)[Math.ceil(times.length*0.95)-1].toFixed(1),
        gifts,popups,pr:renderer.getPixelRatio()};
    });
    if(errors.length || !result.santa.gifts || !result.santa.popups) throw Error(JSON.stringify({errors,result}));
    return result;
  } finally { page.off('pageerror',onError); page.off('console',onLog); }
}
