(function () {
  "use strict";
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- helpers ---------- */
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function num(id, fallback) {
    var v = parseFloat($(id).value);
    return isFinite(v) ? v : fallback;
  }
  function fmt(n) {
    return "₹" + Math.round(n).toLocaleString("en-IN");
  }
  function fmtShort(n) {
    if (n >= 1e7) return "₹" + trim(n / 1e7) + " Cr";
    if (n >= 1e5) return "₹" + trim(n / 1e5) + " L";
    if (n >= 1e3) return "₹" + trim(n / 1e3) + "k";
    return fmt(n);
  }
  function trim(v) { return (Math.round(v * 100) / 100).toString(); }
  function words(n) {
    if (n >= 1e7) return "₹" + trim(n / 1e7) + " crore";
    if (n >= 1e5) return "₹" + trim(n / 1e5) + " lakh";
    if (n >= 1e3) return "₹" + trim(n / 1e3) + " thousand";
    return fmt(n);
  }
  function monthLabel(startVal, addMonths) {
    var parts = (startVal || "").split("-");
    var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10);
    if (!y || !m) { var d = new Date(); y = d.getFullYear(); m = d.getMonth() + 1; }
    var total = (y * 12 + (m - 1)) + addMonths;
    var yy = Math.floor(total / 12), mm = total % 12;
    var names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return names[mm] + " " + yy;
  }
  function durationLabel(months) {
    var y = Math.floor(months / 12), m = months % 12;
    if (y && m) return y + (y === 1 ? " yr " : " yrs ") + m + (m === 1 ? " mo" : " mos");
    if (y) return y + (y === 1 ? " year" : " years");
    return m + (m === 1 ? " month" : " months");
  }

  /* ---------- core maths ---------- */
  function emiFor(P, annualRate, months) {
    var r = annualRate / 1200;
    if (months <= 0) return 0;
    if (r === 0) return P / months;
    var f = Math.pow(1 + r, months);
    return P * r * f / (f - 1);
  }
  // Full monthly schedule. extra/lump simulate prepayment (goes to principal).
  function schedule(P, annualRate, months, extra, lump, lumpMonth) {
    var r = annualRate / 1200;
    var emi = emiFor(P, annualRate, months);
    var balance = P, rows = [], totalInterest = 0, totalPaid = 0;
    for (var m = 1; m <= months && balance > 0.005; m++) {
      var interest = balance * r;
      var pay = emi + (extra || 0) + (m === lumpMonth ? (lump || 0) : 0);
      var principal = pay - interest;
      if (principal >= balance) { principal = balance; pay = principal + interest; }
      balance -= principal;
      totalInterest += interest; totalPaid += pay;
      rows.push({ month: m, principal: principal, interest: interest, payment: pay, balance: Math.max(balance, 0) });
    }
    return { emi: emi, rows: rows, totalInterest: totalInterest, totalPaid: totalPaid, monthsTaken: rows.length };
  }

  /* ---------- state ---------- */
  var PRESETS = {
    home:      { amount: 5000000, rate: 8.5,  years: 20, note: "Indicative starting point — always enter the exact rate your bank offered." },
    car:       { amount: 800000,  rate: 9.5,  years: 7,  note: "Car loans usually run 3–7 years. Watch the total interest, not just the EMI." },
    personal:  { amount: 500000,  rate: 13.5, years: 5,  note: "Personal loans are the priciest money here — shorter is almost always better." },
    education: { amount: 1500000, rate: 10.5, years: 10, note: "Education loans often have a moratorium while you study — this assumes EMIs start now." }
  };
  var view = "yearly", showAll = false;
  var displayedEmi = 0, emiAnim = null, lastResult = null;

  function readState() {
    return {
      amount: clamp(num("amountNum", 5000000), 1000, 50000000),
      rate: clamp(num("rateNum", 8.5), 0, 36),
      years: clamp(Math.round(num("tenureNum", 20)), 1, 30),
      extra: clamp(num("extraNum", 0), 0, 1000000),
      lump: clamp(num("lumpNum", 0), 0, 50000000),
      lumpMonth: clamp(Math.round(num("lumpMonth", 12)), 1, 360),
      income: clamp(num("incomeNum", 0), 0, 100000000),
      rateB: clamp(num("rateB", 9.1), 0, 36),
      yearsB: clamp(Math.round(num("tenureB", 20)), 1, 30),
      start: $("startDate").value
    };
  }

  /* ---------- range fill ---------- */
  function paintRange(el) {
    var pct = (el.value - el.min) / (el.max - el.min) * 100;
    el.style.setProperty("--fill", clamp(pct, 0, 100) + "%");
  }
  function paintAllRanges() {
    document.querySelectorAll('input[type="range"]').forEach(paintRange);
  }

  /* ---------- EMI count-up ---------- */
  function animateEmi(target) {
    if (reduced) { displayedEmi = target; $("emiValue").textContent = Math.round(target).toLocaleString("en-IN"); return; }
    if (emiAnim) cancelAnimationFrame(emiAnim);
    var from = displayedEmi, start = null, dur = 480;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      displayedEmi = from + (target - from) * eased;
      $("emiValue").textContent = Math.round(displayedEmi).toLocaleString("en-IN");
      if (p < 1) emiAnim = requestAnimationFrame(step);
    }
    emiAnim = requestAnimationFrame(step);
  }

  /* ---------- render ---------- */
  function render() {
    var s = readState();
    var months = s.years * 12;
    var base = schedule(s.amount, s.rate, months, 0, 0, 0);
    var smart = schedule(s.amount, s.rate, months, s.extra, s.lump, s.lumpMonth);
    lastResult = { state: s, base: base, smart: smart };
    paintAllRanges();

    /* labels */
    $("amountWords").textContent = words(s.amount);
    $("tenureWords").textContent = months + " monthly EMIs";
    $("rateHint").textContent =
      s.rate <= 9 ? "Typical home-loan zone" :
      s.rate <= 11 ? "Car / education zone" :
      s.rate <= 16 ? "Personal-loan zone — pricey" : "Very expensive money ⚠";

    /* headline result */
    animateEmi(base.emi);
    $("payoffLine").textContent = "for " + durationLabel(months) + " · last EMI " + monthLabel(s.start, months - 1);
    $("principalTotal").textContent = fmt(s.amount);
    $("interestTotal").textContent = fmt(base.totalInterest);
    $("payableTotal").textContent = fmt(base.totalPaid);
    var share = base.totalPaid > 0 ? base.totalInterest / base.totalPaid : 0;
    $("interestShare").textContent = Math.round(share * 100) + "%";

    /* donut */
    var C = 2 * Math.PI * 74, gap = 6;
    var pLen = Math.max((1 - share) * C - gap, 0.1);
    var iLen = Math.max(share * C - gap, 0.1);
    var dp = $("donutPrincipal"), di = $("donutInterest");
    dp.style.strokeDasharray = pLen + " " + (C - pLen);
    dp.style.strokeDashoffset = "0";
    di.style.strokeDasharray = iLen + " " + (C - iLen);
    di.style.strokeDashoffset = "-" + (pLen + gap);

    /* insight */
    var per100 = s.amount > 0 ? base.totalInterest / s.amount * 100 : 0;
    var firstYearInterest = base.rows.slice(0, 12).reduce(function (a, r) { return a + r.interest; }, 0);
    var firstYearPaid = base.rows.slice(0, 12).reduce(function (a, r) { return a + r.payment; }, 0);
    var fyShare = firstYearPaid > 0 ? Math.round(firstYearInterest / firstYearPaid * 100) : 0;
    $("insight").innerHTML =
      "For every <b>₹100</b> you borrow, you hand back <b>₹" + Math.round(100 + per100) + "</b>. " +
      "In year one, <b>" + fyShare + "%</b> of your EMIs is pure interest — that's why early prepayment hits hardest.";

    /* affordability */
    var box = $("affordBox");
    if (s.income > 0) {
      box.hidden = false;
      var pct = base.emi / s.income * 100;
      $("affordPct").textContent = Math.round(pct) + "% of income";
      var fill = $("affordFill");
      fill.style.width = clamp(pct, 0, 100) + "%";
      fill.style.background = pct <= 30 ? "var(--good)" : pct <= 40 ? "var(--warn)" : "var(--bad)";
      $("affordMsg").textContent =
        pct <= 30 ? "Comfortable zone. Most lenders smile under 40% — you're well inside it." :
        pct <= 40 ? "Manageable, but tight if other EMIs exist. The 40% line is where lenders start frowning." :
        "Heavy. Above 40% of income, one bad month can break the plan — consider a longer tenure or smaller loan.";
    } else {
      box.hidden = true;
    }

    /* prepayment */
    var saved = Math.max(base.totalInterest - smart.totalInterest, 0);
    var monthsSaved = Math.max(base.monthsTaken - smart.monthsTaken, 0);
    $("extraHint").textContent = base.emi > 0 && s.extra > 0
      ? "= " + Math.round(s.extra / base.emi * 100) + "% over your EMI" : "";
    $("savedInterest").textContent = saved > 0 ? fmtShort(saved) : "₹0";
    $("savedTime").textContent = monthsSaved > 0 ? durationLabel(monthsSaved) : "—";
    $("newPayoff").textContent = monthLabel(s.start, smart.monthsTaken - 1);
    var badge = $("saveBadge");
    if (saved > 0) {
      badge.hidden = false;
      badge.textContent = "You save " + fmtShort(saved) + " 🎉";
    } else { badge.hidden = true; }
    var maxPaid = Math.max(base.totalPaid, 1);
    $("barPlain").style.width = (base.totalPaid / maxPaid * 100) + "%";
    $("barSmart").style.width = (smart.totalPaid / maxPaid * 100) + "%";
    $("barPlainVal").textContent = fmtShort(base.totalPaid);
    $("barSmartVal").textContent = fmtShort(smart.totalPaid);

    /* compare */
    var monthsB = s.yearsB * 12;
    var offerB = schedule(s.amount, s.rateB, monthsB, 0, 0, 0);
    $("offerAEmi").innerHTML = fmt(base.emi) + " <small>/ month</small>";
    $("offerARate").textContent = s.rate + "%";
    $("offerATenure").textContent = durationLabel(months);
    $("offerAInterest").textContent = fmt(base.totalInterest);
    $("offerBEmi").innerHTML = fmt(offerB.emi) + " <small>/ month</small>";
    $("offerBInterest").textContent = fmt(offerB.totalInterest);
    var diff = base.totalInterest - offerB.totalInterest;
    var offers = document.querySelectorAll(".offer");
    offers[0].classList.toggle("winner", diff < -1);
    offers[1].classList.toggle("winner", diff > 1);
    $("verdict").innerHTML =
      Math.abs(diff) <= 1 ? "Dead heat — dono offers ek jaise hain. Pick the bank with lower fees and friendlier prepayment terms." :
      diff > 0 ? "<b>Offer B wins</b> by <b>" + fmt(diff) + "</b> in total interest" +
        (offerB.emi > base.emi ? " — even though its EMI is " + fmt(offerB.emi - base.emi) + " higher each month." : ".") :
        "<b>Offer A wins</b> by <b>" + fmt(-diff) + "</b> in total interest" +
        (base.emi > offerB.emi ? " — even though its EMI is " + fmt(base.emi - offerB.emi) + " higher each month." : ".");

    renderSchedule(s, base);
  }

  function yearlyRows(base) {
    var out = [];
    for (var i = 0; i < base.rows.length; i += 12) {
      var chunk = base.rows.slice(i, i + 12);
      out.push({
        label: "Year " + (i / 12 + 1),
        principal: chunk.reduce(function (a, r) { return a + r.principal; }, 0),
        interest: chunk.reduce(function (a, r) { return a + r.interest; }, 0),
        balance: chunk[chunk.length - 1].balance
      });
    }
    return out;
  }

  function renderSchedule(s, base) {
    var years = yearlyRows(base);
    /* balance chart */
    var chart = $("balanceChart");
    chart.innerHTML = "";
    years.forEach(function (y, i) {
      var col = document.createElement("div");
      col.className = "col";
      col.style.height = Math.max(y.balance / s.amount * 100, 1.5) + "%";
      col.style.animationDelay = Math.min(i, 20) * 35 + "ms";
      col.title = y.label + ": " + fmt(y.balance) + " left";
      chart.appendChild(col);
    });
    $("chartCaption").textContent = "Balance left after each year — starts at " + fmtShort(s.amount) + ", ends at ₹0 in " + monthLabel(s.start, base.monthsTaken - 1) + ".";

    /* table */
    var body = $("scheduleBody");
    body.innerHTML = "";
    $("thPeriod").textContent = view === "yearly" ? "Year" : "Month";
    var rows = view === "yearly" ? years : base.rows.map(function (r) {
      return { label: monthLabel(s.start, r.month - 1), principal: r.principal, interest: r.interest, balance: r.balance };
    });
    var limit = (view === "monthly" && !showAll) ? 24 : rows.length;
    rows.slice(0, limit).forEach(function (r) {
      var tr = document.createElement("tr");
      var pctLeft = clamp(r.balance / s.amount * 100, 0, 100);
      tr.innerHTML =
        "<td>" + r.label + '<span class="mini-bar"><i style="width:' + pctLeft + '%"></i></span></td>' +
        "<td>" + fmt(r.principal) + "</td>" +
        "<td>" + fmt(r.interest) + "</td>" +
        "<td>" + fmt(r.balance) + "</td>";
      body.appendChild(tr);
    });
    var btn = $("showAllBtn");
    if (view === "monthly" && rows.length > 24) {
      btn.hidden = false;
      btn.textContent = showAll ? "Show first 24 months" : "Show all " + rows.length + " months";
    } else { btn.hidden = true; }
  }

  /* ---------- wiring: slider <-> number pairs ---------- */
  function pair(rangeId, numId) {
    var range = $(rangeId), input = $(numId);
    range.addEventListener("input", function () { input.value = range.value; render(); });
    input.addEventListener("input", function () {
      var v = parseFloat(input.value);
      if (isFinite(v)) range.value = clamp(v, parseFloat(range.min), parseFloat(range.max));
      render();
    });
  }
  pair("amountRange", "amountNum");
  pair("rateRange", "rateNum");
  pair("tenureRange", "tenureNum");
  pair("extraRange", "extraNum");
  ["lumpNum", "lumpMonth", "incomeNum", "rateB", "tenureB", "startDate"].forEach(function (id) {
    $(id).addEventListener("input", render);
    $(id).addEventListener("change", render);
  });

  document.querySelectorAll(".chips button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      $("amountNum").value = btn.getAttribute("data-val");
      $("amountRange").value = btn.getAttribute("data-val");
      render();
    });
  });

  document.querySelectorAll(".preset").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".preset").forEach(function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      var p = PRESETS[btn.getAttribute("data-preset")];
      $("amountNum").value = p.amount; $("amountRange").value = p.amount;
      $("rateNum").value = p.rate; $("rateRange").value = p.rate;
      $("tenureNum").value = p.years; $("tenureRange").value = p.years;
      $("presetNote").textContent = p.note;
      render();
      toast(btn.textContent.trim() + " preset loaded");
    });
  });

  document.querySelectorAll(".seg-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".seg-btn").forEach(function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      view = btn.getAttribute("data-view");
      showAll = false;
      render();
    });
  });
  $("showAllBtn").addEventListener("click", function () { showAll = !showAll; render(); });

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------- copy summary ---------- */
  $("copyBtn").addEventListener("click", function () {
    if (!lastResult) return;
    var s = lastResult.state, b = lastResult.base;
    var text =
      "EMI Planner summary\n" +
      "Loan: " + fmt(s.amount) + " at " + s.rate + "% for " + durationLabel(s.years * 12) + "\n" +
      "Monthly EMI: " + fmt(b.emi) + "\n" +
      "Total interest: " + fmt(b.totalInterest) + "\n" +
      "Total repayable: " + fmt(b.totalPaid) + "\n" +
      "Last EMI: " + monthLabel(s.start, b.monthsTaken - 1);
    function done() { toast("Summary copied 📋"); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); }
      catch (e) { toast("Copy blocked by browser — screenshot it instead"); }
      document.body.removeChild(ta);
    }
  });

  /* ---------- CSV ---------- */
  $("csvBtn").addEventListener("click", function () {
    if (!lastResult) return;
    var s = lastResult.state;
    var lines = ["Month,Date,EMI,Principal,Interest,Balance left"];
    lastResult.base.rows.forEach(function (r) {
      lines.push([r.month, monthLabel(s.start, r.month - 1),
        Math.round(r.payment), Math.round(r.principal), Math.round(r.interest), Math.round(r.balance)].join(","));
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "emi-schedule.csv";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    toast("Schedule downloaded ⬇️");
  });

  /* ---------- saved scenarios ---------- */
  var KEY = "emiDostScenarios";
  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; }
    catch (e) { return []; }
  }
  function storeSaved(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
  }
  function renderSaved() {
    var list = loadSaved();
    var wrap = $("savedList");
    wrap.innerHTML = "";
    $("savedEmpty").hidden = list.length > 0;
    list.forEach(function (item, idx) {
      var emi = emiFor(item.amount, item.rate, item.years * 12);
      var totalInterest = emi * item.years * 12 - item.amount;
      var div = document.createElement("div");
      div.className = "saved-item";
      div.innerHTML =
        '<div class="grow"><b></b><p>' + fmt(item.amount) + " · " + item.rate + "% · " +
          durationLabel(item.years * 12) + " · interest " + fmtShort(totalInterest) + "</p></div>" +
        '<span class="saved-emi">' + fmt(emi) + '<small style="font-size:12px;color:var(--muted)">/mo</small></span>' +
        '<span class="mini-actions"><button type="button" class="mini-btn" data-act="load">Load</button>' +
        '<button type="button" class="mini-btn danger" data-act="del">Delete</button></span>';
      div.querySelector("b").textContent = item.name;
      div.querySelector('[data-act="load"]').addEventListener("click", function () {
        $("amountNum").value = item.amount; $("amountRange").value = clamp(item.amount, 10000, 20000000);
        $("rateNum").value = item.rate; $("rateRange").value = clamp(item.rate, 5, 24);
        $("tenureNum").value = item.years; $("tenureRange").value = item.years;
        render();
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
        toast("Loaded “" + item.name + "”");
      });
      div.querySelector('[data-act="del"]').addEventListener("click", function () {
        var next = loadSaved(); next.splice(idx, 1); storeSaved(next); renderSaved();
        toast("Scenario deleted");
      });
      wrap.appendChild(div);
    });
  }
  $("saveBtn").addEventListener("click", function () {
    var s = readState();
    var list = loadSaved();
    var name = words(s.amount) + " @ " + s.rate + "% · " + s.years + " yrs";
    list.unshift({ name: name, amount: s.amount, rate: s.rate, years: s.years });
    storeSaved(list.slice(0, 12));
    renderSaved();
    toast("Scenario saved 🗂️");
  });

  /* ---------- theme ---------- */
  function applyTheme(dark) {
    document.body.classList.toggle("dark", dark);
    try { localStorage.setItem("emiDostTheme", dark ? "dark" : "light"); } catch (e) {}
  }
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("emiDostTheme"); } catch (e) {}
  if (savedTheme === "dark" || (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.body.classList.add("dark");
  }
  $("themeBtn").addEventListener("click", function () {
    applyTheme(!document.body.classList.contains("dark"));
  });

  /* ---------- reveal + progress ---------- */
  var items = document.querySelectorAll(".reveal");
  if (reduced || !("IntersectionObserver" in window)) {
    items.forEach(function (el) { el.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add("in"); io.unobserve(entry.target); }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -4% 0px" });
    items.forEach(function (el) { io.observe(el); });
  }
  var bar = $("progress"), ticking = false;
  function updateBar() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = "scaleX(" + (max > 0 ? clamp(window.scrollY / max, 0, 1) : 0) + ")";
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(updateBar); }
  }, { passive: true });

  /* ---------- init ---------- */
  var now = new Date();
  $("startDate").value = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  render();
  renderSaved();
  updateBar();
})();
