/* Isbjørnen – hop fra isflage til isflage med det rigtige svar. Spillogik, lyd og statistik. */
(function () {
  "use strict";

  const QUESTIONS_PER_SECTION = 10;
  const SECTIONS = [
    {
      key: "plus", name: "Plus", symbol: "+", icon: "+", title: "Plus-opgaver",
      text: "Læg tallene sammen, og hop hen på isflagen med det rigtige svar.",
    },
    {
      key: "minus", name: "Minus", symbol: "−", icon: "−", title: "Minus-opgaver",
      text: "Træk det sidste tal fra det første, og hop hen på isflagen med det rigtige svar.",
    },
  ];
  const TOTAL_QUESTIONS = QUESTIONS_PER_SECTION * SECTIONS.length;
  const COLORS = { plus: "#2a78d6", minus: "#eb6834", splash: "#2a8fd0", tips: "#e0a800" };
  const PRAISE = ["Super! 🎉", "Flot hop! ⭐", "Godt regnet! 💪", "Sejt! 🙌", "Rigtigt! ✅", "Yes! 🌟", "Isbjørne-sejt! 🐻‍❄️"];
  const MONTHS = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];

  // Placeringer i procent af havet (x = vandret, y = lodret)
  const HOME = { x: 14, y: 52 };
  const OPT_X = 50;
  const OPT_Y = [22, 52, 82];
  const GOAL = { x: 86, y: 52 };
  const OFF_LEFT = -14;
  const OFF_RIGHT = 114;

  const $ = (id) => document.getElementById(id);
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? Math.min(ms, 60) : ms));

  let state = null;
  let statsData = null;
  let statsRange = "30";
  let introShownAt = 0;

  // ---------- lyd (Web Audio, ingen lydfiler) ----------
  const Sound = (function () {
    let ctx = null;
    let on = true;
    try { on = localStorage.getItem("isbjorn-lyd") !== "fra"; } catch (e) { /* ingen lagring */ }

    function audio() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    }
    function tone(freq, at, dur, opts) {
      if (!on) return;
      const c = audio();
      if (!c) return;
      const o = Object.assign({ type: "sine", gain: 0.15 }, opts);
      const t0 = c.currentTime + at;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = o.type;
      osc.frequency.setValueAtTime(freq, t0);
      if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(o.gain, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
    function noise(at, dur, gain) {
      if (!on) return;
      const c = audio();
      if (!c) return;
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1200;
      const g = c.createGain();
      g.gain.value = gain;
      src.connect(filter).connect(g).connect(c.destination);
      src.start(c.currentTime + at);
    }
    return {
      select() { tone(880, 0, 0.08, { type: "triangle", gain: 0.07 }); },
      jump() { tone(330, 0, 0.25, { type: "triangle", gain: 0.1, slideTo: 880 }); },
      land() {
        [784, 988, 1318.5].forEach((f, i) => tone(f, i * 0.08, 0.4, { type: "triangle", gain: 0.14 }));
      },
      splash() {
        noise(0, 0.45, 0.35);
        tone(392, 0.05, 0.18, { gain: 0.08 });
        tone(294, 0.2, 0.3, { gain: 0.08 });
      },
      slide() { tone(500, 0, 0.3, { gain: 0.03, slideTo: 380 }); },
      home() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, 0.35, { type: "triangle", gain: 0.14 }));
      },
      win() {
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
          .forEach((f, i) => tone(f, i * 0.13, i === 5 ? 0.9 : 0.22, { type: "triangle", gain: 0.15 }));
      },
      unlock() { if (on) audio(); },
      isOn() { return on; },
      toggle() {
        on = !on;
        try { localStorage.setItem("isbjorn-lyd", on ? "til" : "fra"); } catch (e) { /* ingen lagring */ }
        return on;
      },
    };
  })();

  function updateSoundButton() {
    const b = $("btn-sound");
    b.textContent = Sound.isOn() ? "🔊 Lyd til" : "🔇 Lyd fra";
    b.setAttribute("aria-pressed", String(Sound.isOn()));
  }

  // ---------- hjælpere ----------
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Samme opgaver som Regnemester: tal fra 1 til 10, aldrig negative svar.
  function makeQuestions(key) {
    const all = [];
    for (let a = 1; a <= 10; a++) {
      for (let b = 1; b <= 10; b++) {
        if (key === "plus") all.push({ a, b, answer: a + b });
        else if (a >= b) all.push({ a, b, answer: a - b });
      }
    }
    return shuffle(all).slice(0, QUESTIONS_PER_SECTION);
  }

  // Tre isflager: det rigtige svar og to forkerte, der ligger tæt på (aldrig under 0).
  function makeOptions(answer) {
    const near = shuffle([-2, -1, 1, 2].map((d) => answer + d).filter((v) => v >= 0));
    const picks = near.slice(0, 2);
    for (let d = 3; picks.length < 2; d++) picks.push(answer + d);
    return shuffle([answer, ...picks]);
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
  const times = (n) => (n === 1 ? "gang" : "gange");

  function show(screenId) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));
    $("tooltip").hidden = true;
  }

  // ---------- scenen ----------
  function place(el, p) {
    el.style.left = `${p.x}%`;
    el.style.top = `${p.y}%`;
  }
  function posOf(el) {
    return { x: parseFloat(el.style.left), y: parseFloat(el.style.top) };
  }

  // Flyt et element til et nyt punkt – i en bue, hvis arc > 0 (højde i procent af havet).
  function move(el, to, ms, arc) {
    const from = posOf(el);
    place(el, to);
    if (reducedMotion() || !el.animate) return Promise.resolve();
    const steps = arc ? 10 : 1;
    const frames = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      frames.push({
        left: `${from.x + (to.x - from.x) * t}%`,
        top: `${from.y + (to.y - from.y) * t - (arc || 0) * 4 * t * (1 - t)}%`,
      });
    }
    const anim = el.animate(frames, { duration: ms, easing: arc ? "ease-in-out" : "cubic-bezier(.5,0,.3,1)" });
    return anim.finished.catch(() => {});
  }

  function fadeOut(el, ms) {
    if (reducedMotion() || !el.animate) { el.remove(); return Promise.resolve(); }
    const anim = el.animate(
      [{ opacity: el.classList.contains("wrong") ? 0.35 : 1 }, { opacity: 0, transform: "translate(-50%, -20%) scale(.7)" }],
      { duration: ms, easing: "ease-in", fill: "forwards" }
    );
    return anim.finished.then(() => el.remove(), () => el.remove());
  }

  function makeFloe(kind, value) {
    const el = document.createElement(kind === "opt" ? "button" : "div");
    el.className = `floe ${kind}`;
    if (kind === "opt") {
      el.type = "button";
      el.setAttribute("aria-label", `Isflage med ${value}`);
    }
    el.innerHTML = value == null ? "" : `<b>${value}</b>`;
    $("sea").insertBefore(el, $("bear"));
    return el;
  }

  function setGoalScale(done) {
    $("goal").style.setProperty("--s", String(0.6 + 0.4 * (done / QUESTIONS_PER_SECTION)));
  }

  function splashAt(p) {
    const s = document.createElement("div");
    s.className = "splash";
    s.innerHTML = "<span>💦</span>";
    place(s, { x: p.x, y: p.y + 2 });
    $("sea").appendChild(s);
    setTimeout(() => s.remove(), 900);
  }

  function setBubble(html, mood) {
    const b = $("bubble");
    b.className = "bubble";
    void b.offsetWidth; // genstart animationen
    if (mood) b.classList.add(mood);
    b.innerHTML = html;
  }

  function bearClass(name) {
    const bear = $("bear");
    bear.classList.remove("shake", "happy");
    void bear.offsetWidth;
    bear.classList.add(name);
  }

  // ---------- spillet ----------
  const curSection = () => state.sections[state.sectionIdx];
  const curQuestion = () => curSection().questions[state.qIdx];
  function eqHtml(q, sec, answerHtml) {
    return `${q.a} <span class="op-${sec.key}">${sec.symbol}</span> ${q.b} = ${answerHtml}`;
  }

  function startGame() {
    Sound.unlock();
    state = {
      sections: SECTIONS.map((s) => ({ ...s, questions: makeQuestions(s.key), correct: 0, seconds: 0 })),
      sectionIdx: 0,
      qIdx: 0,
      answers: [],
      splashes: 0,
      tips: 0,
      fish: 0,
      sectionStart: 0,
      qStart: 0,
      lastCorrectAt: 0,
      busy: true,
      options: [],
      optEls: [],
      homeEl: null,
      attempts: 0,
      usedTip: false,
      tipTimer: null,
    };
    $("fish-count").textContent = "0";
    showIntro();
  }

  function showIntro() {
    const sec = curSection();
    const icon = $("intro-icon");
    icon.textContent = sec.icon;
    icon.classList.toggle("minus", sec.key === "minus");
    icon.style.animation = "none"; void icon.offsetWidth; icon.style.animation = "";
    $("intro-kicker").textContent = `Del ${state.sectionIdx + 1} af ${state.sections.length}`;
    $("intro-title").textContent = sec.title;
    $("intro-text").textContent = sec.text;
    introShownAt = performance.now();
    show("screen-intro");
    $("btn-ready").focus();
  }

  function buildScene() {
    const sea = $("sea");
    sea.querySelectorAll(".floe, .splash").forEach((el) => el.remove());
    const bear = $("bear");
    if (bear.getAnimations) bear.getAnimations().forEach((a) => a.cancel()); // fx fra en stoppet runde
    bear.className = "bear";
    state.homeEl = makeFloe("home", null);
    place(state.homeEl, HOME);
    place(bear, HOME);
    state.optEls = [];
    setGoalScale(0);
  }

  function beginSection() {
    if (!state || !$("screen-intro").classList.contains("active")) return;
    Sound.unlock();
    state.qIdx = 0;
    state.busy = true;
    $("screen-game").classList.toggle("minus-mode", curSection().key === "minus");
    show("screen-game");
    buildScene();
    nextQuestion();
  }

  function updateProgress(done) {
    const pct = (done / TOTAL_QUESTIONS) * 100;
    $("progress-fill").style.clipPath = `inset(0 ${100 - pct}% 0 0 round 999px)`;
    $("progress-rocket").style.left = `${pct}%`;
    document.querySelector(".progress").setAttribute("aria-valuenow", done);
  }

  function updateHud() {
    const sec = curSection();
    const done = state.sectionIdx * QUESTIONS_PER_SECTION + state.qIdx;
    $("progress-text").textContent = `Opgave ${Math.min(done + 1, TOTAL_QUESTIONS)} af ${TOTAL_QUESTIONS}`;
    const pill = $("progress-section");
    pill.textContent = sec.name;
    pill.className = `pill pill-${sec.key}`;
    updateProgress(done);
  }

  async function nextQuestion() {
    const game = state;
    const sec = curSection();
    const q = curQuestion();
    game.options = makeOptions(q.answer);
    game.attempts = 0;
    game.usedTip = false;
    updateHud();
    setBubble(`<span class="eq">${eqHtml(q, sec, `<span class="q">?</span>`)}</span>`);

    // tre nye isflager glider ind fra højre
    game.optEls = game.options.map((v, i) => {
      const el = makeFloe("opt", v);
      el.insertAdjacentHTML("afterbegin", `<span class="key" aria-hidden="true">${i + 1}</span>`);
      el.dataset.idx = i;
      el.disabled = true;
      place(el, { x: OFF_RIGHT, y: OPT_Y[i] });
      return el;
    });
    await Promise.all(game.optEls.map((el, i) => wait(i * 90).then(() => move(el, { x: OPT_X, y: OPT_Y[i] }, 520))));
    if (state !== game) return;
    game.optEls.forEach((el) => { el.disabled = false; });
    game.qStart = performance.now();
    if (game.qIdx === 0) game.sectionStart = game.qStart; // tiden tæller fra første opgave i delen
    game.busy = false;
    updateTools();
  }

  function onPick(i) {
    const g = state;
    if (!g || g.busy) return;
    const el = g.optEls[i];
    if (!el || el.disabled) return;
    Sound.unlock();
    clearTip();

    const sec = curSection();
    const q = curQuestion();
    const value = g.options[i];
    const ok = value === q.answer;
    const now = performance.now();
    g.attempts++;

    if (g.attempts === 1) {
      // første hop afgør, om opgaven tæller som rigtig (et tip før hoppet gør den ikke rigtig)
      const right = ok && !g.usedTip;
      if (right) sec.correct++;
      g.answers.push({
        sektion: sec.key,
        nr: g.qIdx + 1,
        opgave: `${q.a} ${sec.key === "plus" ? "+" : "-"} ${q.b}`,
        korrekt_svar: q.answer,
        svar: value,
        rigtig: right,
        sekunder: (now - g.qStart) / 1000,
        forsoeg: 1,
        tip: g.usedTip,
      });
    }
    const rec = g.answers[g.answers.length - 1];
    rec.forsoeg = g.attempts;
    rec.tip = rec.tip || g.usedTip;
    if (ok) g.lastCorrectAt = now;

    g.busy = true;
    updateTools();
    g.optEls.forEach((o) => { o.disabled = true; });
    if (ok) jumpRight(i, rec.rigtig);
    else jumpWrong(i, value);
  }

  async function jumpRight(i, firstTry) {
    const game = state;
    const sec = curSection();
    const q = curQuestion();
    const el = game.optEls[i];
    el.classList.add("landed");
    Sound.jump();
    await move($("bear"), { x: OPT_X, y: OPT_Y[i] }, 520, 16);
    if (state !== game) return;

    el.classList.add("good");
    bearClass("happy");
    Sound.land();
    if (firstTry) {
      game.fish++;
      $("fish-count").textContent = game.fish;
      const fish = $("fish");
      fish.classList.remove("pop"); void fish.offsetWidth; fish.classList.add("pop");
    }
    setBubble(
      `<div><span class="eq">${eqHtml(q, sec, q.answer)}</span><br>` +
      `<span class="msg">${PRAISE[Math.floor(Math.random() * PRAISE.length)]}</span></div>`,
      "good"
    );
    game.optEls.forEach((o, k) => { if (k !== i) fadeOut(o, 450); });
    await wait(700);
    if (state !== game) return;

    game.qIdx++;
    updateProgress(game.sectionIdx * QUESTIONS_PER_SECTION + game.qIdx);

    if (game.qIdx === QUESTIONS_PER_SECTION) {
      goHome();
      return;
    }

    // isflagen med isbjørnen glider hen til venstre, den gamle forsvinder ud af billedet
    Sound.slide();
    setGoalScale(game.qIdx);
    const oldHome = game.homeEl;
    el.classList.remove("good");
    await Promise.all([
      move(oldHome, { x: OFF_LEFT, y: HOME.y }, 650),
      move(el, HOME, 650),
      move($("bear"), HOME, 650),
    ]);
    if (state !== game) return;
    oldHome.remove();
    const home = makeFloe("home", null);
    place(home, HOME);
    el.remove();
    game.homeEl = home;
    game.optEls = [];
    nextQuestion();
  }

  async function jumpWrong(i, value) {
    const game = state;
    const sec = curSection();
    const q = curQuestion();
    const el = game.optEls[i];
    const bear = $("bear");
    game.splashes++;
    Sound.jump();
    await move(bear, { x: OPT_X, y: OPT_Y[i] }, 520, 16);
    if (state !== game) return;

    // isflagen vipper, og isbjørnen plasker i vandet
    el.classList.add("bad");
    Sound.splash();
    setBubble(
      `<div><span class="eq">${eqHtml(q, sec, q.answer)} <span class="not">– ikke ${value}</span></span><br>` +
      `<span class="msg">Plask! Prøv igen 💦</span></div>`,
      "bad"
    );
    bear.classList.add("wet");
    splashAt({ x: OPT_X, y: OPT_Y[i] });
    await wait(900);
    if (state !== game) return;

    el.classList.remove("bad");
    el.classList.add("wrong");
    // isbjørnen kravler op på sin egen isflage igen og ryster vandet af sig
    place(bear, HOME);
    bear.classList.remove("wet");
    bearClass("shake");
    await wait(450);
    if (state !== game) return;
    game.optEls.forEach((o) => { if (!o.classList.contains("wrong")) o.disabled = false; });
    game.busy = false;
    updateTools();
  }

  async function goHome() {
    const game = state;
    const sec = curSection();
    const bear = $("bear");
    sec.seconds = (game.lastCorrectAt - game.sectionStart) / 1000;
    setGoalScale(QUESTIONS_PER_SECTION);
    await wait(350);
    if (state !== game) return;
    Sound.jump();
    await move(bear, GOAL, 700, 18);
    if (state !== game) return;
    Sound.home();
    bear.classList.add("inside");
    setBubble(`<span class="eq">Hjemme i igloen! 🏠</span>`, "good");
    await wait(1300);
    if (state !== game) return;

    game.sectionIdx++;
    if (game.sectionIdx < game.sections.length) showIntro();
    else finishGame();
  }

  function clearTip() {
    if (!state) return;
    clearTimeout(state.tipTimer);
    document.querySelectorAll(".floe.tip").forEach((f) => f.classList.remove("tip"));
  }

  function giveTip() {
    const g = state;
    if (!g || g.busy) return;
    const i = g.options.indexOf(curQuestion().answer);
    const el = g.optEls[i];
    if (!el) return;
    Sound.unlock();
    clearTip();
    if (!g.usedTip) g.tips++;
    g.usedTip = true;
    el.classList.add("tip");
    g.tipTimer = setTimeout(clearTip, 3100);
    Sound.select();
    setBubble(
      `<div><span class="eq">${eqHtml(curQuestion(), curSection(), `<span class="q">?</span>`)}</span><br>` +
      `<span class="msg">💡 Prøv den isflage, der blinker.</span></div>`,
      "tip"
    );
  }

  function updateTools() {
    $("btn-tip").disabled = !state || state.busy;
  }

  function finishGame() {
    const g = state;
    const [plus, minus] = g.sections;
    const total = plus.correct + minus.correct;

    Sound.win();
    const starCount = total >= 18 ? 3 : total >= 13 ? 2 : 1;
    $("end-stars").innerHTML = [0, 1, 2]
      .map((i) => `<span class="${i < starCount ? "" : "off"}" style="animation-delay:${i * 0.15}s">⭐</span>`)
      .join("");
    $("end-title").textContent =
      total === TOTAL_QUESTIONS ? "Perfekt! Isbjørnen er hjemme – helt tør! 🏆"
        : total >= 16 ? "Flot klaret! Isbjørnen er hjemme! 🎉"
        : total >= 10 ? "Godt gået! Isbjørnen er hjemme! 💪"
        : "Godt kæmpet! Isbjørnen kom hjem 🌱";
    $("end-score").textContent = total;
    $("end-total").textContent = TOTAL_QUESTIONS;
    $("end-plus").textContent = `${plus.correct} / ${QUESTIONS_PER_SECTION}`;
    $("end-minus").textContent = `${minus.correct} / ${QUESTIONS_PER_SECTION}`;
    $("end-extras").innerHTML =
      `🐟 <b>${g.fish}</b> fisk &nbsp;·&nbsp; 💦 <b>${g.splashes}</b> plask &nbsp;·&nbsp; 💡 <b>${g.tips}</b> ${g.tips === 1 ? "tip" : "tips"}`;

    const missed = g.answers.filter((a) => !a.rigtig);
    $("end-mistakes").innerHTML = missed.length
      ? "Dem øver vi lidt mere på:<br>" +
        missed.slice(0, 8).map((a) => `<b>${a.opgave.replace("-", "−")} = ${a.korrekt_svar}</b>`).join(" &nbsp;·&nbsp; ") +
        (missed.length > 8 ? ` &nbsp;·&nbsp; og ${missed.length - 8} mere` : "")
      : "Ingen plask – wow! 🤩";

    show("screen-end");
    $("btn-again").focus();
    if (total >= 16) confetti();

    const payload = {
      sektioner: g.sections.map((s) => ({
        sektion: s.key, rigtige: s.correct, antal: QUESTIONS_PER_SECTION, sekunder: s.seconds,
      })),
      svar: g.answers,
      plask: g.splashes,
      tips: g.tips,
    };
    state = null;
    saveSession(payload);
  }

  async function saveSession(payload) {
    const status = $("save-status");
    status.className = "save-status";
    status.textContent = "Gemmer…";
    try {
      const res = await fetch("/api/isbjorn/session", {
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
    if (!state) return;
    if (confirm("Vil du stoppe runden? Den bliver ikke gemt.")) {
      clearTip();
      state = null;
      show("screen-start");
      $("btn-start").focus();
    }
  }

  // ---------- konfetti ----------
  function confetti() {
    if (reducedMotion()) return;
    const canvas = $("confetti");
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ["#2a8fd0", "#eb6834", "#22b35e", "#ffc93c", "#ffffff", "#6250d6"];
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
      const res = await fetch("/api/isbjorn/stats");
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
  function niceCountScale(max) {
    max = Math.max(max, 5);
    const steps = [1, 2, 5, 10, 20, 50, 100];
    const step = steps.find((s) => Math.ceil(max / s) <= 5) || 200;
    return { yMax: Math.ceil(max / step) * step, yStep: step };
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
      tile("Seneste runde", `${last.total_rigtige} / ${last.total_antal}`,
        `${longDate(last.dato)} · ${last.plask ?? 0} plask`) +
      tile("Gennemsnit, seneste 5", `${fmtNum(avg(recent))} / 20`, trendNote, trendClass) +
      tile("Bedste resultat", `${best} / 20`, `Hurtigste runde: ${fmtTime(fastest.total_sekunder)}`);

    // diagrammer
    const labels = sessions.map((s) => shortDate(s.dato));
    const titles = sessions.map((s) => `${longDate(s.dato)} kl. ${(s.klokkeslaet || "").slice(0, 5)}`);

    Charts.render($("chart-correct"), {
      type: "line", labels, titles, yMax: 10, yStep: 2,
      ariaLabel: "Linjediagram over rigtige plus- og minussvar i første hop pr. runde",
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
      extraRows: (i) => [
        { name: "Træfsikkerhed", value: `${Math.round((sessions[i].total_rigtige / sessions[i].total_antal) * 100)} %` },
        { name: "Samlet tid", value: fmtTime(sessions[i].total_sekunder) },
      ],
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

    Charts.render($("chart-help"), {
      type: "line", labels, titles,
      ...niceCountScale(Math.max(...sessions.map((s) => Math.max(s.plask || 0, s.tips || 0)))),
      ariaLabel: "Linjediagram over plask og tips pr. runde",
      series: [
        { name: "Plask", color: COLORS.splash, values: sessions.map((s) => s.plask || 0) },
        { name: "Tips", color: COLORS.tips, values: sessions.map((s) => s.tips || 0) },
      ],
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
          `<span class="hard-meta">ikke i første hop ${q.wrong} af ${q.tries} ${times(q.tries)}</span></li>`
        ).join("")
      : `<li class="empty-note">Ingen plask i de viste runder 🎉</li>`;

    // tabel (nyeste først)
    $("session-table").querySelector("tbody").innerHTML = sessions.slice().reverse().map((s) => `
      <tr>
        <td title="kl. ${(s.klokkeslaet || "").slice(0, 5)}">${longDate(s.dato)}</td>
        <td class="num">${s.plus_rigtige}/${s.plus_antal}</td><td class="num">${fmtTime(s.plus_sekunder)}</td>
        <td class="num">${s.minus_rigtige}/${s.minus_antal}</td><td class="num">${fmtTime(s.minus_sekunder)}</td>
        <td class="num"><b>${s.total_rigtige}/${s.total_antal}</b></td><td class="num">${fmtTime(s.total_sekunder)}</td>
        <td class="num">${s.plask ?? "–"}</td><td class="num">${s.tips ?? "–"}</td>
      </tr>`).join("");
  }

  // ---------- hændelser ----------
  $("btn-start").addEventListener("click", startGame);
  $("btn-again").addEventListener("click", startGame);
  $("btn-ready").addEventListener("click", beginSection);
  $("btn-tip").addEventListener("click", giveTip);
  $("btn-quit").addEventListener("click", quitGame);
  $("btn-sound").addEventListener("click", () => { Sound.toggle(); updateSoundButton(); Sound.select(); });
  $("btn-stats-from-start").addEventListener("click", openStats);
  $("btn-stats-from-end").addEventListener("click", openStats);
  $("btn-home").addEventListener("click", () => { show("screen-start"); $("btn-start").focus(); });
  $("sea").addEventListener("click", (e) => {
    const floe = e.target.closest(".floe.opt");
    if (floe) onPick(parseInt(floe.dataset.idx, 10));
  });

  document.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    // Enter på introskærmen starter delen (med en lille pause, så et tidligere tryk ikke springer den over)
    if (e.key === "Enter" && $("screen-intro").classList.contains("active")) {
      e.preventDefault();
      if (performance.now() - introShownAt > 700) beginSection();
      return;
    }
    // 1, 2, 3 vælger isflagen oppefra og ned
    if ($("screen-game").classList.contains("active") && ["1", "2", "3"].includes(e.key)) {
      e.preventDefault();
      onPick(parseInt(e.key, 10) - 1);
    }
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

  updateSoundButton();
  $("btn-start").focus();
})();
