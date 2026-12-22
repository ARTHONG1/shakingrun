import { courses } from './typing.js';
import { durationLabel } from './timing.js';
import './typingLobby.css';

const $ = id => document.getElementById(id);

function choices(el, values, key, label, change) {
  el.replaceChildren(...values.map(value => {
    const b = document.createElement('button');
    b.dataset[key] = value;
    b.textContent = label(value);
    b.onclick = () => change(value);
    return b;
  }));
  return value => {
    for (const b of el.children) b.setAttribute('aria-pressed', String(+b.dataset[key] === value));
  };
}

// 초대 또는 설정 적용 전에는 현재 방의 급수·팀 편성을 건드리지 않는다.
export function setupTyping(config, teams, editing, apply, back) {
  let grade = config?.grade ?? 7, seconds = config?.duration ?? 30;
  const teamCount = $('typingTeams');
  teamCount.replaceChildren(...Array.from({ length: 8 }, (_, i) =>
    new Option(i ? `팀전 · ${i + 1}팀` : '개인전', i + 1)));
  teamCount.value = String(config ? teams : 1);
  teamCount.onchange = summary;
  const selectTime = choices($('typingTimes'), [30, 60, 120, 180], 'seconds', durationLabel, value => {
    seconds = value;
    selectTime(seconds);
    summary();
  });
  const selectGrade = choices($('typingGrades'), [9, 8, 7, 6, 5, 4, 3, 2, 1], 'grade', n => `${n}급`, preview);
  function preview(value) {
    grade = value;
    selectGrade(grade);
    const { title, prompts } = courses[grade];
    $('typingCourse').textContent = `${grade}급 · ${title}`;
    const examples = $('typingExamples');
    examples.classList.toggle('sentences', grade <= 3);
    examples.replaceChildren(...prompts.slice(0, 3).map(prompt => {
      const sample = document.createElement('li');
      sample.textContent = prompt;
      return sample;
    }));
    summary();
  }
  function summary() {
    const n = +teamCount.value;
    $('typingStatus').textContent = `한글 ${grade}급 · ${n > 1 ? `${n}팀` : '개인전'} · ${durationLabel(seconds)}`;
    $('typingRule').textContent = (n > 1 ? '팀원별 누적 점수의 합계로 겨뤄요.' : '모두 같은 순서로 나온 글을 따라 쳐요.')
      + (editing && n !== teams ? ' 팀을 새로 나눠요.' : ' 같은 종류의 키보드를 권장해요.');
  }
  selectTime(seconds);
  preview(grade);
  $('typingConfirm').textContent = editing ? '설정 적용하기' : '학생 초대하기';
  $('typingConfirm').onclick = () => apply(+teamCount.value, seconds, { grade });
  $('typingBack').textContent = editing ? '← 취소' : '← 뒤로';
  $('typingBack').onclick = back;
  $('typingPicker').onkeydown = e => {
    if (e.key === 'Escape' && e.target !== teamCount) back();
  };
  $('typingPicker').querySelector('.typingBody').scrollTop = 0;
}

export function typingCounts(players, teams) {
  const el = $('typingCounts');
  el.hidden = teams.length < 2;
  const counts = teams.map(() => 0);
  for (const p of players) counts[p.teamIdx]++;
  el.replaceChildren(...teams.map(({ label, color }, i) => {
    const chip = document.createElement('span');
    chip.style.setProperty('--c', color);
    chip.textContent = `${label} ${counts[i]}명`;
    return chip;
  }));
  if (new Set(counts).size > 1) {
    const note = document.createElement('strong');
    note.textContent = '팀별 인원이 달라요. 인원수와 관계없이 점수를 합산해요.';
    el.append(note);
  }
}
