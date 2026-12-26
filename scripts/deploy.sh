#!/bin/zsh
# 흔들흔들 달리기 배포: 검사 → 빌드 → main 푸시(GitHub Actions가 Pages 배포) → 공개 주소가 새 빌드와 같은지 확인.
# 사용: ./scripts/deploy.sh            (페이지만)
#       ./scripts/deploy.sh relay      (예비 서버 Cloud Run도 다시 배포)
set -e
cd "${0:A:h}/.."
URL=https://arthong1.github.io/shakingrun/

if [[ -n "$(git status --porcelain -- src microbit index.html s.html vite.config.js package.json)" ]]; then
  echo "커밋하지 않은 변경이 있어요. 먼저 커밋하세요."; git status --short; exit 1
fi
npm test
npm run build
# 기본판, class/, microbit/의 교사·학생 페이지와 보드 프로그램이 모두 새 빌드와 같은지(md5) 확인한다
PAGES=(index.html s.html class/index.html class/s.html microbit/index.html microbit/s.html microbit/shakingrun.hex microbit/LICENSES.txt)
SUM=$(cd dist && cat $PAGES | md5 -q)
git push origin HEAD:main
REV=$(git rev-parse --short HEAD)
echo "푸시 $REV · 배포 대기"
for i in {1..40}; do
  sleep 6
  LIVE=$(for p in $PAGES; do curl -s "$URL$p?v=$REV$i"; done | md5 -q)
  [[ "$LIVE" == "$SUM" ]] && { echo "공개판 반영 완료 ($((i*6))초) $URL"; break; }
  (( i == 40 )) && { echo "4분 안에 반영되지 않았어요"; exit 1; }
done
curl -s -o /dev/null -w "학생 페이지 %{http_code}\n" "${URL}s.html"
curl -s -o /dev/null -w "로고 없는 판 %{http_code} ${URL}class/\n" "${URL}class/"

if [[ "$1" == "relay" ]]; then
  G=$(command -v gcloud || echo /Users/hongchanu/Documents/Codex/2026-10-11/new-chat/work/vertex/google-cloud-sdk/bin/gcloud)
  "$G" run deploy shakingrun-relay --source relay --region asia-northeast3 --allow-unauthenticated \
    --min-instances 0 --max-instances 2 --concurrency 1000 --timeout 3600 --memory 256Mi --cpu 1 \
    --set-env-vars MAX_CONN=1500 --account=hongchanu579@gmail.com --project=project-4c78f0e6-e4f5-404c-a01 --quiet
  curl -s https://shakingrun-relay-1018805026593.asia-northeast3.run.app/; echo
fi
