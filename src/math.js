// 교사와 학생이 같은 설정·시드로 독립적으로 출제한다. ID는 화면 순서와 무관한 고정값.
export const TOPICS = [];
const generators = new Map();
function topic(id, grade, group, label, example, generate, tables = false) {
  TOPICS.push({ id, grade, group, label, example, tables });
  generators.set(id, generate);
}

topic(1, 1, '한 자리 수', '9까지 덧셈', '3 + 5', small(9, false));
topic(2, 1, '한 자리 수', '9까지 뺄셈', '8 − 3', small(9, true));
topic(3, 1, '한 자리 수', '10 만들기', '6 + □ = 10', makeTen);
topic(4, 1, '20까지의 수', '20까지 덧셈', '7 + 6', small(20, false));
topic(5, 1, '20까지의 수', '20까지 뺄셈', '13 − 6', small(20, true));
topic(6, 1, '두 자리 수', '받아올림 없는 덧셈', '24 + 13', columns(false, false));
topic(7, 1, '두 자리 수', '받아내림 없는 뺄셈', '37 − 13', columns(true, false));

topic(8, 2, '덧셈', '받아올림 없음', '42 + 35', columns(false, false));
topic(9, 2, '덧셈', '받아올림 있음', '38 + 24', columns(false, true));
topic(10, 2, '뺄셈', '받아내림 없음', '86 − 42', columns(true, false));
topic(11, 2, '뺄셈', '받아내림 있음', '62 − 24', columns(true, true));
topic(12, 2, '곱셈구구', '구구단', '3 × 4', table(false), true);
topic(13, 2, '곱셈구구', '구구단 빈칸', '3 × □ = 12', table(true), true);

topic(14, 3, '곱셈구구', '구구단', '7 × 8', table(false), true);
topic(15, 3, '곱셈구구', '구구단 빈칸', '7 × □ = 56', table(true), true);
topic(16, 3, '세 자리 수', '덧셈', '357 + 265', columns(false, true, 3));
topic(17, 3, '세 자리 수', '뺄셈', '622 − 265', columns(true, true, 3));
topic(18, 3, '곱셈', '두 자리 × 한 자리', '24 × 3', multiply(2, 1));
topic(19, 3, '곱셈', '세 자리 × 한 자리', '132 × 4', multiply(3, 1));
topic(20, 3, '곱셈', '두 자리 × 두 자리', '23 × 14', multiply(2, 2));
topic(21, 3, '나눗셈', '나누어떨어지는 나눗셈', '72 ÷ 6', divide(2, 1));
topic(22, 3, '나눗셈', '몫과 나머지', '74 ÷ 6', divide(2, 1, true));

topic(23, 4, '곱셈과 나눗셈', '세 자리 × 두 자리', '325 × 24', multiply(3, 2));
topic(24, 4, '곱셈과 나눗셈', '두 자리 ÷ 두 자리', '84 ÷ 14', divide(2, 2));
topic(25, 4, '곱셈과 나눗셈', '세 자리 ÷ 두 자리', '552 ÷ 23', divide(3, 2));
topic(26, 4, '분모가 같은 분수', '덧셈', '2/7 + 3/7', fractionSum(false, true));
topic(27, 4, '분모가 같은 분수', '뺄셈', '5/7 − 2/7', fractionSum(true, true));
topic(28, 4, '소수', '덧셈', '2.35 + 1.7', decimalSum(false));
topic(29, 4, '소수', '뺄셈', '4.05 − 1.7', decimalSum(true));

topic(30, 5, '자연수', '혼합 계산', '18 + 4 × 3', mixed);
topic(31, 5, '약수와 배수', '약수 찾기', '24의 약수는?', factor(false));
topic(32, 5, '약수와 배수', '배수 찾기', '6의 배수는?', factor(true));
topic(33, 5, '약수와 배수', '최대공약수', '12와 18의 최대공약수', common(false));
topic(34, 5, '약수와 배수', '최소공배수', '12와 18의 최소공배수', common(true));
topic(35, 5, '약분과 통분', '기약분수로 약분', '6/8의 기약분수는?', reduce);
topic(36, 5, '약분과 통분', '통분', '통분(분모 12): 1/3, 1/4', commonFractions);
topic(37, 5, '분수의 계산', '다른 분모 덧셈', '1/3 + 1/4', fractionSum(false, false));
topic(38, 5, '분수의 계산', '다른 분모 뺄셈', '3/4 − 1/6', fractionSum(true, false));
topic(39, 5, '분수의 계산', '분수의 곱셈', '2/3 × 3/5', fractionProduct('×'));
topic(40, 5, '소수의 계산', '소수의 곱셈', '1.2 × 0.7', decimalProduct('×'));

