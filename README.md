# 광고 문장 점검기

건강식품 광고의 자막이나 대본을 붙여 넣으면, 문장마다 식품표시광고법 위반 가능성을 **위험 · 의심 · 안전**으로 표시하고 근거(위반 유형, 문제 표현, 관련 법 조항)를 보여주는 정적 웹앱입니다.

- **웹앱 실행 URL:** https://bdy1.github.io/ad-sentence-checker/
- **저장소:** https://github.com/BDY1/ad-sentence-checker
- **과제:** 2026-2학기 프로젝트 관리 – 소프트웨어 프로젝트 기획 및 MVP 개발
- **수행:** 반도연 (202101630)

## 사용 방법
1. 주소를 엽니다. 설치는 필요 없습니다.
2. 광고 자막·대본을 붙여 넣거나 **예시 불러오기**를 누릅니다.
3. **점검하기**를 누르면 문장마다 판정이 붙습니다. **근거 보기**로 이유와 법 조항을 확인합니다.
4. 필요하면 **결과 CSV 저장**으로 결과를 내려받습니다.

입력한 글은 브라우저 안에서만 처리되며 어디에도 전송되지 않습니다. 결과는 법률 판단이 아니라 참고 정보입니다.

## 폴더 구성
```
index.html          화면
css/style.css       스타일
js/app.js           화면 로직 (입력 검증, 문장 분리, 결과·필터·CSV)
js/engine.js        규칙 엔진 번들 (아래 출처, 판정 로직 수정 없음)
docs/01~07_*.md     프로젝트 문서 7종
tests/check.js      요구사항별 자동 시험 스크립트 (Playwright)
tests/results*.json 시험 결과 (1차, 2차)
tests/screens/      시험 화면 캡처
```

## 프로젝트 문서
| 문서 | 내용 |
|---|---|
| [01_charter.md](docs/01_charter.md) | 프로젝트 헌장 |
| [02_user.md](docs/02_user.md) | 사용자 분석 |
| [03_requirements.md](docs/03_requirements.md) | 요구사항 후보 |
| [04_requirements_mvp.md](docs/04_requirements_mvp.md) | MVP 요구사항 확정 |
| [05_plan.md](docs/05_plan.md) | 실행 계획 |
| [06_design.md](docs/06_design.md) | 설계 |
| [07_check.md](docs/07_check.md) | 검증 결과 |

## 로컬 실행과 시험
```bash
python3 -m http.server 8000          # 저장소 최상위에서 실행 후 http://localhost:8000 접속
node tests/check.js http://localhost:8000/   # Playwright 필요: npm i playwright
```

## 출처
- 규칙 엔진과 사전(keyword_dict, trigger_dict, health_foods): 공개 저장소 [youtube-ad-detector-project/extension](https://github.com/youtube-ad-detector-project/extension) `lib/matchingEngine.ts` (commit fa38df9). TypeScript를 tsc로 컴파일하고 사전을 하나의 파일로 묶었으며, 판정 로직은 수정하지 않았습니다.
- 건강기능식품 확인 링크: 식품의약품안전처 식품안전나라
- 코드와 문서 초안 작성에 AI 도구(Claude)를 사용했고, 내용 검토와 배포·수동 검증은 수행자가 직접 했습니다.
