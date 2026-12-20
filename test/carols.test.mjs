import assert from 'node:assert/strict';
import { songs, notes, chords } from '../src/carols.js';
import { mix, setVolume } from '../src/audio.js';
assert.equal(new Set(Object.values(songs).map(s => s.title)).size,4);
for (const {title,bars,bpm,beats} of Object.values(songs)) {
  assert(bpm >= 80 && bpm <= 165);
  assert(bars.length >= 8);
  for (const [line, harmony] of bars) {
    assert.equal(line.length, beats * 2, title+': '+line);
    assert.equal(harmony.length, beats === 3 ? 1 : 2);
    assert([...line].every(n => n === '-' || Number.isFinite(notes[n])));
    assert([...harmony].every(c => chords[c]?.length === 3));
  }
}
setVolume('bgm', 0); setVolume('sfx', 120);
assert.equal(mix().bgm,0); assert.equal(mix().sfx,100);
console.log('캐럴 4곡: 마디·음표·화음·독립 음량 검증 통과');