topic(41, 6, '분수의 나눗셈', '분수 ÷ 자연수', '3/4 ÷ 2', fractionProduct('÷', true));
topic(42, 6, '분수의 나눗셈', '분수 ÷ 분수', '2/3 ÷ 3/5', fractionProduct('÷'));
topic(43, 6, '소수의 나눗셈', '소수 ÷ 자연수', '4.8 ÷ 3', decimalProduct('÷', true));
topic(44, 6, '소수의 나눗셈', '소수 ÷ 소수', '3.6 ÷ 0.6', decimalProduct('÷'));
topic(45, 6, '비와 비율', '비율', '3 : 5의 비율은?', ratio);
topic(46, 6, '비와 비율', '백분율', '20명 중 7명은 몇 %?', percent);
topic(47, 6, '비와 비율', '비례식', '2 : 3 = 8 : □', proportion);
topic(48, 6, '종합', '혼합 복습', '자연수 · 분수 · 소수 · 비', review);

// Mulberry32. 난수 상태는 한 문제 안에서만 사용한다.
export function question({ topics, tables, level }, seed) {
  function int(min, max) {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return min + Math.floor(((t ^ (t >>> 14)) >>> 0) * (max - min + 1) / 4294967296);
  }
  const pick = (xs) => xs[int(0, xs.length - 1)];
  const generate = generators.get(pick(topics));
  const [prompt, answer, ...wrong] = generate({ int, pick, level, tables });
  // 먼저 같은 값의 표현을 통일한다. 재추첨 없이 가까운 오답 후보 중 3개만 뽑는다.
  const pool = [...new Set(wrong)].filter((x) => x !== answer).slice(0, 5);
  const choices = [];
  for (let i = 0; i < 3; i++) choices.push(pool.splice(int(0, pool.length - 1), 1)[0]);
  const correct = int(0, 3);
  choices.splice(correct, 0, answer);
  return { prompt, choices, correct };
}

// 오개념(자리 누락, 연산 혼동 등)을 우선하고, ±1~3으로 경계에서도 보기를 확보한다.
function numbers(prompt, n, mistakes = [], max = Infinity, format = String) {
  const values = [n, ...mistakes, n - 1, n + 1, n - 2, n + 2, n - 3, n + 3];
  return [prompt, ...values.filter((x) => x >= 0 && x <= max).map((x) => format(x))];
}

// a + b = 합에서 뺄셈을 역으로 만든다. 항상 0 이상.
function sum(a, b, subtract, blank, max) {
  const total = a + b;
  const left = subtract ? total : a, result = subtract ? a : total;
  const op = subtract ? '−' : '+';
  const prompt = blank ? `${left} ${op} □ = ${result}` : `${left} ${op} ${b}`;
  const n = blank ? b : result;
  return numbers(prompt, n, [n - 10, n + 10, Math.abs(left - (blank ? result : b)), left + (blank ? result : b)], max);
}

function small(max, subtract) {
  return ({ int, level }) => {
    if (max === 9) {
      const total = level === 0 ? int(2, 6) : int(5, 9);
      const b = int(level === 0 ? 0 : 1, total - 1);
      return sum(total - b, b, subtract, level === 2, max);
    }
    if (level === 0) return sum(int(10, 14), int(1, 5), subtract, false, max);
    const total = level === 1 ? int(11, 16) : int(12, 20);
    const limit = total > 18 ? 11 : 9;
    const b = int(total - limit, 9);
    return sum(total - b, b, subtract, level === 2, max);
  };
}

function makeTen({ int, level }) {
  const a = int(level === 2 ? 2 : 1, level === 1 ? 8 : 9);
  if (level === 0) return numbers(`${a} + □ = 10`, 10 - a, [a], 9);
  const b = int(1, level === 1 ? 9 - a : a - 1);
  const expr = level === 1 ? `${a} + □ + ${b}` : `${a} − ${b} + □`;
  const n = level === 1 ? 10 - a - b : 10 - a + b;
  return numbers(`${expr} = 10`, n, [10 - a, 10 - b, 10 - n], 9);
}

