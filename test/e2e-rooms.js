// PORT=8795 node relay/server.mjs + Vite, then playwright-cli run-code --filename=test/e2e-rooms.js
async (page) => {
  const browser = page.context().browser(), contexts = [];
  const url = 'http://localhost:5180/?room=7654&relayOnly&relay=ws://localhost:8795/mqtt';
  const check = (ok, why) => { if (!ok) throw Error(why); };
  const errors = [];
  try {
    async function create(name) {
      const ctx = await browser.newContext({ viewport:{ width:1024, height:768 } }); contexts.push(ctx);
      const t = await ctx.newPage(); t.on('pageerror', e => errors.push(e.message));
      await t.goto(url);
      await t.locator('#roomName').fill(name);
      await t.getByRole('button', {name:'선생님 방 만들기'}).click();
      await t.locator('#lbConfirm').click({timeout:15000});
      await t.locator('#lbCode').waitFor({timeout:15000});
      return t;
    }
    const a = await create('가반'), b = await create('나반');
    const code = t => t.locator('#lbCode').textContent();
    check(await code(a)==='7654' && await code(b)!=='7654','방 충돌');
    const original = await a.evaluate(() => window.__game.room.studentUrl);
    const second = await code(b);
    // 격리 중계에서 뒤늦게 같은 번호를 쓰는 다른 교사의 STATE를 재현한다.
    await b.evaluate(async () => {
      const P = await import('/src/net/proto.js');
      const r = window.__game.room;
      r.link.publish(P.topicDown(r.code), P.state(0, 0, 60, 1, r.tag ^ 1, []));
    });
    b.once('dialog', d => d.accept());
    await b.locator('#changeCode').click();
    await b.waitForFunction(old => window.__game?.room && window.__game.room.code !== old, second);
    await b.locator('#lbConfirm').click();
    check((await b.locator('#lbName').textContent()).includes('나반'), '번호 변경 후 이름 유실');
    await a.reload(); await a.locator('#lbCode').waitFor();
    check(original === await a.evaluate(() => window.__game.room.studentUrl),'새로고침 후 다른 방');
    await a.goto('about:blank'); await a.goto(url);
    await a.locator('#resumeRoom').click(); await a.locator('#lbCode').waitFor();
    check(original === await a.evaluate(() => window.__game.room.studentUrl),'이어서 입장 실패');
    check((await a.locator('#lbName').textContent()).includes('가반'), '이름 유실');
    a.once('dialog', d => d.accept());
    await a.locator('#lbNew').click(); await a.locator('#createRoom').waitFor();
    check(await a.locator('#resumeRoom').isHidden() && !await a.evaluate(() => localStorage.getItem('sr_teacher')), '종료 실패');
    check(!errors.length,errors.join(','));
    return '통과: 중복 회피 7654 → '+second+' / 번호 변경 → '+await code(b)+' / 자동 복구 / 이어하기 / 방 종료';
  } finally { for (const c of contexts) await c.close(); }
}
