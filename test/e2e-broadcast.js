// playwright-cli --raw run-code --filename=test/e2e-broadcast.js (개발 서버·별도 탭)
async page => {
  const base = 'http://localhost:5180/';
  const p = await page.context().newPage();
  const errors = [], log = [];
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async title => p.screenshot({ path:`.playwright-cli/festival-${title}.jpg`, quality:90, scale:'css' });
  const check = (ok, name) => { if (!ok) throw Error(name+' '+errors.join()); log.push(name); };
  const start = async (mode, n=40) => {
    await p.goto(`${base}?demo&n=${n}&items=0&mode=${mode}&teams=8`);
    await p.locator('#demoRun').click();
    await p.evaluate(() => {
      const {sim} = __game; sim.duration = 180; sim.resume('race',5);
    });
    await p.waitForFunction(()=> __game.sim.state === 'race' && !document.getElementById('watch').disabled);
  };
  const finish = async () => {
    await p.evaluate(() => {const s = __game.sim; s.stateTime = s.duration-.1;});
    await p.locator('#podium.show').waitFor({timeout:8000});
    check(await p.evaluate(()=> document.querySelector('#podium').getBoundingClientRect().top >= 0), '결과 패널 화면 안');
  };
  let prefs;
  try {
    await p.setViewportSize({width:1024,height:768});
    await start('solo');
    prefs = await p.evaluate(()=> ['sr_calm','sr_graphics'].map(k=>[k,localStorage.getItem(k)]));
    await p.locator('#broadcast summary').click();
    await p.locator('#graphics').selectOption('stable');
    await p.locator('#calm').check();
    check(await p.evaluate(()=> __game.director.reduced && __game.graphics.level>=3 && document.querySelector('#watch').options.length===41), '40명 선택·편안한 시점·안정 우선');
    await shot('settings');
    await p.locator('#watch').selectOption('40');
    await p.waitForFunction(()=> document.querySelector('#focusNames').textContent.includes(__game.sim.players[39].name),null,{timeout:5000});
    await shot('watch');
    await p.waitForFunction(()=> !__game.director.hold && __game.director.auto,null,{timeout:11000});
    check(await p.evaluate(()=>__game.director.shot!=='watch'), '6초 후 자동 복귀');
    await p.locator('#board .row:visible').first().evaluate(el => el.click());
    check(await p.evaluate(()=> __game.director.hold?.shot === 'watch'), '개인 순위표 비추기');
    await p.keyboard.press('3');
    check(await p.evaluate(()=> !__game.director.auto && !__game.director.hold),'수동 고정 우선');
    await p.keyboard.press('a');
    await p.locator('#broadcast summary').click();
    await p.locator('#calm').uncheck();
    await p.locator('#graphics').selectOption('auto');
    await p.keyboard.press('Escape');
    await p.setViewportSize({width:1920,height:1080});
    await p.waitForFunction(()=>__game.director.featured.length>0);
    await shot('solo');
    await finish();
    await p.waitForFunction(()=>__game.sim.stateTime>6);
    await shot('trophy');
    await p.locator('#btnReset').click();
    await p.waitForFunction(()=>__game.sim.state==='intro' && !document.querySelector('#podium.show'));
    check(await p.evaluate(()=>__game.scene.children.includes(__game.runners.group)), '재경기 선수 복원');
    await p.setViewportSize({width:3840,height:2160});
    await start('team');
    check(await p.evaluate(()=>{const c=__game.renderer.domElement;return c.width*c.height<=2800000 && __game.sim.squads.length===8;}),'4K 버퍼 상한·8팀');
    await p.locator('#teams .squad-row').last().evaluate(el=>el.click());
    check(await p.evaluate(()=>__game.director.hold?.shot==='watch'), '팀 순위표 비추기');
    await p.waitForFunction(()=>__game.director.featured.length>0);
    // 경기 시계만 앞당겨도 시범 선수의 흔들기 횟수는 늘지 않는다. 수상 조건부터 확인한다.
    await p.waitForFunction(() => __game.sim.players.every(r => r.localSteps >= 1), null, {timeout:15000});
    await shot('sled');
    await p.setViewportSize({width:1024,height:768});
    await finish();
    await p.locator('#skipCeremony').click();
    await p.waitForFunction(()=>__game.ceremony.skipped);
    const award = await p.locator('#podium .honor').innerText({timeout:3000});
    const teams = await p.evaluate(() => __game.sim.squads.map(t => t.name));
    check(award.includes('한마음상') && teams.every(name => award.includes(name)), '건너뛰기와 8팀 전원 한마음상');
    await shot('teams');
    await start('solo',1);
    await p.evaluate(()=>{__game.sim.online=true;__game.sim.players[0].localSteps=0;});
    await finish();
    check((await p.locator('#podium').innerText()).includes('완주'), '1명 0점 기념 무대');
    await shot('photo');
    check(!errors.length, '브라우저 오류 없음');
    return log;
  } finally {
    if (prefs) await p.evaluate(list=>list.forEach(([k,v])=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v)),prefs);
    await p.close();
  }
}