function columns(subtract, carry, digits = 2) {
  return ({ int, level }) => {
    // 일의 자리부터 받아올림을 지정하면 뺄셈도 같은 자리에서 받아내린다.
    let a = 0, b = 0, incoming = 0;
    for (let i = 0; i < digits; i++) {
      const last = i === digits - 1;
      const up = !last && carry && (digits === 2 || level > i);
      const low = up ? 10 : last ? [3, 4, 7][level] : 2 + incoming;
      const high = up ? (level === 0 ? 13 : 18) : last && level === 0 ? 6 : 9;
      const total = int(low, high) - incoming;
      const round = !last && !carry && level === 0;
      const y = round ? 0 : int(Math.max(1, total - 9), Math.min(9, total - 1));
      a += (total - y) * 10 ** i;
      b += y * 10 ** i;
      incoming = Number(up);
    }
    return sum(a, b, subtract, digits === 2 && level === 2, 10 ** digits - 1);
  };
}

function table(blank) {
  return ({ int, pick, level, tables }) => {
    const a = pick(tables), b = int(level === 2 ? 4 : 1, level === 0 ? 5 : 9);
    const n = a * b;
    if (blank) return numbers(`${a} × □ = ${n}`, b, [a, b + 2, b - 2], 9);
    return numbers(`${a} × ${b}`, n, [n - a, n + a, n - b, n + b, a + b], 81);
  };
}

function multiply(left, right) {
  return ({ int, level }) => {
    const unit = 10 ** (left - 1);
    const a = int([1, 2, 5][level] * unit, [3, 7, 10][level] * unit - 1);
    const b = right === 1 ? int(2 + 2 * level, [4, 6, 9][level])
      : level === 0 ? int(1, 5) * 10 : level === 1 ? int(11, 29) : int(3, 9) * 10 + int(3, 9);
    const n = a * b;
    const misplaced = a * (Math.floor(b / 10) + b % 10);
    return numbers(`${a} × ${b}`, n, [misplaced, n - 10, n + 10, n - a, n + a, n - b]);
  };
}

function divide(left, right, remainder = false) {
  return ({ int, level }) => {
    let d;
    if (right === 1) d = int(2 + 2 * level, [4, 7, 9][level]);
    else if (level === 0) d = int(1, 4) * 10;
    else if (level === 1) d = int(11, 19);
    else d = int(1, left === 2 ? 3 : 7) * 10 + int(3, 9);
    const r = remainder ? int(1, d - 1) : 0;
    const digits = right === 1 && level === 2 ? 3 : left;
    const min = Math.max(2, Math.ceil((10 ** (digits - 1) - r) / d));
    const max = Math.floor((10 ** digits - 1 - r) / d);
    const lower = level === 2 ? Math.max(min, Math.ceil(max / 2)) : min;
    const q = int(lower, level === 0 ? Math.min(max, 12) : max);
    const prompt = `${q * d + r} ÷ ${d}`;
    if (!remainder) return numbers(prompt, q, [q - 1, q + 1, q + 2, q - 2, q + 10]);
    const other = (r + 1) % d;
    const pair = (x, y) => `${x} … ${y}`;
    return [`${prompt} (몫과 나머지)`, pair(q, r), pair(q, other), pair(q - 1, r), pair(q + 1, r),
      pair(q + 1, d - r), pair(q - 1, other)];
  };
}

// 소수는 모두 정수 × 10^(-places)로 계산하고, 마지막에만 소수점을 찍는다.
function decimal(n, places) {
  if (!places) return String(n);
  const s = String(n).padStart(places + 1, '0');
  return `${s.slice(0, -places)}.${s.slice(-places)}`.replace(/\.?0+$/, '');
}

function decimalSum(subtract) {
  return ({ int, level }) => {
    const places = level + 1, scale = 10 ** places;
    const a = int(1, 19) * scale + int(0, scale / 10 - 1) * 10 + int(1, 9);
    let b = int(0, 9) * 10 + int(1, 9);
    if (subtract && places === 1 && (a + b) % 10 === 0) b += b % 10 === 9 ? -1 : 1;
    const aligned = b * (scale / 10);
    const left = subtract ? a + aligned : a, n = subtract ? a : a + aligned;
    const format = (x) => decimal(x, places);
    const prompt = `${format(left)} ${subtract ? '−' : '+'} ${decimal(b, 1)}`;
    return numbers(prompt, n, [subtract ? left - b : left + b, n - scale, n + scale, n + 10, n - 10], Infinity, format);
  };
}

