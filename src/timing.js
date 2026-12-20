// 흔들기 경기의 선택지와 막판 연출 기준을 교사 화면과 학생 휴대폰이 공유한다.
export const SHAKE_TIMES = [15, 30, 60, 90, 120, 180];
export const DEFAULT_TIME = 60;
export const feverSeconds = duration => Math.min(10, Math.round(duration / 6));

export function durationLabel(seconds) {
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return [m && `${m}분`, s && `${s}초`].filter(Boolean).join(' ');
}

export function clockText(left) {
  const seconds = Math.ceil(left);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
