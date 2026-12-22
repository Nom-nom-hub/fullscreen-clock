(function () {
  "use strict";

  // ---------- Live hero clock ----------
  var timeEl = document.getElementById("hero-time");
  var dateEl = document.getElementById("hero-date");
  var tzEl = document.getElementById("hero-tz");
  var pctEl = document.getElementById("hero-pct");
  var barEl = document.getElementById("hero-bar");

  var dateFmt;
  try {
    dateFmt = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  } catch (e) {
    dateFmt = null;
  }

  // City name from the browser's timezone, e.g. "America/New_York" -> "NEW YORK"
  function tzLabel() {
    var tz = "UTC";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) {}
    var city = tz.split("/").pop().replace(/_/g, " ").toUpperCase();
    var offMin = -new Date().getTimezoneOffset();
    var sign = offMin >= 0 ? "+" : "-";
    var abs = Math.abs(offMin);
    var hh = String(Math.floor(abs / 60)).padStart(2, "0");
    var mm = String(abs % 60).padStart(2, "0");
    return city + " · UTC" + sign + hh + ":" + mm;
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function tick() {
    var now = new Date();
    var h = now.getHours();
    var m = now.getMinutes();
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    // 12-hour display with a blinking colon, matching the Minimal preset
    if (timeEl) {
      timeEl.innerHTML = h12 + '<span class="colon">:</span>' + pad(m);
    }
    if (dateEl && dateFmt) {
      dateEl.textContent = dateFmt.format(now).toUpperCase();
    }
    // Day progress: percent of the day elapsed
    var secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    var pct = Math.round((secs / 86400) * 100);
    if (pctEl) pctEl.textContent = pct + "%";
    if (barEl) barEl.style.width = pct + "%";
  }

  if (tzEl) tzEl.textContent = tzLabel();
  tick();
  setInterval(tick, 1000);

  // ---------- Cursor glow ----------
  var glow = document.querySelector(".glow");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (glow && !reduce) {
    window.addEventListener("pointermove", function (e) {
      glow.style.setProperty("--mx", e.clientX + "px");
      glow.style.setProperty("--my", e.clientY + "px");
    }, { passive: true });
  }

  // ---------- Reveal on scroll ----------
  var reveals = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window) || reduce) {
    for (var i = 0; i < reveals.length; i++) reveals[i].classList.add("in");
    return;
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        var el = entry.target;
        // Stagger cards a little when several enter together
        var siblings = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
        var delay = Math.min(siblings % 4, 3) * 90;
        setTimeout(function () { el.classList.add("in"); }, delay);
        io.unobserve(el);
      }
    });
  }, { threshold: 0.14, rootMargin: "0px 0px -40px 0px" });

  reveals.forEach(function (el) { io.observe(el); });
})();
