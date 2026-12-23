/* ==========================================================================
   motion.js — scroll reveals and counters
   Reveals are IntersectionObserver + CSS transitions: one mechanism, no
   dependency, and identical with or without GSAP. Counters run once.
   ========================================================================== */
(function () {
    'use strict';

    var RM = window.RM = window.RM || {};

    var REVEAL_SELECTOR = [
        '.scroll-fade-up', '.scroll-fade-right', '.scroll-fade-left',
        '.scroll-scale', '.scroll-slide-up', '.scroll-draw-line',
        '.scroll-blur-in', '.scroll-rotate-in', '.animated-come-from'
    ].join(', ');

    function initReveals(scope) {
        var targets = RM.$$(REVEAL_SELECTOR).filter(function (el) {
            return !el.classList.contains('is-visible');
        });
        if (!targets.length) return;

        if (!('IntersectionObserver' in window)) {
            targets.forEach(function (el) { el.classList.add('is-visible'); });
            return;
        }

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.01, rootMargin: '0px 0px 140px 0px' });

        targets.forEach(function (el) { io.observe(el); });
        RM.observe(scope, io);
    }

    function initCounters(scope) {
        var counters = RM.$$('.animated-counter').filter(function (el) {
            return el.dataset.animated !== 'true';
        });
        if (!counters.length) return;

        function run(el) {
            if (el.dataset.animated === 'true') return;

            var target = parseFloat(el.getAttribute('data-target')) || 0;
            /* Zero is the server-rendered placeholder data.js later replaces.
               Wait for data.js rather than locking animated=true on 0. */
            if (!target) {
                el.setAttribute('data-text', '0');
                RM.txt(el, '0');
                return;
            }

            el.dataset.animated = 'true';
            var startAnim = function () {
                var glitch = el.classList.contains('glitch-text');
                if (glitch) el.classList.add('is-glitching');
                RM.animateValue(el, target, 950, {
                    from: 0,
                    decimals: parseInt(el.getAttribute('data-decimals'), 10) || 0,
                    comma: el.getAttribute('data-comma') === 'true',
                    suffix: el.getAttribute('data-suffix') || ''
                });
                if (glitch) {
                    RM.after(scope, function () { el.classList.remove('is-glitching'); }, 1000);
                }
            };
            if (typeof RM.whenBooted === 'function') RM.whenBooted(startAnim);
            else startAnim();
        }

        function checkVisible() {
            counters.forEach(function (el) {
                if (el.dataset.animated === 'true') return;
                var box = el.closest('.about-bento-item, .lc-stat-box, .neural-rings-container') || el;
                var rect = box.getBoundingClientRect();
                if (rect.top < window.innerHeight * 1.05 && rect.bottom > 0) {
                    run(el);
                }
            });
        }

        // Tactile live interaction: hovering or clicking replays calibration cleanly.
        counters.forEach(function (el) {
            var card = el.closest('.about-bento-item, .lc-stat-box, .neural-rings-container');
            if (!card) return;
            var lastPulse = 0;

            function replay(full) {
                if (RM.reduced()) return;
                var now = Date.now();
                if (!full && now - lastPulse < 260) return;
                var target = parseFloat(el.getAttribute('data-target')) || 0;
                if (target < 1) return;
                lastPulse = now;
                el.dataset.animated = 'true';
                var startFrom = full ? 0 : Math.max(0, Math.floor(target * 0.68));
                RM.animateValue(el, target, full ? 820 : 520, {
                    from: startFrom,
                    decimals: parseInt(el.getAttribute('data-decimals'), 10) || 0,
                    comma: el.getAttribute('data-comma') === 'true',
                    suffix: el.getAttribute('data-suffix') || ''
                });
            }

            RM.on(scope, card, 'mouseenter', function () { replay(false); });
            if (!card.matches('a')) {
                RM.on(scope, card, 'click', function () { replay(true); });
            }
        });

        if (!('IntersectionObserver' in window)) {
            counters.forEach(run);
            return;
        }

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    run(entry.target);
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.01, rootMargin: '0px 0px 100px 0px' });

        counters.forEach(function (el) {
            var box = el.closest('.about-bento-item, .lc-stat-box, .neural-rings-container') || el;
            var rect = box.getBoundingClientRect();
            if (rect.top < window.innerHeight * 1.05 && rect.bottom > 0) {
                run(el);
            } else {
                io.observe(el);
            }
        });
        RM.observe(scope, io);
        RM.on(scope, window, 'scroll', checkVisible, { passive: true });
        if (typeof RM.whenBooted === 'function') RM.whenBooted(checkVisible);
    }

    /* GSAP owns exactly one thing: depth parallax on the hero light plane.
       Nothing else animates through it, so ownership never overlaps CSS. */
    function initParallax(scope) {
        if (!RM.cap.gsap || RM.reduced()) return;
        var light = RM.$('.hero-light');
        var hero = RM.$('#hero');
        if (!light || !hero) return;

        window.gsap.registerPlugin(window.ScrollTrigger);
        var tween = window.gsap.to(light, {
            yPercent: 18,
            opacity: 0.35,
            ease: 'none',
            scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true }
        });
        RM.observe(scope, { disconnect: function () {
            if (tween && tween.scrollTrigger) tween.scrollTrigger.kill();
            if (tween) tween.kill();
        } });
    }

    RM.initMotion = function (scope) {
        initReveals(scope);
        initCounters(scope);
        initParallax(scope);
    };
})();
