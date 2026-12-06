/* 광고 문장 점검기 - 화면 로직
 * 판정은 js/engine.js(규칙 엔진, 수정 없음)의 analyzeSentence 결과를 그대로 사용한다.
 * 요구사항 ID는 docs/04_requirements_mvp.md 참고.
 */
(function () {
  "use strict";

  var MAX_CHARS = 5000;      // REQ-07
  var MAX_SENTENCES = 300;   // REQ-07

  // 예시 문장: 실제 광고에서 가져온 것이 아니라 시연을 위해 작성한 가상 문장이다. (REQ-06)
  var SAMPLE_TITLE = "혈당 관리 쇼츠 (예시)";
  var SAMPLE_TEXT = [
    "요즘 혈당 때문에 고민 많으시죠?",
    "이 제품 하나로 당뇨가 완치될 수 있습니다.",
    "혈압약 끊고 이것만 드세요.",
    "먹은 지 3일 만에 몸이 확 달라졌어요.",
    "하루 두 포, 물과 함께 드시면 됩니다.",
    "뱃살이 쭉쭉 빠지는 기적의 다이어트 차예요.",
    "지금 주문하시면 한 박스를 더 드려요."
  ].join("\n");

  var VERDICT = {
    "Rule-Positive": { key: "danger", label: "위험" },
    "Route-to-Model": { key: "warn", label: "의심" },
    "Rule-Negative": { key: "safe", label: "안전" }
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    title: $("title-input"), text: $("ad-text"), count: $("char-count"), error: $("input-error"),
    analyze: $("analyze-btn"), sample: $("sample-btn"), clear: $("clear-btn"),
    inputSec: $("input-section"), resultSec: $("result-section"), overall: $("overall"),
    list: $("result-list"), emptyFilter: $("empty-filter"), notice: $("product-notice"),
    csv: $("csv-btn"), back: $("back-btn"), summary: $("summary")
  };

  var lastResults = [];
  var currentFilter = "all";

  // ---------- 유틸 ----------
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function uniq(arr) {
    var seen = {}, out = [];
    (arr || []).forEach(function (v) { if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
    return out;
  }
  function showError(msg) { els.error.textContent = msg; els.error.hidden = false; }
  function clearError() { els.error.textContent = ""; els.error.hidden = true; }

  // ---------- 문장 분리 (REQ-02) ----------
  // 줄바꿈을 먼저 문장 경계로 보고, 한 줄 안에서는 . ! ? … 뒤의 공백에서 나눈다.
  function splitSentences(text) {
    var out = [];
    text.split(/\r?\n/).forEach(function (line) {
      line.split(/(?<=[.!?…])\s+/).forEach(function (s) {
        s = s.trim();
        if (s) out.push(s);
      });
    });
    return out;
  }

  // ---------- 제품명 탐색 (REQ-04 보조) ----------
  // 사용자가 입력한 제목·제품명 칸에서만 찾는다.
  // 본문까지 찾으면 '다이어트' 같은 일반 단어가 제품명으로 잡혀 잘못된 안내가 나왔다. (07_check 결함 D-02)
  function detectProduct(title) {
    var found = title ? window.AdEngine.findRegisteredHealthFoodInSentence(title) : "";
    return { name: found || "", source: found ? "제목·제품명 칸" : "" };
  }

  // ---------- 입력 검증 (REQ-07) ----------
  function updateCount() {
    var n = els.text.value.length;
    els.count.innerHTML = (n > MAX_CHARS ? '<span class="over">' : "<span>") +
      n.toLocaleString("ko-KR") + "</span> / " + MAX_CHARS.toLocaleString("ko-KR") + "자";
  }

  function validate(text, sentences) {
    if (!window.AdEngine || typeof window.AdEngine.analyzeSentence !== "function") {
      return "점검 엔진을 불러오지 못했습니다. 페이지를 새로고침해 주세요.";
    }
    if (!text.trim()) return "점검할 문장을 입력해 주세요.";
    if (text.length > MAX_CHARS) {
      return "입력이 너무 깁니다. " + MAX_CHARS.toLocaleString("ko-KR") + "자 이하로 나누어 점검해 주세요. (현재 " +
        text.length.toLocaleString("ko-KR") + "자)";
    }
    if (sentences.length > MAX_SENTENCES) {
      return "문장이 너무 많습니다. " + MAX_SENTENCES + "문장 이하로 나누어 점검해 주세요. (현재 " + sentences.length + "문장)";
    }
    return "";
  }

  // ---------- 분석 (REQ-03) ----------
  function analyze() {
    clearError();
    var text = els.text.value;
    var sentences = splitSentences(text);
    var msg = validate(text, sentences);
    if (msg) { showError(msg); els.text.focus(); return; }

    var product = detectProduct(els.title.value.trim());
    var results;
    try {
      results = sentences.map(function (s, i) {
        var r = window.AdEngine.analyzeSentence(s, product.name);
        return { no: i + 1, text: s, r: r, v: VERDICT[r.finalStatus] || VERDICT["Rule-Negative"] };
      });
    } catch (e) {
      showError("점검 중 오류가 발생했습니다. 입력을 확인한 뒤 다시 시도해 주세요. (" + e.message + ")");
      return;
    }
    lastResults = results;
    currentFilter = "all";
    render(product);
    els.resultSec.hidden = false;
    els.resultSec.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------- 결과 화면 (REQ-04, REQ-05, REQ-08) ----------
  function highlight(sentence, phrases) {
    var html = esc(sentence);
    uniq(phrases).filter(function (p) { return p && p.length < sentence.length; })
      .sort(function (a, b) { return b.length - a.length; })
      .forEach(function (p) {
        var ep = esc(p);
        var idx = html.indexOf(ep);
        if (idx >= 0 && html.lastIndexOf("<mark>", idx) <= html.lastIndexOf("</mark>", idx)) {
          html = html.slice(0, idx) + "<mark>" + ep + "</mark>" + html.slice(idx + ep.length);
        }
      });
    return html;
  }

  // 법령 목록은 길어서 접어 두고 건수만 보여준다. (07_check 결함 D-03)
  function lawList(label, laws) {
    var u = uniq(laws);
    return "<details class='laws'><summary>" + esc(label) + " " + u.length + "건</summary><ul class='law'>" +
      u.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul></details>";
  }

  function reasonHtml(item) {
    var r = item.r, parts = [];
    var ruleHits = (r.ruleAnalysis && r.ruleAnalysis.hits) || [];
    var trigHits = (r.triggerAnalysis && r.triggerAnalysis.hits) || [];

    if (item.v.key === "danger") {
      parts.push("<p>법령 기반 규칙 점수 <b>" + r.ruleAnalysis.weightSum + "점</b> (기준 8점 이상)</p>");
      ruleHits.forEach(function (h) {
        parts.push("<h4>" + esc(h.mainCategory) + " · " + esc(h.subCategory) + "</h4>" +
          "<p>" + esc(h.rationale) + "</p>" +
          lawList("관련 법령", h.legalReferences && h.legalReferences.length ? h.legalReferences : [h.legalReference]));
      });
    } else if (item.v.key === "warn") {
      parts.push("<p>우회 표현 신호 점수 <b>" + r.triggerAnalysis.weightSum + "점</b> (기준 1.5점 이상). " +
        "AI 모델의 2차 확인이 없어 의심으로 표시합니다.</p>");
      trigHits.forEach(function (h) {
        parts.push("<h4>" + esc(h.categoryName) + " — “" + esc(h.matchedText) + "”</h4><p>" + esc(h.rationale) + "</p>");
      });
      var cands = [];
      trigHits.forEach(function (h) { cands = cands.concat(h.candidateLegalReferences || []); });
      if (cands.length) {
        parts.push(lawList("확인이 필요한 관련 조항 (후보)", cands));
      }
    } else {
      if (ruleHits.length || trigHits.length) {
        parts.push("<p>약한 신호가 있었지만 기준에 미달했습니다. (규칙 " + ((r.ruleAnalysis && r.ruleAnalysis.weightSum) || 0) +
          "점 / 8점, 우회 신호 " + ((r.triggerAnalysis && r.triggerAnalysis.weightSum) || 0) + "점 / 1.5점)</p><ul>" +
          ruleHits.map(function (h) { return "<li>" + esc(h.subCategory) + "</li>"; }).join("") +
          trigHits.map(function (h) { return "<li>" + esc(h.categoryName) + " — “" + esc(h.matchedText) + "”</li>"; }).join("") +
          "</ul>");
      } else {
        parts.push("<p>규칙과 우회 신호에 해당하는 표현이 없습니다. 위법이 아님을 보장하지는 않습니다.</p>");
      }
    }
    if (r.ruleAnalysis && r.ruleAnalysis.exceptionsHit && r.ruleAnalysis.exceptionsHit.length) {
      parts.push("<p class='muted'>예외 규칙 적용: " +
        r.ruleAnalysis.exceptionsHit.map(function (x) { return esc(x.subCategory); }).join(", ") + "</p>");
    }
    if (r.warningMessage) {
      parts.push("<p>" + esc(r.warningMessage) +
        (r.verificationUrl ? " <a href='" + esc(r.verificationUrl) + "' target='_blank' rel='noopener'>식품안전나라에서 확인</a>" : "") + "</p>");
    }
    return parts.join("");
  }

  function render(product) {
    var c = { danger: 0, warn: 0, safe: 0 };
    lastResults.forEach(function (it) { c[it.v.key]++; });
    $("cnt-all").textContent = lastResults.length;
    $("cnt-danger").textContent = c.danger;
    $("cnt-warn").textContent = c.warn;
    $("cnt-safe").textContent = c.safe;

    var cls, head, sub;
    if (c.danger) {
      cls = "danger"; head = "위험 문장 " + c.danger + "개" + (c.warn ? ", 의심 문장 " + c.warn + "개" : "") + "가 있습니다.";
      sub = "질병 치료·예방처럼 식품 광고에서 금지된 표현이 포함되어 있습니다. 광고 내용을 그대로 믿지 마세요.";
    } else if (c.warn) {
      cls = "warn"; head = "의심 문장 " + c.warn + "개가 있습니다.";
      sub = "법 위반을 우회하는 표현일 수 있습니다. 근거를 열어 확인해 보세요.";
    } else {
      cls = "safe"; head = "규칙 기준에서 위반 신호를 찾지 못했습니다.";
      sub = "이 도구가 놓치는 표현이 많으므로 안전을 보장하지 않습니다.";
    }
    els.overall.className = "overall " + cls;
    els.overall.innerHTML = esc(head) + "<small>" + esc(sub) + "</small>";

    if (product.name) {
      els.notice.innerHTML = esc(product.source) + "에 입력한 내용이 건강기능식품 목록의 이름 <b>" + esc(product.name) +
        "</b>과 일치합니다. 건강기능식품은 인정받은 기능성만 광고할 수 있으니 " +
        "<a href='https://www.foodsafetykorea.go.kr/portal/healthyfoodlife/searchHomeHF.do' target='_blank' rel='noopener'>식품안전나라</a>에서 확인해 보세요.";
      els.notice.hidden = false;
    } else {
      els.notice.hidden = true;
    }

    els.list.innerHTML = lastResults.map(function (it) {
      var phrases = [];
      ((it.r.ruleAnalysis && it.r.ruleAnalysis.hits) || []).forEach(function (h) { phrases.push(h.matchedText); });
      ((it.r.triggerAnalysis && it.r.triggerAnalysis.hits) || []).forEach(function (h) { phrases.push(h.matchedText); });
      if (it.v.key === "safe") phrases = [];
      return "<li class='result-item " + it.v.key + "' data-verdict='" + it.v.key + "'>" +
        "<div class='item-head'><span class='item-no'>" + it.no + ".</span>" +
        "<span class='badge " + it.v.key + "'>" + it.v.label + "</span>" +
        "<p class='item-text'>" + highlight(it.text, phrases) + "</p></div>" +
        "<details class='reason'><summary>근거 보기</summary><div class='reason-body'>" + reasonHtml(it) + "</div></details>" +
        "</li>";
    }).join("");
    applyFilter("all");
  }

  // ---------- 필터 (REQ-08) ----------
  function applyFilter(f) {
    currentFilter = f;
    Array.prototype.forEach.call(els.summary.querySelectorAll(".chip"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-filter") === f);
      b.setAttribute("aria-pressed", b.getAttribute("data-filter") === f ? "true" : "false");
    });
    var shown = 0;
    Array.prototype.forEach.call(els.list.children, function (li) {
      var ok = f === "all" || li.getAttribute("data-verdict") === f;
      li.hidden = !ok;
      if (ok) shown++;
    });
    els.emptyFilter.hidden = shown !== 0;
  }

  // ---------- CSV 저장 (REQ-09) ----------
  function csvCell(v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; }
  function downloadCsv() {
    if (!lastResults.length) return;
    var rows = [["번호", "문장", "판정", "근거 유형", "매칭 표현", "관련 법령"]];
    lastResults.forEach(function (it) {
      var r = it.r, types = [], matched = [], laws = [];
      if (it.v.key === "danger") {
        r.ruleAnalysis.hits.forEach(function (h) {
          types.push(h.mainCategory + " · " + h.subCategory); matched.push(h.matchedText);
          laws = laws.concat(h.legalReferences && h.legalReferences.length ? h.legalReferences : [h.legalReference]);
        });
      } else if (it.v.key === "warn") {
        r.triggerAnalysis.hits.forEach(function (h) {
          types.push(h.categoryName); matched.push(h.matchedText);
          laws = laws.concat(h.candidateLegalReferences || []);
        });
      }
      rows.push([it.no, it.text, it.v.label, uniq(types).join(" / "), uniq(matched).join(" / "), uniq(laws).join(" / ")]);
    });
    var csv = "﻿" + rows.map(function (row) { return row.map(csvCell).join(","); }).join("\r\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var d = new Date();
    var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    // 한글 파일명은 일부 환경에서 "download"로 바뀌어 영문으로 쓴다. (07_check 결함 D-01)
    a.download = "ad-check-result_" + stamp + ".csv";
    document.body.appendChild(a);
    a.click();
    // 내려받기가 시작된 뒤 주소를 해제한다.
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
  }

  // ---------- 이벤트 ----------
  els.text.addEventListener("input", function () { updateCount(); if (!els.error.hidden) clearError(); });
  els.analyze.addEventListener("click", analyze);
  els.text.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") analyze();
  });
  els.sample.addEventListener("click", function () {
    els.title.value = SAMPLE_TITLE; els.text.value = SAMPLE_TEXT; updateCount(); clearError();
  });
  els.clear.addEventListener("click", function () {
    els.title.value = ""; els.text.value = ""; updateCount(); clearError();
    lastResults = []; els.resultSec.hidden = true; els.text.focus();
  });
  els.summary.addEventListener("click", function (e) {
    var b = e.target.closest(".chip");
    if (b) applyFilter(b.getAttribute("data-filter"));
  });
  els.csv.addEventListener("click", downloadCsv);
  els.back.addEventListener("click", function () {
    els.inputSec.scrollIntoView({ behavior: "smooth", block: "start" }); els.text.focus();
  });

  updateCount();
  if (!window.AdEngine) showError("점검 엔진을 불러오지 못했습니다. 페이지를 새로고침해 주세요.");
})();
