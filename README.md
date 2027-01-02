<div align="center">

<img src="./nova-max-icon.png" width="120" alt="NOVA MAX AI 앱 아이콘" />

# NOVA MAX AI

**책상 위의 작은 Physical AI 파트너**

검은 화면 위 파란 두 눈으로 대화하고, 감정을 표현하고, 주변을 살피는 개인용 데스크톱 로봇.<br />
인터넷이 끊겨도 기기 안의 AI가 이어받는 하이브리드 구조로, 혼자서 만들고 함께 자라나는 프로젝트입니다.

<a href="https://github.com/fingko0102/NOVA-MAX-Web/releases/download/v1.4.36/NOVA-1.4.36.apk">
  <img src="https://img.shields.io/badge/APK_다운로드-v1.4.36-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="NOVA MAX AI v1.4.36 APK 다운로드" />
</a>
<a href="https://www.novamaxai.kro.kr/">
  <img src="https://img.shields.io/badge/LIVE_DEMO-데모_바로_보기-398BFF?style=for-the-badge&logo=cloudflarepages&logoColor=white" alt="라이브 데모 바로 보기" />
</a>
<a href="https://gitdiagram.com/fingko0102/nova-max-web?utm_source=readme&amp;utm_medium=badge">
  <img src="https://gitdiagram.com/diagram-badge.svg" alt="NOVA MAX AI 아키텍처 다이어그램 — GitDiagram" />
</a>
<img src="https://img.shields.io/badge/Android-10%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android 10+" />
<img src="https://img.shields.io/badge/Kotlin-2.0-7F52FF?style=for-the-badge&logo=kotlin&logoColor=white" alt="Kotlin 2.0" />
<img src="https://img.shields.io/badge/ESP32-WROOM--32-E7352C?style=for-the-badge&logo=espressif&logoColor=white" alt="ESP32-WROOM-32" />
<img src="https://img.shields.io/badge/v1.4.36-NOVA_MAX_AI-398BFF?style=for-the-badge" alt="NOVA MAX AI v1.4.36" />

