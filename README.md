# Surface Waves studio

[웹 데모](https://53nu.github.io/surface-waves-studio/)

평면과 구체 위에 동심원 물결을 만들고, 파형과 반사광, 색을 실시간으로 조절하는 WebGL 2 편집기입니다.

## 조작

- **클릭·탭**으로 물결을 만듭니다. 작은 파동이 닿은 자리에서 시작해 서서히 퍼집니다.
- **드래그**로 평면을 평행이동하거나 구체를 회전합니다. 휠, 두 손가락 핀치, 또는 `View → Zoom`으로 확대·축소합니다.
- 왼쪽 아래에서 8개 테마를 선택합니다. 오른쪽 아래의 **Waves**, **Palette**, **Motion**, **View**로 장면을 조절합니다.
- 되돌리기 옆 **Hide options**로 편집 UI를 한 번에 접습니다. 다시 펼치면 마지막 탭과 조절값이 복원됩니다. **Export PNG**는 현재 캔버스를 저장합니다.
- **Motion notes**는 UI 이징 실습입니다. 같은 시간에 같은 거리를 이동하는 `Linear`와 `Cubic Bézier`를 비교합니다. 물결의 재생 속도와 자동 빗방울은 **Motion** 탭에서 조절합니다.

## GLSL에서 한 방울이 파동이 되는 과정

TouchDesigner의 평면·구체용 `glsl1_compute`에서 사용한 동심원 파동식을 가져왔습니다. 원본은 계산된 높이로 지오메트리의 점을 이동시킵니다. 웹 버전은 화면을 덮는 삼각형을 그리고, [프래그먼트 셰이더](surface.js)의 `rippleField()`에서 표면 위치마다 파동의 높이와 기울기를 구합니다.

한 점에서 방울까지의 거리 `dist`를 구한 뒤 현재 기준 반지름 `radius`를 뺍니다. 이 차이로 고리 안쪽과 바깥쪽을 구분합니다. 아래 식은 방울 하나의 핵심 계산을 풀어 쓴 것입니다.

```glsl
float dist = length(position - dropPosition);
float offset = dist - radius;
float phase = offset * frequency;

float width = offset / thickness;
float envelope = exp(-width * width);
float spatialDecay = exp(-dist * falloff);

height += cos(phase) * envelope * spatialDecay * fade * amplitude;
```

`cos(phase)`가 마루와 골을 반복시키고, 가우시안 `envelope`가 그 고리들을 이동하는 반지름 주변에 모읍니다. 각 방울의 높이를 더하면 서로 더해지거나 상쇄되는 무늬가 생깁니다.

### 변수를 바꾸면 보이는 변화

| 조절 항목 | 코드의 값 | 화면에서 보이는 변화 |
| --- | --- | --- |
| Frequency | `uFrequency` | 값이 클수록 고리가 촘촘해집니다. 코사인의 공간 주기는 `2π / uFrequency`입니다. 11에서 22로 바꾸면 약 0.57에서 0.29 표면 단위로 줄어듭니다. |
| Wave speed | `waveValues.speed` | 고리 묶음이 바깥으로 퍼지는 속도입니다. 매 프레임 `속도 × 진행 시간`을 반지름에 더해, 속도를 바꿀 때 이미 퍼진 고리의 위치가 튀지 않습니다. |
| Ring width | `settings.thickness` | 고리 묶음의 폭입니다. 기준 반지름에서 폭 하나만큼 벗어나면 가우시안 계수가 약 37%인 `exp(-1)`이 됩니다. TouchDesigner 원본에서는 폭이 0.6이었습니다. |
| Amplitude | `settings.amplitude` | 물결 높이를 비례해서 키웁니다. 파형이 가팔라지면서 반사광의 모양도 달라질 수 있습니다. |
| Falloff | `uFalloff` | 방울 중심에서 멀어질수록 세기가 줄어드는 정도입니다. 값을 0으로 두어도 고리 묶음의 폭을 정하는 가우시안은 적용됩니다. |
| Tempo | `settings.tempo` | 시뮬레이션 시간이 흐르는 속도입니다. 반지름의 진행과 각 방울의 페이드가 함께 빨라지거나 느려집니다. |
| Light / Grain | `uLight` / `uGrain` | 반사광의 강도와 마지막에 합성하는 입자감을 조절합니다. |
| Deep / Water / Highlight | `uDeep` / `uBody` / `uCrest` | 깊은 부분, 물의 기본색, 하이라이트의 색을 조절합니다. |

자동으로 생성되는 방울의 수명 계수는 `sin(π × age / life)`입니다. 시작과 끝에서 0이 되고 수명의 중간에서 1이 됩니다. 탭으로 생성한 파동은 `dropPacket()`의 `smoothUnit()`으로 세기를 올리고, 초기 폭도 작게 잡은 뒤 목표 폭까지 넓힙니다.

### 높이에서 반사광으로

`rippleField()`는 `vec4(gradient, height)`를 돌려줍니다. `gradient`에는 파동의 기울기가 들어 있습니다. 셰이더는 이 기울기에서 표면에 수직인 성분을 제거하고, 접선 방향 성분으로 표면 법선을 기울입니다.

```glsl
vec3 tangent = field.xyz - baseNormal * dot(baseNormal, field.xyz);
float slope = length(tangent);
vec3 normal = normalize(baseNormal - tangent * (0.82 / (1.0 + 0.12 * slope)));
```

조명은 기울어진 법선이 빛과 시선에 대해 어디를 향하는지 계산합니다. 파형의 꼭대기와 화면에서 가장 밝은 띠가 어긋날 수 있는 이유입니다. 구체에서는 표면을 방울이 저장된 로컬 좌표로 변환해 파동을 계산한 뒤, 기울기를 카메라 좌표로 돌려 조명에 사용합니다.

### 프레임당 계산량 줄이기

- JavaScript가 반지름, 수명 계수, 유효 폭을 방울마다 한 번씩 계산합니다. `uDrops`는 위치와 반지름, `uPackets`는 세기, 폭의 역수, 거리 제곱의 하한과 상한을 전달합니다.
- GPU는 고리 묶음에서 충분히 멀리 있는 점을 거리 제곱으로 먼저 걸러내고, 남은 점의 파형과 기울기를 계산합니다. 한 프레임에는 방울을 최대 10개까지 처리합니다.
- 픽셀이 덮는 표면 범위에 비해 고리가 지나치게 촘촘하면 파동을 약하게 반영해 깜빡임을 줄입니다. 프레임이 밀릴 때는 화면 크기를 유지하면서 내부 렌더링 해상도를 낮춥니다.

## 로컬 실행

저장소 루트에서 실행한 뒤 [localhost:8000](http://localhost:8000/)을 엽니다. WebGL 2를 지원하는 브라우저가 필요합니다.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

- [`surface.js`](surface.js)에는 GLSL, WebGL 프로그램, 카메라 좌표 변환이 있습니다.
- [`studio.js`](studio.js)에는 프리셋, 입력, 방울 수명, 프레임 업데이트가 있습니다.
- [`index.html`](index.html)과 [`style.css`](style.css)는 편집 UI와 패널 전환을 구성합니다.
- 글꼴과 각 글꼴의 SIL Open Font License는 [`fonts/`](fonts/)에 들어 있습니다.
