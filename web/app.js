/* Regnemester – spillogik og statistik */
(function () {
  "use strict";

  const QUESTIONS_PER_SECTION = 10;
  const SECTIONS = [
    {
      key: "plus", name: "Plus", symbol: "+", icon: "+",
      title: "Plus-opgaver", text: "Læg tallene sammen. Skriv svaret og tryk <kbd>Enter</kbd>.",
    },
    {
      key: "minus", name: "Minus", symbol: "−", icon: "−",
      title: "Minus-opgaver", text: "Træk det sidste tal fra det første. Skriv svaret og tryk <kbd>Enter</kbd>.",
    },
  ];
  const TOTAL_QUESTIONS = QUESTIONS_PER_SECTION * SECTIONS.length;
  const COLORS = { plus: "#2a78d6", minus: "#eb6834" };
  const PRAISE = ["Super! 🎉", "Flot! ⭐", "Godt regnet! 💪", "Sejt! 🙌", "Rigtigt! ✅", "Yes! 🌟", "Du er god! 🦊"];
  const MONTHS = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];

  const $ = (id) => document.getElementById(id);
  let state = null;
  let statsData = null;
  let statsRange = "30";
  let introShownAt = 0;

  // ---------- hjælpere ----------
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function makeQuestions(key) {
    const all = [];
    for (let a = 1; a <= 10; a++) {
      for (let b = 1; b <= 10; b++) {
        if (key === "plus") all.push({ a, b, answer: a + b });
        else if (a >= b) all.push({ a, b, answer: a - b }); // aldrig negative resultater
      }
    }
    return shuffle(all).slice(0, QUESTIONS_PER_SECTION);
  }

  function fmtTime(sec) {
    if (sec == null || isNaN(sec)) return "–";
    const s = Math.round(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  function fmtNum(v, digits = 1) {
    return v.toLocaleString("da-DK", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  }
  function shortDate(iso) {
    const [, m, d] = (iso || "").split("-");
    return d ? `${+d}/${+m}` : "?";
  }
  function longDate(iso) {
    const [y, m, d] = (iso || "").split("-");
    return d ? `${+d}. ${MONTHS[+m - 1]} ${y}` : "?";
  }

  function show(screenId) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));
    $("tooltip").hidden = true;
  }

  // ---------- spillet ----------
  function startGame() {
    state = {
      sections: SECTIONS.map((s) => ({ ...s, questions: makeQuestions(s.key), correct: 0, seconds: 0 })),
      sectionIdx: 0,
      qIdx: 0,
      answers: [],
      sectionStart: 0,
      qStart: 0,
    };
    showIntro();
  }

  function showIntro() {
    const sec = state.sections[state.sectionIdx];
    const icon = $("intro-icon");
    icon.textContent = sec.icon;
    icon.classList.toggle("minus", sec.key === "minus");
    // genstart animationen
    icon.style.animation = "none"; void icon.offsetWidth; icon.style.animation = "";
    $("intro-kicker").textContent = `Del ${state.sectionIdx + 1} af ${state.sections.length}`;
    $("intro-title").textContent = sec.title;
    $("intro-text").innerHTML = sec.text;
    introShownAt = performance.now();
    show("screen-intro");
    $("btn-ready").focus();
  }

  function beginSection() {
    state.qIdx = 0;
    state.sectionStart = performance.now();
    $("feedback").textContent = " ";
    $("feedback").className = "feedback";
    show("screen-question");
    showQuestion();
  }

  function updateProgress(done) {
    const pct = (done / TOTAL_QUESTIONS) * 100;
    $("progress-fill").style.clipPath = `inset(0 ${100 - pct}% 0 0 round 999px)`;
    $("progress-rocket").style.left = `${pct}%`;
    document.querySelector(".progress").setAttribute("aria-valuenow", done);
  }

  function showQuestion() {
    const sec = state.sections[state.sectionIdx];
    const q = sec.questions[state.qIdx];
    const done = state.sectionIdx * QUESTIONS_PER_SECTION + state.qIdx;

    $("question-text").innerHTML = `${q.a} <span class="op-${sec.key}">${sec.symbol}</span> ${q.b} =`;
    $("progress-text").textContent = `Opgave ${done + 1} af ${TOTAL_QUESTIONS}`;
    const pill = $("progress-section");
    pill.textContent = sec.name;
    pill.className = `pill pill-${sec.key}`;
    $("screen-question").classList.toggle("minus-mode", sec.key === "minus");
    updateProgress(done);

    const input = $("answer");
    input.value = "";
    input.focus();
    state.qStart = performance.now();
  }

  function submitAnswer(evt) {
    evt.preventDefault();
    if (!state) return;
    const input = $("answer");
    const raw = input.value.trim();
    if (!/^\d+$/.test(raw)) {
      input.animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }], 250);
      input.focus();
      return;
    }

    const now = performance.now();
    const sec = state.sections[state.sectionIdx];
    const q = sec.questions[state.qIdx];
    const given = parseInt(raw, 10);
    const ok = given === q.answer;
    if (ok) sec.correct++;

    state.answers.push({
      sektion: sec.key,
      nr: state.qIdx + 1,
      opgave: `${q.a} ${sec.key === "plus" ? "+" : "-"} ${q.b}`,
      korrekt_svar: q.answer,
      svar: given,
      rigtig: ok,
      sekunder: (now - state.qStart) / 1000,
    });

    const fb = $("feedback");
    fb.className = "feedback";
    void fb.offsetWidth;
    if (ok) {
      fb.textContent = PRAISE[Math.floor(Math.random() * PRAISE.length)];
      fb.classList.add("good");
    } else {
      fb.textContent = `Øv! ${q.a} ${sec.symbol} ${q.b} = ${q.answer}`;
      fb.classList.add("bad");
    }
    const card = $("question-card");
    card.classList.remove("flash-good", "flash-bad");
    void card.offsetWidth;
    card.classList.add(ok ? "flash-good" : "flash-bad");

    state.qIdx++;
    if (state.qIdx < QUESTIONS_PER_SECTION) {
      showQuestion();
      return;
    }

    // sektionen er færdig
    sec.seconds = (now - state.sectionStart) / 1000;
    updateProgress((state.sectionIdx + 1) * QUESTIONS_PER_SECTION);
    state.sectionIdx++;
    if (state.sectionIdx < state.sections.length) {
      setTimeout(showIntro, 450);
    } else {
      setTimeout(finishGame, 450);
    }
  }

  function finishGame() {
    const [plus, minus] = state.sections;
    const total = plus.correct + minus.correct;
    const seconds = plus.seconds + minus.seconds;

    const starCount = total >= 18 ? 3 : total >= 13 ? 2 : 1;
    $("end-stars").innerHTML = [0, 1, 2]
      .map((i) => `<span class="${i < starCount ? "" : "off"}" style="animation-delay:${i * 0.15}s">⭐</span>`)
      .join("");
    $("end-title").textContent =
      total === TOTAL_QUESTIONS ? "Perfekt! Du er en regnemester! 🏆"
        : total >= 16 ? "Flot klaret! 🎉"
        : total >= 10 ? "Godt gået! 💪"
        : "Godt kæmpet! Øvelse gør mester 🌱";
    $("end-score").textContent = total;
    $("end-total").textContent = TOTAL_QUESTIONS;
    $("end-plus").textContent = `${plus.correct} / ${QUESTIONS_PER_SECTION}`;
    $("end-minus").textContent = `${minus.correct} / ${QUESTIONS_PER_SECTION}`;
    $("end-plus-time").textContent = `⏱ ${fmtTime(plus.seconds)}`;
    $("end-minus-time").textContent = `⏱ ${fmtTime(minus.seconds)}`;
    $("end-time").textContent = fmtTime(seconds);

    const wrong = state.answers.filter((a) => !a.rigtig);
    $("end-mistakes").innerHTML = wrong.length
      ? "Dem øver vi lidt mere på:<br>" +
        wrong.slice(0, 8).map((a) => `<b>${a.opgave.replace("-", "−")} = ${a.korrekt_svar}</b>`).join(" &nbsp;·&nbsp; ") +
        (wrong.length > 8 ? ` &nbsp;·&nbsp; og ${wrong.length - 8} mere` : "")
      : "Ingen fejl – wow! 🤩";

    show("screen-end");
    $("btn-again").focus();
    if (total >= 16) confetti();

    const payload = {
      sektioner: state.sections.map((s) => ({
        sektion: s.key, rigtige: s.correct, antal: QUESTIONS_PER_SECTION, sekunder: s.seconds,
      })),
      svar: state.answers,
    };
    state = null;
    saveSession(payload);
  }

  async function saveSession(payload) {
    const status = $("save-status");
    status.className = "save-status";
    status.textContent = "Gemmer…";
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.statusText);
      status.textContent = "✓ Runden er gemt";
    } catch (err) {
      status.className = "save-status error";
      status.textContent = `Kunne ikke gemme runden (${err.message}). Kører regnespil.py stadig?`;
    }
  }

  function quitGame() {
    if (confirm("Vil du stoppe runden? Den bliver ikke gemt.")) {
      state = null;
      show("screen-start");
      $("btn-start").focus();
    } else {
      $("answer").focus();
    }
  }

  // ---------- konfetti ----------
  function confetti() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = $("confetti");
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const colors = ["#2a78d6", "#eb6834", "#22b35e", "#ffc93c", "#e87ba4", "#6250d6"];
    const parts = Array.from({ length: 160 }, () => ({
      x: Math.random() * innerWidth,
      y: -20 - Math.random() * innerHeight * 0.5,
      w: 6 + Math.random() * 6, h: 10 + Math.random() * 8,
      vy: 2 + Math.random() * 3, vx: -1.5 + Math.random() * 3,
      rot: Math.random() * Math.PI, vr: -0.2 + Math.random() * 0.4,
      c: colors[Math.floor(Math.random() * colors.length)],
    }));
    const start = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (t - start < 3500) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, innerWidth, innerHeight);
    })(start);
  }

  // ---------- statistik ----------
  async function openStats() {
    show("screen-stats");
    try {
      const res = await fetch("/api/stats");
      statsData = await res.json();
    } catch (err) {
      statsData = { sessions: [], answers: [] };
    }
    renderStats();
  }

  function niceTimeScale(maxSec) {
    const steps = [15, 30, 60, 120, 300, 600, 1200];
    const step = steps.find((s) => Math.ceil(maxSec / s) <= 5) || 1800;
    return { yMax: Math.max(step, Math.ceil(maxSec / step) * step), yStep: step };
  }

  function tile(label, value, note, noteClass) {
    return `<div class="tile"><div class="tile-label">${label}</div><div class="tile-value">${value}</div>` +
      (note ? `<div class="tile-note ${noteClass || ""}">${note}</div>` : "") + `</div>`;
  }

  function renderStats() {
    if (!statsData) return;
    const all = statsData.sessions || [];
    $("stats-empty").hidden = all.length > 0;
    $("stats-body").hidden = all.length === 0;
    if (!all.length) return;

    const sessions = statsRange === "all" ? all : all.slice(-parseInt(statsRange, 10));
    const shownIds = new Set(sessions.map((s) => s.session_id));

    // nøgletal
    const days = new Set(all.map((s) => s.dato)).size;
    const last = all[all.length - 1];
    const best = Math.max(...all.map((s) => s.total_rigtige));
    const fastest = all.reduce((a, b) => (b.total_sekunder < a.total_sekunder ? b : a));
    const avg = (arr) => arr.reduce((t, s) => t + s.total_rigtige, 0) / arr.length;
    const recent = all.slice(-5);
    const before = all.slice(-10, -5);
    let trendNote = "", trendClass = "";
    if (before.length) {
      const diff = avg(recent) - avg(before);
      trendNote = diff >= 0.05 ? `↑ ${fmtNum(diff)} fra de 5 før` : diff <= -0.05 ? `↓ ${fmtNum(-diff)} fra de 5 før` : "Samme niveau som de 5 før";
      trendClass = diff >= 0.05 ? "trend-up" : diff <= -0.05 ? "trend-down" : "";
    }
    $("tiles").innerHTML =
      tile("Runder spillet", all.length, `på ${days} ${days === 1 ? "dag" : "dage"}`) +
      tile("Seneste runde", `${last.total_rigtige} / ${last.total_antal}`, `${longDate(last.dato)} · ${fmtTime(last.total_sekunder)}`) +
      tile("Gennemsnit, seneste 5", `${fmtNum(avg(recent))} / 20`, trendNote, trendClass) +
      tile("Bedste resultat", `${best} / 20`, `Hurtigste runde: ${fmtTime(fastest.total_sekunder)}`);

    // diagrammer
    const labels = sessions.map((s) => shortDate(s.dato));
    const titles = sessions.map((s) => `${longDate(s.dato)} kl. ${(s.klokkeslaet || "").slice(0, 5)}`);

    Charts.render($("chart-correct"), {
      type: "line", labels, titles, yMax: 10, yStep: 2,
      ariaLabel: "Linjediagram over rigtige plus- og minussvar pr. runde",
      series: [
        { name: "Plus", color: COLORS.plus, values: sessions.map((s) => s.plus_rigtige) },
        { name: "Minus", color: COLORS.minus, values: sessions.map((s) => s.minus_rigtige) },
      ],
      yFormat: (v, tip) => (tip ? `${v} / 10` : String(v)),
    });

    Charts.render($("chart-total"), {
      type: "bar", labels, titles, yMax: 20, yStep: 5,
      ariaLabel: "Søjlediagram over rigtige svar i alt pr. runde",
      series: [{ name: "Rigtige i alt", color: "#22b35e", values: sessions.map((s) => s.total_rigtige) }],
      yFormat: (v, tip) => (tip ? `${v} / 20` : String(v)),
      extraRows: (i) => [{ name: "Træfsikkerhed", value: `${Math.round((sessions[i].total_rigtige / sessions[i].total_antal) * 100)} %` }],
    });

    const maxSection = Math.max(...sessions.map((s) => Math.max(s.plus_sekunder || 0, s.minus_sekunder || 0)), 1);
    Charts.render($("chart-time"), {
      type: "line", labels, titles, ...niceTimeScale(maxSection),
      ariaLabel: "Linjediagram over tid brugt på plus og minus pr. runde",
      series: [
        { name: "Plus", color: COLORS.plus, values: sessions.map((s) => s.plus_sekunder) },
        { name: "Minus", color: COLORS.minus, values: sessions.map((s) => s.minus_sekunder) },
      ],
      yFormat: (v) => fmtTime(v),
    });

    const maxTotal = Math.max(...sessions.map((s) => s.total_sekunder || 0), 1);
    Charts.render($("chart-total-time"), {
      type: "bar", labels, titles, ...niceTimeScale(maxTotal),
      ariaLabel: "Søjlediagram over samlet tid pr. runde",
      series: [{ name: "Samlet tid", color: "#6250d6", values: sessions.map((s) => s.total_sekunder) }],
      yFormat: (v) => fmtTime(v),
      extraRows: (i) => [{ name: "Pr. opgave", value: `${fmtNum(sessions[i].total_sekunder / sessions[i].total_antal)} sek.` }],
    });

    // svære opgaver (inden for de viste runder)
    const byQ = {};
    (statsData.answers || []).forEach((a) => {
      if (!shownIds.has(a.session_id)) return;
      const k = a.opgave;
      byQ[k] = byQ[k] || { opgave: k, svar: a.korrekt_svar, tries: 0, wrong: 0 };
      byQ[k].tries++;
      if (!a.rigtig) byQ[k].wrong++;
    });
    const hard = Object.values(byQ)
      .filter((q) => q.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || b.wrong / b.tries - a.wrong / a.tries)
      .slice(0, 8);
    $("hard-list").innerHTML = hard.length
      ? hard.map((q) =>
          `<li><span class="hard-q">${q.opgave.replace("-", "−")} = ${q.svar}</span>` +
          `<span class="hard-meta">forkert ${q.wrong} af ${q.tries} ${q.tries === 1 ? "gang" : "gange"}</span></li>`
        ).join("")
      : `<li class="empty-note">Ingen fejl i de viste runder 🎉</li>`;

    // tabel (nyeste først)
    $("session-table").querySelector("tbody").innerHTML = sessions.slice().reverse().map((s) => `
      <tr>
        <td title="kl. ${(s.klokkeslaet || "").slice(0, 5)}">${longDate(s.dato)}</td>
        <td class="num">${s.plus_rigtige}/${s.plus_antal}</td><td class="num">${fmtTime(s.plus_sekunder)}</td>
        <td class="num">${s.minus_rigtige}/${s.minus_antal}</td><td class="num">${fmtTime(s.minus_sekunder)}</td>
        <td class="num"><b>${s.total_rigtige}/${s.total_antal}</b></td><td class="num">${fmtTime(s.total_sekunder)}</td>
      </tr>`).join("");
  }

  // ---------- hændelser ----------
  $("btn-start").addEventListener("click", startGame);
  $("btn-again").addEventListener("click", startGame);
  $("btn-ready").addEventListener("click", beginSection);
  $("btn-quit").addEventListener("click", quitGame);
  $("btn-stats-from-start").addEventListener("click", openStats);
  $("btn-stats-from-end").addEventListener("click", openStats);
  $("btn-home").addEventListener("click", () => { show("screen-start"); $("btn-start").focus(); });
  $("answer-form").addEventListener("submit", submitAnswer);
  $("answer").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); });

  // Enter på introskærmen starter sektionen (med en lille pause, så Enter fra sidste svar ikke springer den over)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.repeat) return;
    if ($("screen-intro").classList.contains("active")) {
      e.preventDefault();
      if (performance.now() - introShownAt > 700) beginSection();
    }
  });
  // klik et vilkårligt sted på opgaveskærmen holder fokus i svarfeltet
  $("screen-question").addEventListener("click", (e) => {
    if (e.target.id !== "btn-quit") $("answer").focus();
  });

  document.querySelectorAll(".seg-btn").forEach((b) =>
    b.addEventListener("click", () => {
      statsRange = b.dataset.range;
      document.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      renderStats();
    })
  );

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if ($("screen-stats").classList.contains("active")) renderStats();
    }, 150);
  });

  $("btn-start").focus();
})();
