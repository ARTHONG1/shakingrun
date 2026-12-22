// 눈으로 보는 실제 화면 검증(playwright-cli run-code): 교사 PC 1 + 가상 폰 3대(아이폰·갤럭시·작은 폰, 터치)를
// 화면에 나란히 띄워 입장 → 경주·아이템 사용(흔들기/수학) → 새로고침 복구 → 결과 발표까지 확인한다.
// 사용: npm run e2e            (공개판, 창이 보이는 모드)
//       npm run e2e -- local   (http://localhost:5180/ 개발 서버)
// 직접: playwright-cli -s="$AGY_PLAYWRIGHT_SESSION" open --headed about:blank
//       playwright-cli -s="$AGY_PLAYWRIGHT_SESSION" run-code --filename=test/e2e-phones.js
async (page) => {
  const BASE = globalThis.process?.env?.E2E_BASE || 'https://arthong1.github.io/shakingrun/';
  const teamRace = false;
  const mathRace = false; // scripts/e2e.sh에서 흔들기·수학 각각 개인전과 팀전을 실행한다.
  const shakeTime = teamRace ? 30 : 60;
  const shakeLabel = teamRace ? '30초' : '1분';
  const browser = page.context().browser();
  const log = [], errors = [], ctxs = [];
  const phones = [
    { name: '아이폰', w: 390, h: 844, ua: 'iPhone; CPU iPhone OS 17_0 like Mac OS X', gap: 230 },
    { name: '갤럭시', w: 360, h: 780, ua: 'Linux; Android 14; SM-S921N', gap: 300 },
    { name: '작은폰', w: 320, h: 640, ua: 'Linux; Android 12; SM-A135N', gap: 420 },
  ];
  const TS = 0.75, PS = 0.58, TOP = 28, BAR = 88; // 화면 배율(교사·폰), 창 위쪽 여백·도구 막대 높이
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // 축소 표시 중에는 좌표 클릭이 어긋나므로, 누를 버튼을 잠깐 강조한 뒤 요소에 직접 클릭 이벤트를 보낸다
  async function press(loc) {
    await loc.evaluate((el) => { el.style.outline = '4px solid #ff3d7f'; el.style.outlineOffset = '3px'; });
    await wait(600);
    await loc.evaluate((el) => { el.style.outline = ''; el.click(); });
  }

  // 모드 확인이 입장 터치보다 늦으면 흔들기 방에서만 추가 버튼이 뜬다. 새로고침도 동일하다.
  async function enableShake(p) {
    const button = p.locator('#bMotion');
    if (await button.isVisible()) await press(button);
    await button.waitFor({state:'hidden',timeout:5000});
  }

  async function checkCompact(p, wide = false) {
    const body = wide ? 'body.racingView.wideRace' : 'body.racingView:not(.wideRace)';
    const track = p.locator(`${body} #chaseSimple canvas`);
    await track.waitFor({timeout:8000});
    if (await p.locator('#chaseScene canvas').isVisible() || !await track.evaluate(c => {
      const r = c.getBoundingClientRect();
      return c.width > 0 && c.height > 0 && r.left > innerWidth / 3 && r.right <= innerWidth + 1 &&
        r.top >= -1 && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth;
    })) throw Error('오른쪽 2D 경주 화면 오류');
  }

  async function checkGift(p, timeout = 8000) {
    const button = p.locator('#bItem.on:enabled');
    await button.waitFor({timeout});
    // 등장 애니메이션 중에도 실제 누를 수 있는 위치인지 확인한다.
    await p.waitForFunction(() => {
      const b = document.getElementById('bItem'), r = b.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return x > innerWidth / 2 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.top >= -1 &&
        b.offsetWidth >= 48 && b.offsetHeight >= 48 && b.contains(document.elementFromPoint(x, y));
    }, null, {timeout:4000});
  }

  // 창을 화면의 정해진 자리에 두고 내용은 실제 크기 그대로 축소해 보여준다
  async function place(p, w, h, scale, mobile, left) {
    const s = await p.context().newCDPSession(p);
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile, scale });
    const { windowId } = await s.send('Browser.getWindowForTarget');
    await s.send('Browser.setWindowBounds', { windowId, bounds: { left, top: TOP, width: Math.max(500, Math.round(w * scale)), height: Math.round(h * scale) + BAR } });
    p.__fit = () => s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile, scale });
  }
  // 교사 화면 위쪽에 지금 하는 검사를 자막으로 띄운다
  let t, tick;
  async function cap(text, ok) {
    log.push((ok ? '✔ ' : '▶ ') + text);
    await t?.evaluate(([x, ok]) => {
      let d = document.getElementById('e2eCap');
      if (!d) { d = document.createElement('div'); d.id = 'e2eCap'; d.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:99;padding:10px 22px;border-radius:14px;font:800 20px system-ui;color:#fff;background:rgba(20,10,40,.82);box-shadow:0 6px 24px #0006;pointer-events:none;white-space:nowrap'; document.body.append(d); }
      d.textContent = (ok ? '✔ ' : '🤖 검사 중 · ') + x; d.style.background = ok ? 'rgba(20,120,60,.88)' : 'rgba(20,10,40,.82)';
    }, [text, !!ok]).catch(() => {});
  }
  // 폰 화면에 '흔드는 중' 표시와 실제로 흔들리는 효과
  const badge = (p, on) => p.evaluate((on) => {
    let d = document.getElementById('e2eShake');
    if (!d) { d = document.createElement('div'); d.id = 'e2eShake'; d.textContent = '📳 흔드는 중'; d.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;padding:8px 16px;border-radius:99px;font:800 16px system-ui;color:#fff;background:#e0457b;pointer-events:none'; document.body.append(d);
      const st = document.createElement('style'); st.textContent = '@keyframes e2eWob{0%,100%{transform:translateX(0) rotate(0)}25%{transform:translateX(-6px) rotate(-1.5deg)}75%{transform:translateX(6px) rotate(1.5deg)}} body.e2eOn>*:not(#e2eShake){animation:e2eWob .23s infinite}'; document.head.append(st); }
    d.hidden = !on; document.body.classList.toggle('e2eOn', on);
  }, on).catch(() => {});
  // 강한 연속(32↔12), 빠른 연속(150ms), 기본(21↔9.8) 신호. n번 또는 경기가 끝날 때까지
  const shake = (p, n, gap, low = 9.8) => p.evaluate(async ([n, gap, low]) => {
    const fire = (z) => dispatchEvent(Object.assign(new Event('devicemotion'), { accelerationIncludingGravity: { x: 0, y: 0, z } }));
    const end = () => /경기 끝/.test(document.getElementById('msg').textContent);
    for (let k = 0; k < n && !end(); k++) { fire(low === 12 ? 32 : 21); await new Promise((r) => setTimeout(r, gap/2)); fire(low); await new Promise((r) => setTimeout(r, gap/2)); }
  }, [n, gap, low]);

  try {
    // 1) 교사 PC: 새 브라우저 컨텍스트에서 첫 방문
    const tc = await browser.newContext({ viewport: { width: 1024, height: 768 } }); ctxs.push(tc);
    t = await tc.newPage(); t.on('pageerror', (e) => errors.push('교사: ' + e.message));
    // WebGL 프로그램 컴파일 실패는 pageerror가 아닌 콘솔에만 보고된다.
    t.on('console', (e) => {
      if (e.type() === 'error' && /Shader Error|WebGLProgram/.test(e.text())) errors.push(e.text().slice(0,500));
    });
    await place(t, 1024, 768, TS, false, 0);
    await t.goto(BASE + '?v=' + Date.now());
    await t.waitForFunction(() => !!window.__game);
    await t.locator('#createRoom:enabled').waitFor();
    if (await t.evaluate(() => !!window.__game?.room || !!localStorage.getItem('sr_teacher'))) throw Error('홈에서 방이 자동 생성됨');
    if (/\/class\/$/.test(BASE)) {
      await cap('로고 없는 판');
      if (await t.locator('#piBrand,#piMenu,#eduplay,.ace').count() || await t.evaluate(() => /연구회|애플파이|EDUPLAY/i.test(document.body.textContent))) throw Error('로고 없는 판에 로고가 남음');
    } else {
      await cap('ACE연구회 × 애플파이 · 협업 로고');
      if (await t.locator('#gate a[target="_blank"], #gate #openResources').count()) throw Error('홈에 별도 홍보 버튼이 남음');
      const brand = t.getByRole('button', { name: 'ACE연구회 × 애플파이', exact: true });
      if (await brand.locator('svg:visible').count() !== 2) throw Error('협업 로고 누락');
      await press(brand);
      const menu = t.locator('#piMenu[open]');
      await menu.waitFor();
      const links = await menu.locator('a[target="_blank"]').evaluateAll(els => els.map(a => a.href));
      const destinations = [
        'https://classddok.com/', 'https://www.instagram.com/ace_teachers/',
        'https://www.instagram.com/eduplay_pi/', 'https://eduplaypi.notion.site/?v=173ea775143b8175a7d0000c49e5b9c3',
      ];
      if (links.length !== destinations.length || links.some((url, i) => url !== destinations[i])) throw Error('연구회 링크 주소 또는 순서 불일치');
      await press(menu.locator('summary'));
      await menu.locator('details[open] .preview').waitFor();
      await t.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
    }
    const film = BASE.endsWith('/class/') ? '3cnVknlHdtU' : '_Thb8HppruA';
    await cap('시연 영상: 창 열고 닫기');
    if (await t.locator('iframe').count()) throw Error('누르기 전에 영상을 불러옴');
    await press(t.locator('#filmOpen'));
    await t.locator('#film[open] iframe').waitFor();
    if (!(await t.locator('#film iframe').getAttribute('src')).includes(`/embed/${film}?`) || await t.locator('#film a').getAttribute('href') !== `https://youtu.be/${film}`) throw Error('시연 영상 주소 불일치');
    await press(t.locator('#film header button'));
    await t.locator('#film').waitFor({ state: 'hidden' });
    await t.locator('#film iframe').waitFor({ state: 'detached', timeout: 3000 }); // 닫으면 소리까지 꺼져야 한다
    await cap('교사 화면: 새 방 만들기');
    await t.locator('#roomName').fill('설원 3반');
    await press(t.locator('#createRoom'));
    await t.waitForFunction(() => window.__game?.room?.link?.online.length > 0, null, { timeout: 15000 }).catch(async e => {
      throw Error('방 생성: ' + (await t.locator('#homeStatus').textContent() || '상태 없음') + ' · ' + e.message);
    });
    await t.locator('#modePicker').waitFor();
    if (await t.locator('#lbQr').isVisible() || await t.locator('#lbTeams').isVisible()) throw Error('모드 선택 전 QR이나 팀 수 노출');
    const times = t.locator('#shakeTimes button');
    if ((await times.allTextContents()).join() !== '15초,30초,1분,1분 30초,2분,3분' ||
        await t.locator('#shakeTimes [aria-pressed=true]').textContent() !== '1분') throw Error('시간 선택지나 기본값 오류');
    if (mathRace) {
      await press(t.locator('#lbMath'));
      await press(t.locator('[data-grade="2"]'));
      await press(t.locator('[data-topic="12"]'));
      for (const n of [6,7,8,9]) await press(t.locator(`[data-table="${n}"]`));
      await press(t.locator('[data-duration="180"]'));
      if (teamRace) {
        await press(t.locator('#mathTeam'));
        await t.locator('#mathTeams').selectOption('3');
      }
      await press(t.locator('#mathConfirm'));
      if (!await t.evaluate(() => {
        const {math,duration} = window.__game.sim;
        return math?.grade === 2 && math.topics.join() === '12' && math.tables.join() === '6,7,8,9' && duration === 180;
      })) throw Error('구구단 범위 또는 시간 설정 오류');
      await cap(`수학 ${teamRace?'팀전':'개인전'} · 2학년 구구단 6~9단 3분`,1);
    } else {
      if (teamRace) {
        await press(t.locator('#lbTeam'));
        await t.locator('#lbTeams').selectOption('3');
      } else await press(t.locator('#lbSolo'));
      await press(t.locator('#shakeTimes [data-seconds="90"]'));
      await press(t.locator('#lbConfirm'));
      await t.locator('#lbMode').filter({hasText:'1분 30초'}).waitFor();
      await press(t.locator('#lbEdit'));
      if (await t.locator('#shakeTimes [aria-pressed=true]').textContent() !== '1분 30초') throw Error('설정 편집 시 시간 초기화');
      await press(t.locator(`#shakeTimes [data-seconds="${shakeTime}"]`));
      await press(t.locator('#lbConfirm'));
      await t.locator('#lbMode').filter({hasText:shakeLabel}).waitFor();
      if (await t.evaluate(()=>window.__game.sim.duration) !== shakeTime) throw Error('교사 시간 설정 오류');
      await cap(`경기 시간 1분 30초 → ${shakeLabel} 변경 확인`,1);
    }
    await t.locator('#lbName').filter({hasText:'설원 3반'}).waitFor();
    await t.locator('#btnItems.on:enabled').waitFor({timeout:4000});
    if (!await t.evaluate(() => window.__game.items.on)) throw Error('아이템전 기본값 오류');
    await press(t.locator('#btnItems'));
    if (await t.evaluate(() => window.__game.items.on)) throw Error('아이템 끄기 실패');
    await press(t.locator('#btnItems'));
    if (!await t.evaluate(() => window.__game.items.on)) throw Error('아이템 다시 켜기 실패');
    // 산타와 지급·전송·사용은 실경기 그대로. 수학·팀전은 쿠키, 수학 개인전은 순위순 추첨.
    if (mathRace || teamRace) await t.evaluate(() => {
      const { items } = window.__game;
      items.roll = () => 2;
      items.rnd = () => .999;
    });
    const studentUrl = await t.evaluate(() => window.__game.room.studentUrl);
    const code = await t.evaluate(() => window.__game.room.code);
    const qrDrawn = await t.evaluate(() => { const c = document.getElementById('lbQr'); return !!c && c.width > 0; });
    if (!qrDrawn) throw Error('QR 없음');
    const guide = t.locator('#lbGuide');
    if ((await guide.evaluate(el => el.getBoundingClientRect().bottom)) > (await t.locator('#lbQr').evaluate(el => el.getBoundingClientRect().top))) throw Error('수업 안내가 QR을 가림');
    await guide.press('Space');
    const resources = t.locator('#resources[open]');
    await resources.waitFor();
    await press(resources.locator('summary').first());
    await resources.locator('details[open] ol').waitFor();
    const itemsBefore = await t.evaluate(() => window.__game.items.on);
    await t.keyboard.press('i');
    await press(resources.locator('button'));
    await resources.waitFor({ state: 'hidden' });
    if (!await t.evaluate(before => window.__game.sim.state === 'intro' && window.__game.items.on === before, itemsBefore)) throw Error('수업 안내에서 경기 단축키 작동');
    await cap(`방 ${code} · 수업 안내와 QR 표시 확인`, 1); await wait(1200);

    // 2) 가상 폰: QR 주소로 열고 이름 입력 → 입장(센서 이벤트를 받는 일반 모드, ?tap 없음)
    const ps = [];
    let left = Math.round(1024 * TS) + 8;
    for (const ph of phones) {
      const c = await browser.newContext({ viewport: { width: ph.w, height: ph.h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
        userAgent: `Mozilla/5.0 (${ph.ua}) AppleWebKit/605.1.15 Mobile Safari/604.1` }); ctxs.push(c);
      const p = await c.newPage(); p.on('pageerror', (e) => errors.push(ph.name + ': ' + e.message));
      p.on('console', e => {
        if (e.type()==='error' && /Shader Error|WebGLProgram/.test(e.text())) errors.push(e.text().slice(0,500));
      });
      if (ph === phones[2]) await p.addInitScript(() => localStorage.setItem('sr_chase', 'off'));
      if (mathRace) await p.addInitScript(() => {
        window.motionRequests = 0;
        Object.defineProperty(window,'DeviceMotionEvent',{configurable:true,value:{requestPermission:async()=>{window.motionRequests++;return 'denied';}}});
      });
      await place(p, ph.w, ph.h, PS, true, left); left += Math.round(ph.w * PS) + 6;
      await cap(`${ph.name}(${ph.w}×${ph.h}) ${ph === phones[2] ? '방 번호로' : 'QR 주소로'} 입장`);
      if (ph === phones[2]) {
        await p.goto(studentUrl.split('?')[0]);
        await p.locator('#iRoom').fill(code);
      } else await p.goto(studentUrl);
      await p.locator('#iName').pressSequentially(ph.name, { delay: 120 });
      if (teamRace) {
        const team = ph === phones[1] ? 0 : 2;
        await p.locator('#teamGrid button').first().waitFor({timeout:15000});
        if (await p.locator('#teamGrid button').count() !== 3 || !await p.locator('#bJoin').isDisabled()) throw Error('선택 전 입장 가능 또는 팀 수 불일치');
        await press(p.locator(`#teamGrid [data-team="${team}"]`));
      } else if (await p.locator('#teamPick').isVisible()) throw Error('개인전에서 팀 선택 노출');
      await press(p.getByRole('button', { name: '입장하기' }));
      await p.getByText(mathRace ? '출발을 기다려요' : '입장 완료').waitFor({ timeout: 20000 });
      if (!mathRace) {
        await enableShake(p);
        await p.locator('#msg').filter({hasText:shakeLabel+' 경기'}).waitFor({timeout:5000});
      }
      await p.getByText(/설원 3반/).first().waitFor({ timeout: 12000 });
      const fits = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      if (!fits) throw Error(ph.name + ' 화면 가로 넘침');
      ps.push(p);
    }
    for (const p of [t, ...ps]) await p.bringToFront(); // 폰 창을 앞으로
    await t.waitForFunction((n) => window.__game.sim.players.length === n, phones.length, { timeout: 15000 });
    await cap('교사 명단 ' + (await t.evaluate(() => window.__game.sim.players.map((p) => p.name).join(', '))), 1); await wait(1500);
    const fullscreen = t.locator('#btnFullscreen');
    await fullscreen.waitFor({timeout:4000});
    if (mathRace && !teamRace) {
      await t.bringToFront();
      // 키보드로 실제 사용자 활성화 전달 (축소된 창에서 좌표 클릭 방지).
      await fullscreen.press('Enter');
      await t.locator('#btnFullscreen[aria-pressed=true], #fullscreenHint:not([hidden])').waitFor({timeout:6000});
      if (await t.locator('#fullscreenHint').isVisible()) log.push('전체화면 미지원·권한 거부 안내 확인');
      else {
        if (!await t.evaluate(() => document.fullscreenElement === document.documentElement) ||
            !await t.locator('#lbQr').isVisible() || !await t.locator('#btnStart').isVisible() || !await fullscreen.isVisible()) throw Error('문서 전체화면 또는 조작부 오류');
        await fullscreen.press('Enter');
        await t.waitForFunction(() => !document.fullscreenElement && document.querySelector('#btnFullscreen[aria-pressed=false]'), null, {timeout:6000});
        await t.__fit();
        await cap('교사 문서 전체화면과 창 복귀 · QR 및 조작부 유지',1);
      }
      if (!await t.evaluate(code => window.__game.room.code === code && window.__game.sim.state === 'intro' &&
          window.__game.sim.players.length === 3, code)) throw Error('전체화면 전환 중 방·선수 변경');
      for (const p of ps) await p.bringToFront();
    }

    // 3) 출발 → 카운트다운
    await cap('출발 버튼 누르기');
    await press(t.locator('#btnStart'));
    await t.waitForFunction(() => window.__game.sim.state === 'race', null, { timeout: 10000 });
    if (!await t.locator('#lobby').evaluate(el => el.inert)) throw Error('대기실 숨김 오류');
    await fullscreen.waitFor({timeout:4000});
    await t.keyboard.press('i');
    if (!await t.evaluate(() => window.__game.items.on) || !await t.locator('#btnItems').isDisabled()) throw Error('경기 중 아이템 끄기 가능');
    await Promise.all(ps.map(async p => {
      await checkCompact(p);
      await p.locator('#bItem.show').waitFor({timeout:6000});
      if (await p.locator('#bChase').isVisible() || await p.evaluate(() => performance.getEntriesByType('resource').some(r=>r.name.includes('chase3d')))) throw Error('휴대폰 경기에서 3D 로드');
    }));
    await cap('320·360·390px 모두 오른쪽 간단 경주 · 옛 숨김 설정 무시', 1);
    const local = BASE.startsWith('http://localhost:');
    const prefix = `.playwright-cli/rejoin-${mathRace?'math':'shake'}-${teamRace?'team':'solo'}`;
    const capture = async (name, phone = false) => {
      if (!local) return;
      await t.screenshot({path:prefix+'-'+name+'.jpg',quality:94,style:'#e2eCap{display:none!important}'});
      if (phone) await ps[0].screenshot({path:prefix+'-'+name+'-phone.jpg',quality:90});
    };
    await t.locator('#raceQr').waitFor({timeout:3000});
    if (!await t.evaluate(code => {
      const el = id => document.getElementById(id), rect = id => el(id).getBoundingClientRect();
      const qr = rect('raceQr'), badge = rect('roomBadge');
      return el('raceCode').textContent === code && el('raceQr').toDataURL() === el('lbQr').toDataURL()
        && qr.width >= 120 && qr.left < 55 && qr.top > innerHeight/2 && badge.bottom < rect('bottom').top
        && rect('left').bottom < badge.top && el('btnHome').hidden;
    },code)) throw Error('경기 QR·코드 위치 또는 내용 오류');
    await capture('race');
    await t.locator('#roomBadge').evaluate(b => b.click());
    if (await t.locator('#raceQr').evaluate(c => c.clientWidth) < 300) throw Error('재입장 QR 확대 안 됨');
    await t.locator('#roomBadge').evaluate(b => b.click());
    const cleanEntry = async p => {
      await p.locator('#vJoin.on').waitFor({timeout:8000});
      if (!await p.evaluate(() => !window.__s.me && !document.querySelector('#iRoom').value && !document.querySelector('#iName').value
        && !document.querySelector('#teacher,#piBrand,#resources,a[href*="teacher"]') && !/연구회|애플파이|EDUPLAY/.test(document.body.textContent)
        && document.querySelector('#chase').hidden && !document.querySelector('#chaseScene canvas')
        && !document.body.matches('.racingView,.wideRace') && !document.querySelector('#bItem.on')
        && document.querySelector('#teamPick').hidden && !new URLSearchParams(location.search).has('r'))) throw Error('학생 전용 초기 화면 오류');
    };
    const rejoin = async (p, qr) => {
      const before = await p.evaluate(() => window.__s.me);
      await press(p.locator('#bLeave')); await cleanEntry(p);
      if (qr) { await p.goto(studentUrl); await p.__fit(); }
      else await p.locator('#iRoom').fill(code);
      await p.waitForFunction(prev => {
        const me = window.__s?.me;
        return me && ['id','team','raw','name','round'].every(k => me[k] === prev[k]) && document.querySelector('#dot.ok');
      },before,{timeout:15000});
      if (!mathRace) await enableShake(p);
      if (!await t.evaluate(id => window.__game.room.order.length === 3 && window.__game.room.players.has(id),before.id)) throw Error('재입장 중복 등록');
    };
    const finishHome = async () => {
      await t.locator('#btnHome:visible').waitFor({timeout:4000});
      if (await t.locator('#roomBadge').isVisible() || !await t.locator('#btnReset').isVisible()) throw Error('결과 화면 버튼 오류');
      await ps[2].locator('#bLeave').filter({hasText:'처음 화면으로'}).waitFor({timeout:5000});
      await press(ps[2].locator('#bLeave')); await cleanEntry(ps[2]);
      await press(t.locator('#btnHome'));
      await Promise.all(ps.slice(0,2).map(cleanEntry));
      await t.locator('#createRoom:enabled').waitFor({timeout:15000});
      if (await t.evaluate(() => !!localStorage.getItem('sr_teacher') || !!window.__game.room) || errors.length) throw Error('교사 방 종료 오류 '+errors);
      await capture('home',true);
      await cap('교사는 방 만들기, 학생은 초대 코드 화면으로 복귀',1);
    };
    if (mathRace) {
      const ready = async p => p.locator('#mathChoices button:enabled').first().waitFor({timeout:12000});
      const solve = async (p,wrong=false) => {
        await ready(p);
        const prompt = await p.locator('#mathPrompt').textContent();
        const nums = prompt.match(/\d+/g)?.map(Number);
        const options = (await p.locator('#mathChoices button').allTextContents()).map(s=>Number(s.trim()));
        if (nums?.length!==2 || nums[0]<6 || nums[0]>9 || new Set(options).size!==4) throw Error(`구구단 문제 오류 ${prompt} ${options}`);
        const idx = options.indexOf(nums[0]*nums[1]);
        if (idx<0) throw Error('보기 정답 없음');
        const choice = (idx+Number(wrong))%4;
        if (p===ps[0]) await p.keyboard.press(String(choice+1));
        else await press(p.locator('#mathChoices button').nth(choice));
        return prompt;
      };
      await Promise.all(ps.map(ready));
      await t.waitForFunction(()=>window.__game.sim.players.every(p=>p.dist>3 && p.pose==='run' && p.speed>0 && !p.localSteps),null,{timeout:8000});
      await cap('첫 문제를 푸는 동안 모두 0점으로 달리기',1);
      await capture('pace');
      for (const p of ps) if (await p.evaluate(()=>window.motionRequests || document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll('#mathChoices button')].some(b=>b.getBoundingClientRect().bottom>innerHeight+1))) throw Error('센서 요청 또는 수학 화면 넘침');
      const laptop = ps[0];
      const checkScene = async (w,h) => {
        await laptop.setViewportSize({width:w,height:h});
        await place(laptop,w,h,.7,false,280);
        await laptop.bringToFront();
        await laptop.locator('body.racingView.wideRace #chaseScene canvas[data-quality]').waitFor({timeout:10000});
        await laptop.locator('#bChase:enabled').waitFor({timeout:4000});
        const dim = await laptop.evaluate(()=>{
          const rect = s=>document.querySelector(s).getBoundingClientRect(), c=document.querySelector('#chaseScene canvas');
          return [innerWidth,innerHeight,rect('#mathChoices').right,rect('#chase').left,rect('#mathChoices').bottom,c.width*c.height,document.documentElement.scrollWidth];
        });
        if (dim[0]!==w || dim[1]!==h || dim[2]>=dim[3] || dim[4]>h+1 || dim[5]>450000 || dim[6]>w) throw Error('노트북 배치 오류 '+dim);
      };
      await checkScene(1024,600);
      await laptop.locator('#bChase').evaluate(b=>b.click());
      await checkCompact(laptop, true);
      await laptop.locator('#bChase').evaluate(b=>b.click());
      await checkScene(1366,768);
      if (local) { await laptop.screenshot({path:prefix+'-laptop.jpg',quality:95,scale:'css'}); await laptop.__fit(); }
      await cap('노트북 1024×600, 1366×768 · 오른쪽 3D → 간단 경주 → 3D',1);
      const [missed] = await Promise.all(ps.map((p,i)=>solve(p,i===0)));
      await t.waitForFunction(()=>window.__game.sim.players.map(p=>p.localSteps).join()==='0,1,1',null,{timeout:8000});
      if (!await ps[0].locator('#mathFeedback').textContent().then(x=>x.includes('정답은'))) throw Error('오답 안내 없음');
      await cap('오답은 기본 달리기, 정답은 가속 · 오답 복습 기다리기',1);
      for(let i=0;i<3;i++) await solve(ps[0]);
      await ready(ps[0]);
      if (await ps[0].locator('#mathPrompt').textContent() !== missed) throw Error('오답 재출제 실패');
      await t.waitForFunction(()=>window.__game.sim.players[0].streak===3 && window.__game.sim.players[0].stars===1,null,{timeout:6000});
      await ps[0].locator('#mathStars').filter({hasText:'★ 1'}).waitFor({timeout:5000});
      await t.locator('.gold-star').first().waitFor({timeout:3000});
      await laptop.locator('#chaseScore').filter({hasText:teamRace?'5점':'4점'}).waitFor({timeout:4000});
      await capture('star',true); await laptop.__fit();
      await cap('3연속 정답 → 황금별 발동, 정답 3개 + 보너스 1점',1);
      await solve(ps[0]);
      await t.waitForFunction(()=>window.__game.sim.players[0].localSteps===4,null,{timeout:6000});
      await ready(laptop);
      const next = await laptop.locator('#mathPrompt').textContent();
      // 쿠키 +1과 앞서 얻은 황금별 +1은 각각 한 번만 합산. 같은 팀의 작은폰은 1점 그대로다.
      const checkMath = async raw => {
        const score = raw + 2, lead = score + Number(teamRace);
        await t.waitForFunction(({raw, score, lead, team}) => {
          const {sim} = window.__game, [p, ...others] = sim.players;
          return p.raw === raw && p.streak === raw && p.stars === 1 && p.localSteps === raw + 1 && p.steps === score &&
            others.every(o => o.raw === 1 && o.steps === 1) && (!team || sim.squads.map(q=>q.localSteps).join() === `${lead},1`);
        }, {raw, score, lead, team:teamRace}, {timeout:8000});
        const board = teamRace ? t.locator('#teams .squad-row').first() : t.locator('#board .row').filter({hasText:phones[0].name});
        await board.filter({hasText:`${lead}점`}).waitFor({timeout:5000});
        await laptop.locator('#chaseScore').filter({hasText:`${lead}점`}).waitFor({timeout:6000});
        if (await laptop.evaluate(() => window.__s.me.raw) !== raw) throw Error('쿠키가 실제 정답 수를 변경함');
        await Promise.all(ps.map((p,i) => {
          const own = i===0 ? score : 1, total = i===1 ? 1 : lead;
          const expected = `내 ${own}점` + (teamRace ? ` · 우리 팀 ${total}점` : '');
          return p.locator('#teamTotal').filter({hasText:expected}).waitFor({timeout:6000});
        }));
      };
      await Promise.all((teamRace ? ps : [laptop]).map(p => checkGift(p, 26000)));
      if (!await laptop.locator('#bItem .d').textContent().then(s=>s.includes('+1점'))) throw Error('수학 쿠키 효과 설명 오류: ' + await laptop.locator('#bItem').textContent());
      await capture('gift',true);
      await laptop.locator('#bItem').evaluate(b => { b.click(); b.click(); });
      await t.waitForFunction(name => {
        const {items, sim} = window.__game;
        return !items.held(sim.players[0].id) && document.getElementById('itemFeed').textContent.includes(name);
      },phones[0].name,{timeout:8000});
      await checkMath(4);
      if (teamRace) {
        const group = t.locator('#teams .squad-group').first();
        await group.locator('.contrib-toggle').evaluate(b => b.click());
        await group.locator('.contribution').filter({hasText:'아이폰'}).filter({hasText:'6점'}).waitFor({timeout:4000});
        await group.locator('.contrib-toggle').evaluate(b => b.click());
      }
      if (await laptop.locator('#mathPrompt').textContent()!==next) throw Error('선물 사용 시 문제 변경');
      await cap('쿠키 연타 → 정답 4개 + 황금별 1점 + 쿠키 1점 · 문제·연속 정답 유지',1);
      await Promise.all([rejoin(ps[0],teamRace),rejoin(ps[2],!teamRace)]);
      await ready(ps[0]);
      if (await ps[0].locator('#mathPrompt').textContent()!==next) throw Error('복귀 시 문제 변경');
      await cap('QR·초대 코드로 돌아와 같은 팀과 문제 유지',1);
      await ps[0].reload(); await ps[0].__fit(); await ready(ps[0]);
      if (await ps[0].locator('#mathPrompt').textContent()!==next) throw Error('폰 재접속 문제 변경');
      await t.reload(); await t.__fit();
      await t.waitForFunction(()=>window.__game?.sim?.math && window.__game.sim.players[0]?.streak===4 && window.__game.items.on,null,{timeout:15000});
      await checkMath(4);
      await solve(laptop);
      await checkMath(5);
      await laptop.locator('#chaseScene canvas[data-quality]').waitFor({timeout:10000});
      await laptop.evaluate(()=>document.querySelector('#chaseScene canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
      await checkCompact(laptop, true);
      await ready(laptop);
      await laptop.setViewportSize({width:390,height:844});
      await place(laptop,390,844,PS,true,780);
      await checkCompact(laptop);
      await cap('숫자키 채점·복귀 점수·그래픽 중단 시 간단 보기·휴대폰 전환',1);
      await t.evaluate(()=>{const s=window.__game.sim;s.stateTime=s.duration-3;});
      await t.locator('#podium.show').waitFor({timeout:35000});
      if (await t.evaluate(()=>window.__game.sim.fever || window.__game.sim.players.some(p=>window.__game.items.held(p.id))) || errors.length) throw Error('수학 경기 결과 오류 '+errors);
      await Promise.all(ps.map(p=>p.locator('#mathStatus').filter({hasText:'경기 끝'}).waitFor({timeout:6000})));
      const podiumText = await t.locator('#podium').innerText();
      if (!teamRace && !podiumText.includes('공동')) throw Error('수학 공동 순위 오류 '+podiumText);
      if (!podiumText.includes(teamRace?'8점':'7점') || !/★\s*1/.test(podiumText)) throw Error('쿠키·황금별 점수 누락 '+podiumText);
      const winner = t.locator(teamRace ? '#podium .contribution' : '#podium .squad-row').filter({hasText:phones[0].name});
      await winner.filter({hasText:'정답 5개'}).filter({hasText:'7점'}).waitFor({timeout:5000});
      await laptop.locator('#teamTotal').filter({hasText:teamRace?'내 7점 · 우리 팀 8점':'내 7점'}).waitFor({timeout:5000});
      await laptop.locator('#mathFeedback').filter({hasText:/정답 5개.*황금별 1개.*내 7점/}).waitFor({timeout:5000});
      await capture('finish',true);
      await cap('오답 복습·황금별·쿠키·양쪽 재접속·결과 발표 '+(teamRace?'팀 합계 8/1':'개인 7/1/1'),1);
      if (teamRace) {
        await t.keyboard.press('r');
        await t.waitForFunction(()=>window.__game.sim.players.every(p=>p.localSteps===0 && !p.raw && !p.steps && !p.streak && !p.stars),null,{timeout:8000});
      } else await finishHome();
      return '통과 (수학 '+(teamRace?'팀전':'개인전')+')\n'+log.join('\n');
    }
    await Promise.all(ps.map((p) => p.getByText(/흔들어!/).waitFor({ timeout: 10000 })));

    // 4) 흔들기: 폰마다 횟수를 다르게(24/16/8) → 폰 숫자와 교사 화면 걸음이 정확히 같은지
    // 방 확인이 늦어지면 입장 직후가 아닌 출발 때 센서 켜기 버튼이 나타날 수 있다.
    await Promise.all(ps.map(enableShake));
    const first = [24, 16, 8];
    await cap('흔들기 ' + first.join(' / ') + '번');
    await Promise.all(ps.map((p, i) => badge(p, true).then(() => shake(p, first[i], i === 1 ? 150 : 230, i === 0 ? 12 : 9.8)).then(() => badge(p, false))));
    await wait(2000);
    const counts = await Promise.all(ps.map((p) => p.evaluate(() => window.__s.me.raw)));
    const teacher = await t.evaluate(team => {
      const s = window.__game.sim;
      return (team ? s.players : s.sorted).map(p => Math.round(p.localSteps));
    },teamRace);
    const ranks = await Promise.all(ps.map((p) => p.locator('#rank').textContent()));
    if (counts.join() !== first.join()) {
      const states = await Promise.all(ps.map(p=>p.locator('#vPlay').innerText()));
      throw Error('흔들기 감지 횟수 불일치 ' + counts.join('/')+' · '+states.join(' / '));
    }
    if (teacher.join() !== first.join()) throw Error('교사 화면 반영 불일치 ' + teacher.join('/'));
    const trackScores = await Promise.all(ps.map(p => p.locator('#chaseScore').textContent()));
    const expected = teamRace ? [32,16,32] : first;
    if (trackScores.some((s,i) => s !== `${teamRace ? '팀 ' : ''}${expected[i]}걸음`)) throw Error('경주 화면 걸음 불일치 '+trackScores);
    if (teamRace) {
      const totals = await Promise.all(ps.map(p => p.locator('#teamTotal').textContent()));
      if (totals.join() !== '우리 팀 합계 32회,우리 팀 합계 16회,우리 팀 합계 32회' || !ranks[2].includes('1등') || !ranks[1].includes('2등')) throw Error('팀별 집계 오류 '+totals+' '+ranks);
      if (!await t.evaluate(() => {
        const {sim, sleds, runners} = window.__game;
        return sim.squads.map(q => q.localSteps).join() === '32,16' && sim.squads[0].teamIdx === 2 && sleds.body.count === 2 && sleds.rope.count > 0 && !runners.tags.visible;
      })) throw Error('선물 썰매 대열 또는 팀 합계 불일치');
    } else if (!ranks[0].startsWith('1등')) throw Error('폰 순위 표시 오류 ' + ranks[0]);
    await cap(`폰 ${counts.join('/')} = 교사 ${teacher.join('/')} · ${ranks[0].split(' ·')[0]}`, 1); await wait(1200);

    // 5) 경기 중 폰 새로고침 → 같은 선수로 자동 재입장, 횟수 유지
    await cap('갤럭시 새로고침 → 자동 재입장');
    await Promise.all([rejoin(ps[0],false),rejoin(ps[2],true),ps[1].reload().then(()=>ps[1].__fit())]);
    await ps[1].waitForFunction(() => window.__s?.me?.raw === 16 && /연결됨/.test(document.getElementById('netT').textContent), null, { timeout: 20000 });
    await enableShake(ps[1]);
    await ps[1].waitForFunction(()=>parseFloat(document.querySelector('#bar i').style.transform.slice(7)) < .93,null,{timeout:5000});
    await cap('코드·새로고침·QR 재입장 · 24/16/8회 유지', 1); await wait(1000);

    if (teamRace) {
      await Promise.all(ps.map(p => checkGift(p, 15000)));
      await capture('gift',true);
      await Promise.all([0,2].map(i => press(ps[i].locator('#bItem'))));
      await t.waitForFunction(() => window.__game.sim.squads.map(q=>q.localSteps).join() === '62,16',null,{timeout:5000});
      await Promise.all([0,2].map(i => ps[i].waitForFunction(raw =>
        document.querySelector('#teamTotal').textContent === '우리 팀 합계 62회' &&
        document.querySelector('#chaseScore').textContent === '팀 62걸음' &&
        document.querySelector('#ownLabel').textContent.includes(`내 기여 ${raw+15}회`) && window.__s.me.raw === raw,
        first[i],{timeout:5000})));
      await cap('전원 지급 · 같은 팀 쿠키 2개로 32 + 15 + 15 = 62회',1);
      await capture('sum',true);
      await t.reload(); await t.__fit();
      await t.waitForFunction(() => window.__game?.sim?.teamMode && window.__game.sim.timeLeft < 10 && window.__game.sim.state === 'race',null,{timeout:30000});
      await ps[1].waitForFunction(() => document.querySelector('#teamTotal').textContent.includes('16회'),null,{timeout:6000});
      if (await t.evaluate(() => window.__game.sim.fever || !window.__game.items.on || window.__game.sim.squads[0].localSteps !== 62 ||
        !window.__game.items.held(window.__game.sim.players[1].id))) throw Error('복구 후 피버·선물·점수 오류');
      await shake(ps[2], 4, 230);
      await t.locator('#movie[data-phase=freeze] .finish-print b').waitFor({timeout:15000});
      await capture('freeze');
      await t.locator('#podium.show .squad-row').first().waitFor({timeout:35000});
      const scores = await t.locator('#podium .squad-row b').allTextContents();
      if (scores.join() !== '66회,16회' || errors.length) throw Error('팀 최종 결과 '+scores+' '+errors);
      await cap('팀전 · 3팀 66회 / 1팀 16회 · 교사와 학생 복구 확인',1);
      await capture('finish',true);
      await press(t.locator('#reviewCut'));
      await t.locator('#bestCut[open]').waitFor({timeout:3000});
      if (!await t.locator('#bestCut canvas').evaluate(c => {
        const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const colors = new Set();
        for (let i=0;i<pixels.length;i+=400) colors.add(pixels[i]);
        return colors.size > 32;
      })) throw Error('베스트컷 빈 화면');
      await capture('review');
      await t.keyboard.press('Escape');
      await t.keyboard.press('r');
      await t.waitForFunction(() => window.__game.sim.squads.length === 2 && window.__game.sim.squads.every(q => q.localSteps === 0));
      if (!await t.evaluate(d=>window.__game.sim.duration===d && window.__game.sim.timeLeft===d,shakeTime)) throw Error('재경기 시간 복구 오류');
      if (await t.locator('#bestCut canvas').evaluate(c => c.width)) throw Error('이전 경기 사진 잔류');
      return '통과 (팀전)\n' + log.join('\n');
    }

    // 6) 끝까지 흔들기(빠르기 다르게) → 피버 → 결과 발표 순위가 아이폰 > 갤럭시 > 작은폰
    await cap('끝까지 흔들기 (피버 타임 포함)');
    tick = setInterval(() => t.evaluate(() => { const d = document.getElementById('e2eCap'), s = window.__game.sim; if (d && s.state === 'race') d.textContent = `🤖 검사 중 · 끝까지 흔들기 ${Math.ceil(s.timeLeft)}초${s.fever ? ' 🔥피버' : ''}`; }).catch(() => {}), 500);
    const shaking = Promise.all(ps.map((p, i) => badge(p, true).then(() => shake(p, 999, phones[i].gap)).then(() => badge(p, false))));

    // 6-1) 아이템전: 산타가 지나가며 선물 → 받은 폰에 아이템 버튼 → 눌러서 사용 → 교사 화면 기록
    const itemCheck = (async () => {
      if (!(await t.evaluate(() => window.__game.items.on))) throw Error('경기 중 아이템전이 꺼짐');
      await t.waitForFunction(() => window.__game.director.shot === 'santa' || window.__game.sim.players.some((p) => window.__game.items.held(p.id)), null, { timeout: 30000 });
      await cap('🎅 산타 등장 · 선물 투하 기다리기');
      await t.waitForFunction(() => window.__game.sim.players.some((p) => window.__game.items.held(p.id)), null, { timeout: 20000 });
      const got = await t.evaluate(() => window.__game.sim.players.filter((p) => window.__game.items.held(p.id)).map((p) => p.name));
      const i = phones.findIndex((ph) => got.includes(ph.name));
      await checkGift(ps[i]);
      const label = (await ps[i].locator('#bItem .n').textContent()).trim();
      await cap(`${phones[i].name} 선물 받음 · ${label} 버튼 누르기`);
      await press(ps[i].locator('#bItem'));
      await t.waitForFunction((n) => { const g = window.__game, p = g.sim.players.find((x) => x.name === n); return !g.items.held(p.id) && document.getElementById('itemFeed').textContent.includes(n); }, phones[i].name, { timeout: 8000 });
      const feed = await t.evaluate(() => document.getElementById('itemFeed').firstElementChild?.textContent.trim());
      await cap(`선물 ${got.length}/${phones.length}명 · 사용 기록 "${feed}"`, 1);
      return `선물 ${got.join(', ')} · ${feed}`;
    })();
    const [, itemRes] = await Promise.all([shaking, itemCheck]);
    log.push('✔ 아이템전 ' + itemRes);
    clearInterval(tick);
    await t.waitForFunction(() => window.__game.sim.state === 'finish' && document.getElementById('podium').classList.contains('show'), null, { timeout: 35000 });
    await wait(1800); // 늦게 도착한 흔들기까지 반영 후 확정
    const final = await t.evaluate(() => window.__game.sim.finalRanking.map((p) => [p.name, Math.floor(p.localSteps)]));
    const ends = await Promise.all(ps.map((p) => p.locator('#msg').textContent()));
    // 아이템 효과(썰매·눈덩이 등)로 순위가 바뀔 수 있으므로, 교사 화면 걸음 순서대로 발표됐는지와 폰 흔들기 횟수 순서를 각각 확인한다
    if (final.some((x, k) => k && x[1] > final[k - 1][1])) throw Error('최종 순위 이상 ' + JSON.stringify(final));
    const raws = await Promise.all(ps.map((p) => p.evaluate(() => window.__s.me.raw)));
    if (!(raws[0] > raws[1] && raws[1] > raws[2])) throw Error('흔들기 횟수 순서 이상 ' + raws.join('/'));
    if (!ends.every((x) => /경기 끝/.test(x))) throw Error('폰 종료 표시 이상');
    await cap('결과 발표 ' + final.map((x) => `${x[0]} ${x[1]}`).join(' > '), 1);
    if (errors.length) throw Error('페이지 오류');
    await capture('finish',true);
    await finishHome();
    return '통과\n' + log.join('\n');
  } catch (e) {
    await cap('실패: ' + e.message).catch(() => {});
    await wait(4000);
    return '실패: ' + e.message + '\n' + log.join('\n') + (errors.length ? '\n오류: ' + errors.join(' | ') : '');
  } finally {
    clearInterval(tick);
    for (const c of ctxs) await c.close().catch(() => {});
  }
}
