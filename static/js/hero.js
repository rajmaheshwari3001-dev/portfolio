/* ==========================================================================
   hero.js — cinematic boot, typewriters, background-video gate
   The hero is fully legible with JavaScript disabled; everything here is
   enhancement layered on top of static markup.
   ========================================================================== */
(function () {
    'use strict';

    var RM = window.RM = window.RM || {};

    /* ----------------------------------------------------------------------
       Boot sequence. Fast, non-blocking reveal so counters & interactions start
       immediately as the curtain lifts (~600ms first visit, instant repeat).
       ---------------------------------------------------------------------- */
    var BOOT_LINES = ['RAJ.M // STUDIO', 'SYSTEM READY'];

    function boot() {
        var loader = RM.$('#loader');
        var typing = RM.$('#loader-typing');

        var seen = false;
        try { seen = !!window.sessionStorage.getItem('hasLoadedBefore'); } catch (e) {}

        function finishBoot() {
            if (typeof RM.markBooted === 'function') RM.markBooted();
            else document.documentElement.classList.add('is-booted');
            try { window.sessionStorage.setItem('hasLoadedBefore', 'true'); } catch (e) {}
        }

        if (!loader || seen || RM.reduced()) {
            finishBoot();
            return;
        }

        var i = 0;
        function nextLine() {
            if (i >= BOOT_LINES.length) {
                RM.after('boot', finishBoot, 160);
                return;
            }
            RM.txt(typing, BOOT_LINES[i]);
            i += 1;
            RM.after('boot', nextLine, 260);
        }
        RM.after('boot', nextLine, 80);
    }

    /* ----------------------------------------------------------------------
       Typewriter. Text is written with textContent; the caret is a sibling
       element, never injected markup.
       ---------------------------------------------------------------------- */
    function typewriter(host, phrases, startDelay, scope) {
        if (!host) return;

        var textNode = RM.el('span', 'type-text');
        var caret = RM.el('span', 'type-caret');
        caret.setAttribute('aria-hidden', 'true');
        RM.clear(host);
        host.appendChild(textNode);
        host.appendChild(caret);

        /* Reduced motion: show the first phrase in full and stop. */
        if (RM.reduced()) {
            RM.txt(textNode, phrases[0]);
            caret.style.display = 'none';
            return;
        }

        var phrase = 0;
        var chars = 0;
        var deleting = false;

        function tick() {
            var current = phrases[phrase];
            chars += deleting ? -1 : 1;
            RM.txt(textNode, current.slice(0, chars));

            var delay = deleting ? 45 : 95;
            if (!deleting && chars === current.length) {
                delay = 2100;
                deleting = true;
            } else if (deleting && chars === 0) {
                deleting = false;
                phrase = (phrase + 1) % phrases.length;
                delay = 480;
            }
            RM.after(scope, tick, delay);
        }
        RM.after(scope, tick, startDelay);
    }

    /* ----------------------------------------------------------------------
       Background video. The head probe decides capability; here we honour it
       and pause whenever the tab is hidden so a background tab costs nothing.
       ---------------------------------------------------------------------- */
    function videoGate(scope) {
        var video = RM.$('#hero-bg-video');
        if (!video) return;

        var enabled = document.documentElement.dataset.video === 'on';
        if (!enabled) {
            video.removeAttribute('autoplay');
            video.removeAttribute('src');
            if (!video.paused) video.pause();
            return;
        }
        if (!video.getAttribute('src') && video.dataset.src) {
            video.src = video.dataset.src;
            video.play().catch(function () {});
        }
        RM.on(scope, document, 'visibilitychange', function () {
            if (document.hidden) video.pause();
            else video.play().catch(function () {});
        });
    }

    RM.initHero = function (scope) {
        typewriter(
            RM.$('#hero-typewriter'),
            ['INTELLIGENT\nSYSTEMS.', 'SOFTWARE WITH\nDATA.', 'IDEAS INTO\nCODE.'],
            900,
            scope
        );
        typewriter(
            RM.$('#contact-typewriter'),
            ['OPPORTUNITIES.', 'COLLABORATIONS.', 'FREELANCE WORK.', 'NEW IDEAS.'],
            400,
            scope
        );
        videoGate(scope);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { boot(); }, { once: true });
    } else {
        boot();
    }
})();
