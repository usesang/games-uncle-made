# 무궁화 꽃이 피었습니다 (시험판)

화면 속 아빠가 술래입니다. 휴대폰을 세워 두고 1~4명이 3m쯤 떨어져서 시작합니다. 아빠가 등을 보일 때 다가가고, 돌아보면 멈춥니다. 들키지 않고 아빠의 등을 터치하면 이깁니다.

지금은 휴대폰에서 판정이 잘 되는지 보는 시험판입니다. 저장소 루트에서 정적 서버를 열고 `/games/statue-game/`로 접속합니다. 카메라는 `https` 주소나 `localhost`에서만 켜집니다.

## 노는 방법

1. 뒤 카메라로 한 명씩 전신을 찍고 이름을 씁니다.
2. 휴대폰을 세우면 앞 카메라로 바뀌고 이름표가 붙습니다. 이름이 틀리면 이름표를 눌러 고칩니다.
3. 초록 테두리일 때 다가가고 빨간 테두리일 때 멈춥니다. 움직이면 "주안이 움직였다!"라고 부르고 탈락합니다.
4. 아빠가 등을 보일 때 등을 터치하면 성공입니다. 보고 있을 때 터치하면 탈락입니다.

- 세로와 가로 모두 됩니다. 세로는 앞 카메라에 잡히는 폭이 3m 거리에서 2.3m쯤이라 두 명까지가 알맞고, 세 명부터는 폭이 4m쯤인 가로가 좋습니다.
- 잘못 탈락했으면 왼쪽 위의 회색 이름을 눌러 되살립니다.
- 오른쪽 위 숫자는 흔들림 값입니다. 100이 넘으면 탈락입니다. 일시정지 메뉴에서 숨길 수 있습니다.
- 판정 기준은 느슨하게, 보통, 엄격하게 가운데 고릅니다.

## 판정하는 방법

- 화면 전체에서 여러 명의 자세를 한 번에 찾으면 3m 밖에서 사람을 놓칩니다. 그래서 사람을 먼저 찾고 한 명씩 확대해서 자세를 봅니다.
- 아빠가 돌아보고 0.7초 뒤의 자세를 기준으로 삼고 3초쯤 지켜봅니다. 거리에 상관없이 몸통 길이에 견주어 잽니다.
- 배경까지 함께 밀리면 휴대폰이 흔들린 것으로 보고 기준을 다시 잡습니다.
- 이름은 얼굴, 옷 색, 체형(키에 견준 얼굴 크기)을 함께 보고 등록한 사람 가운데에서 고릅니다. 누구인지 확실하지 않으면 탈락시키지 않습니다.
- 모든 계산은 CPU(WASM)로 합니다. 그래픽 장치(GPU)를 쓰면 결과는 같은데 사파리에서 첫 계산마다 4~10초씩 화면이 멈춥니다. 전체 준비가 34초쯤 걸려 아이폰에서 멈춘 것처럼 보였습니다.
- 느린 기기에서는 적은 장으로 판정하고 지켜보는 시간을 6.5초까지 늘립니다.

## 사진과 이름

- 사진, 영상, 이름은 기기 안에서만 쓰고 저장하지 않습니다. 페이지를 닫으면 사라집니다.
- MediaPipe는 원래 성능과 사용량 통계를 구글로 보냅니다. 이 게임은 `index.html`의 `Content-Security-Policy`로 다른 주소로의 연결을 모두 막아 이 통계도 나가지 않습니다. 이 줄을 지우거나 주소를 더하지 마세요. `tests/smoke.cjs`가 확인합니다.
- 기기에 남는 것은 인식 프로그램 파일, 판정 기준, 숫자 보기 설정뿐입니다.

## 파일

- `judge.js`: 움직임, 이름, 따라가기 규칙. 화면과 카메라를 모르므로 노드에서도 돌아갑니다. 판정 기준은 위쪽 `LEVELS`에 있습니다.
- `vision.js`: 카메라, 사람 찾기, 자세, 얼굴, 옷 색.
- `voice.js`: 기기의 한국어 음성과 효과음. 효과음은 파일 없이 브라우저에서 만듭니다.
- `game.js`: 화면과 진행.
- `tests/smoke.cjs`: 카메라 없이 규칙을 시험합니다. `node games/statue-game/tests/smoke.cjs`

## 공통 기준과 다른 점

[GAME_UI_GUIDELINES.md](../../GAME_UI_GUIDELINES.md)를 따르되 다음은 다릅니다.

- 화면 위에 조작 단추가 없어 크기와 불투명도 설정이 없습니다.
- 소리는 휴대폰의 음량을 따릅니다. 배경 음악은 아직 없습니다.

## 그림과 가져다 쓴 것

- 아빠 얼굴과 옷은 첫 게임의 시안(`games/dinosaur-rescue/assets/concepts/dad-character-sheet-v1.png`)을 참고 그림으로 넣어 그렸습니다. 등이 잘 보이게 배낭만 뺐습니다.
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 1.5.0과 EfficientDet-Lite0, Pose Landmarker Lite 모델: Apache License 2.0 (`vendor/mediapipe-LICENSE.txt`, `vendor/mediapipe-NOTICE.txt`)
- [@vladmandic/face-api](https://www.npmjs.com/package/@vladmandic/face-api) 1.7.15와 얼굴 모델: MIT License (`vendor/face-api-LICENSE.txt`)
- [TensorFlow.js](https://www.npmjs.com/package/@tensorflow/tfjs-core) 4.22.0: Apache License 2.0 (`vendor/tensorflow-LICENSE.txt`). `vendor/face-api-wasm.esm.js`는 face-api의 `face-api.esm-nobundle.js`에 TensorFlow.js의 core, converter, wasm 백엔드만 esbuild로 묶은 것입니다.
