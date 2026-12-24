/* Power Cut Planner extras (4 Dec 2026)
   1. Storm banner: shown on every page when /assets/storm.json says a named storm or an amber/red
      Met Office warning is in force (a GitHub Action updates that file every 30 minutes).
   2. "How ready are you?" strip on the homepage: reads the checklist progress saved on this device. */
(function () {
  "use strict";
  var KEY_READY = "pcp-ready-v1";
  var TOTAL_READY = 16;

  function store(kind) { try { var s = window[kind]; s.setItem("__t", "1"); s.removeItem("__t"); return s; } catch (e) { return null; } }
  var local = store("localStorage"), session = store("sessionStorage");
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------- Storm banner ---------- */
  function fmt(d) {
    var now = new Date(), t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return t + " today";
    var tom = new Date(now.getTime() + 864e5);
    if (d.toDateString() === tom.toDateString()) return t + " tomorrow";
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " " + t;
  }
  function list(a) {
    if (!a || !a.length) return "";
    if (a.length === 1) return a[0];
    return a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  }
  function stormBanner(d) {
    if (!d || !d.active) return;
    var now = Date.now(), end = d.to ? Date.parse(d.to) : NaN, start = d.from ? Date.parse(d.from) : NaN;
    if (!isNaN(end) && end < now) return;                      // over, even if the file hasn't caught up yet
    var id = "pcp-storm-" + (d.updated || d.to || "");
    if (session && session.getItem(id) === "x") return;
    var level = d.level ? d.level.charAt(0).toUpperCase() + d.level.slice(1) : "Weather";
    var what = level + " " + (list(d.types) || "weather") + " warning";
    var maxA = window.matchMedia && window.matchMedia("(max-width: 640px)").matches ? 2 : 3;
    var areas = d.areas && d.areas.length ? " for " + list(d.areas.slice(0, maxA)) + (d.areas.length > maxA ? " and more" : "") : "";
    var when = "";
    if (!isNaN(start) && start > now) when = " from " + fmt(new Date(start));
    else if (!isNaN(end)) when = " until " + fmt(new Date(end));
    var head = d.name ? "Storm " + esc(d.name) + ": " : "";
    var bar = document.createElement("div");
    bar.className = "storm-bar storm-" + esc(d.level || "amber");
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Weather warning");
    bar.innerHTML = '<div class="wrap sb-inner">' +
      '<span class="sb-ic" aria-hidden="true">!</span>' +
      '<p class="sb-txt"><b>' + head + esc(what) + '</b>' + esc(areas + when) + '.<span class="sb-more"> Power cuts are more likely.</span></p>' +
      '<span class="sb-acts"><a class="sb-go" href="/power-cut-checklist/">Get ready now</a>' +
      '<a class="sb-mo" href="' + esc(d.link || "https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings") + '" target="_blank" rel="noopener">Met Office warning</a></span>' +
      '<button type="button" class="sb-x" aria-label="Hide this warning">&times;</button></div>';
    bar.querySelector(".sb-x").addEventListener("click", function () {
      bar.remove();
      if (session) session.setItem(id, "x");
    });
    document.body.insertBefore(bar, document.body.firstChild);
  }
  fetch("/assets/storm.json?t=" + Math.floor(Date.now() / 300000), { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(stormBanner)
    .catch(function () {});

  /* ---------- Readiness strip (homepage) ---------- */
  var strip = document.getElementById("ready-strip");
  if (strip && local) {
    var done = [];
    try { done = JSON.parse(local.getItem(KEY_READY) || "[]"); } catch (e) { done = []; }
    var n = Array.isArray(done) ? done.length : 0;
    if (n > 0) {
      var left = Math.max(0, TOTAL_READY - n);
      strip.classList.add("has-progress");
      document.getElementById("rs-h").textContent = left ? "You're " + n + " of " + TOTAL_READY + " ready for a power cut" : "You're ready for a power cut";
      document.getElementById("rs-sub").textContent = left
        ? left + (left === 1 ? " thing" : " things") + " left on your checklist. Pick up where you left off."
        : "Every box ticked. Check your torches and power bank every few months.";
      var m = document.getElementById("rs-meter");
      m.hidden = false;
      document.getElementById("rs-fill").style.width = Math.min(100, Math.round(n / TOTAL_READY * 100)) + "%";
      document.getElementById("rs-count").textContent = n + "/" + TOTAL_READY;
      document.getElementById("rs-btn").textContent = left ? "Carry on" : "See your checklist";
    }
  }

  /* ---------- Amazon product photos (13 Dec 2026) ----------
     Pictures marked data-amz="<product id>" (compare page, homepage best value, price drops) swap our
     illustration for Amazon's own photo from /assets/amazon.json (Creators API). Amazon's rules: only while
     the data is under 24 hours old (we use 23), and the photo always links to the Amazon listing.
     Models with no Amazon image can carry a local official photo in data-fallback-img (24 Dec 2026). */
  var amzPics = document.querySelectorAll("[data-amz]");
  function clearPic(el) {
    var svg = el.querySelector("svg");
    if (svg) svg.remove();
    var oldImg = el.querySelector("img.amz-photo");
    if (!oldImg) return;
    var wrap = oldImg.parentNode;
    if (wrap && wrap !== el && wrap.tagName === "A") wrap.remove();
    else oldImg.remove();
  }
  function setPhoto(el, src, href, alt, badge, caption) {
    clearPic(el);
    var img = document.createElement("img");
    img.src = src; img.loading = "lazy"; img.decoding = "async"; img.className = "amz-photo";
    img.alt = alt;
    var a = el.tagName === "A" ? el : document.createElement("a");
    a.href = href; a.rel = "sponsored nofollow noopener"; a.target = "_blank";
    if (a !== el) { a.appendChild(img); el.insertBefore(a, el.firstChild); } else { a.insertBefore(img, a.firstChild); }
    if (badge) { var b = document.createElement("span"); b.className = "amz-badge"; b.textContent = badge; a.appendChild(b); }
    el.classList.add("has-photo");
    var cap = el.querySelector("figcaption");
    if (cap && caption) cap.textContent = caption;
  }
  function applyFallbacks() {
    Array.prototype.forEach.call(amzPics, function (el) {
      if (el.querySelector("img.amz-photo") && !el.querySelector("svg")) return;
      var src = el.getAttribute("data-fallback-img"), href = el.getAttribute("data-fallback-href");
      if (!src || !href) return;
      var name = el.getAttribute("data-amz-name") || "Product";
      setPhoto(el, src, href, name, "", el.getAttribute("data-fallback-cap") || "");
    });
  }
  if (amzPics.length) applyFallbacks();
  if (amzPics.length && window.fetch) {
    fetch("/assets/amazon.json", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.fetched || !d.items) return;
        var t = Date.parse(d.fetched);
        if (!isFinite(t) || Date.now() - t > 23 * 3600 * 1000) return;
        Array.prototype.forEach.call(amzPics, function (el) {
          var it = d.items[el.getAttribute("data-amz")], badge = "";
          var from = el.getAttribute("data-amz-from");          // bundles: the main unit's photo, with a badge
          if ((!it || !it.img) && from) { it = d.items[from]; badge = el.getAttribute("data-amz-badge") || ""; }
          if (!it || !it.img || !it.asin || String(it.img).indexOf("https://") !== 0) return;
          var href = "https://www.amazon.co.uk/dp/" + encodeURIComponent(it.asin) + "?tag=powercutplan-21";   // the listing the photo came from
          var name = el.getAttribute("data-amz-name") || "Product";
          var alt = badge ? name.replace(/\s*\+.*$/, "") + " main unit on Amazon (this bundle adds " + badge.replace(/^\+\s*/, "") + ")" : name + " on Amazon";
          setPhoto(el, it.img, href, alt, badge, badge ? "Photo: Amazon (main unit)" : "Photo: Amazon");
        });
      })
      .catch(function () {})
      .then(applyFallbacks);
  }
})();
