# Listen & Say

문장을 듣고, 멈추고, 따라 말하는 영어 쉐도잉과 받아쓰기 연습 사이트. React + TypeScript + Vite, 서버 없음.

사이트: https://kokoyhs.github.io/listen-and-say/

기록과 녹음은 쓰는 사람의 브라우저에만 저장된다. `main`에 올리면 GitHub Actions가 사이트를 다시 만든다. 자막 가져오기와 Everyday English Academy 레슨은 개발 서버에서만 된다.

```bash
npm run dev -- --port 5176
```

Windows에서는 `start.bat`을 더블클릭한다. 처음 쓰는 사람은 [설치 안내](windows/설치안내.md)를 본다.

- `src/data/builtin.json`: 기본 레슨. CC BY YouTube 영상의 자막을 다듬고 번역함. 레벨은 어림값. 긴 영상은 `part`, `end`로 나눈다
- `captions-plugin.ts`: 링크만으로 영어 자막 가져오기 (개발 서버에서만, `uvx yt-dlp` 사용)
- `src/data/channel.json`, `src/lib/channel.ts`, `src/components/VideoPage.tsx`: 처음부터 들어 있는 CC BY가 아닌 팟캐스트 영상 13개. `paste`가 있으면 올린 사이트에도 카드가 나오고 스크립트는 쓰는 사람이 붙여넣는다. 자막은 저장소에 넣지 않고 레슨을 처음 열 때 받아 `node_modules/.cache/echo-captions`에 둔다. 약 40문장씩 파트로 나눈다
- `src/lib/store.ts`: 레슨, 기록, 설정 (localStorage `echo.v1`)
- `src/components/Saved.tsx`: 문장 보관함. 직접 넣은 문장은 id가 `my-sentences`인 레슨으로 저장하지만 레슨 탭에는 안 보인다
- `src/lib/recordings.ts`: 문장별 마지막 녹음 (IndexedDB `echo-recordings`)
- `src/lib/parse.ts`: 스크립트를 문장으로 나누기 (YouTube 복사, SRT/VTT, 일반 글)
- `src/components/Shadow.tsx`, `Dictation.tsx`, `Cloze.tsx`: 연습 방식
- `src/components/WordBook.tsx`: 단어장. 단어 카드에서 넣은 단어가 모인다
- `src/lib/translate.ts`: 직접 만든 레슨의 자동 번역. Chrome에 들어 있는 Translator API를 쓴다(PC용 Chrome 138 이상)
- `src/lib/cloze.ts`: 빈칸으로 만들 단어 고르기
- `src/components/WordCard.tsx`, `src/lib/words.ts`: 단어를 누르면 뜻과 발음. 기본 레슨 단어의 짧은 뜻(`src/data/words.json`)과 위키낱말사전(ko) 뜻을 같이 보여 주고, 둘 다 없으면 dictionaryapi.dev에서 영어 뜻을 찾는다. 발음 기호는 CMU 발음 사전
- `src/lib/level.ts`: 자막으로 레벨 추천 (어림값)
- `src/lib/whisper.ts`, `whisper.worker.ts`: 말하기 채점. Whisper base.en을 브라우저 안에서 돌린다 (모델 약 80MB, 처음 한 번 Hugging Face에서 받음)
- `src/components/PronPractice.tsx`, `src/lib/pron.ts`, `ctc.ts`: 발음 연습 탭. 헷갈리는 단어 쌍을 읽고 어느 쪽으로 들리는지 본다 (speako-phoneme-recognizer, 약 355MB)
