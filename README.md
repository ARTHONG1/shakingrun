# 흔들흔들 쉐이킹런

교실용 흔들기 달리기 게임. 교사 PC에 크리스마스 설원 3D 경주가 나오고, 학생은 폰으로 방 번호(또는 QR)로 들어와 폰을 흔들어 달린다.
이미지·외부 라이브러리 파일 없이 코드만으로 그린다(Three.js 번들).

- 교사 화면: https://arthong1.github.io/shakingrun/
- 학생 폰: https://arthong1.github.io/shakingrun/s.html
- 데모(가상 선수 24명): https://arthong1.github.io/shakingrun/?demo

## 수업 진행
1. PC에서 방 이름(선택)을 적고 **선생님 방 만들기**를 누른다. 로그인은 필요 없다.
2. 학생은 화면의 QR, 초대 링크 또는 4자리 번호로 입장한다. 공개 중계를 사용하므로 실명이나 개인정보 대신 별명·번호를 쓴다.
3. 선생님은 명단과 팀을 확인하고 출발한다. 학생은 휴대폰을 두 손으로 잡고 제자리에서 흔들며, 받은 선물은 버튼으로 사용한다.
4. 같은 탭에서 새로고침하면 복구된다. 창을 닫아도 같은 브라우저에서 마지막 저장 후 3시간 안에 **이어하기**가 가능하다. **방 종료**는 저장한 명단과 점수를 지운다.

## 연결
무료 공개 MQTT 중계(EMQX, HiveMQ)를 먼저 쓰고, 안 될 때만 예비 서버(`relay/`, Cloud Run)를 쓴다.
교사 PC가 경기를 진행하고 학생은 누적 흔들기 횟수와 아이템 사용을 보낸다. 번호 중복을 먼저 확인하지만 중계가 단절되면 겹칠 수 있다. 초대 링크의 방 표식은 혼선을 줄이는 용도이지 인증 수단은 아니다.

## 개발
```
npm install
npm run dev        # http://localhost:5180/
npm test           # QR·네트워크 검사
npm run build      # dist/index.html, dist/s.html, dist/assets/ (학생용 코드와 수학 3D 모듈 포함)
node test/bots.mjs 1234 35   # 가상 학생 35명
```
