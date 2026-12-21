import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courses, TypingRound } from '../src/typing.js';

const grades = [9, 8, 7, 6, 5, 4, 3, 2, 1];

test('타자 대결: 9개 급수별 고정 문항, 표기와 문장 수', () => {
  assert.deepEqual(Object.keys(courses).map(Number).reverse(), grades);
  for (const grade of grades) {
    const { title, prompts } = courses[grade];
    assert.match(title, /[가-힣]/);
    assert.ok(prompts.length >= 20);
    assert.equal(new Set(prompts).size, prompts.length);
    for (const text of prompts) {
      assert.equal(text, text.normalize('NFC'));
      if (grade >= 4) assert.match(text, /^[가-힣]+$/);
      if (grade === 3) assert.match(text, /^[가-힣]+( [가-힣]+){1,3}$/);
      if (grade <= 2) {
        const sentences = text.split(/(?<=[.!?]) /);
        assert.ok(grade === 2 ? sentences.length === 1 : [2, 3].includes(sentences.length));
        for (const sentence of sentences) assert.match(sentence, /^[가-힣]+(,? [가-힣]+)*[.!?]$/);
      }
    }
  }
  for (const grade of [0, 10, 'constructor']) assert.throws(() => new TypingRound(grade, 1), RangeError);
});

test('두벌식 난이도: 기본 자리 → 받침 없음 → 기본 받침 → Shift → 복합 모음 → 겹받침', () => {
  // 한 음절을 초성·중성·종성으로 분리해 글자 안에 숨은 고급 요소까지 검사한다.
  const stages = {
    7: /[ᆨ-ᇂ]/,
    6: /[ᄁᄄᄈᄊᄍᆩᆻᅤᅨ]/,
    5: /[ᅪᅫᅬᅯᅰᅱᅴ]/,
    4: /[ᆪᆬᆭᆰᆱᆲᆳᆴᆵᆶᆹ]/,
  };
  for (let grade = 9; grade >= 4; grade--) {
    for (const text of courses[grade].prompts) {
      const jamo = text.normalize('NFD');
      if (grade === 9) assert.match(jamo, /^[ᄆᄂᄋᄅᄒ][ᅩᅥᅡᅵ]$/, text);
      if (grade === 8) assert.ok(text.length >= 2, text);
      if (grade <= 7) assert.match(jamo, stages[grade], text);
      for (let later = grade - 1; later >= 4; later--) {
        if (stages[later]) assert.doesNotMatch(jamo, stages[later], `${grade}급: ${text}`);
      }
    }
  }
});

test('같은 시드의 다음 문제와 후속 묶음은 입력 속도·오답에 무관하며 매 묶음은 전 문항을 한 번씩 낸다', () => {
  for (const grade of grades) {
    const { prompts } = courses[grade];
    const a = new TypingRound(grade, 0), b = new TypingRound(grade, 0);
    const rematch = new TypingRound(grade, 0xffffffff);
    const other = [];
    let previous;
    for (let batch = 0; batch < 3; batch++) {
      const order = [];
      for (let i = 0; i < prompts.length; i++) {
        const { target, next } = a;
        assert.notEqual(target, next);
        assert.equal(a.index, batch * prompts.length + i);
        order.push(target);
        other.push(rematch.target);
        assert.equal(rematch.submit(rematch.target), true);
        assert.equal(a.submit(target), true);
        assert.equal(a.target, next);
        b.edit('오타');
        assert.equal(b.submit(''), false);
        assert.equal(b.target, target);
        assert.equal(b.next, next);
        assert.equal(b.submit(target), true);
        assert.equal(b.score, a.score);
      }
      assert.deepEqual(new Set(order), new Set(prompts));
      assert.notDeepEqual(order, previous);
      if (batch === 0) assert.notDeepEqual(order, other);
      previous = order;
    }
  }
});

