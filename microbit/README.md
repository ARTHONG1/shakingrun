# 쉐이킹런 micro:bit USB 컨트롤러

BBC micro:bit V1·V2에 같은 [shakingrun.hex](./shakingrun.hex)를 사용한다. Nordic 칩을 쓰는 해당 보드용이며 재배포할 때는 [LICENSES.txt](./LICENSES.txt)를 함께 제공한다. 공식 MicroPython 런타임은 그대로 두고 두 보드의 파일시스템에 [main.py](./main.py)만 넣었다.

## 설치와 확인

1. **기존 보드 프로그램과 파일이 지워질 수 있으므로 먼저 원본을 보관한다.** 데이터 전송용 USB 케이블로 보드를 연결한다.
2. `shakingrun.hex`를 `MICROBIT` 드라이브에 복사한다. 뒷면 표시등이 깜박이는 동안 케이블을 빼지 않는다. 복사가 끝나고 재시작하면 앞면에 체크 표시(✓)가 계속 켜진다. 이는 프로그램 준비 표시이며 게임의 연결 상태는 아니다.
3. 시리얼 모니터를 열어 115200 baud, 8N1, 흐름 제어 없음으로 수신만 한다. 보드를 가볍게 기울이면 축 값이 바뀐다. A와 B를 각각 누르고 있는 동안 끝 두 값이 `1,0`과 `0,1`, 함께 누르면 `1,1`, 놓으면 `0,0`인지 확인한다. 게임에 연결하기 전에 모니터를 닫는다.
4. 시리얼 입력으로 실행이 중단되면 보드 뒷면 리셋 버튼을 누른다. 케이블에 여유를 두고 제자리에서 작게 움직인다.

## SR1 통신 규약

USB 시리얼에 ASCII 한 줄씩 출력한다. 예: `SR1,1250,-16,32,-1000,1,0` 뒤에 LF(`0x0A`)가 온다. 수신을 중간에 시작했으면 불완전한 첫 줄은 무시한다.

- `SR1,t,x,y,z,a,b` 순서. 버전 표식 뒤에는 공백 없는 십진 정수 6개가 온다.
- `t`: 실행 시간(ms). 리셋 또는 2³⁰ ms(약 12.4일)마다 처음부터 센다.
- `x,y,z`: 중력을 포함한 가속도(mg, 1000 mg = 1 g). 지원 시 ±4 g 범위로 설정한다.
- `a,b`: 각 버튼의 현재 상태(눌림 1, 해제 0). 누른 횟수가 아니다.
- 매번 전송 후 25 ms 대기한다. 센서 읽기와 전송 시간을 포함한 목표 간격은 20~40 ms이며 실시간 보장은 없다. 앱에서 무선·소리·데이터 저장을 사용하지 않는다.

## 다시 빌드하기

Node.js 24, npm, curl 기준. 저장소 루트에서 아래 명령을 실행한다. 도구와 원본 런타임은 임시 폴더에만 설치한다. 빌드 시 GitHub 공식 릴리스 두 개의 SHA-256과 보드 종류를 먼저 확인한다.

```sh
set -e
work=$(mktemp -d)
npm install --prefix "$work" --ignore-scripts --no-audit --no-fund \
  @microbit/microbit-fs@0.11.0 @microbit/microbit-universal-hex@0.3.1 nrf-intel-hex@1.4.0
curl -fLsS https://github.com/bbcmicrobit/micropython/releases/download/v1.1.1/micropython-microbit-v1.1.1.hex -o "$work/v1.hex"
curl -fLsS https://github.com/microbit-foundation/micropython-microbit-v2/releases/download/v2.1.2/micropython-microbit-v2.1.2.hex -o "$work/v2.hex"
NODE_PATH="$work/node_modules" node microbit/build.cjs "$work" --check
```

`--check`는 다시 만든 결과와 저장된 HEX가 바이트 단위로 같은지 검사하며 파일을 덮어쓰지 않는다. 소스 수정 후에는 마지막 명령에서 `--check`를 빼고 실행해 새 HEX를 만든다. 두 방식 모두 Universal Hex를 분리해 V1(`0x9900`)·V2(`0x9903`)의 원본 런타임 바이트와 내장 `main.py`를 검사한다. 실제 센서와 전송 간격은 보드에서 확인한다.
