// playwright-cli run-code --filename=test/e2e-typing.js (로컬 빌드 5498 + 로컬 중계 5497)
// 공개판은 사본에서 아래 base를 공개 URL(끝에 / 포함), count를 3으로 치환한다.
// 두 환경 모두 개인전 → 팀전, 각 30초. 로컬은 시상 후 자동 삭제까지 확인한다.
async host => {
  const context = await host.context().browser().newContext();
  const page = await context.newPage();
  const base='http://127.0.0.1:5498/', count=40;
  const local=base.startsWith('http://127.0.0.1:') || base.startsWith('http://localhost:'), errors=[];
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
        localStorage.sr_name=old.name; localStorage.sr_chase='off';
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
      window.all=fn=>phones.every((f,i)=>fn(f.contentWindow,i));
      window.joinAs=(i,name)=>{
        const w=phones[i].contentWindow, d=w.document, input=d.getElementById('iName');
        if(!input.getClientRects().length || input.disabled)throw Error('별명 입력 숨김');
        input.value=name;
        input.dispatchEvent(new w.InputEvent('input',{bubbles:true,data:name}));
        d.getElementById('bJoin').click();
      };
      // 축소된 격자를 벗어나 실제 크기의 화면에서 버튼 위치와 포커스를 확인한다.
      window.enlarge=(i,width,height)=>{
        const f=phones[i], saved=f.style.cssText;
        f.parentElement.style.cssText=`position:fixed;right:0;top:0;width:${width}px;height:${height}px;z-index:8;border:0`;
        f.style.cssText=`width:${width}px;height:${height}px`;
        window.restorePhone=()=>{f.style.cssText=saved; f.parentElement.style.cssText='';};
      };
      window.hasRace=w=>w.document.body.classList.contains('racingView') &&
        [...w.document.querySelectorAll('#chaseSimple canvas, #chaseScene canvas')].some(c=>{
          const r=c.getBoundingClientRect();
          return c.width>0 && c.height>0 && r.width>0 && r.height>0 && r.right>0 && r.left<w.innerWidth && r.top<w.innerHeight && r.bottom>0;
        });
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
    await page.evaluate(()=>{
      if(!game().items.on)throw Error('타자 아이템 기본 설정');
      // 선물 종류만 쿠키로 고정한다. 추첨·배달·사용·점수 판정은 실제 경기 경로를 쓴다.
      game().items.roll=()=>2;
      joinAs(0,'   ');
      if(phones[0].contentWindow.__s.me)throw Error('공백 별명');
      joinAs(0,'눈꽃1');
    });
    await page.waitForFunction(()=>game().room.order.length===1);
    await page.evaluate(()=>joinAs(1,'눈꽃1'));
    await page.waitForFunction(()=>{
      const w=phones[1].contentWindow;
      return !w.__s.me && w.document.getElementById('jWarn').textContent.includes('별명') &&
        w.document.getElementById('roomStatus').textContent.includes('타자 대결');
    },null,{timeout:12000});
    await page.evaluate(()=>{
      if(game().room.order.length!==1)throw Error('중복 별명');
      for(let i=1;i<phones.length;i++)joinAs(i,`눈꽃${i+1}`);
    });
    await page.waitForFunction(()=>{
      const n=game().sim.players.length; document.querySelector('#num').textContent=`${n} / ${phones.length}명`;
      return n===phones.length && all((w,i)=>w.__s.me?.name===`눈꽃${i+1}` &&
        w.document.getElementById('tpPrompt').textContent==='눈' && w.document.getElementById('tpName').textContent.includes(w.__s.me.name));
    },null,{timeout:25000});
    await p.locator('body').ariaSnapshot(); await p.locator('#tpInput').fill('눈');
    if(local){
      const phone=page.locator('[name=phone0]');
      for(const [name,width,height] of [['phone',390,844],['compact',320,370],['desktop',1280,850]]){
        await page.evaluate(([w,h])=>enlarge(0,w,h),[width,height]);
        await page.waitForFunction(([width,height])=>{
          const w=phones[0].contentWindow, d=w.document, input=d.getElementById('tpInput').getBoundingClientRect();
          return w.innerWidth===width && w.innerHeight===height && input.width>0 && input.height>0 && input.left>=0 &&
            input.top>=0 && input.bottom<=height+1 && input.right<=width+1 && d.querySelector('.tw-ink').textContent==='눈';
        },[width,height],{timeout:5000});
        await phone.screenshot({path:`.playwright-cli/typing-local-${name}.jpg`,quality:96});
        await page.evaluate(()=>restorePhone());
      }
    }
    const results=[], teams=count===40?8:2;
    for (let race=0;race<2;race++) {
      if(race){
        await t.locator('#btnGrade').evaluate(b=>b.click()); await t.locator('body').ariaSnapshot();
        await t.locator('#typingGrades [data-grade="1"]').evaluate(b=>b.click());
        await t.locator('#typingTeams').selectOption(String(teams));
        await t.locator('#typingConfirm').evaluate(b=>b.click());
        await page.waitForFunction(n=>all(w=>w.__s.me.teams===n && !w.__s.me.raw && !w.__s.item),teams);
        await page.evaluate(n=>{document.getElementById('mode').textContent=`타자 대결 · 한글 1급 · ${n}팀 · 30초`;},teams);
      }
      await t.locator('body').ariaSnapshot(); await t.locator('#btnStart').evaluate(b=>b.click());
      await page.waitForFunction(()=>game().sim.state==='race' && all(w=>w.document.querySelector('#tpPrompt span') && !w.document.getElementById('tpInput').readOnly),null,{timeout:16000});
      await page.evaluate(team=>{
        const s=game().sim;
        if(!game().items.on || s.teamMode!==team || s.duration!==30 || s.typing.grade!==(team?1:7))throw Error('경기 설정');
        const w=phones[0].contentWindow,d=w.document,input=d.getElementById('tpInput'), target=d.getElementById('tpPrompt').textContent;
        if (!all(o=>o.document.getElementById('tpPrompt').textContent===target && !o.__s.me.raw && !o.__s.item)) throw Error('출제 순서 또는 초기화');
        if (!unchanged()) throw Error('기존 저장 변경');
        const paste=new w.Event('paste',{cancelable:true});input.dispatchEvent(paste);if(!paste.defaultPrevented) throw Error('paste');
        const change=(v,c=false)=>{input.value=v; input.dispatchEvent(new w.InputEvent('input',{data:v.slice(-1),isComposing:c}));};
        input.dispatchEvent(new w.CompositionEvent('compositionstart'));change(target[0],true);
        input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',isComposing:true}));
        if(w.__s.me.raw!==0||input.value!==target[0])throw Error('IME');
        input.dispatchEvent(new w.CompositionEvent('compositionend'));change(target[0]+'X');
        if(w.__s.me.raw!==1||input.getAttribute('aria-invalid')!=='true')throw Error('오타');
        change('');if(w.__s.me.raw!==0)throw Error('지우기');
        change(target);input.dispatchEvent(new w.KeyboardEvent('keydown',{key:team?'Enter':' '}));
        if(w.__s.me.raw!==target.replace(/[^가-힣]/g,'').length||input.value!=='')throw Error('제출');
        const rates=phones.map((_,i)=>({next:0,period:.26+(i*7%17)/55}));
        // 선물 조작 중에는 다른 프레임의 완료 버튼이 포커스를 가져가지 않게 한다.
        window.resumeTyping=false;
        function update(){
          if(s.state!=='race' || s.timeLeft<2.5)return;
          requestAnimationFrame(update);
          if(s.stateTime>=12 && !window.resumeTyping)return;
          phones.forEach((f,i)=>{
            const w=f.contentWindow,d=w.document,a=rates[i];if(s.stateTime<a.next)return;
            const field=d.querySelector('#tpInput'), target=d.querySelector('#tpPrompt').textContent;
            if(field.value===target) d.querySelector('#tpSubmit').click();
            else {field.value=target.slice(0,field.value.length+1);field.dispatchEvent(new w.InputEvent('input',{data:field.value.slice(-1)}));}
            a.next=s.stateTime+a.period;
          });
        }update();
      },race===1);
      await page.waitForFunction(()=>all(hasRace),null,{timeout:11000});
      const gifts=race?count:Math.round(count/2);
      await page.waitForFunction(n=>{
        const {items,sim}=game();
        return sim.players.filter(p=>items.held(p.id)===2).length===n && all(w=>{
          const held=items.held(w.__s.me.id);
          return w.__s.item===held && (!held || w.document.querySelector('#bItem.show.on:enabled'));
        });
      },gifts,{timeout:21000});
      const index=await page.evaluate(team=>{
        const i=phones.findIndex(f=>f.contentWindow.__s.item===2);
        enlarge(i,team?1366:320,team?768:370);
        return i;
      },race===1);
      await page.waitForFunction(([i,team])=>{
        const w=phones[i].contentWindow, b=w.document.getElementById('bItem'), r=b.getBoundingClientRect();
        return w.innerWidth===(team?1366:320) && w.document.body.classList.contains('wideRace')===team && hasRace(w) &&
          r.width>0 && r.height>0 && r.left+r.width/2>w.innerWidth/2 && r.bottom<=w.innerHeight+1 && r.right<=w.innerWidth+1;
      },[index,race===1],{timeout:5000});
      await capture('race'+race);
      const student=page.frameLocator(`[name=phone${index}]`);
      await student.locator('body').ariaSnapshot();
      const before=await student.locator('#tpInput').evaluate(input=>{
        const doc=input.ownerDocument, w=doc.defaultView, first=doc.getElementById('tpPrompt').textContent[0];
        input.focus({preventScroll:true}); input.value=first;
        input.dispatchEvent(new w.InputEvent('input',{data:first}));
        if(!/^[가-힣]$/.test(first) || input.getAttribute('aria-invalid')==='true')throw Error('제시문 첫 글자');
        input.setSelectionRange(1,1); delete input.dataset.lostFocus;
        input.addEventListener('blur',()=>input.dataset.lostFocus='1',{once:true});
        return {id:w.__s.me.id,raw:w.__s.me.raw,first,combo:doc.getElementById('tpCombo').textContent};
      });
      // 학생 원점수와 표시 점수, 교사의 실제 글자 수와 기여도를 매 단계 따로 확인한다.
      const checkScore=(raw,bonus)=>page.waitForFunction(({index,id,raw,bonus})=>{
        const {sim,items}=game(), w=phones[index].contentWindow, d=w.document, p=sim.players.find(p=>p.id===id);
        const total=sim.teamMode?sim.players.filter(m=>m.teamIdx===p.teamIdx).reduce((a,m)=>a+m.steps,0):p.steps;
        const scores=d.getElementById('tpScore').textContent.match(/\d+/g)?.map(Number);
        return sim.state==='race' && p.raw===raw && p.steps===raw+bonus && w.__s.me.raw===raw &&
          Number(d.getElementById('chaseScore').textContent.match(/\d+/)?.[0])===total &&
          Number(d.getElementById('tpActual').textContent.match(/\d+/)?.[0])===raw &&
          scores?.[0]===raw+bonus && (!sim.teamMode || scores[1]===total) && (!bonus || !w.__s.item && !items.held(id));
      },{index,id:before.id,raw,bonus},{timeout:5000});
      await checkScore(before.raw,0);
      // 흔들리는 선물도 실제 포인터로 눌러 blur 후 재포커스하는 경우까지 잡는다.
      const button=student.locator('#bItem.show.on:enabled');
      const box=await button.boundingBox();
      if(!box || !(await button.textContent()).includes('+5점'))throw Error('쿠키 버튼');
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
      await checkScore(before.raw,5);
      await student.locator('#tpInput').evaluate((input,{first,combo})=>{
        const d=input.ownerDocument;
        if(input.dataset.lostFocus || d.activeElement!==input || input.value!==first || input.selectionStart!==1 || input.selectionEnd!==1 ||
           d.getElementById('tpCombo').textContent!==combo)throw Error('아이템 사용 중 포커스·커서·입력·연속 성공 변경');
      },before);
      await page.keyboard.press('Backspace'); await checkScore(before.raw-1,5);
      await page.keyboard.insertText(before.first); await checkScore(before.raw,5);
      await page.evaluate(()=>{restorePhone(); window.resumeTyping=true;});
      await page.waitForFunction(()=>game().sim.state==='finish',null,{timeout:22000});
      await t.locator('#skipCeremony').evaluate(b=>b.click());
      await page.waitForFunction(()=>game().ceremony.done && all(w=>w.document.getElementById('tpTimer').textContent==='종료'),null,{timeout:16000});
      await capture('awards'+race);
      const result=await page.evaluate(({id,gifts,expectedTeams})=>{
        const {room,sim}=game();
        if(!unchanged() || sim.squads.length!==expectedTeams)throw Error('저장소 또는 팀 수');
        for(const g of sim.squads){
          const members=sim.players.filter(p=>p.teamIdx===g.teamIdx);
          if(!members.length || g.localSteps!==members.reduce((a,p)=>a+p.steps,0))throw Error('팀 기여도 합계');
        }
        const rows=sim.teamMode?sim.squads:sim.players;
        for(const f of phones){
          const w=f.contentWindow, d=w.document, me=w.__s.me, p=sim.players.find(p=>p.id===me.id);
          const total=sim.teamMode?sim.squads.find(g=>g.teamIdx===p.teamIdx).localSteps:p.steps;
          const rank=1+rows.filter(r=>r.localSteps>total).length;
          const scoreText=d.getElementById('tpScore').textContent, rankText=d.getElementById('tpRank').textContent;
          const scores=scoreText.match(/\d+/g)?.map(Number);
          if(p.name!==me.name || d.getElementById('tpInput').value || w.__s.item || me.raw!==room.players.get(me.id).raw || p.raw!==me.raw ||
             p.steps!==me.raw+(p.id===id?5:0) || p.localSteps!==p.steps || scores?.[0]!==p.steps || (sim.teamMode && scores[1]!==total) ||
             Number(d.getElementById('tpActual').textContent.match(/\d+/)?.[0])!==p.raw || p.rank!==rank || Number(rankText.match(/\d+/)?.[0])!==rank ||
             rankText.includes('공동')!==(rows.filter(r=>r.localSteps===total).length>1))throw Error(`최종 기록 ${me.name}: 글자 ${me.raw}, 기여 ${p.steps}, 합계 ${total}, ${scoreText} ${rankText}`);
        }
        const used=sim.players.find(p=>p.id===id);
        return {grade:sim.typing.grade,active:sim.players.filter(p=>p.raw>0).length,teams:sim.squads.length,sizes:sim.squads.map(g=>g.members.length),
          sums:sim.squads.map(g=>g.localSteps),gifts,raw:used.raw,score:used.steps,seed:sim.typing.seed};
      },{id:before.id,gifts,expectedTeams:race?teams:0});
      results.push(result); if(result.active!==count)throw Error('미참여');
      await t.locator('body').ariaSnapshot();
    }
    if(local && count===40){
      await page.waitForFunction(()=>game().sim.state==='intro' && all(w=>!w.__s.me.raw && !w.__s.item && !w.document.getElementById('tpRank').textContent),null,{timeout:40000});
      if(!await page.evaluate(()=>unchanged() && !game().highlights.tape && !game().sim.players.some(p=>p.raw||p.localSteps||p.best)))throw Error('자동 삭제');
    }else{
      await t.locator('#btnReset').evaluate(b=>b.click());
      await page.waitForFunction(()=>game().sim.state==='countdown' && all(w=>!w.__s.me.raw && !w.__s.item));
      if(!await page.evaluate(old=>unchanged() && game().room.typing.seed!==old,results[1].seed))throw Error('재대결');
    }
    await page.evaluate(()=>game().room.closeRoom());
    await page.waitForFunction(()=>all(w=>!w.__s.me&&!w.document.querySelector('#tpName').textContent&&!w.document.querySelector('#tpInput').value));
    if(!await page.evaluate(()=>unchanged()&&!game().room.order.length))throw Error('종료 후 기록');
    page.off('pageerror',report); await page.unroute(url);
    if(errors.length)throw Error(errors.slice(0,3).join());
    return results;
  } catch(e) {
    const detail = await page.evaluate(()=>({
      game:window.game?.()?.sim.state,time:window.game?.()?.sim.stateTime,typing:window.game?.()?.room?.typing, n:window.game?.()?.room?.order.length,
      phones:[...new Set((window.phones||[]).map(f=>f.contentDocument?.querySelector('#roomStatus')?.textContent))],
      me:!!window.phones?.[0].contentWindow.__s, message:window.phones?.[0].contentDocument.body.innerText.slice(0,200)
    }));
    throw Error(JSON.stringify({detail,errors:errors.slice(0,2),reason:e.message}));
  } finally { await context.close(); }
}
