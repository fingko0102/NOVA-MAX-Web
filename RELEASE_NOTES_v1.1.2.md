## NOVA MAX AI v1.1.2 — Cloudflare Workers AI · 호출어 정밀화 ☁️🎙️

### ☁️ Cloudflare Workers AI 를 새 AI 엔진으로 추가
결제 정보 없이 **매일 무료 뉴런 한도** 안에서 답하는 Cloudflare Workers AI 를 앱에 붙였습니다.

- 백엔드 워커(`nova-max-api`)에 **Workers AI 바인딩(`AI`)** 을 추가하고, OpenAI 호환 경로 **`POST /cf-ai/v1/chat/completions`** 를 열었습니다. 앱은 기존 OpenAI 호환 클라이언트를 그대로 써서 이 경로로 보냅니다(비스트리밍·스트리밍 모두, `finish_reason`·`data: [DONE]` 포함).
- 실측으로 고른 무료 모델(Free 플랜, 2026-12-01 직접 호출):
  | 모델 | 응답 시간 | 쓰임 |
  | --- | --- | --- |
  | `@cf/openai/gpt-oss-120b` | 1.3~1.8s | 기본 · 한국어 품질 가장 좋음 |
  | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | 0.31s | 초고속 짧은 답변 |
  | `@cf/qwen/qwen2.5-coder-32b-instruct` | 0.77s | 코딩 |
  | `@cf/meta/llama-4-scout-17b-16e-instruct` | 1.12s | 멀티모달 · 한국어 |
  | `@cf/qwen/qwen3.8-27b` | 3.0s | 27B · 한국어 |
  | `@cf/mistralai/mistral-small-3.1-24b-instruct` | 0.44s | 짧은 답변 |
- 라우터가 쓰는 순서
  - **코딩·추론**: Cloudflare → OpenRouter 추론 → Gemini Thinking → Groq → Gemini Flash
  - **가벼운 대화**: Groq → Cloudflare → OpenRouter → Gemini Flash
  - 사진·PDF는 지금처럼 Gemini 비전, 오프라인은 폰 안 로컬 AI.
- 답마다 배지로 실제로 지나간 길을 보여 줍니다 — `☁️ Cloudflare GPT-OSS`.
- 설정 › AI 엔진 › 외부 무료 AI 에 **Cloudflare AI** 카드 추가(모델 선택·연결 테스트). 키 입력이 필요 없습니다. 실패하면 즉시 Gemini 로 답합니다.

### 🎙️ ‘헤이 노바’ 호출어 — 이제 정말 ‘헤이 노바’에만 반응
"호출어가 너무 잘, 많이 발동된다"는 지적을 반영해 호출어 판단을 좁혔습니다.

- **‘노바’ 단독 호칭 제거** — 반드시 앞에 ‘헤이’ 계열이 붙어야 호출로 인정합니다(`노바` · `노바야` · `노바 봐` 는 이제 호출이 아닙니다).
- **일상어 헛발동 제거** — ‘노’ 뒤에 ‘바·파’만 인정하도록 좁혀 `높았다` · `대로 봐` · `세로 반` · `해봐` 같은 말에 깨어나지 않습니다.
- **머리 음절 엄격화** — 실제 “헤이 노바” 발화에서 나오는 좁은 형태만 허용합니다: `헤이노바` · `헤이노파` · `회의노바` · `회의노파` · `해이노바` · `에이노바` · `세이노바` · `데이노바` · `케이노바` · `k노바`. 한 음절 머리 생략·임의 로마자 3글자 매칭은 없앴습니다.
- **안정화 시간 200ms → 400ms** — 잠깐 스치는 부분 결과로 호출이 걸리지 않습니다.
- 키워드 집중(Grammar) 모드도 좁아진 표기만 넣고, ‘노바’ 단독 토큰은 넣지 않습니다.
- 호출어 회귀 테스트를 새 기준으로 다시 썼습니다(일상 문장·`노바` 단독 → `false`, `헤이 노바` 계열만 `true`).

### ⚙️ 그 밖에
- versionCode **28** / versionName **1.1.2**
- 단위 테스트 **1,263개 × 2 배포판(direct · playStore) 모두 0 실패**
- v1.1.1 정책 유지: 결제·사용 한도 0건, playStore 판에 로봇 탭·블루투스·BILLING·접근성·APK 설치 권한 0건, 개인 이메일 노출 0건.
- 워커는 기존 Gemini·Groq·OpenRouter 경로와 키를 그대로 두고 Workers AI 만 더했습니다(회귀 확인: `/v1beta/models` 200, `/groq/...` 200).

**설치**: 아래 `nova-max-v1.1.2.apk`를 내려받아 설치하세요. 기존 버전 위에 덮어쓰면 대화·기억·설정이 그대로 유지됩니다.
