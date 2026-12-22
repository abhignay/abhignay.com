// Flight test viewer: pick a flight, watch its video, and explore its logged data.
// Needs uPlot (assets/js/uPlot.iife.min.js) loaded first.
// Flights are listed in <script type="application/json" id="flight-list"> on the page:
//   name, video, csv, videoOffset (seconds into the video when Flight Time is 0).
//   A flight with a video but no csv plays its video and says no data was captured.
(function () {
  var box = document.querySelector("[data-flight-viewer]");
  if (!box || !window.uPlot) return;

  var flights = JSON.parse(document.getElementById("flight-list").textContent);
  var select = box.querySelector(".flight-select");
  var video = box.querySelector("video");
  var chartsEl = box.querySelector(".flight-charts");
  var readout = box.querySelector(".flight-readout");
  var prev = box.querySelector(".flight-prev");
  var next = box.querySelector(".flight-next");

  // Which columns to plot, grouped into panels.
  var PANELS = [
    { title: "Orientation (°)", series: [["Ori_X_degree", "X"], ["Ori_Y_degree", "Y"], ["Ori_Z_degree", "Z"]] },
    { title: "LiDAR", series: [["LiDAR_Alt_m", "Altitude (m)", "m"], ["LiDAR_Vel_ms", "Velocity (m/s)", "ms"]] },
    { title: "ESC throttle (%)", series: [["Upper_ESC_Throttle_%", "Upper"], ["Lower_ESC_Throttle_%", "Lower"]] },
    { title: "Servo position (°)", series: [["Pos_ServoX+", "X+"], ["Pos_ServoX-", "X−"], ["Pos_ServoY+", "Y+"], ["Pos_ServoY-", "Y−"]] }
  ];
  // Flight states, from the flight software.
  var STATES = {
    0: "Init", 1: "Idle", 2: "Takeoff", 3: "Motor startup", 4: "Hover",
    5: "Abort", 6: "End of hover", 7: "Descent", 8: "Landed", 9: "Party"
  };
  function stateName(n) { return STATES[n] ? n + " " + STATES[n] : "State " + n; }

  var COLOURS = ["#2343c9", "#e08a00", "#0f9d8a", "#c2418a"];
  var DARK_COLOURS = ["#93a8ff", "#f2a900", "#3fd0b8", "#ef7cbf"];

  var current = null, plots = [], data = null, cache = {};
  function usable(f) { return !!(f.csv || f.video); }

  flights.forEach(function (f, i) {
    var o = document.createElement("option");
    o.value = i; o.textContent = f.name + (usable(f) ? "" : " (coming soon)");
    o.disabled = !usable(f);
    select.appendChild(o);
  });

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function dark() { return document.documentElement.getAttribute("data-theme") === "dark"; }

  function parse(text) {
    var lines = text.trim().split(/\r?\n/);
    var head = lines[0].split(",");
    var col = {}; head.forEach(function (h, i) { col[h.trim()] = i; });
    var rows = lines.slice(1).map(function (l) { return l.split(","); });
    // Start one row before Flight Time first reaches 0.02 s.
    var ft = col["Flight Time"], start = 0;
    for (var i = 0; i < rows.length; i++) { if (Math.abs(+rows[i][ft] - 0.02) < 1e-6) { start = Math.max(0, i - 1); break; } }
    rows = rows.slice(start);
    function get(name) { var c = col[name]; return rows.map(function (r) { return +r[c]; }); }
    var out = { on: get("On Time"), ft: get("Flight Time"), state: get("State"), cols: {} };
    PANELS.forEach(function (p) { p.series.forEach(function (s) { out.cols[s[0]] = get(s[0]); }); });
    return out;
  }

  // State segments, drawn as tinted bands behind every graph.
  function segments(d) {
    var segs = [], s = 0;
    for (var i = 1; i <= d.state.length; i++) {
      if (i === d.state.length || d.state[i] !== d.state[s]) { segs.push([d.on[s], d.on[i - 1], d.state[s]]); s = i; }
    }
    return segs;
  }

  function onTimeAt(videoTime) { return data.on[0] + (videoTime - current.videoOffset) - data.ft[0]; }
  function videoTimeAt(onTime) { return onTime - data.on[0] + data.ft[0] + current.videoOffset; }
  function indexAt(onTime) {
    var lo = 0, hi = data.on.length - 1;
    while (lo < hi) { var m = (lo + hi) >> 1; if (data.on[m] < onTime) lo = m + 1; else hi = m; }
    return lo;
  }

  function updateReadout() {
    if (!data) return;
    var t = onTimeAt(video.currentTime);
    if (t < data.on[0] || t > data.on[data.on.length - 1]) {
      readout.innerHTML = "<span>Video " + video.currentTime.toFixed(2) + " s</span><span>Outside the logged data</span>";
      return;
    }
    var i = indexAt(t);
    readout.innerHTML = "<span>On time <b>" + data.on[i].toFixed(2) + " s</b></span><span>Flight time <b>" +
      data.ft[i].toFixed(2) + " s</b></span><span>State <b>" + stateName(data.state[i]) + "</b></span>";
  }

  function build() {
    plots.forEach(function (p) { p.destroy(); }); plots = [];
    chartsEl.innerHTML = "";
    if (!data) return;
    var segs = segments(data);
    var palette = dark() ? DARK_COLOURS : COLOURS;
    var ink = css("--muted"), grid = css("--line"), accent = css("--kapton");
    var width = chartsEl.clientWidth;

    PANELS.forEach(function (panel, pi) {
      var wrap = document.createElement("div");
      wrap.className = "flight-chart";
      var h = document.createElement("h4"); h.textContent = panel.title; wrap.appendChild(h);
      chartsEl.appendChild(wrap);

      var twoScales = panel.series.some(function (s) { return s[2]; });
      var series = [{
        label: "On time",
        value: function (u, v, si, idx) { return idx == null ? "" : data.on[idx].toFixed(2) + " s (flight " + data.ft[idx].toFixed(2) + " s)"; }
      }].concat(panel.series.map(function (s, i) {
        return { label: s[1], stroke: palette[i], width: 1.6, scale: s[2] || "y",
                 value: function (u, v) { return v == null ? "" : v.toFixed(2); } };
      }));
      var axis = { stroke: ink, grid: { stroke: grid, width: 1 }, ticks: { stroke: grid, width: 1 }, font: "12px " + css("--body") };
      var axes = [Object.assign({}, axis, { label: pi === PANELS.length - 1 ? "On time (s)" : "", labelSize: 18 })];
      // Every chart gets the same left and right gutters so their time axes line up.
      if (twoScales) {
        axes.push(Object.assign({}, axis, { scale: "m", label: "m", labelSize: 16, size: 46 }));
        axes.push(Object.assign({}, axis, { scale: "ms", side: 1, label: "m/s", labelSize: 16, size: 46, grid: { show: false } }));
      } else {
        axes.push(Object.assign({}, axis, { labelSize: 16, label: "", size: 46 }));
        axes.push({ side: 1, size: 62, grid: { show: false }, ticks: { show: false }, values: function () { return []; } });
      }

      var opts = {
        width: width, height: 170,
        series: series, axes: axes,
        scales: { x: { time: false } },
        cursor: { sync: { key: "flight", setSeries: false }, drag: { x: true, y: false } },
        // Small filled squares in the series colour, instead of empty outlined boxes.
        legend: { live: true, markers: { width: 0, fill: function (u, si) { return palette[si - 1]; } } },
        hooks: {
          drawClear: [function (u) {
            var c = u.ctx; c.save();
            segs.forEach(function (s, k) {
              var x0 = u.valToPos(s[0], "x", true), x1 = u.valToPos(s[1], "x", true);
              c.fillStyle = k % 2 ? "rgba(127,127,127,0.06)" : "rgba(127,127,127,0)";
              c.fillRect(x0, u.bbox.top, x1 - x0, u.bbox.height);
              if (pi === 0 && x1 - x0 > 95 * devicePixelRatio) {
                c.fillStyle = ink; c.font = (11 * devicePixelRatio) + "px " + css("--body");
                c.fillText(stateName(s[2]), x0 + 4 * devicePixelRatio, u.bbox.top + 13 * devicePixelRatio);
              }
              if (k) { c.fillStyle = grid; c.fillRect(x0, u.bbox.top, devicePixelRatio, u.bbox.height); }
            });
            c.restore();
          }],
          draw: [function (u) {
            var t = onTimeAt(video.currentTime);
            var x = u.valToPos(t, "x", true);
            if (x < u.bbox.left || x > u.bbox.left + u.bbox.width) return;
            var c = u.ctx; c.save();
            c.fillStyle = accent; c.fillRect(x - devicePixelRatio, u.bbox.top, 2 * devicePixelRatio, u.bbox.height);
            c.restore();
          }],
          setScale: [function (u, key) {
            if (key !== "x" || u._syncing) return;
            var mn = u.scales.x.min, mx = u.scales.x.max;
            plots.forEach(function (p) { if (p !== u) { p._syncing = true; p.setScale("x", { min: mn, max: mx }); p._syncing = false; } });
          }]
        }
      };
      var cols = [data.on].concat(panel.series.map(function (s) { return data.cols[s[0]]; }));
      var plot = new uPlot(opts, cols, wrap);
      // A click (not a drag) jumps the video to that moment.
      var downX = null;
      plot.over.addEventListener("mousedown", function (e) { downX = e.clientX; });
      plot.over.addEventListener("mouseup", function (e) {
        if (downX !== null && Math.abs(e.clientX - downX) < 3) {
          video.currentTime = Math.max(0, videoTimeAt(plot.posToVal(plot.cursor.left, "x")));
        }
        downX = null;
      });
      plot.over.addEventListener("dblclick", function () {
        plots.forEach(function (p) { p.setScale("x", { min: data.on[0], max: data.on[data.on.length - 1] }); });
      });
      plots.push(plot);
    });
  }

  function load(i) {
    current = flights[i];
    select.value = i;
    prev.disabled = !flights.slice(0, i).some(usable);
    next.disabled = !flights.slice(i + 1).some(usable);
    video.src = current.video;
    data = null; build();
    if (history.replaceState) history.replaceState(null, "", "#" + current.name.toLowerCase().replace(/\s+/g, "-"));
    var hint = box.querySelector(".flight-hint");
    if (hint) hint.hidden = !current.csv;
    if (!current.csv) { readout.textContent = "Data was not captured for this flight."; return; }
    readout.textContent = "Loading flight data";
    (cache[current.csv] ? Promise.resolve(cache[current.csv]) :
      fetch(current.csv).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (t) { return (cache[current.csv] = parse(t)); }))
      .then(function (d) { if (flights[i] !== current) return; data = d; build(); updateReadout(); })
      .catch(function () { readout.textContent = "Couldn't load the data for this flight."; });
  }

  function step(dir) {
    var i = +select.value + dir;
    while (flights[i] && !usable(flights[i])) i += dir;
    if (flights[i]) load(i);
  }

  select.addEventListener("change", function () { load(+select.value); });
  prev.addEventListener("click", function () { step(-1); });
  next.addEventListener("click", function () { step(1); });

  // Which state a hover lands in also shows in the readout.
  var raf = 0;
  function tick() { plots.forEach(function (p) { p.redraw(false, false); }); updateReadout(); raf = video.paused ? 0 : requestAnimationFrame(tick); }
  video.addEventListener("play", function () { if (!raf) raf = requestAnimationFrame(tick); });
  video.addEventListener("seeked", tick);
  video.addEventListener("timeupdate", function () { if (video.paused) tick(); });

  // Redraw the graphs only when the width changes. (Their height changing is
  // caused by drawing them, so reacting to it would rebuild them forever.)
  var resizeTimer = 0, lastWidth = 0;
  new ResizeObserver(function () {
    var w = chartsEl.clientWidth;
    if (w === lastWidth) return;
    lastWidth = w;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!plots.length) return build();
      plots.forEach(function (p) { p.setSize({ width: w, height: 170 }); });
    }, 150);
  }).observe(chartsEl);
  new MutationObserver(build).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // Open the flight named in the address (#ift-3), or the first one with data.
  var want = location.hash.slice(1), first = -1;
  flights.forEach(function (f, i) {
    if (first < 0 && usable(f)) first = i;
    if (usable(f) && f.name.toLowerCase().replace(/\s+/g, "-") === want) first = i;
  });
  if (first >= 0) load(first);
})();
