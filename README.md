# 흔들흔들 쉐이킹런

흔들기·수학 레이스·타자 대결을 개인전과 팀전으로 즐기는 교실용 설원 경주. 교사는 전체화면으로 중계하고 학생은 오른쪽에서 자기 캐릭터 또는 팀 썰매를 보며 달린다.
이미지·외부 라이브러리 파일 없이 코드만으로 그린다(Three.js 번들).

- 교사 화면: https://arthong1.github.io/shakingrun/
- 학생 폰: https://arthong1.github.io/shakingrun/s.html
- 데모(가상 선수 24명): https://arthong1.github.io/shakingrun/?demo
- 로고 없는 판: https://arthong1.github.io/shakingrun/class/ (같은 코드로 빌드하고 협업 로고와 소개 창만 뺀다. `index.html`의 `<!-- brand -->` 구간과 `vite.config.js`의 `PLAIN` 참고)
- 시연 영상: 교사 첫 화면의 **▶ 시연 영상**을 누르면 창에서 유튜브가 재생된다. 누르기 전에는 유튜브에 접속하지 않는다. 영상을 바꿀 때는 `vite.config.js`의 `FILM`(두 판)과 `index.html`의 `#film`(기존판 ID와 유튜브 링크)을 함께 고친다.

## 수업 진행
1. PC에서 방 이름(선택)을 적고 **선생님 방 만들기**를 누른다. 로그인은 필요 없다.
2. 학생은 화면의 QR, 초대 링크 또는 4자리 번호로 입장한다. 공개 중계를 사용하므로 실명이나 개인정보 대신 별명·번호를 쓴다.
3. 선생님은 명단과 팀을 확인하고 출발한다. 학생은 휴대폰을 두 손으로 잡고 제자리에서 흔들거나 수학 문제를 풀거나 한글을 입력한다. 선물은 각자의 오른쪽 버튼으로 사용한다. 팀 순위는 아이템을 반영한 개인별 기여도의 합계다.
4. 흔들기와 수학은 같은 탭에서 새로고침하면 복구된다. 창을 닫아도 같은 브라우저에서 마지막 저장 후 3시간 안에 **이어하기**가 가능하다. **방 종료**는 저장한 명단과 점수를 지운다.
5. 타자 대결은 닉네임을 직접 입력하고 이번 판만 겨룬다. 교사가 새로고침하면 방이 종료된다. 새로고침한 학생은 다음 판을 기다린다. 게임이 타자 방의 닉네임과 점수를 브라우저 저장소에 남기지 않는다.

## 연결
무료 공개 MQTT 중계(EMQX, HiveMQ)를 먼저 쓰고, 안 될 때만 예비 서버(`relay/`, Cloud Run)를 쓴다.
교사 PC가 경기를 진행하고 학생은 모드에 따라 누적 흔들기 횟수, 선택한 답 또는 타자 진행 수치(원문 제외)와 아이템 사용을 보낸다. 번호 중복을 먼저 확인하지만 중계가 단절되면 겹칠 수 있다. 초대 링크의 방 표식은 혼선을 줄이는 용도이지 인증 수단은 아니다.

## 개발
```
npm install
npm run dev        # http://localhost:5180/
npm test           # 점수·게임 규칙·QR·네트워크 검사
PORT=5497 npm run relay  # 로컬 타자 40인 검사용 (별도 터미널)
npm run e2e -- local     # 개발 서버에서 6경기 (타자만: npm run e2e -- local typing)
npm run e2e              # 공개판에서 6경기
npm run e2e -- https://arthong1.github.io/shakingrun/class/   # 로고 없는 판
npm run build      # dist/index.html, dist/s.html, dist/assets/, dist/class/ (학생용 코드와 경주 3D 모듈 포함)
node test/bots.mjs 1234 35   # 가상 학생 35명
```


## 마이크로비트 시험판 (로고 없음)

- 교사: https://arthong1.github.io/shakingrun/microbit/ · 학생: https://arthong1.github.io/shakingrun/microbit/s.html?join=1
- 학생 PC의 Chrome/Edge에서만 USB를 연결한다. [보드 설치·재빌드](microbit/README.md). 가속도는 학생 브라우저에서만 처리하며 기존 폰과 같은 알고리즘을 쓴다. A는 아이템, B는 대기 중 연습 기록 초기화. USB가 끊기면 다시 연결한다.
- `npm run build` 후 `npm run preview` → `/microbit/`. Vite에서 시험판에만 `/* mb */` 블록과 설치 안내를 포함한다. 기존 두 판과 방·참가자 저장 키를 분리하며 서버, 방 코드 체계와 통신 규약은 같다.
- `npm test`에 USB 단위 검사가 있다. `PORT=5497 npm run relay`와 미리보기를 띄우고 `playwright-cli run-code --filename=test/e2e-microbit.js`로 가상 USB와 폰의 혼합 경기를 확인한다. USB 권한과 센서 감도는 실물로 별도 점검한다.
