/* Tierkabale – find to kort, der giver 10 tilsammen. Spillogik, lyd og statistik. */
(function () {
  "use strict";

  const TOTAL_CARDS = 36;
  const GRID_SIZE = 9;
  const SUITS = ["♥", "♦", "♠", "♣"];
  const SUIT_NAMES = { "♥": "hjerter", "♦": "ruder", "♠": "spar", "♣": "klør" };
  const RED = new Set(["♥", "♦"]);
  // prikkernes placering i et 3×3-gitter (0–8), som på en terning
  const PIPS = {
    1: [4], 2: [1, 7], 3: [1, 4, 7], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8], 7: [0, 2, 3, 4, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8], 9: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  };
  const PRAISE = ["Super! 🎉", "Flot! ⭐", "Tier-mester! 🦉", "Sejt! 🙌", "Yes! 🌟", "Godt fundet! 💪", "Du er skarp! ✨"];
  const MONTHS = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];
  const COLORS = { errors: "#eb6834", time: "#6250d6", tips: "#2a78d6", shuffles: "#22b35e", numbers: "#d6559a" };

  const $ = (id) => document.getElementById(id);
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? Math.min(ms, 60) : ms));

  let state = null;
  let slotEls = [];
  let statsData = null;
  let statsRange = "30";

  // ---------- lyd (Web Audio, ingen lydfiler) ----------
  const Sound = (function () {
    let ctx = null;
    let on = true;
    try { on = localStorage.getItem("tierkabale-lyd") !== "fra"; } catch (e) { /* ingen lagring */ }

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
    return {
      select() { tone(880, 0, 0.08, { type: "triangle", gain: 0.07 }); },
      match() {
        [1046.5, 1318.5, 1568].forEach((f, i) => tone(f, i * 0.09, 0.5, { type: "triangle", gain: 0.15 }));
        tone(2093, 0.27, 0.7, { gain: 0.05 });
      },
      miss() {
        tone(392, 0, 0.18, { gain: 0.09 });
        tone(330, 0.15, 0.3, { gain: 0.09 });
      },
      deal() { tone(1500, 0, 0.035, { type: "square", gain: 0.02 }); },
      shuffle() {
        for (let i = 0; i < 9; i++) tone(500 + Math.random() * 900, i * 0.045, 0.04, { type: "square", gain: 0.02 });
      },
      win() {
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
          .forEach((f, i) => tone(f, i * 0.13, i === 5 ? 0.9 : 0.22, { type: "triangle", gain: 0.15 }));
      },
      unlock() { if (on) audio(); },
      isOn() { return on; },
      toggle() {
        on = !on;
        try { localStorage.setItem("tierkabale-lyd", on ? "til" : "fra"); } catch (e) { /* ingen lagring */ }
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

  function makeDeck() {
    const deck = [];
    let id = 0;
    for (let v = 1; v <= 9; v++) SUITS.forEach((s) => deck.push({ id: id++, value: v, suit: s }));
    return shuffle(deck);
  }

  function findPair(cards) {
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        if (cards[i] && cards[j] && cards[i].value + cards[j].value === 10) return [i, j];
      }
    }
    return null;
  }

  function allPairs(cards) {
    const pairs = [];
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        if (cards[i] && cards[j] && cards[i].value + cards[j].value === 10) pairs.push([i, j]);
      }
    }
    return pairs;
  }

  // Sørg for, at de øverste n kort i bunken indeholder mindst ét par (så barnet aldrig sidder fast efter en blanding).
  function ensurePairOnTop(deck, n) {
    if (findPair(deck.slice(0, n))) return;
    for (let i = 0; i < n; i++) {
      const want = 10 - deck[i].value;
      const j = deck.findIndex((c, k) => k >= n && c.value === want);
      if (j >= 0) {
        const swapWith = i === 0 ? 1 : 0;
        [deck[swapWith], deck[j]] = [deck[j], deck[swapWith]];
        return;
      }
    }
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

  // ---------- tegning af kort og bunker ----------
  function cardEl(card) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pcard" + (RED.has(card.suit) ? " red" : "");
    btn.setAttribute("aria-label", `${card.value} ${SUIT_NAMES[card.suit]}`);
    const pips = Array.from({ length: 9 }, (_, k) => `<span>${PIPS[card.value].includes(k) ? card.suit : ""}</span>`).join("");
    btn.innerHTML =
      `<span class="corner" aria-hidden="true">${card.value}<small>${card.suit}</small></span>` +
      `<span class="big" aria-hidden="true">${card.value}</span>` +
      `<span class="pips" aria-hidden="true">${pips}</span>` +
      `<span class="corner br" aria-hidden="true">${card.value}<small>${card.suit}</small></span>`;
    return btn;
  }

  function buildGrid() {
    const grid = $("grid");
    grid.innerHTML = "";
    slotEls = [];
    for (let i = 0; i < GRID_SIZE; i++) {
      const slot = document.createElement("div");
      slot.className = "slot";
      grid.appendChild(slot);
      slotEls.push(slot);
      renderSlot(i);
    }
  }

  function renderSlot(i, flip) {
    const slot = slotEls[i];
    slot.innerHTML = "";
    const card = state && state.slots[i];
    if (!card) {
      const empty = document.createElement("div");
      empty.className = "slot-empty";
      slot.appendChild(empty);
      return;
    }
    const btn = cardEl(card);
    btn.dataset.slot = i;
    slot.appendChild(btn);
    if (flip && !reducedMotion()) {
      btn.animate(
        [{ transform: "perspective(700px) rotateY(90deg)" }, { transform: "perspective(700px) rotateY(0)" }],
        { duration: 220, easing: "ease-out" }
      );
    }
  }

  function cardInSlot(i) {
    return slotEls[i] && slotEls[i].querySelector(".pcard");
  }

  function renderPiles() {
    const draw = $("draw-stack");
    const n = state.deck.length;
    const layers = n === 0 ? 0 : Math.min(3, Math.ceil(n / 9));
    draw.innerHTML = layers === 0
      ? `<div class="pile-empty"></div>`
      : Array.from({ length: layers }, (_, k) =>
          `<div class="card-back" style="transform:translate(${-k * 3}px,${-k * 3}px)"></div>`).join("");
    $("draw-count").textContent = n;

    const cleared = $("cleared-stack");
    const c = state.cleared;
    cleared.innerHTML = c.length === 0
      ? `<div class="pile-empty"></div>`
      : c.slice(-2).map((card, k, arr) => {
          const off = (arr.length - 1 - k) * 4;
          const rot = card.id % 2 ? 6 : -6;
          return `<div class="cleared-face${RED.has(card.suit) ? " red" : ""}" style="transform:translate(${-off}px,${-off}px) rotate(${rot}deg)">${card.value}<small>${card.suit}</small></div>`;
        }).join("");
    $("cleared-count").textContent = c.length;

    const pct = (c.length / TOTAL_CARDS) * 100;
    $("progress-fill").style.clipPath = `inset(0 ${100 - pct}% 0 0 round 999px)`;
    $("progress-rocket").style.left = `${pct}%`;
    document.querySelector(".progress").setAttribute("aria-valuenow", c.length);
    $("progress-text").textContent = `${c.length} af ${TOTAL_CARDS} kort ryddet`;
    const pairs = c.length / 2;
    $("progress-pairs").textContent = `${pairs} par fundet`;
  }

  function setBubble(html, mood) {
    const b = $("bubble");
    b.className = "bubble";
    void b.offsetWidth; // genstart animationen
    if (mood) b.classList.add(mood);
    b.innerHTML = html;
  }
  const IDLE_BUBBLE = `<span class="msg">Find to kort, der giver <b>10</b></span>`;

  // ---------- animationer ----------
  function fly(node, fromRect, toRect, opts) {
    const o = Object.assign({ duration: 420, rotate: 0, delay: 0 }, opts);
    node.classList.add("flyer");
    node.style.cssText += `;inset:auto;left:${fromRect.left}px;top:${fromRect.top}px;` +
      `width:${fromRect.width}px;height:${fromRect.height}px;animation:none;transition:none`;
    document.body.appendChild(node);
    if (reducedMotion() || !node.animate) { node.remove(); return Promise.resolve(); }
    const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
    const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);
    const s = toRect.width / fromRect.width;
    const anim = node.animate(
      [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(${o.rotate}deg)` }],
      { duration: o.duration, delay: o.delay, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" }
    );
    return anim.finished.then(() => node.remove(), () => node.remove());
  }

  function flyCardTo(i, targetEl, opts) {
    const el = cardInSlot(i);
    if (!el) return Promise.resolve();
    const from = el.getBoundingClientRect();
    const clone = el.cloneNode(true);
    clone.classList.remove("selected", "bad", "tip");
    return fly(clone, from, targetEl.getBoundingClientRect(), opts);
  }

  // Del kort fra bunken ud i de angivne tomme pladser.
  function dealInto(indices) {
    const game = state;
    const jobs = [];
    let k = 0;
    indices.forEach((idx) => {
      if (!game.deck.length || game.slots[idx]) return;
      const card = game.deck.shift();
      const delay = k++ * 110;
      jobs.push(wait(delay).then(() => {
        if (state !== game) return;
        const back = document.createElement("div");
        back.className = "card-back";
        Sound.deal();
        return fly(back, $("draw-stack").getBoundingClientRect(), slotEls[idx].getBoundingClientRect(), { duration: 320 })
          .then(() => {
            if (state !== game) return;
            game.slots[idx] = card;
            renderSlot(idx, true);
          });
      }));
    });
    renderPiles();
    return Promise.all(jobs);
  }

  // ---------- spillet ----------
  async function startGame() {
    Sound.unlock();
    clearTimeout(state && state.tipTimer);
    const deck = makeDeck();
    ensurePairOnTop(deck, GRID_SIZE);
    state = {
      deck, slots: Array(GRID_SIZE).fill(null), cleared: [],
      selected: null, errors: 0, tips: 0, shuffles: 0, moves: [],
      start: 0, lastMove: 0, busy: true, deadlocked: false, over: false, tipTimer: null,
    };
    const game = state;
    $("deadlock").hidden = true;
    $("grid").classList.remove("dim");
    show("screen-game");
    buildGrid();
    renderPiles();
    setBubble(IDLE_BUBBLE);
    updateTools();
    await wait(250);
    await dealInto([...Array(GRID_SIZE).keys()]);
    if (state !== game) return;
    game.start = game.lastMove = performance.now();
    game.busy = false;
    checkDeadlock();
  }

  function select(i, on) {
    const el = cardInSlot(i);
    if (el) el.classList.toggle("selected", on);
  }

  function clearTip() {
    if (!state) return;
    clearTimeout(state.tipTimer);
    document.querySelectorAll(".pcard.tip").forEach((c) => c.classList.remove("tip"));
  }

  function onCardClick(i) {
    const g = state;
    if (!g || g.busy || g.over || g.deadlocked || !g.slots[i]) return;
    Sound.unlock();
    clearTip();

    if (g.selected === null) {
      g.selected = i;
      select(i, true);
      Sound.select();
      setBubble(`<span class="eq">${g.slots[i].value} + <span class="q">?</span> = <span class="ten">10</span></span>`, "ask");
      return;
    }
    if (g.selected === i) {
      g.selected = null;
      select(i, false);
      setBubble(IDLE_BUBBLE);
      return;
    }

    const a = g.selected, b = i;
    select(b, true);
    g.selected = null;
    const va = g.slots[a].value, vb = g.slots[b].value;
    const now = performance.now();
    g.moves.push({ nr: g.moves.length + 1, kort1: va, kort2: vb, sekunder: (now - g.lastMove) / 1000 });
    g.lastMove = now;

    if (va + vb === 10) handleMatch(a, b);
    else handleMiss(a, b);
  }

  async function handleMatch(a, b) {
    const game = state;
    game.busy = true;
    updateTools();
    const va = game.slots[a].value, vb = game.slots[b].value;
    [a, b].forEach((i) => {
      const el = cardInSlot(i);
      el.classList.remove("selected");
      el.classList.add("good");
    });
    Sound.match();
    setBubble(
      `<div><span class="eq">${va} + ${vb} = 10</span><br><span class="msg">${PRAISE[Math.floor(Math.random() * PRAISE.length)]}</span></div>`,
      "good"
    );
    await wait(480);
    if (state !== game) return;

    const target = $("cleared-stack");
    const flights = [a, b].map((i, k) => flyCardTo(i, target, { duration: 460, delay: k * 70, rotate: k ? 8 : -8 }));
    [a, b].forEach((i) => {
      game.cleared.push(game.slots[i]);
      game.slots[i] = null;
      renderSlot(i);
    });
    await Promise.all(flights);
    if (state !== game) return;
    renderPiles();

    if (game.cleared.length === TOTAL_CARDS) {
      finishGame();
      return;
    }
    await dealInto([a, b]);
    if (state !== game) return;
    game.busy = false;
    updateTools();
    checkDeadlock();
  }

  async function handleMiss(a, b) {
    const game = state;
    game.busy = true;
    game.errors++;
    const va = game.slots[a].value, vb = game.slots[b].value;
    const sum = va + vb;
    const diff = Math.abs(sum - 10);
    [a, b].forEach((i) => {
      const el = cardInSlot(i);
      el.classList.remove("selected");
      void el.offsetWidth;
      el.classList.add("bad");
    });
    Sound.miss();
    setBubble(
      `<div><span class="eq">${va} + ${vb} = ${sum}</span><br>` +
      `<span class="msg">Det er ${diff} for ${sum > 10 ? "meget" : "lidt"} – prøv at lave 10!</span></div>`,
      "bad"
    );
    await wait(560);
    if (state !== game) return;
    [a, b].forEach((i) => { const el = cardInSlot(i); if (el) el.classList.remove("bad"); });
    game.busy = false;
  }

  function checkDeadlock() {
    const g = state;
    if (!g || g.over) return;
    const visible = g.slots.filter(Boolean);
    g.deadlocked = visible.length > 0 && !findPair(g.slots);
    $("deadlock").hidden = !g.deadlocked;
    $("grid").classList.toggle("dim", g.deadlocked);
    updateTools();
    if (g.deadlocked) {
      setBubble(`<span class="msg">Ingen af kortene giver 10 sammen. Bland kortene!</span>`, "tip");
      $("btn-shuffle").focus();
    }
  }

  async function reshuffle() {
    const game = state;
    if (!game || game.busy || !game.deadlocked) return;
    game.busy = true;
    game.deadlocked = false;
    game.shuffles++;
    $("deadlock").hidden = true;
    $("grid").classList.remove("dim");
    updateTools();
    Sound.shuffle();
    setBubble(`<span class="msg">Kortene blandes… 🔀</span>`);

    const target = $("draw-stack");
    const indices = [];
    const flights = [];
    game.slots.forEach((card, i) => {
      if (!card) return;
      indices.push(i);
      flights.push(flyCardTo(i, target, { duration: 380, delay: flights.length * 40, rotate: (i % 3 - 1) * 12 }));
    });
    indices.forEach((i) => {
      game.deck.push(game.slots[i]);
      game.slots[i] = null;
      renderSlot(i);
    });
    await Promise.all(flights);
    if (state !== game) return;
    shuffle(game.deck);
    ensurePairOnTop(game.deck, Math.min(GRID_SIZE, game.deck.length));
    renderPiles();
    const stack = $("draw-stack");
    if (!reducedMotion()) {
      stack.animate(
        [{ transform: "none" }, { transform: "rotate(-10deg)" }, { transform: "rotate(10deg)" }, { transform: "none" }],
        { duration: 420 }
      );
    }
    await wait(450);
    if (state !== game) return;
    await dealInto([...Array(GRID_SIZE).keys()]);
    if (state !== game) return;
    game.busy = false;
    setBubble(`<span class="msg">Nye kort! Find to, der giver <b>10</b></span>`);
    checkDeadlock();
  }

  function giveTip() {
    const g = state;
    if (!g || g.busy || g.over || g.deadlocked) return;
    const pairs = allPairs(g.slots);
    if (!pairs.length) return;
    Sound.unlock();
    if (g.selected !== null) { select(g.selected, false); g.selected = null; }
    clearTip();
    g.tips++;
    const [i] = pairs[Math.floor(Math.random() * pairs.length)];
    const el = cardInSlot(i);
    if (el) el.classList.add("tip");
    g.tipTimer = setTimeout(clearTip, 3100);
    Sound.select();
    setBubble(
      `<div><span class="msg">💡 Prøv med <b>${g.slots[i].value}</b>'eren.</span><br>` +
      `<span class="eq">${g.slots[i].value} + <span class="q">?</span> = <span class="ten">10</span></span></div>`,
      "tip"
    );
  }

  function updateTools() {
    const g = state;
    $("btn-tip").disabled = !g || g.busy || g.over || g.deadlocked;
  }

  function finishGame() {
    const g = state;
    g.over = true;
    g.busy = true;
    const seconds = (performance.now() - g.start) / 1000;
    Sound.win();
    setBubble(`<span class="eq">Bordet er ryddet! 🏆</span>`, "good");

    const score = g.errors + g.tips;
    const starCount = score <= 2 ? 3 : score <= 7 ? 2 : 1;
    $("end-stars").innerHTML = [0, 1, 2]
      .map((i) => `<span class="${i < starCount ? "" : "off"}" style="animation-delay:${i * 0.15}s">⭐</span>`)
      .join("");
    $("end-title").textContent =
      g.errors === 0 ? "Perfekt! Ingen fejl! 🏆"
        : starCount === 3 ? "Flot klaret! 🎉"
        : starCount === 2 ? "Godt gået! 💪"
        : "Godt kæmpet! Øvelse gør mester 🌱";
    $("end-errors").textContent = g.errors;
    $("end-time").textContent = fmtTime(seconds);
    $("end-tips").textContent = g.tips;
    $("end-shuffles").textContent = g.shuffles;

    // de tier-venner, der var med i fejlene
    const facts = {};
    g.moves.filter((m) => m.kort1 + m.kort2 !== 10).forEach((m) => {
      new Set([m.kort1, m.kort2]).forEach((v) => {
        const lo = Math.min(v, 10 - v);
        const key = `${lo} + ${10 - lo}`;
        facts[key] = (facts[key] || 0) + 1;
      });
    });
    const tricky = Object.entries(facts).sort((x, y) => y[1] - x[1]).map(([k]) => k);
    $("end-mistakes").innerHTML = tricky.length
      ? "Dem øver vi lidt mere på:<br>" + tricky.map((k) => `<b>${k} = 10</b>`).join(" &nbsp;·&nbsp; ")
      : "Ingen fejl – wow! 🤩";

    const payload = {
      fejl: g.errors, tips: g.tips, blandinger: g.shuffles, par: TOTAL_CARDS / 2,
      sekunder: seconds, traek: g.moves,
    };
    setTimeout(() => {
      if (state !== g) return;
      show("screen-end");
      $("btn-again").focus();
      confetti();
      state = null;
    }, 700);
    saveGame(payload);
  }

  async function saveGame(payload) {
    const status = $("save-status");
    status.className = "save-status";
    status.textContent = "Gemmer…";
    try {
      const res = await fetch("/api/tierkabale/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.statusText);
      status.textContent = "✓ Spillet er gemt";
    } catch (err) {
      status.className = "save-status error";
      status.textContent = `Kunne ikke gemme spillet (${err.message}). Kører regnespil.py stadig?`;
    }
  }

  function quitGame() {
    if (!state) return;
    if (confirm("Vil du stoppe spillet? Det bliver ikke gemt.")) {
      clearTip();
      state = null;
      document.querySelectorAll(".flyer").forEach((f) => f.remove());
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
    const colors = ["#6250d6", "#eb6834", "#22b35e", "#ffc93c", "#d6334a", "#2a78d6"];
    const parts = Array.from({ length: 170 }, () => ({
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
      const res = await fetch("/api/tierkabale/stats");
      statsData = await res.json();
    } catch (err) {
      statsData = { games: [], moves: [] };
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
    const all = statsData.games || [];
    $("stats-empty").hidden = all.length > 0;
    $("stats-body").hidden = all.length === 0;
    if (!all.length) return;

    const games = statsRange === "all" ? all : all.slice(-parseInt(statsRange, 10));
    const shownIds = new Set(games.map((g) => g.session_id));
    const wrongMoves = (statsData.moves || []).filter((m) => shownIds.has(m.session_id) && !m.rigtig);

    // nøgletal
    const days = new Set(all.map((g) => g.dato)).size;
    const last = all[all.length - 1];
    const fewest = Math.min(...all.map((g) => g.fejl));
    const fastest = Math.min(...all.map((g) => g.sekunder));
    const avg = (arr) => arr.reduce((t, g) => t + g.fejl, 0) / arr.length;
    const recent = all.slice(-5);
    const before = all.slice(-10, -5);
    let trendNote = "", trendClass = "";
    if (before.length) {
      const diff = avg(recent) - avg(before);
      trendNote = diff <= -0.05 ? `↓ ${fmtNum(-diff)} færre end de 5 før`
        : diff >= 0.05 ? `↑ ${fmtNum(diff)} flere end de 5 før`
        : "Samme niveau som de 5 før";
      trendClass = diff <= -0.05 ? "trend-up" : diff >= 0.05 ? "trend-down" : "";
    }
    $("tiles").innerHTML =
      tile("Spil gennemført", all.length, `på ${days} ${days === 1 ? "dag" : "dage"}`) +
      tile("Seneste spil", `${last.fejl} fejl`, `${longDate(last.dato)} · ${fmtTime(last.sekunder)}`) +
      tile("Fejl i snit, seneste 5", fmtNum(avg(recent)), trendNote, trendClass) +
      tile("Bedste spil", `${fewest} fejl`, `Hurtigste spil: ${fmtTime(fastest)}`);

    // diagrammer over tid
    const labels = games.map((g) => shortDate(g.dato));
    const titles = games.map((g) => `${longDate(g.dato)} kl. ${(g.klokkeslaet || "").slice(0, 5)}`);

    Charts.render($("chart-errors"), {
      type: "bar", labels, titles, ...niceCountScale(Math.max(...games.map((g) => g.fejl))),
      ariaLabel: "Søjlediagram over antal fejl pr. spil",
      series: [{ name: "Fejl", color: COLORS.errors, values: games.map((g) => g.fejl) }],
      extraRows: (i) => [
        { name: "Tips", value: String(games[i].tips) },
        { name: "Blandinger", value: String(games[i].blandinger) },
      ],
    });

    Charts.render($("chart-time"), {
      type: "bar", labels, titles, ...niceTimeScale(Math.max(...games.map((g) => g.sekunder || 0), 1)),
      ariaLabel: "Søjlediagram over tid pr. spil",
      series: [{ name: "Tid", color: COLORS.time, values: games.map((g) => g.sekunder) }],
      yFormat: (v) => fmtTime(v),
      extraRows: (i) => [{ name: "Pr. par", value: `${fmtNum(games[i].sekunder / (games[i].par || 18))} sek.` }],
    });

    Charts.render($("chart-help"), {
      type: "line", labels, titles,
      ...niceCountScale(Math.max(...games.map((g) => Math.max(g.tips, g.blandinger)))),
      ariaLabel: "Linjediagram over tips og blandinger pr. spil",
      series: [
        { name: "Tips", color: COLORS.tips, values: games.map((g) => g.tips) },
        { name: "Blandinger", color: COLORS.shuffles, values: games.map((g) => g.blandinger) },
      ],
    });

    const perNumber = Array(10).fill(0);
    wrongMoves.forEach((m) => new Set([m.kort1, m.kort2]).forEach((v) => { if (v >= 1 && v <= 9) perNumber[v]++; }));
    const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    Charts.render($("chart-numbers"), {
      type: "bar", labels: nums.map(String), titles: nums.map((v) => `Tallet ${v}`), allLabels: true,
      ...niceCountScale(Math.max(...perNumber)),
      ariaLabel: "Søjlediagram over hvor tit hvert tal var med i en fejl",
      series: [{ name: "Med i fejl", color: COLORS.numbers, values: nums.map((v) => perNumber[v]) }],
      yFormat: (v, tip) => (tip ? `${v} ${times(v)}` : String(v)),
      extraRows: (i) => [{ name: "Makker til 10", value: String(10 - nums[i]) }],
    });

    // typiske fejl
    const combos = {};
    wrongMoves.forEach((m) => {
      const lo = Math.min(m.kort1, m.kort2), hi = Math.max(m.kort1, m.kort2);
      const key = `${lo} + ${hi}`;
      combos[key] = combos[key] || { key, sum: lo + hi, n: 0 };
      combos[key].n++;
    });
    const hard = Object.values(combos).sort((x, y) => y.n - x.n).slice(0, 8);
    $("hard-list").innerHTML = hard.length
      ? hard.map((c) =>
          `<li><span class="hard-q">${c.key} = ${c.sum}</span>` +
          `<span class="hard-meta">${c.n} ${times(c.n)}</span></li>`
        ).join("")
      : `<li class="empty-note">Ingen fejl i de viste spil 🎉</li>`;

    // tabel (nyeste først)
    $("session-table").querySelector("tbody").innerHTML = games.slice().reverse().map((g) => `
      <tr>
        <td title="kl. ${(g.klokkeslaet || "").slice(0, 5)}">${longDate(g.dato)}</td>
        <td class="num"><b>${g.fejl}</b></td>
        <td class="num">${g.tips}</td>
        <td class="num">${g.blandinger}</td>
        <td class="num">${fmtTime(g.sekunder)}</td>
      </tr>`).join("");
  }

  // ---------- hændelser ----------
  $("btn-start").addEventListener("click", startGame);
  $("btn-again").addEventListener("click", startGame);
  $("btn-shuffle").addEventListener("click", reshuffle);
  $("btn-tip").addEventListener("click", giveTip);
  $("btn-quit").addEventListener("click", quitGame);
  $("btn-sound").addEventListener("click", () => { Sound.toggle(); updateSoundButton(); Sound.select(); });
  $("btn-stats-from-start").addEventListener("click", openStats);
  $("btn-stats-from-end").addEventListener("click", openStats);
  $("btn-home").addEventListener("click", () => { show("screen-start"); $("btn-start").focus(); });
  $("grid").addEventListener("click", (e) => {
    const card = e.target.closest(".pcard");
    if (card) onCardClick(parseInt(card.dataset.slot, 10));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state && state.selected !== null && !state.busy) {
      select(state.selected, false);
      state.selected = null;
      setBubble(IDLE_BUBBLE);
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