function decimalProduct(op, natural = false) {
  return ({ int, level }) => {
    const pa = level === 2 ? 2 : 1, pb = natural ? 0 : 1;
    const a = int(0, [0, 4, 9][level]) * 10 + int(1, 9);
    const b = natural ? int(2, 4 + 2 * level) : int(0, [0, 1, 4][level]) * 10 + int(2, 9);
    // 나눗셈은 곱에서 역으로 구성한다. 끝자리 0이 생겨도 나누어지는 수가 소수가 되도록 한다.
    const x = a * b % (10 ** (pa + pb)) === 0 ? a + 1 : a;
    const product = x * b;
    const times = op === '×';
    const left = times ? decimal(x, pa) : decimal(product, pa + pb);
    const n = times ? product : x, places = times ? pa + pb : pa;
    const prompt = `${left} ${op} ${decimal(b, pb)}`;
    const format = (v) => decimal(v, places + 1);
    return numbers(prompt, n * 10, [n, n * 100, (n + 1) * 10, (n - 1) * 10, (n + 10) * 10], Infinity, format);
  };
}

function mixed({ int, level }) {
  const a = int(3, 9), b = int(2, 8), c = int(2, 9), d = int(2, 9);
  if (level === 0) return numbers(`${a} + ${b} × ${c}`, a + b * c, [(a + b) * c, a + b + c, a * b + c]);
  if (level === 1) return numbers(`(${a} + ${b}) × ${c} − ${d}`, (a + b) * c - d,
    [a + b * c - d, (a + b) * (c - d), (a + b) * c + d]);
  return numbers(`${a} × (${b} + ${c}) − ${b * d} ÷ ${d}`, a * (b + c) - b,
    [a * b + c - b, a * (b + c) + b, a * c, a * (b + c) - d]);
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

function lcm(a, b) { return a * b / gcd(a, b); }

function factor(multiple) {
  return ({ int, level }) => {
    const a = int([2, 4, 7][level], [6, 10, 15][level]);
    // 4나 6은 자신보다 작은 자연수 중 약수가 아닌 수가 3개 미만이다.
    const b = int(Math.max(2 + level, Math.ceil(8 / a)), [6, 9, 12][level]);
    const n = multiple ? a : a * b;
    const answer = multiple ? a * b : a;
    const prompt = `${n}의 ${multiple ? '배수' : '약수'}는?`;
    const wrong = [];
    // 약수가 많은 수에서도 정답 외의 약수·배수가 섞이지 않도록 직접 검사한다.
    for (let i = 1; i <= 12; i++) {
      for (const x of [answer - i, answer + i]) {
        const isWrong = multiple ? x % n !== 0 : x < n && n % x !== 0;
        if (x > 1 && isWrong) wrong.push(x);
      }
    }
    return [prompt, String(answer), ...wrong.map(String)];
  };
}

function common(multiple) {
  return ({ int, level, pick }) => {
    const k = int(2 + level, [5, 9, 12][level]);
    const x = int(2, 3 + 2 * level), y = level === 0 ? x + 1 : x + pick([1, 2, 3, 5]);
    const a = k * x, b = k * y, g = gcd(a, b), m = lcm(a, b);
    const particle = [0, 1, 3, 6, 7, 8].includes(a % 10) ? '과' : '와';
    const prompt = `${a}${particle} ${b}의 ${multiple ? '최소공배수' : '최대공약수'}는?`;
    if (multiple) return numbers(prompt, m, [a * b, m * 2, b, a + b, m + a, m - b]);
    return numbers(prompt, g, [k, x, y, g * 2, a, Math.floor(g / 2)], a);
  };
}

// 분수는 약분한 문자열을 값의 키로도 쓴다. 4학년 동분모 계산과 통분은 분모를 고정한다.
function fraction(n, d) {
  const g = gcd(n, d);
  return d === g ? String(n / d) : `${n / g}/${d / g}`;
}

function fractions(prompt, n, d, mistakes) {
  return [prompt, fraction(n, d), ...mistakes, fraction(n + 1, d), fraction(Math.abs(n - 1), d),
    fraction(n + 2, d), fraction(n + 3, d), fraction(n + 4, d)];
}

function reduce({ int, level }) {
  const d = int(3 + 2 * level, 6 + 3 * level);
  const n = int(1, d - 1), k = int([2, 3, 6][level], [3, 6, 12][level]);
  return fractions(`${n * k}/${d * k}의 기약분수는?`, n, d,
    [fraction(n, d * k), fraction(n, d + 1), fraction(n + 1, d + 1), fraction(n, d + k), fraction(d - n, d)]);
}

function denominators({ pick, level }) {
  // 한쪽이 배수 → 서로소 → 1보다 큰 공약수가 있으나 배수가 아닌 경우
  return pick([
    [[2, 4], [2, 6], [3, 6], [3, 9], [4, 8], [5, 10]],
    [[2, 5], [3, 4], [3, 5], [4, 5], [5, 6], [3, 7]],
    [[4, 6], [6, 8], [6, 9], [8, 12], [9, 12], [10, 15], [6, 10]],
  ][level]);
}

function commonFractions(ctx) {
  const [b, d] = denominators(ctx);
  const a = ctx.int(1, b - 1), c = ctx.int(1, d - 1);
  const m = lcm(b, d), x = a * m / b, y = c * m / d;
  const pair = (u, v) => `${u}/${m}, ${v}/${m}`;
  return [`통분(분모 ${m}): ${a}/${b}, ${c}/${d}`, pair(x, y),
    pair(a, c), pair(a, y), pair(x, c), pair(x + 1, y), pair(x, y + 1), pair(x + 1, y + 1)];
}

function fractionSum(subtract, same) {
  return (ctx) => {
    const { int, level } = ctx;
    const [b, d] = same ? Array(2).fill(int(4 + level * 3, 6 + level * 4)) : denominators(ctx);
    const a = int(1, b - 1) + (same && level === 2 ? b : 0);
    const c = int(1, d - 1);
    const m = lcm(b, d), x = a * m / b, y = c * m / d;
    const first = `${a}/${b}`, second = `${c}/${d}`;
    const prompt = !subtract ? `${first} + ${second}` : x < y ? `${second} − ${first}` : `${first} − ${second}`;
    const n = subtract ? Math.abs(x - y) : x + y;
    const opposite = subtract ? x + y : Math.abs(x - y);
    if (same) return numbers(prompt, n, [opposite, n + m, n - m], Infinity, (v) => `${v}/${m}`);
    const raw = subtract ? Math.abs(a - c) : a + c;
    return fractions(prompt, n, m, [fraction(raw, m), fraction(raw, b + d), fraction(opposite, m), fraction(n, b * d)]);
  };
}

function fractionProduct(op, natural = false) {
  return ({ int, level }) => {
    const b = int(3 + level, 5 + level * 3), d = natural ? 1 : int(3, 5 + level * 3);
    const c = natural ? int(2, 4 + 2 * level) : int(1, d - 1);
    const a = level === 0 ? 1 : level === 1 ? int(2, b - 1) : int(b + 1, 2 * b - 1);
    const prompt = `${a}/${b} ${op} ${natural ? c : `${c}/${d}`}`;
    const times = op === '×';
    const n = a * (times ? c : d), den = b * (times ? d : c);
    return fractions(prompt, n, den, [fraction(den, n), fraction(a * (times ? d : c), b * (times ? c : d)),
      fraction(n, b), fraction(a, den), fraction(a + c, b + d)]);
  };
}

function ratio({ int, level }) {
  const b = int(3, 7 + 2 * level), a = level === 2 ? int(b + 1, 2 * b - 1) : int(1, b - 1);
  const k = level === 0 ? 1 : int(2, 4 + 2 * level);
  return fractions(`${a * k} : ${b * k}의 비율은?`, a, b,
    [fraction(b, a), fraction(a, a + b), fraction(b, a + b), fraction(Math.abs(b - a), b)]);
}

function percent({ int, pick, level }) {
  const total = pick([[10, 100], [20, 25, 50], [40, 80, 200]][level]);
  const unit = total / gcd(total, 1000);
  const part = int(1, total / unit - 1) * unit;
  const n = part * 1000 / total;
  return numbers(`${total}명 중 ${part}명은 몇 %?`, n,
    [1000 - n, part * 10, n - 100, n + 100, n + 10, n - 10], 1000, (x) => `${decimal(x, 1)}%`);
}

function proportion({ int, level }) {
  const a = int(2, 7), b = int(a + 1, a + 6), k = int(2, 5 + level * 2);
  if (level === 0) return numbers(`${a} : ${b} = ${a * k} : □`, b * k, [b + a * (k - 1), b + k, a * k]);
  if (level === 1) return numbers(`□ : ${b} = ${a * k} : ${b * k}`, a, [a * k - b * (k - 1), k, b, a * k]);
  const j = k - 1;
  return numbers(`${a * j} : ${b * j} = □ : ${b * k}`, a * k, [a * j + b, a * j, b * k, a + k]);
}

function review(ctx) {
  return generators.get(ctx.pick([30, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47]))(ctx);
}
