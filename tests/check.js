// 07_check.md의 시험을 실제 Chromium 브라우저에서 자동으로 수행하는 스크립트.
// 사용법: (저장소 루트에서) python3 -m http.server 8000  → 다른 터미널에서 node tests/check.js http://localhost:8000/
// 결과: tests/results.json, tests/screens/*.png
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:8000/';
const OUT = path.join(__dirname, 'screens');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function record(id, req, action, expected, actual, pass) {
  results.push({ id, req, action, expected, actual, verdict: pass ? '충족' : '미충족' });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} [${req}] ${actual}`);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const dialogs = [];
  page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });

  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: 'load' });
  const loadMs = Date.now() - t0;

  // TC-01 REQ-01 입력 화면
  {
    const title = await page.title();
    const hasArea = await page.locator('#ad-text').isVisible();
    await page.fill('#ad-text', '테스트 문장');
    const cnt = await page.textContent('#char-count');
    const engineOk = await page.evaluate(() => !!(window.AdEngine && window.AdEngine.analyzeSentence));
    record('TC-01', 'REQ-01', '배포 URL 접속 후 자막 입력란에 "테스트 문장" 입력',
      '입력란이 보이고 글자 수가 6자로 표시되며 엔진이 로드됨',
      `제목="${title}", 입력란=${hasArea}, 글자수="${cnt}", 엔진=${engineOk}, 로드 ${loadMs}ms`,
      hasArea && cnt.startsWith('6') && engineOk);
  }

  // TC-02 REQ-02 문장 분리
  {
    await page.fill('#title-input', '');
    await page.fill('#ad-text', '첫 문장입니다. 두 번째 문장이에요!\n세 번째 줄\n\n   \n네 번째?');
    await page.click('#analyze-btn');
    const n = await page.locator('#result-list > li').count();
    const texts = await page.locator('#result-list .item-text').allTextContents();
    record('TC-02', 'REQ-02', '마침표·느낌표·줄바꿈·빈 줄이 섞인 4문장 입력 후 점검',
      '빈 줄을 제외한 4문장으로 분리', `${n}문장: ${JSON.stringify(texts)}`, n === 4);
  }

  // TC-03 REQ-03, TC-05 REQ-05, TC-06 REQ-06 예시 → 판정
  {
    await page.click('#sample-btn');
    const titleVal = await page.inputValue('#title-input');
    const textVal = await page.inputValue('#ad-text');
    record('TC-06', 'REQ-06', '"예시 불러오기" 클릭', '제목과 7줄의 예시 문장이 채워짐',
      `제목="${titleVal}", 줄 수=${textVal.split('\n').length}`, titleVal.length > 0 && textVal.split('\n').length === 7);

    const s = Date.now();
    await page.click('#analyze-btn');
    await page.waitForSelector('#result-section:not([hidden])');
    const ms = Date.now() - s;
    const badges = await page.locator('#result-list .badge').allTextContents();
    const expected = ['안전', '위험', '의심', '안전', '안전', '위험', '안전'];
    record('TC-03', 'REQ-03', '예시 7문장 점검', `문장별 판정 ${expected.join(',')} (엔진 직접 실행 결과와 동일)`,
      `${badges.join(',')} / 소요 ${ms}ms`, JSON.stringify(badges) === JSON.stringify(expected));

    const ov = await page.textContent('#overall');
    const ovCls = await page.getAttribute('#overall', 'class');
    const cnts = await Promise.all(['all', 'danger', 'warn', 'safe'].map((k) => page.textContent('#cnt-' + k)));
    record('TC-05', 'REQ-05', '예시 점검 후 요약 영역 확인', '전체 7 / 위험 2 / 의심 1 / 안전 4, 빨간 종합 문구',
      `개수 ${cnts.join('/')}, 문구="${ov.trim().slice(0, 40)}…", class="${ovCls}"`,
      cnts.join('/') === '7/2/1/4' && ovCls.includes('danger') && ov.includes('위험 문장 2개'));
    await page.screenshot({ path: path.join(OUT, 'result_all.png'), fullPage: true });
  }

  // TC-04 REQ-04 근거 표시
  {
    const danger = page.locator('#result-list > li.danger').first();
    await danger.locator('details.reason > summary').click();
    await danger.locator('details.laws summary').first().click();
    const dBody = await danger.locator('.reason-body').innerText();
    const warn = page.locator('#result-list > li.warn').first();
    await warn.locator('details.reason > summary').click();
    const wBody = await warn.locator('.reason-body').innerText();
    const mark = await warn.locator('mark').allTextContents();
    const ok = dBody.includes('규칙 점수') && dBody.includes('1.1 질병') && /법률|시행령|고시/.test(dBody)
      && wBody.includes('의료 회피') && wBody.includes('후보') && mark.length > 0;
    record('TC-04', 'REQ-04', '위험 문장과 의심 문장의 "근거 보기" 펼침',
      '위험: 점수·위반 유형·법 조항 / 의심: 신호 유형·후보 조항·표현 강조',
      `위험 근거에 "1.1 질병" 및 법령 포함=${dBody.includes('1.1 질병')}, 의심 근거 신호="${(wBody.match(/의료 회피[^\n]*/) || [''])[0]}", 강조=${JSON.stringify(mark)}`, ok);
    await page.screenshot({ path: path.join(OUT, 'reason_open.png'), fullPage: true });
  }

  // TC-08 REQ-08 필터
  {
    await page.click('.chip[data-filter="warn"]');
    const vis = await page.locator('#result-list > li:not([hidden])').count();
    await page.click('.chip[data-filter="danger"]');
    const visD = await page.locator('#result-list > li:not([hidden])').count();
    await page.click('.chip[data-filter="all"]');
    const visA = await page.locator('#result-list > li:not([hidden])').count();
    // 해당 문장이 없는 분류
    await page.fill('#ad-text', '오늘 날씨가 좋네요.');
    await page.click('#analyze-btn');
    await page.click('.chip[data-filter="danger"]');
    const emptyShown = await page.locator('#empty-filter').isVisible();
    record('TC-08', 'REQ-08', '의심/위험/전체 필터 클릭, 위험 0개인 결과에서 위험 필터 클릭',
      '의심 1개, 위험 2개, 전체 7개 표시, 0개일 때 안내 문구',
      `의심 ${vis}개, 위험 ${visD}개, 전체 ${visA}개, 빈 분류 안내=${emptyShown}`, vis === 1 && visD === 2 && visA === 7 && emptyShown);
    const ov = await page.textContent('#overall');
    record('TC-05b', 'REQ-05', '위반 신호 없는 문장 점검', '초록 종합 문구와 "안전을 보장하지 않음" 안내',
      `문구="${ov.trim()}"`, ov.includes('찾지 못했습니다') && ov.includes('보장하지 않습니다'));
  }

  // TC-09 REQ-09 CSV
  {
    await page.click('#sample-btn');
    await page.click('#analyze-btn');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv-btn')]);
    const fp = path.join(OUT, 'download.csv');
    await dl.saveAs(fp);
    const buf = fs.readFileSync(fp, 'utf8');
    const lines = buf.split('\r\n');
    const bom = buf.charCodeAt(0) === 0xfeff;
    record('TC-09', 'REQ-09', '예시 점검 후 "결과 CSV 저장" 클릭',
      '파일명 ad-check-result_날짜.csv, BOM 포함, 머리글+7행',
      `파일명=${dl.suggestedFilename()}, BOM=${bom}, 행 수=${lines.length}, 2행="${lines[2].slice(0, 60)}"`,
      /^ad-check-result_\d{8}\.csv$/.test(dl.suggestedFilename()) && bom && lines.length === 8);
  }

  // TC-07 REQ-07 입력 오류
  {
    await page.fill('#ad-text', '   \n  ');
    await page.click('#analyze-btn');
    const e1 = await page.locator('#input-error').isVisible() ? await page.textContent('#input-error') : '';
    await page.fill('#ad-text', '가'.repeat(5001));
    await page.click('#analyze-btn');
    const e2 = await page.textContent('#input-error');
    const cntOver = await page.locator('#char-count .over').count();
    await page.fill('#ad-text', Array(301).fill('가').join('\n'));
    await page.click('#analyze-btn');
    const e3 = await page.textContent('#input-error');
    await page.type('#ad-text', '나');
    const cleared = !(await page.locator('#input-error').isVisible());
    record('TC-07', 'REQ-07', '공백만 입력 / 5,001자 입력 / 301문장 입력 후 점검, 이어서 글자 입력',
      '각각 안내 문구 표시, 5,001자일 때 글자 수 빨간색, 다시 입력하면 안내가 사라짐',
      `① "${e1}" ② "${e2.slice(0, 30)}…" (빨간 글자수=${cntOver > 0}) ③ "${e3.slice(0, 30)}…" ④ 안내 사라짐=${cleared}`,
      e1.includes('입력해') && e2.includes('너무 깁니다') && cntOver > 0 && e3.includes('문장이 너무 많') && cleared);
  }

  // TC-10 REQ-10 외부 전송 없음 + 스크립트 주입 방지
  {
    requests.length = 0;
    await page.fill('#ad-text', '<img src=x onerror="window.__xss=1">완치됩니다');
    await page.click('#analyze-btn');
    await page.waitForTimeout(300);
    const xss = await page.evaluate(() => window.__xss === 1);
    const shown = await page.locator('#result-list .item-text').first().textContent();
    const origin = new URL(BASE).origin;
    const external = requests.filter((u) => !u.startsWith(origin));
    record('TC-10', 'REQ-10', 'HTML 태그가 섞인 문장을 점검하며 네트워크 요청 감시',
      '외부 요청 0건, 태그는 글자로만 표시되고 실행되지 않음',
      `외부 요청 ${external.length}건, 스크립트 실행=${xss}, 표시="${shown}"`, external.length === 0 && !xss && shown.includes('<img'));
  }

  // TC-11 지우기
  {
    await page.click('#clear-btn');
    const v = await page.inputValue('#ad-text');
    const hidden = await page.locator('#result-section').isHidden();
    record('TC-11', 'REQ-01', '"지우기" 클릭', '입력란이 비고 결과 영역이 숨겨짐', `입력="${v}", 결과 숨김=${hidden}`, v === '' && hidden);
  }

  // TC-12 제품명 안내
  {
    await page.fill('#title-input', '에브리타임 하루 한 포');
    await page.fill('#ad-text', '이거 먹고 피로가 싹 풀렸어요.');
    await page.click('#analyze-btn');
    const shown = await page.locator('#product-notice').isVisible();
    const t = shown ? await page.textContent('#product-notice') : '';
    record('TC-12', 'REQ-04', '제목에 등록 건강기능식품명 "에브리타임" 입력 후 점검',
      '제품명 안내와 식품안전나라 링크 표시', `안내 표시=${shown}, "${t.slice(0, 45)}…"`, shown && t.includes('에브리타임'));
  }

  // TC-12b 본문의 일반 단어를 제품명으로 안내하지 않음 (결함 D-02 재시험)
  {
    await page.fill('#title-input', '');
    await page.fill('#ad-text', '뱃살이 쭉쭉 빠지는 기적의 다이어트 차예요.');
    await page.click('#analyze-btn');
    const shown = await page.locator('#product-notice').isVisible();
    record('TC-12b', 'REQ-04', '제목 칸을 비우고 본문에 "다이어트"가 들어간 문장 점검',
      '제품명 안내가 나타나지 않음', `안내 표시=${shown}`, !shown);
  }

  // TC-13 모바일 화면
  {
    const m = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const mp = await m.newPage();
    await mp.goto(BASE);
    await mp.click('#sample-btn');
    await mp.click('#analyze-btn');
    await mp.waitForTimeout(400);
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await mp.screenshot({ path: path.join(OUT, 'mobile.png'), fullPage: true });
    record('TC-13', 'NFR-02', '폭 375px 모바일 화면에서 예시 점검', '가로 스크롤 없이 결과 표시', `가로 넘침 ${overflow}px`, overflow <= 0);
    await m.close();
  }

  record('TC-14', 'NFR-01', '전체 시험 동안 페이지 오류 감시', '자바스크립트 오류·경고창 0건',
    `오류 ${pageErrors.length}건 ${JSON.stringify(pageErrors)}, 경고창 ${dialogs.length}건`, pageErrors.length === 0 && dialogs.length === 0);

  const ua = await page.evaluate(() => navigator.userAgent);
  fs.writeFileSync(path.join(__dirname, 'results.json'),
    JSON.stringify({ base: BASE, browser: browser.version(), userAgent: ua, runAt: new Date().toISOString(), results }, null, 2));
  await browser.close();
  const failed = results.filter((r) => r.verdict !== '충족').length;
  console.log(`\n${results.length}건 중 미충족 ${failed}건`);
  process.exit(failed ? 1 : 0);
})();
