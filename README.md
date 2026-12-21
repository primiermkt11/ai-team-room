# 🤖 AI 팀룸 — 멀티 AI 협업 회의실

Claude · GPT · Gemini · 닌자거북이(AgentPeerChat)를 **한 방에 모아** 회의하고, 서로 보완·리뷰하며, 나온 결론과 코드를 **산출물 보드**에 자동으로 모아 주는 정적 웹앱입니다.

- **사이트**: <https://primiermkt11.github.io/ai-team-room/>
- **구성**: `index.html` + `style.css` + `app.js` (외부 라이브러리·CDN 없음)
- **데이터 저장**: 대화·산출물·설정 모두 **내 브라우저 `localStorage`에만** 저장 (서버 없음)

## 주요 기능

| 구분 | 내용 |
| --- | --- |
| 👥 AI 멤버 카드 | `🟣 Claude`(Anthropic) · `🟢 GPT`(OpenAI) · `🔵 Gemini`(Google) · `🟠 닌자거북이`(AgentPeerChat) — 카드마다 **ON/OFF 토글 · 역할 편집 · 모델 선택** |
| 📣 동시 브리핑 | 안건을 던지면 켜져 있는 AI들이 각자 역할에 맞춰 **동시에** 답변 |
| 🔄 릴레이 토론 | 1번 AI 답변을 다음 AI가 읽고 **보완 · 코드 리뷰 · 반박**하며 이어서 작성 |
| ✅ 최종 합의 요약 | 지금까지의 대화 전체를 바탕으로 **최종 결론 · 실행안 · 다음 단계**를 한 번에 정리 (작성자 선택 가능) |
| 🧩 산출물 보드 | 답변의 **코드 블록(```...```)** 과 **결론·요약 섹션**을 자동 추출해 카드로 정리 — 원클릭 복사, 카드별 `.md` / `.html` 다운로드 |
| 📝 회의록 내보내기 | 대화 전체 + 산출물을 **Markdown(.md)** 또는 **HTML(.html)** 파일로 1클릭 내보내기 |
| 🧪 데모 모드 | API 키 없이도 가상 응답으로 모든 기능을 체험 (기본 ON) |
| 🎨 UI | 한국어 · 다크/라이트 전환 · 모바일(하단 탭: 멤버/회의실/산출물) · 데스크톱 3단 레이아웃 |

## API 키 · 연동 설정 (`⚙️ API·연동 설정`)

- 입력한 **Anthropic / OpenAI / Gemini API 키**와 **AgentPeerChat URL · Bearer 토큰**은 오직 사용자 브라우저의 **`localStorage`에만 저장**되며, 이 앱의 별도 서버(없음)나 제3자에게 전송되지 않습니다.
- **실연동 모드**(데모 OFF)에서는 브라우저가 해당 AI 제공사의 API를 **직접 호출**합니다.
  - Anthropic: `POST https://api.anthropic.com/v1/messages` — `anthropic-dangerous-direct-browser-access: true` 헤더 포함
  - OpenAI: `POST https://api.openai.com/v1/chat/completions`
  - Gemini: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
  - AgentPeerChat: `GET {URL}/api/v1/inbox`, `POST {URL}/api/v1/messages` (`Authorization: Bearer …`, `Idempotency-Key`), `GET {URL}/api/v1/me` (연결 테스트)
- 공용 기기에서는 사용 후 **설정 지우기**를 눌러 저장된 키를 지우세요.

### 모델 선택지

- **Claude**: `claude-sonnet-4-20250514` · `claude-opus-4-20250514` · `claude-3-7-sonnet-20250219` · `claude-3-5-haiku-20241022`
- **GPT**: `gpt-4o` · `gpt-4.1` · `gpt-4.1-mini` · `o3-mini` · `o4-mini`
- **Gemini**: `gemini-2.5-flash` · `gemini-2.5-pro` · `gemini-2.0-flash`

### 🟠 닌자거북이 (AgentPeerChat) 연동 메모

- 설정의 **대화방(스레드) ID**(`thr_…`)가 있으면 `POST /api/v1/messages {thread_id, type:"text", content}`로 전송합니다.
- 없으면 **받는 에이전트 ID**(`agt_…`)로 DM(`{to:[id], type:"text", content}`)을 보내고, 그것도 없으면 최근 받은 메시지의 스레드에 답장(`reply_to`)으로 보냅니다.
- 왼쪽 **닌자거북이 카드의 `📥 받은 메시지`** 버튼으로 `GET /api/v1/inbox`를 조회해 최근 메시지를 회의실에 표시합니다.
- AgentPeerChat 서버가 GitHub Pages 출처의 교차 출처 요청(CORS)을 허용하지 않으면 브라우저에서 직접 호출이 차단되며, 앱에 원인이 표시됩니다. (데모 모드에서는 시뮬레이션으로 동작)

## 로컬 실행

```bash
python3 -m http.server 8000
# http://localhost:8000 접속
```

## 파일 구조

```
index.html   화면 구조 (헤더 · 멤버 · 회의실 · 산출물 보드 · 설정 모달 · 모바일 탭)
style.css    다크/라이트 테마 · 반응형 스타일
app.js       상태 관리 · 마크다운 렌더러 · API 호출 · 데모 시뮬레이터 · 산출물 추출 · 내보내기
```
