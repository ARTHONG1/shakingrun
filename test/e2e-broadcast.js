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
  const finish = async (skip=false) => {
    await p.evaluate(() => {const s = __game.sim; s.stateTime = s.duration;});
    await p.locator('#skipCeremony').waitFor({timeout:5000});
    check(await p.evaluate(()=>!document.querySelector('#podium.show') && !__game.runners.tags.visible && !__game.runners.ring.visible),'점수 확정 전 결과 숨김');
    if (skip) {
      await p.waitForFunction(()=>__game.ceremony.phase==='hero');
      await shot('team-hero');
      await p.locator('#skipCeremony').click();
    }
  };
  const results = async () => {
    await p.locator('#podium.show').waitFor({timeout:9000});
    check(await p.evaluate(()=>!__game.highlights.bytes && __game.ceremony.done), '사진·기록 버퍼 해제');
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
    // 시계를 건너뛰기 전 세 장면을 고를 연속 기록이 있어야 한다.
    await p.waitForFunction(()=>__game.highlights.tape.history[0] !== null,null,{timeout:15000});
    await shot('solo');
    const bytes = await p.evaluate(()=>__game.highlights.bytes);
    check(bytes>0 && bytes<8*1024*1024,'40명 기록 '+bytes+' bytes');
    // 점수 동률로 시험 경로가 바뀌지 않도록 경기 장면은 보존하고 최종 테스트 점수만 고정.
    await p.evaluate(()=>{const s=__game.sim;s.online=true;s.sorted.forEach((r,i)=>r.localSteps=80-i);});
    const requests = [];
    const watch = r=>requests.push(r.url()); p.on('request',watch);
    await finish(); await shot('intro');
    for (const rank of [3,2,1]) {
      await p.waitForFunction(n=>__game.ceremony.phase==='replay' && __game.ceremony.rank===n,rank,{timeout:6500});
      check(await p.evaluate(()=>document.querySelector('#movie .title').hidden && !document.querySelector('#podium.show')),'다시보기 중 미공개 '+rank);
      await p.waitForFunction(()=>document.querySelector('#movie .reprise div').style.transform.match(/0\.[23456]/));
      await shot('race-'+rank);
      await p.waitForFunction(n=>__game.ceremony.rank===n && !document.querySelector('#movie .title').hidden,rank,{timeout:5000});
      await p.waitForFunction(()=>document.querySelector('#movie .title').getAnimations({subtree:true}).length===0 || document.querySelector('#movie .title').getAnimations({subtree:true}).every(a=>a.playState==='finished'));
      const info=await p.evaluate(n=>{
        const el=document.querySelector('#movie strong');
        return {name:el.textContent,match:el.textContent===__game.sim.finalRanking[n-1].name && document.querySelector('#movie em').textContent===(81-n)+'회',size:parseFloat(getComputedStyle(el).fontSize)};
      },rank);
      check(info.match && info.size>=64,'순위·이름·기록 '+rank+'위 '+JSON.stringify(info));
      await p.waitForFunction(t=>__game.sim.stateTime >= t, [0,14.8,9.2,5.2][rank]);
      await shot('reveal-'+rank);
    }
    await p.waitForFunction(()=>__game.ceremony.phase==='finale');
    await shot('finale'); await results();
    p.off('request',watch);
    check(!requests.length,'시상 중 추가 요청 없음');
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
    await finish(true); await results();
    await p.waitForFunction(()=>__game.ceremony.skipped);
    const award = await p.locator('#podium .honor').innerText({timeout:3000});
    const teams = await p.evaluate(() => __game.sim.squads.map(t => t.name));
    check(award.includes('한마음상') && teams.every(name => award.includes(name)), '건너뛰기와 8팀 전원 한마음상');
    await shot('teams');
    await start('solo',1);
    await p.evaluate(()=>{__game.sim.online=true;__game.sim.players[0].localSteps=0;});
    await finish(); await results();
    check((await p.locator('#podium').innerText()).includes('완주'), '1명 0점 기념 무대');
    await shot('photo');
    check(!errors.length, '브라우저 오류 없음');
    return log;
  } finally {
    if (prefs) await p.evaluate(list=>list.forEach(([k,v])=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v)),prefs);
    await p.close();
  }
}