test('모든 문항의 NFC 앞부분을 한 글자씩 채점하고 최종 제출 시 중복 가산하지 않는다', () => {
  for (const grade of grades) {
    const round = new TypingRound(grade, 123);
    let points = 0;
    for (const _ of courses[grade].prompts) {
      const { target } = round;
      for (let i = 0; i <= target.length; i++) {
        const prefix = target.slice(0, i);
        round.edit(prefix.normalize('NFD'));
        assert.equal(round.score, points, prefix);
        assert.equal(round.errorIndex, -1);
        if (i < target.length) {
          round.edit((prefix + '#' + target.slice(i + 1)).normalize('NFD'));
          assert.equal(round.errorIndex, i);
          assert.equal(round.score, points);
          if (!' ,.!?'.includes(target[i])) points++;
        }
      }
      assert.equal(round.submit(target.normalize('NFD')), true);
      assert.equal(round.score, points);
      assert.equal(round.errorIndex, -1);
      assert.equal(round.streak, round.index);
    }
  }
});

test('운동정 → 운동 → 운 → 운동장: 삭제한 만큼만 후퇴하고 완성 점수는 유지한다', () => {
  const r = new TypingRound(7, 42);
  for (let i = 0; i < courses[7].prompts.length && r.target !== '운동장'; i++) r.submit(r.target);
  assert.equal(r.target, '운동장');
  const base = r.score;
  for (const [value, points, error] of [
    ['운동정', 2, 2], ['운동', 2, -1], ['운', 1, -1], ['운동장', 3, -1], ['운동장', 3, -1],
  ]) {
    r.edit(value);
    assert.equal(r.score, base + points);
    assert.equal(r.errorIndex, error);
  }
  assert.equal(r.submit('운동장'), true);
  r.edit('');
  assert.equal(r.score, base + 3);
  assert.equal(r.submit('운동장'), false);
  assert.equal(r.score, base + 3);
});

test('공백·문장부호는 필수이며 점수는 0점, 초과 입력도 거부한다', () => {
  const r = new TypingRound(2, 33);
  const { target, next } = r;
  const space = target.indexOf(' ');
  const points = target.replace(/[ ,.!?]/g, '').length;
  assert.equal(r.submit(target.replace(' ', '')), false);
  assert.equal(r.errorIndex, space);
  assert.equal(r.submit(target.slice(0, -1)), false);
  assert.equal(r.errorIndex, -1);
  assert.equal(r.score, points);
  for (const extra of [' ', '\n', '!', '가']) {
    assert.equal(r.submit(target + extra), false);
    assert.equal(r.errorIndex, target.length);
    assert.equal(r.score, points);
  }
  assert.equal(r.index, 0);
  assert.equal(r.target, target);
  assert.equal(r.next, next);
  assert.equal(r.submit(target), true);
  assert.equal(r.score, points);
  assert.equal(r.streak, 0);
});

test('제출 전 수정은 허용하고 오답 제출 후 재시도는 연속 성공에서 제외한다', () => {
  const r = new TypingRound(7, 21);
  assert.deepEqual([r.index, r.score, r.streak, r.best, r.errorIndex], [0, 0, 0, 0, -1]);
  for (let i = 1; i <= 5; i++) {
    r.edit('!');
    assert.equal(r.submit(r.target), true);
    assert.equal(r.streak, i);
    assert.equal(r.best, i);
  }
  assert.equal(r.submit(r.target.slice(0, 1)), false);
  assert.equal(r.streak, 0);
  assert.equal(r.submit('!'), false);
  assert.equal(r.submit(r.target), true);
  assert.equal(r.streak, 0);
  assert.equal(r.submit(r.target), true);
  assert.equal(r.streak, 1);
  assert.equal(r.best, 5);
  const fresh = new TypingRound(7, 21);
  assert.deepEqual([fresh.index, fresh.score, fresh.streak, fresh.best, fresh.errorIndex], [0, 0, 0, 0, -1]);
});
