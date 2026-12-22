#!/bin/zsh
# 눈으로 보는 E2E: 브라우저 창(교사 PC + 가상 폰 3대)을 띄워 test/e2e-phones.js를 실행한다.
# 사용: ./scripts/e2e.sh          (공개판)
#       ./scripts/e2e.sh local    (개발 서버 http://localhost:5180/)
#       ./scripts/e2e.sh <주소>
#       ./scripts/e2e.sh https://arthong1.github.io/shakingrun/class/   (로고 없는 판)
set -e
cd "${0:A:h}/.."
S="${AGY_PLAYWRIGHT_SESSION:-shakingrun}"
case "$1" in
  "") BASE=https://arthong1.github.io/shakingrun/ ;;
  local) BASE=http://localhost:5180/ ;;
  *) BASE="$1" ;;
esac
PW=$(command -v playwright-cli || ls ~/Library/VibeCoding/AgentTools/playwright/*/node_modules/.bin/playwright-cli | tail -1)
# 창이 보이는 브라우저가 없으면 새로 연다(이미 열려 있으면 그대로 사용)
if ! "$PW" list 2>/dev/null | grep -A3 -- "$S" | grep -q "headed: true"; then
  "$PW" -s="$S" close >/dev/null 2>&1 || true
  "$PW" -s="$S" open --headed about:blank >/dev/null
fi
MODES=(solo team math mathteam typing)
if [[ -n "$2" ]]; then MODES=("$2"); fi
for MODE in "${MODES[@]}"; do
  TEAM=false; MATH=false
  [[ "$MODE" == *team ]] && TEAM=true
  [[ "$MODE" == math* ]] && MATH=true
  TMP=$(mktemp -t e2e)
  if [[ "$MODE" == typing ]]; then
    # 타자는 한 방에서 개인전 → 팀전으로 변경하며 기록 초기화까지 확인한다.
    COUNT=3
    if [[ "$1" == local ]]; then COUNT=40; fi
    sed -e "s#const base='http://127.0.0.1:5498/', count=40;#const base='$BASE', count=$COUNT;#" \
        -e "s/return results;/return '통과 타자 개인전·팀전 ' + JSON.stringify(results);/" test/e2e-typing.js > "$TMP"
  else
    sed -e "s#'https://arthong1.github.io/shakingrun/'#'$BASE'#" -e "s/const teamRace = false/const teamRace = $TEAM/" -e "s/const mathRace = false/const mathRace = $MATH/" test/e2e-phones.js > "$TMP"
  fi
  # 로고 없는 판은 방과 참가 기록의 저장 이름이 다르다.
  if [[ "$BASE" == */class/ ]]; then sed -i '' -e 's/sr_teacher/sr_teacher_class/g' -e 's/sr_me/sr_me_class/g' "$TMP"; fi
  OUT=$("$PW" -s="$S" --raw run-code --filename="$TMP")
  rm -f "$TMP"
  print -r -- "$OUT" | sed 's/\\n/\n/g; s/^"//; s/"$//'
  [[ "$OUT" == \"통과* ]] || exit 1
done
