# NOVA MAX AI v1.1.5 (versionCode 31)

온보딩을 더 분명하게 다듬고, 무료 웹 검색을 뉴스 밖 일반 지식·정보까지 넓힌 버전입니다.
플레이 콘솔의 "다음 출시 버전을 위한 발견 항목"(구버전 `androidx.fragment`, DEX 최적화/난독화, 16KB 페이지 정렬)도 함께 정리했습니다.

## 1. 온보딩
- **약관 동의 추가** — 첫 화면에 `[필수] 서비스 이용약관 및 개인정보처리방침에 동의합니다` 체크가 생겼습니다. 이용약관·개인정보처리방침 전문을 앱 안에서 바로 보고, 동의해야 다음 단계로 넘어갑니다.
- **플레이스토어판 권한 숨김** — `playStore` 빌드에서는 쓰지 않는 두 권한(`출처를 알 수 없는 앱 설치`·`다른 앱 위에 표시`)을 온보딩 목록에서 뺐습니다. `direct` 빌드는 예전처럼 여섯 줄을 모두 보여 줍니다.
- **위치 권한 안내** — "오늘의 날씨 안내를 위한 선택 권한이며, 허용하지 않아도 AI 대화 기능은 정상 이용할 수 있습니다"로 분명히 적었습니다.
- 문구는 6개 언어(한국어·English·中文·日本語·Tiếng Việt·Русский)로 함께 번역했습니다.

## 2. 무료 웹 검색 확장
- 기존에는 Google News 공개 RSS만 읽어 "요즘 로봇 뉴스" 같은 질문에만 쓸모가 있었습니다.
- 이제 **DuckDuckGo HTML 검색 + 위키백과(한국어·영어) + Google News RSS**를 동시에 읽어, 뉴스는 물론 일반 지식·정보·공식 사이트 질문에도 실제 결과를 답에 반영합니다. **API 키도 결제도 없이** 동작합니다.
- 결과는 제목·요약·링크로 프롬프트에 들어가고, 답 끝에 출처가 붙습니다. 한 곳이 막히면 나머지 결과로 답하며, 자료에 없는 내용은 지어내지 않습니다.
- 검색 요청은 "찾아 줘·알려 줘·최신·뭐야"처럼 분명히 물었을 때만 보냅니다(인사·잡담에는 보내지 않음).

## 3. 플레이 콘솔 발견 항목
- **`androidx.fragment` 1.1.0 → 1.8.9** (`appcompat` 1.7.1 로 함께 올리고, 다른 라이브러리가 예전 버전을 끌어와도 1.8.9 로 고정).
- **`playStoreRelease` R8 축소·난독화·리소스 축소 켜기** — mapping.txt 가 생성되고 앱 클래스가 실제로 난독화됩니다(예: `ChatViewModel → T2.L0`). Vosk·JNA·MediaPipe·Room·WorkManager·OkHttp·Gson·kotlinx.serialization·Retrofit·Compose keep 규칙을 넣었습니다. 이 빌드 환경의 메모리 한도 때문에 최적화 패스만 빼고(`proguard-android.txt`) 축소·난독화를 적용했습니다.
- **16KB 페이지 정렬** — `libvosk.so` 만 4KB 정렬이어서 `vosk-android` 를 0.3.47 → **0.3.75** 로 올렸습니다. AAB 안의 모든 `.so` 6개가 16KB 정렬(ELF `p_align=16384`)임을 확인했습니다.

## 4. 검증
- directDebug 단위 테스트 **1,349개 전부 통과** (실패 0 · 오류 0)
- playStoreDebug 단위 테스트 **1,349개 전부 통과** (실패 0 · 오류 0)
- APK: debug 서명 유지(덮어쓰기 업데이트 가능) · versionCode 31 · versionName 1.1.5 · 55,828,217 B
- AAB: release 키 서명 `jarsigner -verify` → `jar verified` · versionCode 31 · versionName 1.1.5 · 23,286,407 B
- AAB 민감 권한 0건: 접근성 서비스 · `REQUEST_INSTALL_PACKAGES` · `NovaPhoneAgentService` · `BLUETOOTH` · `BILLING`
- 개인정보 점검: 실명·개인 이메일·반려견 이름·API 키(`AIza…` 실제 키, `gsk_`, `sk-or-v1-`) 0건

## 5. 배포 방식 안내
- 이 버전부터 **공식 웹사이트에서 APK 파일을 직접 내려받는 버튼·링크를 두지 않습니다.** 앱은 Google Play 출시(비공개 테스트 → 정식)로 배포하고, 직접 배포판(direct)은 제작자 기기에서만 사용합니다.
