// playwright-cli run-code --filename=test/e2e-microbit.js (빌드 미리보기 + PORT=5497 로컬 중계)
async page => {
  const base = 'http://localhost:5181/microbit/';
  const contexts = [], errors = [];
  const check = (condition, why) => { if (!condition) throw Error(why); };
  async function open(width, height) {
    const context = await page.context().browser().newContext({viewport:{width,height}});
    contexts.push(context);
    const p = await context.newPage();
    p.setDefaultTimeout(17000);
    p.on('pageerror', e=>errors.push(e.message));
    return p;
  }
  try {
    const teacher = await open(1280,800);
    await teacher.goto(base + (base.startsWith('http:') ? '?relayOnly&relay=ws://localhost:5497/mqtt' : ''));
    await teacher.locator('.mbHelp').click();
    check((await teacher.locator('.mbDownload').getAttribute('href')).endsWith('shakingrun.hex'), '프로그램 링크');
    await teacher.locator('#mbGuide button').click();
    await teacher.locator('#createRoom').click();
    await teacher.locator('#lbSolo').click();
    await teacher.locator('#shakeTimes [data-seconds="15"]').click();
    await teacher.locator('#lbConfirm').click();
    await teacher.locator('#lbQr').waitFor();
    const url = await teacher.evaluate(()=>window.__game.room.studentUrl);
    check(url.startsWith(base+'s.html?'), '시험판 QR 경로 '+url);
    const pc = await open(1280,720);
    await pc.addInitScript(()=>{
      let stream, t=0;
      const encoder = new TextEncoder();
      window.sample = (z=1000,a=0,b=0) => stream.enqueue(encoder.encode(`SR1,${t+=25},0,0,${z},${a},${b}\n`));
      window.shake = n => { for(let i=0;i<8*n;i++) window.sample(i%8===3 ? 2300 : 1000); };
      window.unplug = () => stream.error(new DOMException('lost','NetworkError'));
      Object.defineProperty(navigator,'serial',{value:{requestPort:async()=>({
        async open(options) {
          if(options.baudRate!==115200) throw Error('baud');
          this.readable = new ReadableStream({start(c){stream=c;window.sample();}});
          this.timer=setInterval(()=>window.sample(),150);
        },
        async close(){clearInterval(this.timer);window.closedUsb=true;}
      })}});
    });
    await pc.goto(url);
    const connect = async()=>{
      await pc.locator('#mbConnect').click();
      await pc.locator('#mbPanel[data-state=ready]').waitFor();
    };
    await connect();
    await pc.evaluate(()=>window.shake(3));
    await pc.locator('#mbStatus').filter({hasText:'연습 3회'}).waitFor();
    await pc.evaluate(()=>window.sample(1000,0,1));
    await pc.locator('#mbStatus').filter({hasText:'연습 0회'}).waitFor();
    async function join(p, name) {
      await p.locator('#iName').fill(name);
      await p.locator('#bJoin').click();
      await p.locator('#msg').filter({hasText:'입장 완료'}).waitFor();
    }
    await join(pc,'보드');
    await pc.evaluate(()=>window.shake(2));
    await pc.locator('#mbStatus').filter({hasText:'연습 2회'}).waitFor();
    check(await pc.locator('#big').textContent()==='0','연습 점수 유입');
    const phone = await open(390,844);
    await phone.addInitScript(()=>Object.defineProperty(navigator,'serial',{value:undefined}));
    await phone.goto(url); await join(phone,'모바일');
    if (await phone.locator('#bMotion').isVisible()) await phone.locator('#bMotion').click();
    await phone.locator('#bMotion').waitFor({state:'hidden',timeout:5000});
    await teacher.waitForFunction(()=>window.__game.sim.players.length===2);
    await teacher.locator('#btnStart').click();
    await pc.locator('#mbStatus').filter({hasText:'아이템 사용'}).waitFor();
    await phone.locator('#msg').filter({hasText:'흔들어'}).waitFor();
    const phoneShake = () => {
      const t=performance.now();
      // 실제 가속도계처럼 정지 상태에서 출발해 흔들었다가 되돌아온다.
      [9.8,21,9.8].forEach((z,i)=>{
        const event=Object.assign(new Event('devicemotion'),{accelerationIncludingGravity:{x:0,y:0,z}});
        Object.defineProperty(event,'timeStamp',{value:t+i*50}); dispatchEvent(event);
      });
    };
    await pc.evaluate(phoneShake); await phone.evaluate(phoneShake);
    check(await phone.evaluate(()=>window.__s.me.raw===1),'첫 폰 입력 누락');
    await pc.evaluate(()=>window.shake(4));
    await teacher.waitForFunction(()=>[...window.__game.room.players.values()].map(p=>p.raw).sort().join()==='1,4');
    await pc.evaluate(()=>window.unplug());
    await pc.locator('#mbPanel[data-state=closed]').waitFor();
    check(await pc.evaluate(()=>window.closedUsb && window.__s.me.raw===4),'분리 후 기록');
    await connect(); await pc.evaluate(()=>window.shake(2));
    await teacher.waitForFunction(()=>[...window.__game.room.players.values()].map(p=>p.raw).sort().join()==='1,6');
    await pc.locator('#msg').filter({hasText:'경기 끝'}).waitFor({timeout:45000});
    await pc.evaluate(()=>window.shake(4));
    await pc.locator('#mbConnect').click();
    await pc.locator('#mbPanel[data-state=closed]').waitFor();
    check(await pc.evaluate(()=>window.__s.me.raw===6),'종료 후 추가 득점');
    check(!errors.length,errors.join(';'));
    return '통과: 초대 URL, 설치 안내, 연습·B 초기화, 혼합 경기, 중복 방지, USB 재연결, 교사 수신 6:1, 경기 종료';
  } catch(e) {
    const states = await Promise.all(contexts.map(c=>c.pages()[0].evaluate(()=>({
      state:window.__game?.sim.state, players:window.__game?.room && [...window.__game.room.players.values()].map(p=>[p.name,p.raw]),
      raw:window.__s?.me?.raw, status:document.querySelector('#mbStatus')?.textContent, msg:document.querySelector('#msg')?.textContent,
      warning:document.querySelector('#pWarn')?.textContent,perm:document.querySelector('#bMotion')?.hidden,
    }))));
    throw Error(e.message+' '+JSON.stringify({states,errors}));
  } finally { await Promise.all(contexts.map(c=>c.close())); }
}
