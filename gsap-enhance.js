/* UNIQUE ANIMATION: Bank Passbook — cover opens (page-turn from the bound
   left edge), pages settle in, the EMI lands like a bank stamp.
   Safe: no-op without GSAP / reduced-motion, never hides content in CSS,
   transform/opacity only, all inline props cleared afterwards. */
(function () {
  "use strict";
  if (window.__uniqueAnimDone) return;
  window.__uniqueAnimDone = true;
  var gsap = window.gsap;
  if (!gsap) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var hasST = typeof window.ScrollTrigger !== "undefined";
  if (hasST) gsap.registerPlugin(window.ScrollTrigger);

  function visible(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  var CLEAR = "transform,opacity,visibility,transformOrigin";

  function run() {
    /* top spine strip drops in flat, like the book being set on the desk */
    var header = document.querySelector(".topbar,header");
    if (header && visible(header)) {
      gsap.from(header, { y: -14, autoAlpha: 0, duration: 0.45, ease: "power2.out", clearProps: CLEAR });
    }

    /* hero = passbook cover opening from its bound (left) edge */
    var hero = document.querySelector(".hero");
    if (hero && visible(hero)) {
      gsap.from(hero, {
        rotationY: -9, x: -16, autoAlpha: 0,
        transformOrigin: "left center", transformPerspective: 1100,
        duration: 0.85, ease: "power3.out", clearProps: CLEAR
      });
      var bits = [].slice.call(
        hero.querySelectorAll(".eyebrow,h1,.sub,.presets,.preset-note")
      ).filter(visible);
      if (bits.length) {
        gsap.from(bits, {
          y: 12, autoAlpha: 0, duration: 0.55, stagger: 0.09,
          delay: 0.18, ease: "power2.out", clearProps: CLEAR
        });
      }
    }

    /* the EMI amount stamps down: oversized + askew, thuds into place.
       CSS keeps its final -1.3deg tilt once inline props clear. */
    var emi = document.querySelector(".emi");
    if (emi && visible(emi)) {
      gsap.fromTo(emi,
        { scale: 1.55, rotation: -6, autoAlpha: 0 },
        { scale: 1, rotation: -1.3, autoAlpha: 1, duration: 0.38, delay: 0.55,
          ease: "power4.in", clearProps: CLEAR });
    }

    /* preset tabs / buttons get a small stamp-press on tap */
    [].slice.call(document.querySelectorAll(".preset,.btn,.seg-btn,.chips button")).forEach(function (el) {
      el.addEventListener("click", function () {
        gsap.fromTo(el, { scale: 0.93 }, { scale: 1, duration: 0.32, ease: "back.out(2.2)", clearProps: CLEAR });
      });
    });

    /* each page (card / faq) turns in from the bound edge on scroll */
    if (hasST) {
      var targets = [].slice.call(
        document.querySelectorAll(".card,.faq details")
      ).filter(function (el) {
        return visible(el) && !(hero && hero.contains(el)) &&
               !el.closest("[hidden],.modal,.sheet,dialog");
      });
      targets = targets.filter(function (el, i) {
        return !targets.some(function (o, j) { return j !== i && o.contains(el); });
      });
      if (targets.length) {
        gsap.set(targets, {
          rotationY: -6, x: -20, autoAlpha: 0,
          transformOrigin: "left center", transformPerspective: 1100
        });
        window.ScrollTrigger.batch(targets, {
          start: "top 94%", once: true,
          onEnter: function (batch) {
            gsap.to(batch, {
              rotationY: 0, x: 0, autoAlpha: 1, duration: 0.7,
              stagger: 0.1, ease: "power3.out", overwrite: true, clearProps: CLEAR
            });
          }
        });
        /* safety net: nothing may stay hidden if a trigger never fires */
        setTimeout(function () {
          targets.forEach(function (el) {
            if (gsap.getProperty(el, "opacity") === 0) gsap.set(el, { clearProps: CLEAR });
          });
        }, 3500);
      }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();
