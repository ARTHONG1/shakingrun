// 문제 생성기 내부값을 쓰지 않고 실제로 표시되는 식과 보기만으로 검산한다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOPICS, question } from '../src/math.js';

const allTables = Object.freeze([2, 3, 4, 5, 6, 7, 8, 9]);
const config = (grade, topics, level, tables = allTables) => Object.freeze({
  grade, topics: Object.freeze(topics), level, tables: Object.freeze(tables), duration: 60,
});

test('학년별 고정 ID, 한글 제목, 예시, 단 선택 범위', () => {
  assert.deepEqual(TOPICS.map((t) => t.id), Array.from({ length: 48 }, (_, i) => i + 1));
  const names = new Set();
  for (const { id, grade, group, label, example, tables } of TOPICS) {
    assert.equal(grade, 1 + [7, 13, 22, 29, 40].filter((end) => id > end).length);
    assert.match(group, /[가-힣]/);
    assert.match(label, /[가-힣]/);
    assert.match(example, /\S/);
    assert.equal(tables, [12, 13, 14, 15].includes(id));
    names.add(`${grade}/${group}/${label}`);
  }
  assert.equal(names.size, TOPICS.length);
});

// 정수·소수·분수·백분율을 약분하지 않은 BigInt 쌍으로 읽고 교차곱으로 비교한다.
function value(text) {
  const m = /^(0|[1-9]\d*)(?:\.([0-9]+)|\/([1-9]\d*))?(%?)$/.exec(text);
  assert.ok(m, `수 표기 오류: ${text}`);
  const [, whole, decimal = '', denominator, percent] = m;
  return [BigInt(whole + decimal), BigInt(denominator || '1' + '0'.repeat(decimal.length)) * (percent ? 100n : 1n)];
}
const equal = ([a, b], [c, d]) => a * d === c * b;

function expression(text) {
  // 괄호 안을 먼저 처리하고, 연산자 우선순위가 낮은 순으로 식을 나눈다.
  if (text.includes('(')) {
    text = text.replace(/\(([^()]+)\)/g, (_, inner) => {
      const [n, d] = expression(inner);
      assert.equal(d, 1n);
      return String(n);
    });
  }
  for (const ops of [['+', '−'], ['×', '÷', ':']]) {
    const i = Math.max(...ops.map((op) => text.lastIndexOf(` ${op} `)));
    if (i < 0) continue;
    const [a, b] = expression(text.slice(0, i));
    const [c, d] = expression(text.slice(i + 3));
    switch (text[i + 1]) {
      case '+': return [a * d + b * c, b * d];
      case '−': return [a * d - b * c, b * d];
      case '×': return [a * c, b * d];
      default:
        assert.notEqual(c, 0n);
        return [a * d, b * c];
    }
  }
  return value(text);
}

function solves(prompt, choice) {
  if (prompt.includes('□')) {
    assert.match(choice, /^\d+$/);
    const [left, right] = prompt.replace('□', choice).split(' = ');
    return equal(expression(left), expression(right));
  }
  if (prompt.endsWith('(몫과 나머지)')) {
    const [n, divisor] = prompt.match(/\d+/g).map(Number);
    const [q, r] = choice.split(' … ').map(Number);
    assert.ok(r >= 0 && r < divisor);
    assert.ok(n % divisor > 0);
    return n === q * divisor + r;
  }
  if (prompt.startsWith('통분')) {
    const [, m, a, b] = /^통분\(분모 (\d+)\): (\d+\/\d+), (\d+\/\d+)$/.exec(prompt);
    const [x, y] = choice.split(', ');
    assert.ok(x.endsWith('/' + m) && y.endsWith('/' + m));
    return equal(value(x), value(a)) && equal(value(y), value(b));
  }
  if (prompt.endsWith('의 기약분수는?')) {
    const [a, b] = value(choice);
    for (let i = 2n; i <= a && i <= b; i++) if (!(a % i) && !(b % i)) return false;
    return equal(value(prompt.split('의')[0]), [a, b]);
  }
  if (prompt.endsWith('의 비율은?')) return equal(value(choice), expression(prompt.split('의')[0]));
  const [a, b] = prompt.match(/\d+/g).map(Number);
  if (prompt.endsWith('몇 %?')) {
    assert.match(choice, /%$/);
    return equal(value(choice), [BigInt(b), BigInt(a)]);
  }
  if (prompt.endsWith('의 약수는?')) return a % Number(choice) === 0;
  if (prompt.endsWith('의 배수는?')) return Number(choice) % a === 0;
  if (prompt.endsWith('최대공약수는?')) {
    for (let i = Math.min(a, b); i >= 1; i--) if (!(a % i) && !(b % i)) return i === Number(choice);
  }
  if (prompt.endsWith('최소공배수는?')) {
    for (let i = a; i <= a * b; i += a) if (!(i % b)) return i === Number(choice);
  }
  return equal(value(choice), expression(prompt));
}

