/* Live power cuts from the network operators' open data.
   UK Power Networks (CC BY 4.0), Northern Powergrid (Northern Powergrid Open Data Licence v1.0)
   and National Grid Electricity Distribution (NGED Open Data Licence). */
(function () {
  "use strict";
  var UKPN = "https://ukpowernetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets/ukpn-live-faults/exports/json?select=" +
    encodeURIComponent("incidentreference,nocustomeraffected,postcodesaffected,receiveddate,creationdatetime,estimatedrestorationdate,operatingzone") +
    "&where=" + encodeURIComponent('powercuttype = "Unplanned"');
  var NPG = "https://northernpowergrid.opendatasoft.com/api/explore/v2.1/catalog/datasets/live-power-cuts-data/exports/json?select=" +
    encodeURIComponent("reference,area,postcode,totalconfirmedpowercut,totalpredictedpowercut,loggedtime,estimatedtimetillresolution") +
    "&where=" + encodeURIComponent('natureofoutage != "Planned Work on System"');
  // National Grid's portal doesn't send CORS headers, so this one is loaded as JSONP (CKAN supports ?callback=).
  var NGED = "https://connecteddata.nationalgrid.co.uk/api/3/action/datastore_search?resource_id=292f788f-4339-455b-8cc0-153e14509d4d&limit=1000&filters=" +
    encodeURIComponent(JSON.stringify({ Planned: "false" }));
  var UKPN_PLANNED = UKPN.replace(encodeURIComponent('powercuttype = "Unplanned"'), encodeURIComponent('powercuttype = "Planned"'));
  var NPG_PLANNED = NPG.replace(encodeURIComponent('natureofoutage != "Planned Work on System"'), encodeURIComponent('natureofoutage = "Planned Work on System"'));
  var NGED_PLANNED = NGED.replace(encodeURIComponent(JSON.stringify({ Planned: "false" })), encodeURIComponent(JSON.stringify({ Planned: "true" })));
  var REFRESH_MS = 3 * 60 * 1000;
  var jsonpN = 0;
  var showAllCuts = false, shownList = null, shownUpdated = null;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function getJSONP(url) {
    return new Promise(function (resolve, reject) {
      var cb = "__pcpLive" + (++jsonpN), s = document.createElement("script"), done = false;
      function finish() {
        done = true; clearTimeout(timer);
        window[cb] = function () {};           // a late response then lands harmlessly
        if (s.parentNode) s.parentNode.removeChild(s);
      }
      var timer = setTimeout(function () { if (!done) { finish(); reject(new Error("timeout")); } }, 15000);
      window[cb] = function (d) { if (done) return; finish(); resolve(d); };
      s.onerror = function () { if (done) return; finish(); reject(new Error("load")); };
      s.src = url + "&callback=" + cb;
      document.head.appendChild(s);
    });
  }
  function title(s) {
    var t = String(s || "").toLowerCase().replace(/\bzone\b/g, "").trim();
    // UK Power Networks names some London zones by compass point only; the postcode says more.
    if (/^(north|south|east|west|central)( (north|south|east|west))?$/.test(t)) return "";
    return t.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function district(pc) {
    pc = String(pc || "").trim().toUpperCase().replace(/\s+/g, " ");
    return pc.split(" ")[0] || "";
  }
  function parseTime(s) { if (!s || /^0001/.test(s)) return null; var d = new Date(s); return isNaN(d) ? null : d; }
  function fmtTime(d) {
    if (!d) return "";
    var now = new Date(), same = d.toDateString() === now.toDateString();
    var t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return same ? t : d.toLocaleDateString("en-GB", { weekday: "short" }) + " " + t;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function normalise(ukpn, npg, nged, planned) {
    var out = [];
    (ukpn || []).forEach(function (r) {
      var pcs = String(r.postcodesaffected || "").split(";").map(district).filter(Boolean);
      var uniq = pcs.filter(function (p, i) { return pcs.indexOf(p) === i; });
      out.push({
        id: r.incidentreference, place: title(r.operatingzone), pc: uniq.slice(0, 2).join(", "), all: uniq,
        homes: r.nocustomeraffected || 0, since: parseTime(r.receiveddate) || parseTime(r.creationdatetime),
        etr: parseTime(r.estimatedrestorationdate), region: "London & South East", src: "UK Power Networks"
      });
    });
    var byRef = {};
    (npg || []).forEach(function (r) {
      var k = r.reference; if (!k) return;
      var pc = district(Array.isArray(r.postcode) ? r.postcode[0] : r.postcode);
      var homes = Math.max(r.totalconfirmedpowercut || 0, r.totalpredictedpowercut || 0);
      if (!byRef[k]) byRef[k] = { id: k, place: r.area || "", pcs: [], homes: 0, since: parseTime(r.loggedtime), etr: parseTime(r.estimatedtimetillresolution), region: r.area || "North East & Yorkshire", src: "Northern Powergrid" };
      var e = byRef[k];
      if (pc && e.pcs.indexOf(pc) < 0) e.pcs.push(pc);
      e.homes = Math.max(e.homes, homes);
    });
    Object.keys(byRef).forEach(function (k) { var e = byRef[k]; e.pc = e.pcs.slice(0, 2).join(", "); e.all = e.pcs; out.push(e); });
    var ng = nged && nged.result && Array.isArray(nged.result.records) ? nged.result.records : [];
    ng.forEach(function (r) {
      if ((String(r.Planned).toLowerCase() === "true") !== !!planned) return;
      if (/restor|complet|closed|resolved|cancel/i.test(r.Status || "")) return;
      var pcs = String(r.Postcodes || "").split(/[,;]/).map(district).filter(Boolean);
      var uniq = pcs.filter(function (p, i) { return pcs.indexOf(p) === i; });
      out.push({
        id: r["Incident ID"], place: r.Region || "", pc: uniq.slice(0, 2).join(", "), all: uniq,
        homes: Math.max(Number(r["Confirmed Off"]) || 0, Number(r["Predicted Off"]) || 0),
        since: parseTime(r["Start Time"]), etr: parseTime(r.ETR),
        region: r.Region || "Midlands, South West & Wales", src: "National Grid"
      });
    });
    out.sort(function (a, b) { return (b.since ? b.since.getTime() : 0) - (a.since ? a.since.getTime() : 0); });
    return out;
  }

  function itemHtml(c, long) {
    var bits = [];
    if (c.homes > 0) bits.push(c.homes.toLocaleString("en-GB") + (c.homes === 1 ? " home" : " homes"));
    if (c.since) bits.push("since " + fmtTime(c.since));
    if (long) bits.push(c.etr ? "estimated back " + fmtTime(c.etr) : "no estimate yet");
    var where = [c.pc ? "<b>" + esc(c.pc) + "</b>" : "", c.place ? esc(c.place) : ""].filter(Boolean).join(" ");
    return where + (bits.length ? " · " + esc(bits.join(" · ")) : "");
  }

  function render(list, updated) {
    var homes = list.reduce(function (s, c) { return s + (c.homes || 0); }, 0);
    var count = list.length;
    var headline = count + " unplanned power cut" + (count === 1 ? "" : "s") + " right now";
    var headlineHtml = count + '<span class="lt-long"> unplanned</span> power cut' + (count === 1 ? "" : "s") + " right now";
    var t = document.getElementById("live-ticker");
    if (t) {
      t.hidden = false;
      var lead = tickerLead(list);
      t.querySelector(".lt-count").innerHTML = lead ? lead + '<span class="lt-nat">' + headlineHtml + " in total</span>" : headlineHtml;
      var track = t.querySelector(".lt-items");
      var items = list.slice(0, 14).map(function (c) { return '<span class="lt-item">' + itemHtml(c, false) + "</span>"; }).join("");
      track.innerHTML = items + (reduced ? "" : items);
      track.style.animationDuration = Math.max(30, list.slice(0, 14).length * 6) + "s";
      track.classList.toggle("still", reduced);
    }
    var p = document.getElementById("live-panel");
    if (p) {
      p.hidden = false;
      p.querySelector(".lp-count").textContent = count;
      p.querySelector(".lp-homes").textContent = homes > 0 ? homes.toLocaleString("en-GB") : "–";
      p.querySelector(".lp-updated").textContent = "Updated " + updated.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      var ul = p.querySelector(".lp-list");
      // First 10 by default; "Show all" lists every cut and stays open when the data refreshes.
      ul.innerHTML = (showAllCuts ? list : list.slice(0, 10)).map(function (c) {
        return '<li><span class="lp-dot" aria-hidden="true"></span><span class="lp-txt">' + itemHtml(c, true) + '</span><span class="lp-src">' + esc(c.src) + "</span></li>";
      }).join("") || "<li><span class=\"lp-txt\">No unplanned power cuts reported in these areas right now.</span></li>";
      var more = p.querySelector(".lp-more");
      if (!more) {
        more = document.createElement("button");
        more.type = "button";
        more.className = "lp-more";
        more.addEventListener("click", function () {
          showAllCuts = !showAllCuts;
          if (shownList) render(shownList, shownUpdated);
          if (!showAllCuts) ul.scrollIntoView({ block: "nearest" });
        });
        ul.parentNode.insertBefore(more, ul.nextSibling);
      }
      shownList = list; shownUpdated = updated;
      more.hidden = count <= 10;
      more.setAttribute("aria-expanded", showAllCuts ? "true" : "false");
      more.textContent = showAllCuts ? "Show fewer" : "Show all " + count + " power cuts";
    }
  }

  function fail() {
    var t = document.getElementById("live-ticker"); if (t) t.hidden = true;
    var p = document.getElementById("live-panel");
    if (p) { p.hidden = false; p.querySelector(".lp-list").innerHTML = '<li><span class="lp-txt">Live data isn\'t available right now. Check <a href="https://www.powercut105.com/">powercut105.com</a> or call 105.</span></li>'; }
  }


  /* Latest power cut news: headlines and summaries written by Power Cut Planner, linking to the original reports. */
  function loadNews() {
    var box = document.getElementById("news-feed");
    if (!box) return;
    getJSON("/assets/news.json?t=" + Math.floor(Date.now() / 60000)).then(function (d) {
      var items = (d.items || []).slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
      if (!items.length) { box.hidden = true; return; }
      box.hidden = false;
      var upd = box.querySelector(".nf-updated");
      if (upd && d.updated) upd.textContent = "Updated " + new Date(d.updated).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      box.querySelector(".gf-list").innerHTML = items.slice(0, 6).map(function (r) {
        var dt = new Date(r.date);
        return '<li><time>' + esc(dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })) + '</time><div><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.title) + '</a>' +
          (r.summary ? '<p>' + esc(r.summary) + '</p>' : '') + '<span class="gf-org">' + esc(r.source || "") + '</span></div></li>';
      }).join("");
    }).catch(function () { box.hidden = true; });
  }

  /* ---------- Power cuts near you (postcode check, 4 Dec 2026) ----------
     Uses only the outward code (the first half of the postcode). It's kept in this browser so the
     check runs again on the next visit, and only that district is ever matched. */
  var NETS = {
    ukpn: { name: "UK Power Networks", map: "https://www.ukpowernetworks.co.uk/power-cut", live: true },
    nged: { name: "National Grid", map: "https://powercuts.nationalgrid.co.uk/", live: true },
    npg: { name: "Northern Powergrid", map: "https://www.northernpowergrid.com/power-cuts-map", live: true },
    ssen: { name: "SSEN", map: "https://powertrack.ssen.co.uk/powertrack", live: false },
    enwl: { name: "Electricity North West", map: "https://www.enwl.co.uk/livepowercuts", live: false },
    spen: { name: "SP Energy Networks", map: "https://www.spenergynetworks.co.uk/pages/postcode_lookup.asp", live: false },
    nie: { name: "NIE Networks", map: "https://powercheck.nienetworks.co.uk/", live: false, phone: "03457 643 643" }
  };
  // Network operator by postcode area: the usual one first, then others that cover part of the area.
  var AREAS = {};
  [["ukpn", "E EC N NW SE SW W WC BR CR DA EN HA IG RM SM UB WD AL SG LU CM CO SS IP NR CB BN RH TN CT ME"],
   ["ukpn ssen", "KT TW"], ["ssen ukpn", "GU HP"], ["ukpn nged", "PE"], ["nged ukpn", "MK"],
   ["ssen", "SO PO BH SP RG SL AB IV KW PH HS ZE DD"], ["ssen nged", "SN OX DT"], ["nged ssen", "BA GL"],
   ["spen", "G EH ML KA DG KY L CH CW LL"], ["spen ssen", "PA FK"], ["spen npg", "TD"], ["spen nged", "SY"], ["nged spen", "LD"],
   ["spen enwl", "WA"], ["enwl", "M BL OL WN PR BB FY LA CA"], ["enwl spen nged", "SK"],
   ["npg", "NE SR DH DL TS YO HG LS BD HD HX WF HU"], ["npg nged", "S DN"],
   ["nged", "B CV DY WS WV WR HR TF ST DE NG LE LN NN CF NP SA BS TA EX PL TR TQ"], ["nie", "BT"]
  ].forEach(function (row) { row[1].split(" ").forEach(function (a) { AREAS[a] = row[0].split(" "); }); });

  var PC_KEY = "pcp-postcode";
  var mem = (function () { try { var s = window.localStorage; s.setItem("__t", "1"); s.removeItem("__t"); return s; } catch (e) { return null; } })();
  var lastList = null, liveP = null, plannedP = {};

  function outwardOf(v) {
    var t = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    var m = t.match(/^([A-Z]{1,2}[0-9][A-Z0-9]?)([0-9][A-Z]{2})?$/);
    if (!m) return null;
    if (!m[2] && t.length > 4) return null;
    // "SW1A" style outward codes end in a letter; a 5-7 character code splits before its last three.
    return m[2] ? t.slice(0, t.length - 3) : m[1];
  }
  function areaOf(d) { var m = String(d).match(/^[A-Z]+/); return m ? m[0] : ""; }
  function plannedFor(key) {
    if (plannedP[key]) return plannedP[key];
    var p = key === "ukpn" ? getJSON(UKPN_PLANNED).then(function (d) { return normalise(d, null, null, true); })
      : key === "npg" ? getJSON(NPG_PLANNED).then(function (d) { return normalise(null, d, null, true); })
      : key === "nged" ? getJSONP(NGED_PLANNED).then(function (d) { return normalise(null, null, d, true); })
      : Promise.resolve([]);
    plannedP[key] = p.catch(function () { delete plannedP[key]; return null; });
    return plannedP[key];
  }
  function cutLine(c, planned) {
    var bits = [], now = Date.now();
    if (c.homes > 0) bits.push(c.homes.toLocaleString("en-GB") + (c.homes === 1 ? " home" : " homes"));
    if (planned) {
      var day = function (d) {
        var t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
        return d.toDateString() === new Date().toDateString() ? "today " + t : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " " + t;
      };
      var sameDay = c.since && c.etr && c.since.toDateString() === c.etr.toDateString();
      if (c.since && c.since.getTime() > now) bits.push(day(c.since) + (sameDay && c.etr.getTime() > now ? " to " + c.etr.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : ""));
      if (c.etr && c.etr.getTime() > now && !(sameDay && c.since.getTime() > now)) bits.push("due back by " + day(c.etr));
    } else {
      if (c.since) bits.push("since " + fmtTime(c.since));
      bits.push(c.etr ? "estimated back " + fmtTime(c.etr) : "no estimate yet");
    }
    var where = (c.all || []).slice(0, 3).join(", ") + (c.place ? " " + c.place : "");
    return "<li><b>" + esc(where.trim() || c.pc || "") + "</b> " + esc(bits.join(" · ")) + ' <span class="pc-src">' + esc(c.src) + "</span></li>";
  }
  function inDistrict(list, d) { return (list || []).filter(function (c) { return (c.all || []).indexOf(d) >= 0; }); }

  function pcRender(d) {
    var out = document.getElementById("pc-out");
    if (!out) return;
    var area = areaOf(d), nets = AREAS[area];
    if (!nets) {
      out.innerHTML = '<div class="pc-card"><p class="pc-status">We don\'t recognise <b>' + esc(d) + '</b> as a UK postcode area. Check it and try again, or call 105.</p></div>';
      return;
    }
    var main = NETS[nets[0]], others = nets.slice(1).map(function (k) { return NETS[k].name; });
    var phone = main.phone || "105";
    var live = nets.filter(function (k) { return NETS[k].live; });
    var head = '<div class="pc-top"><b class="pc-dist">' + esc(d) + '</b><span class="pc-net">' + esc(main.name) + " area" +
      (others.length ? '<small>Parts of ' + esc(area) + " are covered by " + esc(others.join(" or ")) + "</small>" : "") +
      '</span><button type="button" class="pc-change">Change</button></div>';
    var acts = '<div class="pc-acts"><a class="pc-call" href="tel:' + phone.replace(/\s/g, "") + '">Call ' + esc(phone) + "</a>" +
      '<a class="pc-map" href="' + esc(main.map) + '" target="_blank" rel="noopener">' + esc(main.name) + "'s live map</a></div>";
    var note = '<p class="pc-note">Based on your postcode area. Near a boundary? ' + (phone === "105" ? "105 always puts you through to the right network." : "Call NIE Networks on " + esc(phone) + ".") + "</p>";
    out.innerHTML = '<div class="pc-card">' + head + '<div class="pc-body"><p class="pc-status">Checking&hellip;</p></div>' + acts + note + "</div>";
    out.querySelector(".pc-change").addEventListener("click", function () {
      var inp = document.getElementById("pc-in"); if (inp) { inp.value = ""; inp.focus(); }
      out.innerHTML = "";
      if (mem) mem.removeItem(PC_KEY);
      render(lastList || [], new Date(), true);
    });
    var body = out.querySelector(".pc-body");
    if (!main.live && !live.length) {
      body.innerHTML = '<p class="pc-status">We can\'t show live power cuts for ' + esc(main.name) + ' yet. Their live map has the latest, or call ' + esc(phone) + ".</p>";
      return;
    }
    Promise.all([liveP || load(), Promise.all(live.map(plannedFor))]).then(function (res) {
      var list = lastList || [];
      var here = inDistrict(list, d);
      var near = list.filter(function (c) { return here.indexOf(c) < 0 && (c.all || []).some(function (p) { return areaOf(p) === area; }); });
      var html = "";
      if (!lastList) html += '<p class="pc-status">Live data isn\'t available right now. Check the live map or call ' + esc(phone) + ".</p>";
      else if (here.length) html += '<p class="pc-status bad">' + here.length + " unplanned power cut" + (here.length === 1 ? "" : "s") + " reported in " + esc(d) + ' right now</p><ul class="pc-list">' + here.slice(0, 5).map(function (c) { return cutLine(c, false); }).join("") + "</ul>";
      else html += '<p class="pc-status ok">No unplanned power cuts reported in ' + esc(d) + " right now.</p>";
      if (lastList && near.length) html += '<p class="pc-near">' + near.length + " more elsewhere in " + esc(area) + ".</p>";
      var planned = [], failed = false;
      (res[1] || []).forEach(function (pl) { if (pl === null) failed = true; else planned = planned.concat(inDistrict(pl, d)); });
      var now = Date.now();
      planned = planned.filter(function (c) { return !c.etr || c.etr.getTime() > now; })
        .sort(function (a, b) { return (a.since ? a.since.getTime() : 0) - (b.since ? b.since.getTime() : 0); });
      html += '<h3 class="pc-h3">Planned work</h3>';
      if (planned.length) html += '<ul class="pc-list">' + planned.slice(0, 4).map(function (c) { return cutLine(c, true); }).join("") + "</ul>" + (planned.length > 4 ? '<p class="pc-near">And ' + (planned.length - 4) + " more on the live map.</p>" : "");
      else if (failed) html += '<p class="pc-near">Planned work isn\'t loading right now. The live map lists it.</p>';
      else html += '<p class="pc-near">None listed for ' + esc(d) + ". The network writes to homes before planned work.</p>";
      if (!main.live) html += '<p class="pc-near">This covers ' + esc(live.map(function (k) { return NETS[k].name; }).join(" and ")) + " only. For " + esc(main.name) + ", use their live map.</p>";
      body.innerHTML = html;
    });
  }
  function pcSetup() {
    var form = document.getElementById("pc-form"), inp = document.getElementById("pc-in");
    if (!form || !inp) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = outwardOf(inp.value);
      var out = document.getElementById("pc-out");
      if (!d) { out.innerHTML = '<div class="pc-card"><p class="pc-status">That doesn\'t look like a postcode. Try something like BS16 1AA, or just BS16.</p></div>'; return; }
      inp.value = d;
      if (mem) mem.setItem(PC_KEY, d);
      pcRender(d);
      if (lastList) render(lastList, new Date(), true);
    });
    var saved = mem && mem.getItem(PC_KEY);
    if (saved && outwardOf(saved)) { inp.value = saved; pcRender(saved); }
  }
  // Ticker: for a saved postcode in an area we have live data for, lead with that district.
  function tickerLead(list) {
    var d = mem && mem.getItem(PC_KEY);
    if (!d || !outwardOf(d)) return "";
    var nets = AREAS[areaOf(d)];
    if (!nets || !NETS[nets[0]].live) return "";
    var n = inDistrict(list, d).length;
    return '<b class="lt-mine">' + esc(d) + (n ? ": " + n + " power cut" + (n === 1 ? "" : "s") : ": all clear") + '</b><span class="lt-sep"> · </span>';
  }

  function load() {
    liveP = Promise.all([
      getJSON(UKPN).catch(function () { return null; }),
      getJSON(NPG).catch(function () { return null; }),
      getJSONP(NGED).catch(function () { return null; })
    ]).then(function (res) {
      if (!res[0] && !res[1] && !res[2]) { fail(); return null; }
      lastList = normalise(res[0], res[1], res[2]);
      render(lastList, new Date());
      return lastList;
    });
    return liveP;
  }

  if (document.getElementById("live-ticker") || document.getElementById("live-panel")) {
    load();
    setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
  }
  pcSetup();
  if (document.getElementById("news-feed")) loadNews();
})();
