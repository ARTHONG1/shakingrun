# 흔들흔들 달리기

교실용 흔들기 달리기 게임. 교사 PC에 노을 사막 3D 경주가 나오고, 학생은 폰으로 방 번호(또는 QR)로 들어와 폰을 흔들어 달린다.
이미지·외부 라이브러리 파일 없이 코드만으로 그린다(Three.js 번들).

- 교사 화면: https://arthong1.github.io/shakingrun/
- 학생 폰: https://arthong1.github.io/shakingrun/s.html?r=방번호
- 데모(가상 선수 24명): https://arthong1.github.io/shakingrun/?demo

## 연결
무료 공개 MQTT 중계(EMQX, HiveMQ)를 먼저 쓰고, 안 될 때만 예비 서버(`relay/`, Cloud Run)를 쓴다.
교사 PC가 기준이며 학생은 이번 판 누적 흔든 횟수만 보낸다.

## 개발
```
npm install
npm run dev        # http://localhost:5180/
npm test           # QR·네트워크 검사
npm run build      # dist/index.html, dist/s.html
node test/bots.mjs 1234 35   # 가상 학생 35명
```