function verify(q) {
  const { prompt, choices, correct } = q;
  assert.match(prompt, /\S/);
  assert.doesNotMatch(prompt, /undefined|NaN|Infinity|[eE][+-]/);
  assert.equal(choices.length, 4);
  assert.ok(Number.isInteger(correct) && correct >= 0 && correct <= 3);
  const seen = [];
  for (const [i, choice] of choices.entries()) {
    assert.match(choice, /\S/);
    const parts = choice.split(/, | … /).map(value);
    for (const prev of seen) {
      assert.equal(parts.length, prev.length);
      assert.ok(!parts.every((x, j) => equal(x, prev[j])), '같은 값의 보기');
    }
    seen.push(parts);
    assert.equal(solves(prompt, choice), i === correct, '정답과 검산 결과 불일치');
  }
}

function checkTopic(id, level, { prompt, choices, correct }) {
  const filled = prompt.replace('□', choices[correct]);
  const [a, b] = filled.match(/\d+/g).map(Number);
  if (id <= 11 || id === 16 || id === 17) {
    const sub = [2, 5, 7, 10, 11, 17].includes(id) || (id === 3 && level === 2);
    assert.ok(filled.includes(sub ? ' − ' : ' + '));
    const max = id <= 2 ? 9 : id === 3 ? 10 : id <= 5 ? 20 : id <= 11 ? 99 : 999;
    assert.ok(a <= max && b <= max && (sub ? a >= b : a + b <= max));
    assert.ok(choices.every((x) => Number(x) <= max));
    if (id === 3) assert.ok(prompt.endsWith('= 10'));
    if (id >= 6) {
      const min = id < 16 ? 10 : 100;
      assert.ok(a >= min && b >= min);
      const carry = sub ? a % 10 < b % 10 : a % 10 + b % 10 >= 10;
      assert.equal(carry, id >= 16 ? level > 0 : id === 9 || id === 11);
      if (min === 100) {
        const hundreds = sub ? a % 100 < b % 100 : a % 100 + b % 100 >= 100;
        assert.equal(hundreds, level === 2);
      }
    }
  }
  if ([18, 19, 20, 23, 24, 25].includes(id)) {
    assert.equal(String(a).length, [19, 23, 25].includes(id) ? 3 : 2);
    assert.equal(String(b).length, [18, 19].includes(id) ? 1 : 2);
    assert.ok(prompt.includes(id < 24 ? '×' : '÷'));
  }
  if ([21, 22, 24, 25].includes(id)) {
    assert.equal(a % b !== 0, id === 22);
    if (id < 23) assert.ok(b >= 2 && b <= 9);
  }
  if ([26, 27, 37, 38].includes(id)) {
    const [, d1, , d2] = prompt.match(/\d+/g).map(Number);
    assert.equal(d1 === d2, id < 30);
    assert.ok(prompt.includes(id === 26 || id === 37 ? '+' : '−'));
  }
  if (id === 28 || id === 29 || id === 40) assert.match(prompt, /^\d+\.\d+ [+−×] \d+\.\d+$/);
  if (id === 39) assert.match(prompt, /^\d+\/\d+ × \d+\/\d+$/);
  if (id >= 41 && id <= 44) {
    const [x, y] = prompt.split(' ÷ ');
    const type = id <= 42 ? /^\d+\/\d+$/ : /^\d+\.\d+$/;
    assert.match(x, type);
    assert.match(y, id % 2 ? /^\d+$/ : type);
  }
}

