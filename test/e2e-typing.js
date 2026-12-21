// playwright-cli run-code --filename=test/e2e-typing.js (로컬 빌드 5498 + 로컬 중계 5497)
// 공개판 점검 시 base를 공개 URL, count를 3으로 바꿔서 실행한다.
async host => {
  const context = await host.context().browser().newContext();
  const page = await context.newPage();
  const base='http://127.0.0.1:5498/', count=40;
  const local=base.includes('127.0.0.1'), errors=[];
  const capture = label => page.screenshot({path:`.playwright-cli/typing-${local?'local':'live'}-${label}.jpg`,quality:92});
  const report = error => errors.push(error.message);
  page.on('pageerror',report);
  try {
    await page.bringToFront();
    const url = base+'typing-preview';
    await page.route(url,route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="ko"><meta charset="utf-8"><title>타자 대결 · 교사와 학생</title>
      <style>*{box-sizing:border-box}body{margin:0;background:#071321;color:#fff;font:700 18px system-ui;overflow:hidden}
      main{height:100vh;display:grid;grid-template-columns:55fr 45fr;grid-template-rows:44px 1fr;gap:0 8px;padding:0 7px 7px}
      header{display:flex;align-items:center;justify-content:space-between;padding:0 9px}span{color:#79e3ff;font-size:15px}
      section,article{position:relative;overflow:hidden;min-width:0;min-height:0;border-radius:12px;background:#112948}
      iframe{position:absolute;border:0;top:0;left:0;transform-origin:0 0}aside{display:grid;grid-template-columns:repeat(${count===40?8:3},1fr);grid-template-rows:repeat(${count===40?5:1},1fr);gap:5px;min-height:0;min-width:0}
      article{border:2px solid #597497;border-radius:9px}button{background:#163651;color:white;border:none;font:inherit;padding:4px 10px;border-radius:10px}</style>
      <main><header>교사 화면<span id="mode">타자 대결 · 한글 7급 · 개인전 · 30초</span></header><header>학생 휴대폰<span id="num">입장 준비</span><button onclick="document.documentElement.requestFullscreen()">전체 화면</button></header><section></section><aside></aside></main></html>`}));
    await page.goto(url); await page.setViewportSize({width:1728,height:1117});
    await page.locator('body').ariaSnapshot(); await page.getByRole('button',{name:'전체 화면'}).click();

    await page.evaluate(({base,count,local})=>{
      const $=s=>document.querySelector(s);
      const prior = () => JSON.stringify([localStorage.sr_teacher,localStorage.sr_me,localStorage.sr_name]);
      // 이 테스트의 새 컨텍스트 안에서만 기존 복구 자료를 흉내 낸다.
      window.seedStorage=()=>{
        const at=Date.now(), old={room:'0000',id:15,tag:99,name:'테스트',raw:17,at};
        localStorage.sr_me=JSON.stringify(old);
        localStorage.sr_teacher=JSON.stringify({code:'0000',tag:99,players:[old],state:'intro',at});
        localStorage.sr_name=old.name;
        const saved=prior(); window.unchanged=()=>prior()===saved;
      };
      const add=(el,url,name)=>{
        const f=document.createElement('iframe'); f.name=f.title=name; f.allow='autoplay'; el.append(f);
        const w=el.clientWidth,h=el.clientHeight,k=name==='teacher'?Math.min(w/1280,h/800,1):Math.min(w/370,h/750);
        f.style.cssText=`width:${Math.floor(w/k)}px;height:${Math.floor(h/k)}px;transform:scale(${k})`; f.src=url; return f;
      };
      window.addPhones=url=>{window.phones=Array.from({length:count},(_,i)=>{
        const el=document.createElement('article'); $('aside').append(el); return add(el,url,'phone'+i);
      })};
      window.teacher=add($('section'),base+(local?'?relayOnly&relay=ws://127.0.0.1:5497/mqtt':''),'teacher');
      window.game=()=>teacher.contentWindow.__game;
      window.all=fn=>phones.every(f=>fn(f.contentWindow));
    },{base,count,local});
    const t=page.frameLocator('[name=teacher]'), p=page.frameLocator('[name=phone0]');
    await t.locator('#createRoom:enabled').waitFor(); await t.locator('body').ariaSnapshot();
    await page.evaluate(()=>seedStorage());
    await t.locator('#roomName').fill('설원 3반'); await t.locator('#createRoom').evaluate(b=>b.click());
    await t.locator('#modePicker').waitFor({timeout:18000}); await t.locator('body').ariaSnapshot();
    await t.locator('#lbTyping').evaluate(b=>b.click()); await t.locator('body').ariaSnapshot();
    await capture('picker'); await t.locator('#typingConfirm').evaluate(b=>b.click());
    await page.evaluate(()=>addPhones(game().room.studentUrl));
    await page.waitForFunction(()=>all(w=>w.__s&&w.document.querySelector('#roomStatus').textContent.includes('타자 대결')),null,{timeout:30000});
    await p.locator('body').ariaSnapshot();
    await page.evaluate(()=>phones.forEach(f=>f.contentDocument.getElementById('bJoin').click()));
    await page.waitForFunction(()=>{
      const n=game().sim.players.length; document.querySelector('#num').textContent=`${n} / ${phones.length}명`;
      return n===phones.length&&all(w=>w.document.getElementById('tpPrompt').textContent==='눈');
    },null,{timeout:25000});
    await p.locator('body').ariaSnapshot(); await p.locator('#tpInput').fill('눈');
    if(local){
      const phone=page.locator('[name=phone0]');
      const style=await phone.evaluate(f=>f.style.cssText);
      for(const [name,width,height] of [['phone',390,844],['compact',320,370],['desktop',1280,850]]){
        await phone.evaluate((f,[w,h])=>{
          f.parentElement.style.cssText='position:fixed;inset:0;z-index:8;border:0';
          f.style.cssText=`width:${w}px;height:${h}px`;
        },[width,height]);
        await page.waitForFunction(([w,h])=>phones[0].contentWindow.innerWidth===w && phones[0].contentWindow.innerHeight===h,[width,height]);
        await p.locator('#tpInput').evaluate(input=>{
          const doc=input.ownerDocument, v=doc.getElementById('vPlay');
          if(v.scrollWidth>v.clientWidth || input.getBoundingClientRect().bottom>v.clientHeight || doc.querySelector('.tw-ink').textContent!=='눈')throw Error('작은 화면 또는 인쇄');
        });
        await phone.screenshot({path:`.playwright-cli/typing-local-${name}.jpg`,quality:96});
      }
      await phone.evaluate((f,style)=>{f.style.cssText=style; f.parentElement.style.cssText='';},style);
    }
    await t.locator('body').ariaSnapshot(); await t.locator('#btnStart').evaluate(b=>b.click());
    const results=[];
    for (let race=0;race<(local?4:1);race++) {
      await page.waitForFunction(()=>game().sim.state==='race'&&all(w=>w.document.querySelector('#tpPrompt span')),null,{timeout:14000});
      await page.evaluate(()=>{
        const w=phones[0].contentWindow,d=w.document,input=d.getElementById('tpInput'), target=d.getElementById('tpPrompt').textContent;
        if (!all(o=>o.document.getElementById('tpPrompt').textContent===target && !o.__s.me.raw)) throw Error('출제 순서 또는 초기화');
        if (!unchanged()) throw Error('기존 저장 변경');
        const paste=new w.Event('paste',{cancelable:true});input.dispatchEvent(paste);if(!paste.defaultPrevented) throw Error('paste');
        const change=(v,c=false)=>{input.value=v; input.dispatchEvent(new w.InputEvent('input',{data:v.slice(-1),isComposing:c}));};
        input.dispatchEvent(new w.CompositionEvent('compositionstart'));change(target[0],true);
        input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',isComposing:true}));
        if(w.__s.me.raw!==0||input.value!==target[0])throw Error('IME');
        input.dispatchEvent(new w.CompositionEvent('compositionend'));change(target[0]+'X');
        if(w.__s.me.raw!==1||input.getAttribute('aria-invalid')!=='true')throw Error('오타');
        change('');if(w.__s.me.raw!==0)throw Error('지우기');
        change(target);input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));
        if(w.__s.me.raw!==target.replace(/[^가-힣]/g,'').length||input.value!=='')throw Error('제출');
        const s=game().sim,rates=phones.map((_,i)=>({next:0,period:.26+(i*7%17)/55}));
        function update(){
          if(s.state!=='race')return;
          phones.forEach((f,i)=>{
            const w=f.contentWindow,d=w.document,a=rates[i];if(s.stateTime<a.next)return;
            const field=d.querySelector('#tpInput'), target=d.querySelector('#tpPrompt').textContent;
            if(field.value===target) d.querySelector('#tpSubmit').click();
            else {field.value=target.slice(0,field.value.length+1);field.dispatchEvent(new w.InputEvent('input',{data:field.value.slice(-1)}));}
            a.next=s.stateTime+a.period;
          });requestAnimationFrame(update);
        }update();
      });
      await page.waitForFunction(()=>game().sim.stateTime>10); await capture('race'+race);
      await page.waitForFunction(()=>game().sim.state==='finish'&&game().ceremony.done,null,{timeout:75000});
      await capture('awards'+race);
      const result=await page.evaluate(()=>{
        const {room,sim}=game();
        if(!unchanged() || !all(w=>!w.document.getElementById('tpInput').value && w.__s.me.raw===room.players.get(w.__s.me.id).raw))throw Error('최종 점수 또는 저장소');
        if(sim.teamMode)for(const g of sim.squads){const members=sim.players.filter(p=>p.teamIdx===g.teamIdx);if(!members.length || Math.abs(g.localSteps-members.reduce((a,p)=>a+p.localSteps,0)/members.length)>1e-6)throw Error('평균');}
        return {grade:sim.typing.grade,active:sim.players.filter(p=>p.localSteps>0).length,teams:sim.squads.length,sizes:sim.squads.map(g=>g.members.length),seed:sim.typing.seed};
      });
      results.push(result); if(result.active!==count)throw Error('미참여');
      await t.locator('body').ariaSnapshot();
      if(local && race===1){
        await t.locator('#btnReset').evaluate(b=>b.click());
        await page.waitForFunction(()=>game().sim.state==='countdown'&&all(w=>!w.__s.me.raw));
        if(!await page.evaluate(old=>unchanged()&&game().room.typing.seed!==old,result.seed))throw Error('즉시 재대결');
      }else if(local && (race===0 || race===2)){
        const grade=race===0?6:1, teams=race===0?8:7;
        await t.locator('#btnGrade').evaluate(b=>b.click());await t.locator('body').ariaSnapshot();
        await t.locator(`#typingGrades [data-grade="${grade}"]`).evaluate(b=>b.click());await t.locator('#typingTeams').selectOption(String(teams));
        await t.locator('#typingConfirm').evaluate(b=>b.click());
        await page.waitForFunction(teams=>all(w=>w.__s.me.teams===teams && w.__s.me.raw===0),teams);
        await page.evaluate(([g,n])=>{document.getElementById('mode').textContent=`타자 대결 · 한글 ${g}급 · ${n}팀 · 30초`},[grade,teams]);
        await t.locator('#btnStart').evaluate(b=>b.click());
      }
    }
    if(local){
      await page.waitForFunction(()=>game().sim.state==='intro'&&all(w=>w.__s.me.raw===0&&!w.document.getElementById('tpRank').textContent),null,{timeout:40000});
      if(!await page.evaluate(()=>unchanged()&&!game().highlights.tape&&!game().sim.players.some(p=>p.localSteps||p.best)))throw Error('자동 삭제');
    }else{
      await t.locator('#btnReset').evaluate(b=>b.click());
      await page.waitForFunction(()=>game().sim.state==='countdown'&&all(w=>!w.__s.me.raw));
      if(!await page.evaluate(old=>unchanged()&&game().room.typing.seed!==old,results[0].seed))throw Error('재대결');
    }
    await page.evaluate(()=>game().room.closeRoom());
    await page.waitForFunction(()=>all(w=>!w.__s.me&&!w.document.querySelector('#tpName').textContent&&!w.document.querySelector('#tpInput').value));
    if(!await page.evaluate(()=>unchanged()&&!game().room.order.length))throw Error('종료 후 기록');
    page.off('pageerror',report); await page.unroute(url);
    if(errors.length)throw Error(errors.slice(0,3).join());
    return results;
  } catch(e) {
    const detail = await page.evaluate(()=>({
      game:window.game?.()?.sim.state,typing:window.game?.()?.room?.typing, n:window.game?.()?.room?.order.length,
      phones:[...new Set((window.phones||[]).map(f=>f.contentDocument?.querySelector('#roomStatus')?.textContent))],
      me:!!window.phones?.[0].contentWindow.__s, message:window.phones?.[0].contentDocument.body.innerText.slice(0,200)
    }));
    throw Error(JSON.stringify({detail,errors:errors.slice(0,2),reason:e.message}));
  } finally { await context.close(); }
}
