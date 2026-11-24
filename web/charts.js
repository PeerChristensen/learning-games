/* Små, afhængighedsfri SVG-diagrammer (linje- og søjlediagrammer) med hover-tooltip. */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const tooltip = () => document.getElementById("tooltip");

  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  function showTooltip(evt, title, rows) {
    const tt = tooltip();
    tt.innerHTML =
      `<div class="tt-title">${escapeHtml(title)}</div>` +
      rows.map((r) =>
        `<div class="tt-row"><span>${r.color ? `<i style="background:${r.color}"></i>` : ""}${escapeHtml(r.name)}</span><b>${escapeHtml(r.value)}</b></div>`
      ).join("");
    tt.hidden = false;
    const pad = 14;
    const w = tt.offsetWidth, h = tt.offsetHeight;
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + w > window.innerWidth - 8) x = evt.clientX - w - pad;
    if (y + h > window.innerHeight - 8) y = evt.clientY - h - pad;
    tt.style.left = x + "px";
    tt.style.top = y + "px";
  }
  function hideTooltip() { tooltip().hidden = true; }

  function roundedBar(x, yTop, w, yBase, r) {
    const h = yBase - yTop;
    if (h <= 0) return "";
    r = Math.min(r, h, w / 2);
    return `M${x},${yBase} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yBase} Z`;
  }

  /**
   * opts = {
   *   type: "line" | "bar",
   *   labels: [...x-akse-etiketter],
   *   titles: [...tooltip-titler],
   *   series: [{ name, color, values: [...] }],
   *   yMax, yStep, yFormat: (v) => string
   * }
   */
  function render(container, opts) {
    container.innerHTML = "";
    const { type, labels, series } = opts;
    const titles = opts.titles || labels;
    const yFormat = opts.yFormat || String;
    const n = labels.length;

    if (series.length > 1) {
      const legend = document.createElement("div");
      legend.className = "legend";
      legend.innerHTML = series.map((s) => `<span><i style="background:${s.color}"></i>${escapeHtml(s.name)}</span>`).join("");
      container.appendChild(legend);
    }

    const width = Math.max(300, container.clientWidth || 500);
    const height = 240;
    const endLabels = type === "line" && series.length > 1;
    const m = { top: 14, right: endLabels ? 58 : 14, bottom: 30, left: 46 };
    const pw = width - m.left - m.right;
    const ph = height - m.top - m.bottom;

    const yMax = opts.yMax;
    const yStep = opts.yStep;
    const y = (v) => m.top + ph - (v / yMax) * ph;
    const band = pw / Math.max(n, 1);
    const xc = (i) => m.left + band * (i + 0.5);

    const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": opts.ariaLabel || "" }, container);

    // gitter + y-akse
    for (let v = 0; v <= yMax + 1e-9; v += yStep) {
      const yy = y(v);
      el("line", { x1: m.left, x2: width - m.right, y1: yy, y2: yy, class: v === 0 ? "baseline" : "gridline" }, svg);
      const t = el("text", { x: m.left - 8, y: yy + 4, "text-anchor": "end", class: "axis-text" }, svg);
      t.textContent = yFormat(v);
    }

    // x-akse-etiketter (tyndes ud hvis der er mange)
    const maxLabels = Math.max(2, Math.floor(pw / 58));
    const every = opts.allLabels ? 1 : Math.ceil(n / maxLabels);
    labels.forEach((lab, i) => {
      if ((n - 1 - i) % every !== 0) return; // altid den nyeste med
      const t = el("text", { x: xc(i), y: height - 8, "text-anchor": "middle", class: "axis-text" }, svg);
      t.textContent = lab;
    });

    const marks = el("g", {}, svg);
    const hoverLine = el("line", { y1: m.top, y2: m.top + ph, class: "hover-line", visibility: "hidden" }, svg);
    const barNodes = [];

    if (type === "bar") {
      const s = series[0];
      const bw = Math.max(4, Math.min(band - 2, band * 0.62, 38));
      s.values.forEach((v, i) => {
        if (v == null) return;
        const p = el("path", { d: roundedBar(xc(i) - bw / 2, y(v), bw, y(0), 4), fill: s.color }, marks);
        p.style.transition = "opacity .12s";
        barNodes[i] = p;
      });
    } else {
      const r = n > 30 ? 3 : 4.5;
      series.forEach((s) => {
        let d = "", pen = false;
        s.values.forEach((v, i) => {
          if (v == null) { pen = false; return; }
          d += (pen ? "L" : "M") + xc(i) + "," + y(v) + " ";
          pen = true;
        });
        el("path", { d, fill: "none", stroke: s.color, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }, marks);
      });
      series.forEach((s) => {
        s.values.forEach((v, i) => {
          if (v == null) return;
          el("circle", { cx: xc(i), cy: y(v), r, fill: s.color, stroke: "#fff", "stroke-width": 2 }, marks);
        });
      });

      // direkte etiketter ved sidste punkt (skubbes fra hinanden hvis de overlapper)
      if (endLabels) {
        const ends = series.map((s) => {
          let i = s.values.length - 1;
          while (i >= 0 && s.values[i] == null) i--;
          return i < 0 ? null : { s, x: xc(i), y: y(s.values[i]) };
        }).filter(Boolean).sort((a, b) => a.y - b.y);
        for (let k = 1; k < ends.length; k++) {
          if (ends[k].y - ends[k - 1].y < 15) ends[k].y = ends[k - 1].y + 15;
        }
        ends.forEach((e) => {
          const t = el("text", { x: e.x + 10, y: e.y + 4, class: "end-label" }, svg);
          t.textContent = e.s.name;
        });
      }
    }

    // hover-zoner: én pr. x-position, større end selve mærket
    const hit = el("g", {}, svg);
    for (let i = 0; i < n; i++) {
      const rect = el("rect", { x: m.left + band * i, y: m.top, width: band, height: ph, fill: "transparent" }, hit);
      const rows = series.map((s) => ({ name: s.name, color: s.color, value: s.values[i] == null ? "–" : yFormat(s.values[i], true) }));
      if (opts.extraRows) rows.push(...opts.extraRows(i));
      const enter = (evt) => {
        if (type === "line") {
          hoverLine.setAttribute("x1", xc(i));
          hoverLine.setAttribute("x2", xc(i));
          hoverLine.setAttribute("visibility", "visible");
        } else {
          barNodes.forEach((b, j) => b && (b.style.opacity = j === i ? 1 : 0.45));
        }
        showTooltip(evt, titles[i], rows);
      };
      rect.addEventListener("mouseenter", enter);
      rect.addEventListener("mousemove", enter);
      rect.addEventListener("mouseleave", () => {
        hoverLine.setAttribute("visibility", "hidden");
        barNodes.forEach((b) => b && (b.style.opacity = 1));
        hideTooltip();
      });
    }
  }

  window.Charts = { render };
})();
