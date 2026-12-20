// playwright-cli run-code --filename=test/e2e-audio.js (시범 경기 화면에서 실행)
async (page) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.reload();
  await page.waitForFunction(() => !!window.__game);
  await page.evaluate(() => {
    const create = AudioContext.prototype.createDynamicsCompressor;
    AudioContext.prototype.createDynamicsCompressor = function() {
      const out = create.call(this);
      window.meter = this.createAnalyser();
      out.connect(window.meter);
      return out;
    };
  });
  const open = () => page.locator('#mixPanel summary').click();
  const level = (id, val) => page.locator('#'+id).evaluate((e,v) => {
    e.value = v; e.dispatchEvent(new Event('input',{bubbles:true}));
  },val);
  const results = [];
  async function check(state, silent = false) {
    const [mix,peak] = await page.evaluate(async () => {
      const wave = new Float32Array(meter.fftSize);
      const start = performance.now(); let max = 0;
      while (performance.now() - start < 640) {
        await new Promise(requestAnimationFrame);
        meter.getFloatTimeDomainData(wave);
        if (performance.now() - start > 400) for (const v of wave) max = Math.max(max,Math.abs(v));
      }
      return [window.__game.audio.mix(), max];
    });
    results.push([state,mix.song,mix.muted,peak.toFixed(5)]);
    if (mix.state !== state || !Number.isFinite(peak) || (silent ? peak > .001 : peak < .001)) throw Error(JSON.stringify(results));
  }
  await open(); await level('sfx',0); await level('bgm',65); await check('home');
  await page.keyboard.press('Escape'); await page.locator('#demoRun').click();
  await open(); await check('intro');
  await page.locator('#btnMute').click(); await check('intro', true);
  await page.locator('#btnMute').click(); await level('bgm',0); await check('intro',true);
  await level('sfx',75); await page.evaluate(() => __game.audio.sleighBells()); await check('intro');
  await level('bgm',65); await page.keyboard.press('Escape');
  await page.locator('#btnStart').click(); await check('countdown');
  await page.waitForFunction(() => __game.sim.state === 'race');
  await open(); await level('sfx',0); await check('race');
  await page.evaluate(() => {const s=__game.sim;s.stateTime=s.duration-9;});
  await check('fever');
  await page.evaluate(() => {const s=__game.sim;s.stateTime=s.duration;});
  await check('finish'); await level('sfx',75);
  if (errors.length) throw Error(errors.join());
  return results;
}