[APK 다운로드 v1.4.36](https://github.com/fingko0102/NOVA-MAX-Web/releases/download/v1.4.36/NOVA-1.4.36.apk) ·
[라이브 데모](https://www.novamaxai.kro.kr/) ·
[미리보기](#-미리보기) ·
[주요 기능](#-주요-기능) ·
[하드웨어](#-하드웨어-아키텍처) ·
[아키텍처 다이어그램](https://gitdiagram.com/fingko0102/nova-max-web) ·
[로드맵](#-프로젝트-로드맵) ·
[English](#english-summary)

</div>

---

## 📌 이 저장소는

**NOVA MAX AI의 공식 홈페이지**입니다. 공식 주소 <https://www.novamaxai.kro.kr/>에서 **Cloudflare Pages**로 서비스하고, 예전 GitHub Pages 주소(`fingko0102.github.io/NOVA-MAX-Web`)는 공식 도메인으로 넘어옵니다.
빌드 도구도, 프레임워크도 없이 `index.html` 한 장(+ `privacy.html` · `terms.html`)으로 동작하는 정적 사이트입니다.

- 🆓 **모든 기능 무료** (v1.1.1~): 인앱 결제·구독·인앱 상품이 없고, 기능을 잠그거나 횟수로 막지 않습니다. 무료 AI 제공자의 하루 호출 한도(모델별 80회)는 기기 안에서만 세어 다른 무료 모델로 넘어가는 데 씁니다.
- ☁️ **Cloudflare Workers AI** (v1.1.3): 결제 없이 매일 무료 뉴런으로 답하는 AI 경로를 추가했습니다. 코딩·추론은 Cloudflare → OpenRouter → Gemini Thinking 순서로 라우팅하고, 답마다 `☁️ Cloudflare GPT-OSS` 배지로 보여 줍니다.
- 🎙️ **호출어 정밀화** (v1.1.3): **‘헤이 노바’에만** 반응합니다. ‘노바’ 단독·‘높았다·대로 봐·해봐’ 같은 일상 단어에는 깨어나지 않고, 부분 결과 안정화 시간도 400ms로 늘렸습니다.
- 📲 **Android APK 직접 설치**: [NOVA-1.4.36.apk](https://github.com/fingko0102/NOVA-MAX-Web/releases/download/v1.4.36/NOVA-1.4.36.apk) (32,560,241 B / 약 31.1 MiB · 32.56 MB, `SHA-256 a184a844b40a87f5f6f31d14cde978630aaa81d737a7c37441dbd84d12c74966`, Android 10+ · **64비트 휴대폰(arm64-v8a) + 32비트 Android TV(armeabi-v7a) 범용 슬림 APK 1개**). 받아서 열고 ‘출처를 알 수 없는 앱 허용’을 누른 뒤 설치하면 됩니다. 로그인·결제는 없습니다. Google Play는 신고 접수 후 정책 정지 상태로 이의제기·검토 중이며, 정식 복구 전까지 이 공식 홈페이지에서 최신 안전판 APK를 직접 받습니다.
- 🧭 **v1.4.36 줏대 있는 팩트 답변 · 노바 디스플레이 상태색·자막 · 내일 날씨 예보 · 현재 위치 장소 검색 · 슬림 APK(31.1 MiB)**: 감정적 반발·압박·억지 주장·철회 요구만으로 검증된 사실이나 논리 판단을 바꾸지 않고, 민감·논쟁 주제는 검증 가능한 사실과 관점을 나눠 차분·단호하게 답하는 `NovaFactStance` 규칙을 채팅·음성·통화·외부 AI·로컬 AI 프롬프트에 넣었습니다. `NOVA Display v2.2.3`에는 20바이트 MTU 안에 들어가는 `STATE:IDLE`·`CONNECTING`·`USER`·`AI`·`MUTED`·`STANDBY`·`WAKE` 상태색과 한 줄 자막(`SUB:` · 긴 문장은 UTF-8 문자 경계를 지키는 14바이트 조각 `SUBS:`/`SUBA:`/`SUBE`)을 연동했습니다. `내일 몇 도야`·`몇도`·`온도`·`영하`·`영상`을 날씨로 알아듣고 오늘·내일·모레 일별 예보(아침 06~09시 평균·최고·최저·강수확률)를 답하며, `베스티안병원` 같은 단문 장소 질문은 현재 위치(위도·경도)를 함께 보내 `/web-search`의 기준 장소·주소·OSRM 길찾기·네이버/카카오 지도 링크로 답합니다(위치 권한이 없으면 위치 없이 폴백). 설정 화면 버전 표시가 이전 버전으로 보이던 문제와 업데이트 후 `새로운 기능` 팝업이 뜨지 않던 문제를 고쳤고, dex 압축으로 APK를 40.9 MiB → **31.1 MiB**(-24.1%, 32,560,241 B)로 줄였습니다(arm64-v8a + armeabi-v7a 전체 호환 유지).
- ⚡ **v1.4.34 로컬 AI GPU 우선·구형 기기 자동 경량 모드 · ‘헤이 노바’ 자동 설치·미러 폴백 · 홈 정리**: 로컬 AI 내려받기 크기를 `MB/GB`로 표시하고, 설정의 불필요한 `개발 단계 / NOVA MAX AI 로드맵` 줄을 뺐습니다. 로컬 AI는 GPU를 먼저 쓰고 실패하면 CPU로 자동 폴백하며 짧은 프롬프트를 최적화했고, `Galaxy Jean2` 등 구형 기기에서는 별도 스위치 없이 자동 경량 모드로 동작합니다. `PARADOX 3관점`은 쉬운 말의 `⚖️ 찬반 비교`로 다듬었고, `"헤이 노바"` 음성 호출은 기본 펼침·모델 자동 설치·DNS 오류 재시도·대체 미러 폴백을 더했으며, 홈 추천 체험 3가지를 원래 자리로 되돌렸습니다. APK 파일명도 `NOVA-1.4.34.apk`로 간소화했습니다.
- 🎆 **v1.4.33 계절 스킨 · 초고속 받아쓰기 · 통화 자막·간결 답변 · 온보딩·홈 정리**: 한국 시간 **새해 1월 1~3일**에는 불꽃놀이와 `2027 새해 복 많이 받으세요!` 인사·금빛 새해 아이콘, **개발자 생일(2월 22일)**에는 케이크·색종이와 축하 인사·생일 아이콘, **만우절 4월 1일** 하루는 `YESVA MAX AI` 이름·윙크 아이콘·재치 인사로 자동 전환되고 다음 날 00:00에 돌아옵니다(직접 배포판 설정의 `시즌 스킨 미리보기`로 미리 바꿔 볼 수 있음). 통화·음성 받아쓰기는 Groq Whisper 우선 + Gemini 자동 폴백으로 빨라지고, 통화 자막이 `…`로 잘리지 않으며 답변이 1~2문장 구어체로 짧아지고 말 끝 감지·마이크 인계 지연도 줄었습니다. 출석일수(스트릭)는 빼서 홈을 정리했고, 온보딩 건너뛰기·3문항 답→첫 질문 자동 연결(v1.4.32), 온보딩 권한 카드 전체 표시, 글 없이 이미지만 전송, 홈 추천 체험 3가지 상단 이동·`상태` 칩 정리, 노바 눈 깜빡임·화면 전환 마이크로 애니메이션도 담았습니다.
- 📺 **v1.4.31 Android TV 16:9 가로 비율 · 리모콘 D-Pad 포커스 · 키보드 Enter 전송**: Android TV(또는 가로 600dp 이상 넓은 가로 화면)를 TV 레이아웃으로 판별해 본문을 최대 960dp 가운데 정렬하고 좌우 28dp overscan 안전 여백을 두었습니다. 화면 방향 고정을 풀어(`fullUser`) TV 가로를 그대로 쓰고, 채팅 화면은 얼굴 32dp·제목·상태·버튼을 한 줄 컴팩트 헤더로, 홈은 얼굴 64dp 가로 히어로 카드와 추천 체험 3개·핵심 타일 4개 한 줄 배치로 16:9 한 화면에 들어오게 했습니다. 리모콘 방향키로 옮긴 곳에 TV 전용 밝은 하늘색 포커스 링(`#56CCF2` 3dp)과 살짝 확대(1.04배)가 보이고, 리모콘 OK(확인)·Enter로 버튼·탭·다이얼로그가 눌립니다. 리모콘에서 눌리지 않던 마이크 버튼과 음성 화면 ‘말하기’ 버튼도 포커스·확인 키로 동작하게 고쳤습니다. 입력창은 키보드 Enter(Shift 없이) 즉시 전송, Shift+Enter 줄바꿈, 리모콘 OK로 온스크린 키보드 표시이며 TV 채팅 진입 시 입력창에 먼저 포커스가 갑니다. 32비트 Android TV(`armeabi-v7a`) 포함 범용 APK는 그대로입니다.
- 📺 **v1.4.30 CHiQ Android TV(32비트) 호환 · 온라인 음성 자동 폴백 · 말 끊김 개선**: `abiFilters`에 `armeabi-v7a`를 더한 **범용 APK**(`lib/arm64-v8a/` + `lib/armeabi-v7a/`)로 32비트 Android TV(CHiQ 등 MediaTek ARMv7)의 “앱이 사용 중인 TV와 호환되지 않습니다” 설치 오류를 고쳤습니다. 터치스크린·leanback을 필수 아님으로 두고 `LEANBACK_LAUNCHER` 인텐트 필터와 320×180 TV 배너를 추가해 터치스크린 없는 TV에서도 설치되고 TV 홈 화면에 아이콘이 보입니다. 기기 TTS가 없거나 초기화·언어 설정·발화가 실패하면 설정의 AI 음성 스위치 없이도 `GeminiTts` 온라인 음성으로 자동 폴백하며, 둘 다 실패하면 확인 방법을 한국어 안내로 보여 줍니다. 재생 버퍼를 0.5초 이상으로 잡고 다음 문장 1개를 미리 요청(prefetch)·짧은 조각 합치기(최대 120자)로 저사양 TV의 말 끊김을 줄였습니다.
- 🛡️ **v1.4.29 AI 콘텐츠 신고 요약 복사·개발자 전달 · 개인정보처리방침 1.9**: 신고 창에 선택형 보조 버튼 `[신고 요약 복사]`·`[개발자에게 전달 (GitHub Issues)]`를 더했습니다. 요약에는 사유·콘텐츠 종류·제공자·시각·앱 버전만 담기고 대화 원문·개인정보는 담지 않으며, 기본 `[신고하고 숨기기]` 흐름은 그대로입니다. 개인정보처리방침 **1.9**(시행일 2026-12-28)에 `7. AI 생성 콘텐츠와 안전` 장을 신설해 입력·출력 안전 필터, Google Gemini `safetySettings(BLOCK_LOW_AND_ABOVE)`, 필터 없는 무료 외부 이미지 API(Pollinations 등) 미사용, 신고 기록의 기기 내 저장·자동 미전송을 적었습니다.
- 🛑 **v1.4.28 로봇 정지·장애물 버그 수정 · 로봇 화면 한글화**: `blocked`·`obstacle`·`obstacle-lock`·`watchdog` 신호를 받으면 `holdJob`을 즉시 취소하고 `activeDirection`을 지워 장애물을 피한 뒤 제멋대로 다시 출발하던 문제를 고쳤습니다. 정지 버튼·화면 이탈·연결 해제 때 `STOP`을 즉시 1회 + 70ms 뒤 안전 재전송 1회 보내고(그 사이 새 이동이 시작되면 두 번째 정지는 생략), 로봇 화면·통신 로그를 전진·후진·장애물 정지·준비됨 같은 한글 요약으로 바꿨습니다(JSON 값·통신 형식은 불변).
- 🤖 **v1.4.27 기기 선택 스크롤 · NOVA 우선 정렬 · BLE→SPP 자동 폴백**: `ESP32 기기 선택`과 `BLE 찾기` 창의 목록을 `heightIn(max = 380.dp)` + `verticalScroll`로 스크롤할 수 있게 하고 하단 `새로고침`·`다시 검색`·`닫기` 버튼은 고정했습니다. `NOVA` → `ESP32`/`MAX` → 나머지 순으로 정렬해 `NOVA-MAX-ESP32`가 항상 맨 위에 오고, 기기를 눌렀을 때 BLE 연결이 실패하거나 6초 안에 붙지 않으면 같은 주소로 Classic SPP 연결을 1회 자동으로 다시 시도합니다(상태 문구 `BLE 연결 실패 → Classic SPP로 재시도 중…`).
- 🔁 **v1.4.26 로봇 BLE 등록 기기 연결 · 방향 원탭 조종**: BLE 찾기 시트에 이미 폰에 페어링된 **등록된 기기(페어링됨)** 구역을 추가해 탭하면 바로 BLE로 연결하고(중복 MAC 병합·NOVA 이름 상단 강조), 페어링 기기 선택 시트는 BLE를 먼저 시도하며 `Classic SPP로 연결` 링크도 그대로 유지합니다. 방향 버튼은 한 번 탭하면 계속 이동하고 같은 방향 재탭·정지 버튼으로 멈추며 400ms 워치독·연결 끊김/화면 이탈 시 자동으로 정지합니다. Gemini 비전 답변 잘림을 `maxOutputTokens 4096`·`thinkingBudget 0`으로 고쳤습니다.
- ✨ **v1.4.25 입력 4,000자 · 오탐 차단 · 제목 자동 생성**: 입력 길이 4,000자, DroidPod ‘제거’ 오탐 차단, SAFETY 연쇄 차단 격리, 웹 검색 정확도·‘더 자세히’ 후속 요약, 메모리 삭제 아이콘·인라인 편집, 대화방 제목 자동 갱신, `<linklist>` 링크 카드 변환을 넣었습니다.
- 📱 **v1.4.24 DroidPod 원격 기기 직접 연결 · 실기기 QA 수정**: 노바 앱 자체가 독립 OAuth로 DroidPod에 연결되어 화면 읽기·검색·홈/뒤로·앱 열기·알림 요약을 하고, 자기소개 질문의 웹 검색 오탐 차단·인앱 브라우저 축소(기본은 외부 브라우저/앱)·하단 버튼 패딩 수정을 넣었습니다. v1.4.22의 운영·안전 원칙, 현재 시각 즉시 답변·GPS 날씨, Cloudflare 무료 그림 백업·다시 시도, 초대 시트도 함께 들어 있습니다.
- 🛡️ **v1.4.22 운영·안전 원칙 · 현재 시각·GPS 날씨**: 조회·요약·초안 작성은 바로 실행하고, 외부 게시·메시지/메일 발송·결제·삭제·계정 설정 변경은 실행 전 사용자 승인을 받으며, 비밀번호·인증번호는 AI가 대신 처리하지 않습니다. 모든 AI가 현재 시각(Asia/Seoul)을 알고 "지금 몇 시?"는 AI 없이 바로 답하며, 지역 없는 날씨 질문은 기기 위치의 실제 지역명·좌표로 조회합니다.
- ☁️ **v1.4.22 그림 백업·다시 시도 · 인앱 브라우저 · 초대 · 노래**: Gemini 그림 한도를 다 쓰면 Cloudflare Workers AI(`flux-1-schnell`) 무료 백업으로 자동 대체하고, 실패 말풍선의 `다시 시도` 또는 "다시시도"·"svg 말고 이미지"로 다시 그립니다. "노바 브라우저 열어"는 인앱 브라우저로 열고, `+` 플로팅 팝업·채팅 상단 `초대` 시트(링크 복사·카카오톡·인스타 DM·메시지·스레드)·노래/웃음 모드·설정 메모리 통합 메뉴·노바 콜 마이크·받아쓰기 수정을 넣었습니다.
- 🛡️ **v1.4.19 안전·보안(유지)**: 구분자·초성·숫자 치환 우회까지 잡는 통합 안전 필터를 채팅·음성·이미지에 적용하고, 자해 위기 표현에는 109·112·119 안내를 보여 줍니다. 텍스트 Gemini에도 4범주 `BLOCK_LOW_AND_ABOVE` safetySettings, 평문 HTTP 차단, 설정 화면 `FLAG_SECURE`, 첫 실행 안전 동의, https 전용 인앱 브라우저를 넣었습니다.
- 🔐 **소스 코드는 비공개**: 이 저장소에는 홈페이지와 배포용 APK(Releases 에셋)만 올라가고, 앱 소스·키는 비공개 저장소에서 관리합니다.
- 📄 **약관·방침**: [개인정보처리방침](https://www.novamaxai.kro.kr/privacy) · [이용약관](https://www.novamaxai.kro.kr/terms) · 삭제 요청은 [저장소 이슈](https://github.com/fingko0102/NOVA-MAX-Web/issues)

- 🖥️ **웹 데모**: 실제 앱 화면을 웹으로 옮겼습니다. 표정·대화·브리핑 카드를 직접 체험할 수 있고, 대화는 사이트의 데모 전용 주소(`POST /web-demo`)로 보내져 **실제 AI 모델**이 답합니다. 로봇 하드웨어 제어와 브리핑 내용은 웹 시뮬레이션·예시 데이터입니다.
- 📱 **앱 본체**: 얼굴·AI·음성·로봇 제어를 담당하는 Android 앱(Kotlin · Jetpack Compose)은 이 저장소와 별도로 개발 중입니다.
- 🌐 **공식 주소**: <https://www.novamaxai.kro.kr/> (Cloudflare Pages)
- 🗺️ **아키텍처 다이어그램**: [GitDiagram — fingko0102/NOVA-MAX-Web](https://gitdiagram.com/fingko0102/nova-max-web) — 저장소 구조를 인터랙티브 다이어그램으로 보여 줍니다.

## 🖼 미리보기

<img src="docs/preview-desktop.png" alt="NOVA MAX AI 홈페이지 데스크톱 화면" />

<table>
  <tr>
    <td width="28%"><img src="docs/preview-mobile.png" alt="NOVA MAX AI 홈페이지 모바일 화면" /></td>
    <td width="72%"><img src="docs/preview-demo.png" alt="웹 데모 — 표정 바꾸기와 대화, NOVA BRIEF 카드" /></td>
  </tr>
  <tr>
    <td align="center"><sub>모바일</sub></td>
    <td align="center"><sub>웹 데모 — 표정·대화·브리핑 카드를 직접 체험해 볼 수 있습니다</sub></td>
  </tr>
</table>

> 🖱️ **설치 없이 바로 체험해 보세요** — [라이브 데모](https://www.novamaxai.kro.kr/)에서 표정 5종을 바꾸고, 실제 AI와 대화하고, 브리핑 카드까지 눌러 볼 수 있습니다.

## ✨ 주요 기능

### 👀 NOVA FACE — 화면이 곧 얼굴

6.5인치 갤럭시 A53 화면을 그대로 얼굴로 씁니다. 검은 화면 위 파란 두 눈이 대화 상태·감정·수면 상태를 표현하고, 눈 깜빡임과 시선 움직임이 살아 있는 느낌을 만듭니다.

- **표정 5종** — 기본 · 호기심 · 생각 중 · 신남 · 절전
- 눈 깜빡임 · 시선 이동 · 수면(zzz) 모드
- 대화 말풍선과 상태 신호(NOVA ONLINE / 대기 중 / 연결됨)

<img src="docs/expressions.png" alt="표정 5종 — 기본, 호기심, 생각 중, 신남, 절전" />

### 🧠 하이브리드 AI — 두 개의 두뇌

평소에는 **Gemini 3.5 Flash Lite**가 넓은 지식으로 답하고, 네트워크가 끊기거나 느려지면 기기 안의 **Qwen2.5 1.5B**(가벼운 **0.5B** 모델도 함께)로 자동 전환합니다.
전환이 빠르기 때문에 기다리거나 같은 말을 다시 할 필요가 없습니다. 답변마다 어느 엔진이 답했는지 화면에 표시됩니다.

### 🎙️ '헤이 노바' & NOVA VOICE — 인터넷 없이 부르는 이름

Vosk 기반 한국어 음성 인식으로 **인터넷 없이 기기 안에서** 호출어를 듣습니다. 한 번 부르면 **연속 음성 대화**가 이어지고, 답변은 TTS 음성으로 돌아옵니다. 인식이 끝나면 확인 화면 없이 바로 전송되는 '바로 말하기' 방식입니다.

### ☀️ NOVA BRIEF — 아침에 한 번, 오늘 하루 정리

현재 위치 기반 **날씨·미세먼지**, **캘린더 일정**, **주요 뉴스**를 한 화면 카드로 모읍니다. 요약은 AI가 하고, 목소리로도 들려줍니다.

### 🤖 NOVA ROBOT — 얼굴이 두뇌, ESP32가 몸

Galaxy A53 ↔ **Bluetooth LE (BLE NUS)** ↔ ESP32로 이어져 실제로 움직입니다. BLE 연결이 실패하면 같은 주소로 **Classic SPP 자동 폴백**을 1회 시도합니다.

- 전진 · 후진 · 좌회전 · 우회전 · 정지, 속도 **PWM 0~255**
- SG90 서보 **0°~180°** (고개·표정 기구)
- 상태 요청(`ping`) → 배터리 · 펌웨어 · 모터 상태 수신
- **HC-SR04 초음파 연결·작동** — 전방 거리 실시간 표시, **15cm 이하 자동 정지**, 펌웨어 v2.1.2/2.1.3 **200ms 중앙값(3회)+EMA 필터**
- 송수신 로그 최근 60건

## 🔧 하드웨어 아키텍처

무거운 AI와 얼굴은 스마트폰이, 빠른 움직임은 ESP32가 맡습니다. 값비싼 전용 보드 대신 이미 있는 스마트폰을 얼굴과 두뇌로 쓰고, 둘이 블루투스로 대화하며 하나의 로봇처럼 움직이는 구조입니다.

| 계층 | 구성 요소 | 역할 |
| --- | --- | --- |
| **상위 두뇌 · 얼굴** | Samsung Galaxy A53 5G (6.5") | 앱 실행, 파란 두 눈 UI, AI 대화, 음성 입출력 |
| **연결** | Bluetooth LE **BLE NUS** (`6E400001-…`) · Classic **SPP** 자동 폴백 | 앱 ↔ ESP32 양방향 무선 시리얼 (개행 구분 JSON) |
| **하위 제어** | ESP32-WROOM-32 (USB-C · CH340) | 명령 해석, 모터·센서·서보 실시간 제어 |
| **구동** | TB6612FNG + DC 모터 ×2 | 좌우 차동 주행 (전진·후진·제자리 회전) |
| **감지** | HC-SR04 초음파 센서 | 전방 장애물 거리 측정 — **연결·작동 완료** (`TRIG=D5`, `ECHO=D18`, `10kΩ×3` 분압, 15cm 이하 자동 정지, 200ms 중앙값+EMA 필터) |
| **표정** | SG90 서보 모터 | 고개 끄덕임 · 표정 기구 |
| **전원** | 18650 리튬이온 셀 + 보호회로 | 구동부 전원 (스마트폰은 자체 배터리, 공통 GND) |
| **차체** | Creality Ender-3 V3 SE | 마운트·프레임 직접 모델링 후 3D 프린팅 |

### 📍 고정 ESP32 핀맵

앱의 `NovaHardware.PIN_MAP`과 펌웨어가 **반드시 같은 값**을 씁니다. 기존 테스트로 검증된 연결이라 임의로 바꾸지 않습니다.

| 신호 | GPIO | 연결 대상 |
| --- | --- | --- |
| `STBY` | **25** | TB6612FNG STBY |
| `AIN1` | **26** | TB6612FNG AIN1 (모터 A) |
| `AIN2` | **27** | TB6612FNG AIN2 (모터 A) |
| `PWMA` | **14** | TB6612FNG PWMA (모터 A 속도) |
| `BIN1` | **32** | TB6612FNG BIN1 (모터 B) |
| `BIN2` | **33** | TB6612FNG BIN2 (모터 B) |
| `PWMB` | **13** | TB6612FNG PWMB (모터 B 속도) |
| `TRIG` | 5 | HC-SR04 Trig (연결·작동 완료) |
| `ECHO` | 18 | HC-SR04 Echo — 5V 신호, **10kΩ × 3 분압** (`ECHO`→`10kΩ 1개`→`D18` 분기→`10kΩ 2개 직렬`→`GND`) |
| `SERVO` | 4 | SG90 신호선 (50Hz PWM) |

> 로직 전원은 ESP32 **3.3V → TB6612FNG VCC**, GND는 모두 공통으로 묶습니다.

### 🔌 통신 프로토콜

개행(`\n`)으로 구분하는 JSON 한 줄. 앱과 ESP32가 주고받는 규격입니다.

```jsonc
// 이동 (forward · backward · left · right · stop)
{"type":"command","action":"forward","speed":180}

// 서보 각도
{"type":"servo","angle":90}

// 상태 요청
{"type":"ping"}
```

```jsonc
// ESP32 → 앱
{"type":"status","device":"NOVA","state":"ready","battery":85,"firmware":"1.0.0"}
{"type":"sensor","distance":25}
{"type":"motor","state":"forward"}
```

## 🗺 프로젝트 로드맵

PHASE 01부터 하나씩 쌓아 왔습니다. 지금은 앱 **v1.4.36**(줏대 있는 팩트 답변 · 노바 디스플레이 상태색·한 줄 자막 연동 · 내일 날씨 예보 · 현재 위치 기반 장소 검색 · 설정 버전 표시·‘새로운 기능’ 팝업 수정 · dex 압축 슬림 APK 31.1 MiB · 로컬 AI GPU 우선·구형 기기 자동 경량 모드 · ‘헤이 노바’ 음성 호출 자동 설치·대체 미러 폴백 · 계절 스킨 · Groq Whisper 초고속 받아쓰기 · Android TV 16:9 가로 비율 · 리모콘 D-Pad 포커스 링 · CHiQ Android TV 32비트 호환 · 개인정보처리방침 1.9 · 로봇 정지·장애물 버그 수정·로봇 화면 한글화 · v1.4.27 기기 선택 스크롤·BLE→SPP 자동 폴백 · v1.4.26 로봇 BLE 등록 기기 연결·방향 원탭 조종 · DroidPod 원격 기기 직접 연결)까지 나왔고, 실물 1호기는 **HC-SR04 초음파 센서 연결·15cm 자동 정지**까지 작동을 확인했습니다.

| PHASE | 이름 | 내용 | 상태 |
| :---: | --- | --- | :---: |
| **01** | 👀 NOVA FACE | 앱 뼈대 · 파란 두 눈 얼굴 UI · 표정·수면 모드 | ✅ 완료 |
| **02** | 💬 NOVA CHAT | Gemini 대화 연결 · 클라우드 ↔ 로컬 AI 자동 전환 | ✅ 완료 |
| **03** | 🎙️ NOVA VOICE | '헤이 노바' 오프라인 호출어 · 음성 대화 · TTS | ✅ 완료 |
| **04** | ☀️ NOVA BRIEF | 위치 기반 날씨·일정·뉴스 · AI 브리핑 카드 | ✅ 완료 |
| **05** | 🤖 NOVA ROBOT | ESP32 Bluetooth SPP 연결 · 주행·서보 제어 · 상태 수신 | 🔧 구현 완료 · 검증 중 |

**다음 단계** — 모터 제어 안정화(방향·속도 명령을 부드럽고 정확하게), 3D 프린팅 하우징 설계, 서보 모션과 표정 동기화, 책상 위 하루를 함께하는 통합 경험.

## 🧱 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| **웹 (이 저장소)** | HTML · CSS · Vanilla JS 단일 페이지 · Cloudflare Pages (빌드 없음) |
| **앱** | Kotlin 2.0 · Jetpack Compose · Material 3 · MVVM · Room · DataStore · minSdk 29 / targetSdk 36 |
| **클라우드 AI** | Google Gemini `gemini-3.5-flash-lite` (REST + SSE 스트리밍) |
| **온디바이스 AI** | MediaPipe LLM Inference · Qwen2.5 1.5B / 0.5B (CPU 추론, 모델은 최초 실행 시 다운로드) |
| **음성** | Android `SpeechRecognizer` · `TextToSpeech` · Vosk `vosk-model-small-ko` |
| **데이터** | Open-Meteo(날씨·대기질) · 기기 캘린더 · Google News RSS |
| **펌웨어** | Arduino (ESP32) · BLE NUS · Classic SPP · LEDC PWM · HC-SR04 (15cm 자동 정지) · SG90 · ESP-NOW 텔레메트리 |

## 📂 저장소 구조

```text
NOVA-MAX-Web/
├── index.html              # 홈페이지 (히어로 · 데모 · 기능 · 하드웨어 · 로드맵)
├── privacy.html            # 개인정보처리방침
├── nova-max-icon.png       # 앱 아이콘 (512×512)
├── favicon.ico
├── sitemap.xml · robots.txt
└── docs/                   # README 미리보기 이미지
    ├── preview-desktop.png
    ├── preview-demo.png
    ├── preview-mobile.png
    └── expressions.png
```

## 🚀 로컬에서 실행

빌드 과정이 없습니다. 저장소를 받아 HTML을 열면 끝입니다.

```bash
git clone https://github.com/fingko0102/NOVA-MAX-Web.git
cd NOVA-MAX-Web
python3 -m http.server 8000   # → http://localhost:8000
```

`index.html`을 브라우저로 바로 열어도 동작합니다.

## 🧭 설계 원칙

- **작게 시작하기** — 이미 가진 부품을 먼저 쓰고, 필요한 것만 더합니다.
- **끊겨도 계속** — 네트워크가 없어도 기본 대화와 호출어는 기기 안에서 동작합니다.
- **직접 만드는 재미** — 설계도와 코드를 고치며 자기 로봇으로 키워 갑니다.
- **검증된 것은 바꾸지 않기** — 고정 핀맵과 통신 규격은 근거 없이 바꾸지 않습니다.
- **안전 먼저** — 배터리 보호회로를 우회하지 않고, 초음파 측정 실패를 안전 거리로 착각하지 않습니다.

## 📄 문서

- 🌐 **공식 홈페이지 · 라이브 데모** — <https://www.novamaxai.kro.kr/>
- 🗺️ **아키텍처 다이어그램 (GitDiagram)** — <https://gitdiagram.com/fingko0102/nova-max-web>
- 🔒 **개인정보처리방침** — [privacy.html](https://www.novamaxai.kro.kr/privacy)

---

## English Summary

**NOVA MAX AI** is a personal desktop robot built by one person: a smartphone becomes the face and brain, an ESP32 becomes the body.

The 6.5" Galaxy A53 screen shows a pair of glowing blue eyes that blink, look around, and express five moods (calm · curious · thinking · excited · sleepy). A hybrid AI keeps the conversation alive — **Gemini 3.5 Flash Lite** in the cloud, automatically falling back to an **on-device Qwen2.5 1.5B** model when the network drops. An offline **"Hey NOVA"** wake word (Vosk) starts a hands-free voice conversation, and **NOVA BRIEF** collects weather, calendar events, and news into one spoken morning card.

The robot layer talks to an **ESP32-WROOM-32** (USB-C · CH340) over **Bluetooth LE (BLE NUS)** with automatic **Classic SPP fallback**: differential drive through a TB6612FNG, an **HC-SR04 ultrasonic sensor (connected and working — TRIG=D5, ECHO=D18 via 10kΩ×3 divider, auto-stop within 15cm, 200ms median+EMA filter in firmware v2.1.2/v2.1.3)**, and an SG90 servo for head motion — with the chassis 3D-printed on an Ender-3 V3 SE.

> Google Play is temporarily suspended pending appeal; until it is restored, download the latest safe APK (v1.4.36 · 31.1 MiB slim · universal 64-bit phone + 32-bit Android TV) directly from this official site.

This repository is the **official website** at <https://www.novamaxai.kro.kr/> (static pages, no build step, deployed with Cloudflare Pages), including an interactive web demo of the app's face and chat UI. An interactive architecture diagram is available on [GitDiagram](https://gitdiagram.com/fingko0102/nova-max-web).

> **Live demo** — <https://www.novamaxai.kro.kr/>

<div align="center">
<sub>NOVA MAX AI · Built by <a href="https://github.com/fingko0102">@fingko0102</a> · © NOVA MAX AI</sub>
</div>