const seeds = [0, 1, 0x7fffffff, 0x80000000, 0xfffffffe, 0xffffffff,
  ...Array.from({ length: 300 }, (_, i) => Math.imul(i + 1, 0x9e3779b9) >>> 0)];

for (let grade = 1; grade <= 6; grade++) {
  test(`${grade}학년: 전 유형·난이도 결정성, 보기 동치, 독립 검산, 자릿수와 받아올림`, () => {
    for (const { id } of TOPICS.filter((t) => t.grade === grade)) {
      const variants = new Set();
      for (let level = 0; level <= 2; level++) {
        const cfg = config(grade, [id], level);
        const prompts = new Set(), positions = new Set();
        for (const seed of seeds) {
          const q = question(cfg, seed);
          try {
            assert.deepEqual(question({ ...cfg, duration: 300 }, seed), q);
            verify(q);
            checkTopic(id, level, q);
          } catch (err) {
            throw new Error(JSON.stringify({ id, level, seed, q }), { cause: err });
          }
          prompts.add(q.prompt);
          positions.add(q.correct);
        }
        assert.equal(positions.size, 4);
        assert.ok(prompts.size >= 5);
        variants.add([...prompts].join('|'));
      }
      assert.equal(variants.size, 3, `난이도별 문제 변화: ${id}`);
    }
  });
}

test('구구단과 빈칸은 선택한 단에서만 출제하고 모든 선택 단을 사용한다', () => {
  for (const { grade, id } of TOPICS.filter((t) => t.tables)) {
    for (const tables of [...allTables.map((x) => [x]), [2, 5, 7], [9, 3]]) {
      for (let level = 0; level <= 2; level++) {
        const cfg = config(grade, [id], level, tables);
        const used = new Set();
        for (const seed of seeds.slice(0, 64)) {
          const q = question(cfg, seed);
          const [a, b] = q.prompt.replace('□', q.choices[q.correct]).match(/\d+/g).map(Number);
          assert.equal(q.prompt.includes('□'), id === 13 || id === 15);
          assert.ok(tables.includes(a));
          assert.ok(b >= 1 && b <= 9);
          used.add(a);
          verify(q);
        }
        assert.deepEqual(used, new Set(tables));
      }
    }
  }
});

test('복수 유형 선택과 시드 재생은 호출 순서와 무관하다', () => {
  const cfg = config(5, [31, 32, 35, 36], 1);
  const snapshots = seeds.map((seed) => question(cfg, seed));
  const types = new Set();
  for (const [i, q] of snapshots.entries()) {
    verify(q);
    const category = q.prompt.match(/약수|배수|기약분수|통분/);
    assert.ok(category);
    types.add(category[0]);
    assert.deepEqual(question(cfg, seeds[i]), q);
  }
  assert.equal(types.size, 4);
});

test('작은 수의 약수·배수: 4와 6처럼 오답이 모자라는 경우를 피하고 다른 정답을 섞지 않는다', () => {
  for (const id of [31, 32]) {
    const cfg = config(5, [id], 0);
    const seen = new Set();
    for (let seed = 0; seed < 512; seed++) {
      const q = question(cfg, seed);
      const n = parseInt(q.prompt, 10);
      seen.add(n);
      if (id === 31) assert.ok(q.choices.every((x) => x > 1 && x < n));
      verify(q);
    }
    assert.equal(Math.min(...seen), id === 31 ? 8 : 2);
  }
});
