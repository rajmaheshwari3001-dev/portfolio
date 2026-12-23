/* ==========================================================================
   features.js — the interactive layer visitors actually touch
   Terminal, skill network, card tilt, neural schematic, bottom-nav
   indicator, in-page anchors and the command palette.

   Two rules govern everything here:
     1. Nothing is written with innerHTML. Command output and palette labels
        are text nodes, so a visitor typing `<img onerror>` into the terminal
        gets text back, not markup.
     2. Every handler is registered against a scope so router.js can tear it
        down on a page swap. The palette is the one exception: it lives
        outside #swup, is built once, and belongs to the 'shell' scope.
   ========================================================================== */
(function () {
    'use strict';

    var RM = window.RM = window.RM || {};
    var SHELL = 'shell';

    /* ----------------------------------------------------------------------
       Navigation. router.js owns the real implementation; this keeps the
       features usable if routing never initialised.
       ---------------------------------------------------------------------- */
    function goTo(href) {
        if (typeof RM.navigate === 'function') { RM.navigate(href); return; }
        window.location.assign(href);
    }

    /* The fixed nav overlaps the top of every section; anchors land under it
       unless the scroll is offset by the same amount. */
    function navOffset() {
        var raw = getComputedStyle(document.documentElement).getPropertyValue('--nav-height');
        var px = parseInt(raw, 10);
        return isNaN(px) ? 0 : px + 16;
    }
    RM.navOffset = navOffset;

    function finePointer() {
        return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    }

    /* ----------------------------------------------------------------------
       In-page anchors. getElementById, never querySelector(hash): a section
       id that happens to start with a digit is an invalid CSS selector and
       would throw on every click.
       ---------------------------------------------------------------------- */
    function initAnchors(scope) {
        RM.on(scope, document, 'click', function (event) {
            if (event.defaultPrevented || event.button !== 0) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

            var link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
            if (!link) return;

            var hash = link.getAttribute('href');
            if (!hash || hash === '#') return;

            var target = document.getElementById(hash.slice(1));
            if (!target) return;

            event.preventDefault();
            RM.scrollTo(target, { offset: -navOffset() });
            if (window.history && history.replaceState) {
                history.replaceState(null, '', hash);
            }
        });
    }

    /* ----------------------------------------------------------------------
       Navigation state. The navs live outside #swup, so a page swap leaves
       them pointing at the previous route unless something re-syncs them.
       ---------------------------------------------------------------------- */
    function routePath(href) {
        return (href || '').split('#')[0].split('?')[0] || '/';
    }

    RM.syncNavLinks = function (pathname) {
        var path = routePath(pathname || window.location.pathname);

        /* Both navs carry a link for the current route and each is the visible
           one at its own breakpoint, so both get marked. */
        RM.$$('#desktop-top-nav .nav-link, #mobile-bottom-nav .bottom-nav-link').forEach(function (link) {
            var isActive = routePath(link.getAttribute('href')) === path;
            link.classList.toggle('active', isActive);
            if (isActive) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });

        RM.placeNavIndicator();
    };

    /* The indicator is positioned, not transformed, because its width has to
       follow the link it sits behind. */
    RM.placeNavIndicator = function () {
        var nav = RM.$('#mobile-bottom-nav');
        var indicator = nav ? RM.$('.nav-indicator', nav) : null;
        if (!nav || !indicator) return;

        var link = RM.$('.bottom-nav-link.active', nav) || RM.$('.bottom-nav-link', nav);
        if (!link) { indicator.style.opacity = '0'; return; }

        if (!link.offsetWidth) { indicator.style.opacity = '0'; return; }

        indicator.style.opacity = '1';
        indicator.style.width = link.offsetWidth + 'px';
        indicator.style.left = link.offsetLeft + 'px';
    };

    function initNav(scope) {
        RM.syncNavLinks();

        /* Sections only compete for the active state where a route holds more
           than one of them; elsewhere the server-rendered active link is right. */
        var chapters = RM.$$('#swup section.chapter[id]').filter(function (section) {
            return document.getElementById(section.id);
        });

        if (chapters.length > 1 && 'IntersectionObserver' in window) {
            var io = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    var anchor = RM.$('#desktop-top-nav .nav-link[href$="#' + entry.target.id + '"], ' +
                                        '#mobile-bottom-nav .bottom-nav-link[href$="#' + entry.target.id + '"]');
                    if (anchor) {
                        RM.$$('.nav-link, .bottom-nav-link').forEach(function (l) { l.classList.remove('active'); });
                        anchor.classList.add('active');
                        RM.placeNavIndicator();
                    }
                });
            }, { rootMargin: '-30% 0px -70% 0px', threshold: 0 });

            chapters.forEach(function (section) { io.observe(section); });
            RM.observe(scope, io);
        }

        RM.on(scope, window, 'resize', function () { RM.placeNavIndicator(); });
        /* Webfonts arriving late shift the links; re-measure once they settle. */
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(function () { RM.placeNavIndicator(); }).catch(function () {});
        }
    }

    /* ----------------------------------------------------------------------
       Skill network. Hovering a skill lights the groups it belongs to.
       ---------------------------------------------------------------------- */
    function initSkillNetwork(scope) {
        var nodes = RM.$$('.skill-node');
        if (!nodes.length) return;

        var line = RM.$('#skill-line');
        var network = RM.$('.skill-network');
        var readout = RM.$('#skill-connection-readout');
        if (network && !readout) {
            readout = RM.el('div', 'skill-readout');
            readout.id = 'skill-connection-readout';
            readout.setAttribute('aria-live', 'polite');
            RM.txt(readout, 'Hover or click any skill node to trace cross-domain dependencies.');
            network.appendChild(readout);
        }

        var pinnedNode = null;

        function clear(force) {
            if (!force && pinnedNode) {
                applyHighlight(pinnedNode);
                return;
            }
            nodes.forEach(function (node) { node.classList.remove('active-node'); node.classList.remove('is-pinned'); });
            if (line) line.style.opacity = '0';
            if (readout) RM.txt(readout, 'Hover or click any skill node to trace cross-domain dependencies.');
        }

        function applyHighlight(node) {
            nodes.forEach(function (n) { n.classList.remove('active-node'); });
            node.classList.add('active-node');
            var raw = node.getAttribute('data-connect') || '';
            var connects = raw ? raw.split(',') : [];
            nodes.forEach(function (other) {
                if (other === node) return;
                /* closest() returns null for a node outside a group; without
                   this guard one stray element breaks the whole handler. */
                var group = other.closest('.skill-group');
                if (!group || !group.id) return;
                if (connects.indexOf(group.id.replace('sg-', '')) !== -1) {
                    other.classList.add('active-node');
                }
            });

            if (line && network) {
                var rect = node.getBoundingClientRect();
                var host = network.getBoundingClientRect();
                line.style.top = (rect.top - host.top + rect.height / 2) + 'px';
                line.style.opacity = '1';
            }

            if (readout) {
                var label = node.textContent.trim();
                var targets = connects.map(function (c) { return c.toUpperCase(); }).join(' + ') || 'CORE';
                RM.txt(readout, (pinnedNode === node ? '[LOCKED] ' : '') + label + '  ->  connects with: ' + targets);
            }
        }

        nodes.forEach(function (node) {
            RM.on(scope, node, 'mouseenter', function () {
                applyHighlight(node);
            });
            RM.on(scope, node, 'mouseleave', function () { clear(false); });
            RM.on(scope, node, 'click', function () {
                if (pinnedNode === node) {
                    pinnedNode = null;
                    clear(true);
                } else {
                    pinnedNode = node;
                    nodes.forEach(function (n) { n.classList.remove('is-pinned'); });
                    node.classList.add('is-pinned');
                    applyHighlight(node);
                }
            });
            RM.on(scope, node, 'focus', function () { applyHighlight(node); });
            RM.on(scope, node, 'blur', function () { clear(false); });
        });
    }

    /* ----------------------------------------------------------------------
       Project card tilt. cinematic.css deliberately leaves .proj-visual's
       transform alone — this handler is the only writer.
       Writes are batched into one rAF per frame; a mousemove fires far more
       often than the display updates, and unbatched this reads layout on
       every event.
       ---------------------------------------------------------------------- */
    function initTilt(scope) {
        if (RM.reduced() || !finePointer()) return;

        var MAX_DEG = 8;

        RM.$$('.proj-visual').forEach(function (card) {
            var frame = null;
            var point = { x: 0, y: 0 };

            RM.on(scope, card, 'mousemove', function (event) {
                var rect = card.getBoundingClientRect();
                point.x = rect.width ? ((event.clientX - rect.left) / rect.width - 0.5) * 2 : 0;
                point.y = rect.height ? ((event.clientY - rect.top) / rect.height - 0.5) * 2 : 0;

                if (frame) return;
                frame = window.requestAnimationFrame(function () {
                    frame = null;
                    card.style.transform =
                        'perspective(1000px) rotateX(' + (-point.y * MAX_DEG).toFixed(2) + 'deg)' +
                        ' rotateY(' + (point.x * MAX_DEG).toFixed(2) + 'deg)';
                });
            });

            RM.on(scope, card, 'mouseleave', function () {
                if (frame) { window.cancelAnimationFrame(frame); frame = null; }
                /* The reset is eased; the tracking is not. Adding a permanent
                   transition would make the tilt lag behind the cursor. */
                card.style.transition = 'transform 420ms var(--ease-cinematic)';
                card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
                RM.after(scope, function () { card.style.transition = ''; }, 440);
            });
        });
    }

    /* ----------------------------------------------------------------------
       Neural schematic. The tooltip is a mouse-only flourish over a diagram
       whose column labels are already in the markup, so it is aria-hidden
       and nothing is lost by keyboard.
       ---------------------------------------------------------------------- */
    function initSchematic(scope) {
        var tooltip = RM.$('#nn-tooltip');
        var nodes = RM.$$('.node-circle[data-info]');
        if (!tooltip || !nodes.length) return;

        tooltip.setAttribute('aria-hidden', 'true');

        function show(node, event) {
            RM.txt(tooltip, node.getAttribute('data-info'));
            tooltip.classList.add('is-visible');
            move(event);
        }

        function move(event) {
            var pad = 14;
            var x = event.clientX + pad;
            var y = event.clientY + pad;
            var rect = tooltip.getBoundingClientRect();
            if (x + rect.width > window.innerWidth - 8) x = event.clientX - rect.width - pad;
            if (y + rect.height > window.innerHeight - 8) y = event.clientY - rect.height - pad;
            tooltip.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        }

        function hide() { tooltip.classList.remove('is-visible'); }

        function fireWave() {
            var cols = RM.$$('.nn-col');
            cols.forEach(function (col, idx) {
                RM.after(scope, function () {
                    var colNodes = RM.$$('.node-circle', col);
                    colNodes.forEach(function (n) { n.classList.add('is-firing'); });
                    RM.after(scope, function () {
                        colNodes.forEach(function (n) { n.classList.remove('is-firing'); });
                    }, 520);
                }, idx * 120);
            });
        }

        nodes.forEach(function (node) {
            RM.on(scope, node, 'mouseenter', function (event) { show(node, event); });
            RM.on(scope, node, 'mousemove', move);
            RM.on(scope, node, 'mouseleave', hide);
            RM.on(scope, node, 'click', fireWave);
        });
    }

    /* ----------------------------------------------------------------------
       Pointer spotlight tracking — gives bento cards tactile depth without
       triggering layout thrashing.
       ---------------------------------------------------------------------- */
    function initPointerGlow(scope) {
        if (RM.reduced() || !finePointer()) return;

        RM.$$('.hover-glow, .explore-card, .about-bento-item, .topic-chip-card').forEach(function (card) {
            var frame = null;
            var pos = { x: 0, y: 0 };

            RM.on(scope, card, 'mousemove', function (event) {
                var rect = card.getBoundingClientRect();
                pos.x = event.clientX - rect.left;
                pos.y = event.clientY - rect.top;
                if (frame) return;
                frame = window.requestAnimationFrame(function () {
                    frame = null;
                    card.style.setProperty('--mx', pos.x.toFixed(1) + 'px');
                    card.style.setProperty('--my', pos.y.toFixed(1) + 'px');
                });
            });
        });
    }

    /* ----------------------------------------------------------------------
       Terminal. Output is built from text nodes only: the echo line contains
       whatever the visitor typed, and that must never be parsed as HTML.
       ---------------------------------------------------------------------- */
    var HELP_LINES = [
        ['whoami', 'who is writing this'],
        ['skills', 'core toolkit'],
        ['projects', 'the work'],
        ['dashboard', 'live analytics charts'],
        ['journey', 'how it happened'],
        ['activity', 'live GitHub + LeetCode signal'],
        ['contact', 'start a conversation'],
        ['resume', 'the CV, rendered'],
        ['ls', 'list this system'],
        ['cat resume.txt', 'print the short version'],
        ['clear', 'wipe the screen'],
        ['help', 'this list']
    ];

    /* Command word -> where it takes you. Sections that now live on their own
       route are addressed by path, not by hash. */
    var DESTINATIONS = {
        home: '/', hero: '/#hero', about: '/#about',
        projects: '/projects', work: '/projects', repos: '/projects', machine: '/projects#machine',
        skills: '/skills', toolkit: '/skills',
        activity: '/activity', signal: '/activity',
        dashboard: '/dashboard', stats: '/dashboard',
        journey: '/journey', story: '/journey',
        contact: '/contact', hire: '/contact',
        resume: '/resume', cv: '/resume'
    };

    function initTerminal(scope) {
        var body = RM.$('#terminal-body');
        var input = RM.$('#terminal-input');
        if (!body || !input) return;

        var history = [];
        var cursor = -1;

        function write(className, segments) {
            var row = RM.el('div', 'term-line' + (className ? ' ' + className : ''));
            (segments || []).forEach(function (segment) {
                if (typeof segment === 'string') row.appendChild(document.createTextNode(segment));
                else row.appendChild(RM.el('span', segment.c, segment.t));
            });
            body.appendChild(row);
            body.scrollTop = body.scrollHeight;
            return row;
        }

        function blank() {
            body.textContent = '';
        }

        function travel(word) {
            var href = DESTINATIONS[word];
            var hash = href.indexOf('#');
            var id = hash === -1 ? null : href.slice(hash + 1);
            var local = id ? document.getElementById(id) : null;

            /* Same page: play the teleport. Different route: hand it to the
               router, which carries the hash across the swap. */
            var teleport = typeof TeleportTransition !== 'undefined' ? TeleportTransition : null;
            if (local && !RM.reduced() && teleport && typeof teleport.go === 'function') {
                teleport.go('#' + id, RM.lenis);
                return;
            }
            if (local) {
                RM.scrollTo(local, { offset: -navOffset() });
                return;
            }
            goTo(href);
        }

        function run(raw) {
            var value = raw.trim().toLowerCase();
            if (!value) return;

            history.push(value);
            cursor = history.length;

            write('cmd-echo', [
                { t: 'raj@system:~$ ', c: 'term-prompt' },
                raw
            ]);

            if (value === 'clear') { blank(); return; }

            if (value === 'help') {
                write('', ['Available commands — type one and press Enter.']);
                HELP_LINES.forEach(function (pair) {
                    write('', [{ t: pair[0], c: 'term-highlight' }, '  —  ' + pair[1]]);
                });
                return;
            }

            if (value === 'whoami') {
                write('', [
                    'Raj Maheshwari — AI/ML developer and software engineer.',
                    { t: ' B.Tech AI/ML, GLA University.', c: '' }
                ]);
                write('', ['Building full-stack ML applications: Python, Flask, SQL, scikit-learn.']);
                return;
            }

            if (value === 'skills') {
                write('', [{ t: '[OK]', c: 'term-type' }, ' Python, NumPy, Pandas, scikit-learn']);
                write('', [{ t: '[OK]', c: 'term-type' }, ' Flask, JavaScript, REST APIs']);
                write('', [{ t: '[OK]', c: 'term-type' }, ' SQL / MySQL, data modelling']);
                write('', [{ t: '[OK]', c: 'term-type' }, ' C++, Java, Git & GitHub, Azure AZ-900']);
                return;
            }

            if (value === 'ls') {
                write('', ['drwxr-xr-x  projects/']);
                write('', ['drwxr-xr-x  models/']);
                write('', ['-rw-r--r--  resume.txt']);
                write('', ['-rw-------  secret_keys.env']);
                return;
            }

            if (value === 'cat resume.txt') {
                write('', ['Raj Maheshwari — B.Tech AI/ML @ GLA University.']);
                write('', ['Type ', { t: 'resume', c: 'term-highlight' }, ' for the rendered CV.']);
                return;
            }

            if (value === 'cat secret_keys.env') {
                write('', [{ t: 'Permission denied.', c: 'term-type' }, ' The keys stay on the server.']);
                return;
            }

            if (value === 'sudo' || value === 'sudo -i' || value === 'su') {
                write('', ['raj@system is not in the sudoers file. This incident will be reported.']);
                return;
            }

            if (value === 'hack' || value === 'hack the mainframe') {
                write('', [{ t: '> ACCESSING MAINFRAME...', c: 'term-type' }]);
                write('', ['> NEURAL NETWORKS DEPLOYED...']);
                write('', ['> Just kidding. I mostly build models that behave.']);
                return;
            }

            if (DESTINATIONS[value]) {
                write('', [
                    { t: '> INITIATING BIFROST TELEPORT TO /' + value.toUpperCase() + '...', c: 'term-type' }
                ]);
                RM.after(scope, function () { travel(value); }, 160);
                return;
            }

            if (value.indexOf('cat ') === 0) {
                write('', ['cat: ' + value.slice(4) + ': No such file or directory']);
                return;
            }

            write('', ['Command not found: ' + value + '. Type ', { t: 'help', c: 'term-highlight' }, ' for the list.']);
        }

        RM.on(scope, input, 'keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                var value = input.value;
                input.value = '';
                run(value);
                return;
            }
            if (event.key === 'ArrowUp') {
                if (!history.length) return;
                event.preventDefault();
                cursor = Math.max(0, cursor - 1);
                input.value = history[cursor];
                return;
            }
            if (event.key === 'ArrowDown') {
                if (!history.length) return;
                event.preventDefault();
                cursor = Math.min(history.length, cursor + 1);
                input.value = cursor === history.length ? '' : history[cursor];
            }
        });

        /* Clicking anywhere in the console focuses the field — the affordance
           people expect from a terminal. */
        RM.on(scope, body, 'click', function () {
            if (finePointer()) input.focus();
        });

        /* Quick-command chips let visitors explore the terminal with one click. */
        RM.$$('[data-term-cmd]').forEach(function (btn) {
            RM.on(scope, btn, 'click', function () {
                var cmd = btn.getAttribute('data-term-cmd');
                if (!cmd) return;
                input.value = '';
                run(cmd);
            });
        });

        if (RM.reduced()) body.classList.add('no-anim');
    }

    /* ----------------------------------------------------------------------
       Command palette. Built once, appended to the shell, survives every
       page swap. ARIA 1.2 combobox: focus never leaves the input, the
       selected option is announced through aria-activedescendant.
       ---------------------------------------------------------------------- */
    var palette = null;

    function icon(name) {
        var node = RM.el('i', 'ph ' + name);
        node.setAttribute('aria-hidden', 'true');
        return node;
    }

    /* Page entries are read out of the navigation rather than hardcoded, so
       the palette cannot drift away from the routes that actually exist. */
    function pageItems() {
        var seen = Object.create(null);
        var items = [];

        RM.$$('#desktop-top-nav .nav-link, #mobile-bottom-nav .bottom-nav-link').forEach(function (link) {
            var href = link.getAttribute('href');
            if (!href || seen[href]) return;
            seen[href] = true;

            var label = (link.textContent || link.getAttribute('aria-label') || '').trim();
            var glyph = RM.$('i', link);
            var classes = glyph ? glyph.className : 'ph ph-arrow-right';

            items.push({
                label: label,
                iconClass: classes.replace(/\bph-fill\b|\bph-duotone\b|\bph-bold\b/g, '').trim() || 'ph ph-arrow-right',
                href: href,
                hint: href,
                keywords: label + ' page ' + href
            });
        });
        return items;
    }

    function sectionItems() {
        var chapters = RM.$$('#swup section.chapter[id]');
        /* The opening section of a route is the route: listing it would repeat
           the page entry directly above it in the same list. */
        return chapters.slice(1).map(function (section) {
            var explicit = section.getAttribute('data-nav-label');
            var heading = RM.$('h1, h2, h3', section);
            /* Split display headlines read as fragments ("INSIDE"), so a
               template may name the section outright. */
            var label = explicit || (heading ? (heading.textContent || '').replace(/\s+/g, ' ').trim() : '');

            return {
                label: label || section.id,
                iconClass: 'ph ph-caret-down',
                href: '#' + section.id,
                hint: 'ON THIS PAGE',
                keywords: label + ' section ' + section.id + ' chapter',
                section: true
            };
        });
    }

    function actionItems() {
        var items = [];
        var github = RM.$('#mobile-nav a[aria-label="GitHub"], #desktop-top-nav a[aria-label="GitHub"]');
        var linkedin = RM.$('#mobile-nav a[aria-label="LinkedIn"], #desktop-top-nav a[aria-label="LinkedIn"]');

        items.push({
            label: 'Ask Portfolio Copilot',
            iconClass: 'ph ph-robot',
            hint: 'ACTION',
            keywords: 'ai chat assistant ask question copilot',
            run: function () {
                var orb = RM.$('#copilot-orb');
                if (orb) orb.click();
            }
        });

        if (github) {
            items.push({
                label: 'Open GitHub profile',
                iconClass: 'ph ph-github-logo',
                hint: 'EXTERNAL',
                keywords: 'github repositories code',
                href: github.getAttribute('href'),
                external: true
            });
        }
        if (linkedin) {
            items.push({
                label: 'Open LinkedIn profile',
                iconClass: 'ph ph-linkedin-logo',
                hint: 'EXTERNAL',
                keywords: 'linkedin network profile',
                href: linkedin.getAttribute('href'),
                external: true
            });
        }

        items.push({
            label: 'Download the CV (PDF)',
            iconClass: 'ph ph-download-simple',
            hint: '/cv_raw',
            keywords: 'cv resume pdf download print',
            href: '/cv_raw',
            external: true
        });

        return items;
    }

    function buildPalette() {
        var overlay = RM.$('#cmdk-overlay');
        if (!overlay) return null;

        var input = RM.$('.cmdk-input', overlay);
        var list = RM.$('.cmdk-list', overlay);
        var empty = RM.$('.cmdk-empty', overlay);
        var trigger = RM.$('#cmdk-trigger');
        if (!input || !list) return null;

        var all = [];
        var shown = [];
        var selected = 0;
        var lastFocus = null;
        var open = false;

        function rank(query) {
            var q = query.trim().toLowerCase();
            if (!q) return all.slice(0);

            var starts = [];
            var words = [];
            var contains = [];

            all.forEach(function (item) {
                var label = item.label.toLowerCase();
                var haystack = (item.keywords || label).toLowerCase();
                if (label.indexOf(q) === 0) starts.push(item);
                else if (haystack.split(/\s+/).some(function (w) { return w.indexOf(q) === 0; })) words.push(item);
                else if (haystack.indexOf(q) !== -1) contains.push(item);
            });
            return starts.concat(words, contains);
        }

        function render() {
            list.textContent = '';
            shown.forEach(function (item, index) {
                var option = RM.el('div', 'cmdk-item');
                option.id = 'cmdk-opt-' + index;
                option.setAttribute('role', 'option');
                option.setAttribute('aria-selected', index === selected ? 'true' : 'false');
                option.dataset.cmdkItem = String(index);

                option.appendChild(icon(item.iconClass));
                option.appendChild(RM.el('span', 'cmdk-label', item.label));
                if (item.hint) option.appendChild(RM.el('span', 'cmdk-hint', item.hint));

                list.appendChild(option);
            });

            if (empty) empty.hidden = shown.length > 0;
            list.hidden = shown.length === 0;
            input.setAttribute('aria-activedescendant', shown.length ? 'cmdk-opt-' + selected : '');
        }

        function move(delta) {
            if (!shown.length) return;
            selected = (selected + delta + shown.length) % shown.length;
            render();
            var node = document.getElementById('cmdk-opt-' + selected);
            if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
        }

        function activate(item) {
            if (!item) return;
            close();
            if (typeof item.run === 'function') { item.run(); return; }
            if (!item.href) return;

            if (item.external) {
                /* Palette actions are same-tab except the ones that are
                   explicitly documents or other sites. */
                if (/^https?:\/\//i.test(item.href)) {
                    window.open(item.href, '_blank', 'noopener,noreferrer');
                } else {
                    window.location.assign(item.href);
                }
                return;
            }
            if (item.section) {
                var target = document.getElementById(item.href.slice(1));
                if (target) RM.scrollTo(target, { offset: -navOffset() });
                return;
            }
            goTo(item.href);
        }

        function refresh() {
            all = pageItems().concat(sectionItems(), actionItems());
            selected = 0;
            shown = rank(input.value);
            render();
        }

        function openPalette() {
            if (open) return;
            open = true;
            lastFocus = document.activeElement;
            overlay.classList.add('is-open');
            if (trigger) trigger.setAttribute('aria-expanded', 'true');
            input.value = '';
            refresh();
            RM.stopScroll();
            input.focus();
        }

        /* Focusing the body is a no-op, so a palette opened without a real
           previous focus would strand the visitor inside the now-hidden
           overlay. Fall back to a target that is actually reachable. */
        function restoreFocus() {
            var target = lastFocus;
            var unusable = !target || target === document.body ||
                target === document.documentElement || overlay.contains(target);

            if (unusable) {
                /* offsetParent is null while the trigger is display:none, which
                   is the case on narrow viewports. */
                target = (trigger && trigger.offsetParent) ? trigger : RM.$('#main-content');
            }
            lastFocus = null;

            if (target && typeof target.focus === 'function') {
                try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
            }
        }

        function close() {
            if (!open) return;
            open = false;
            overlay.classList.remove('is-open');
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
            RM.startScroll();
            restoreFocus();
        }

        RM.on(SHELL, input, 'input', function () {
            selected = 0;
            shown = rank(input.value);
            render();
        });

        RM.on(SHELL, input, 'keydown', function (event) {
            switch (event.key) {
                case 'ArrowDown': event.preventDefault(); move(1); break;
                case 'ArrowUp': event.preventDefault(); move(-1); break;
                case 'Home': event.preventDefault(); selected = 0; render(); break;
                case 'End': event.preventDefault(); selected = Math.max(0, shown.length - 1); render(); break;
                case 'Enter': event.preventDefault(); activate(shown[selected]); break;
                case 'Escape': event.preventDefault(); close(); break;
                case 'Tab':
                    /* The panel holds one control; letting Tab escape would
                       leave an open modal with focus behind it. */
                    event.preventDefault();
                    break;
            }
        });

        RM.on(SHELL, list, 'click', function (event) {
            var option = event.target.closest ? event.target.closest('.cmdk-item') : null;
            if (!option) return;
            activate(shown[parseInt(option.dataset.cmdkItem, 10)]);
        });

        RM.on(SHELL, list, 'mousemove', function (event) {
            var option = event.target.closest ? event.target.closest('.cmdk-item') : null;
            if (!option) return;
            var index = parseInt(option.dataset.cmdkItem, 10);
            if (index === selected) return;
            selected = index;
            render();
        });

        RM.on(SHELL, overlay, 'click', function (event) {
            if (event.target === overlay) close();
        });

        if (trigger) RM.on(SHELL, trigger, 'click', openPalette);
        var mobileTrigger = RM.$('#cmdk-mobile-trigger');
        if (mobileTrigger) RM.on(SHELL, mobileTrigger, 'click', openPalette);

        RM.on(SHELL, document, 'keydown', function (event) {
            if ((event.metaKey || event.ctrlKey) && (event.key === 'k' || event.key === 'K')) {
                event.preventDefault();
                if (open) close(); else openPalette();
                return;
            }
            /* '/' is the shortcut people reach for first in a terminal UI. */
            if (event.key === '/' && !open) {
                var tag = document.activeElement ? document.activeElement.tagName : '';
                var editable = document.activeElement && document.activeElement.isContentEditable;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editable) return;
                event.preventDefault();
                openPalette();
            }
        });

        return { open: openPalette, close: close };
    }

    function initPalette() {
        if (palette) return;
        palette = buildPalette();
        RM.cmdk = palette;
    }

    /* ----------------------------------------------------------------------
       Scroll progress hairline at top of viewport
       ---------------------------------------------------------------------- */
    var progressBound = false;
    function initScrollProgress() {
        if (progressBound) return;
        var bar = RM.$('#scroll-progress');
        if (!bar) return;
        progressBound = true;

        var ticking = false;
        function update() {
            ticking = false;
            var doc = document.documentElement;
            var scrollable = doc.scrollHeight - window.innerHeight;
            var pct = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
            bar.style.transform = 'scaleX(' + pct.toFixed(4) + ')';
        }

        RM.on(SHELL, window, 'scroll', function () {
            if (!ticking) {
                ticking = true;
                window.requestAnimationFrame(update);
            }
        }, { passive: true });
        RM.on(SHELL, window, 'resize', update, { passive: true });
        update();
    }

    /* ----------------------------------------------------------------------
       Project category filter (/projects)
       ---------------------------------------------------------------------- */
    function initProjectFilter(scope) {
        var bar = RM.$('.project-filters');
        if (!bar) return;
        var buttons = RM.$$('.filter-chip', bar);
        var cards = RM.$$('.project-chapter[data-category]');
        if (!buttons.length || !cards.length) return;

        buttons.forEach(function (btn) {
            RM.on(scope, btn, 'click', function () {
                var filter = btn.getAttribute('data-filter') || 'all';
                buttons.forEach(function (b) {
                    var active = b === btn;
                    b.classList.toggle('is-active', active);
                    b.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                cards.forEach(function (card) {
                    var cats = (card.getAttribute('data-category') || '').split(/\s+/);
                    var show = filter === 'all' || cats.indexOf(filter) !== -1;
                    card.hidden = !show;
                    if (show) card.classList.add('is-visible');
                });
                if (RM.lenis && typeof RM.lenis.resize === 'function') RM.lenis.resize();
            });
        });
    }

    /* ----------------------------------------------------------------------
       Copy-to-clipboard & Copilot trigger buttons
       ---------------------------------------------------------------------- */
    function initActionTriggers(scope) {
        RM.$$('[data-copy]').forEach(function (btn) {
            RM.on(scope, btn, 'click', function () {
                var val = btn.getAttribute('data-copy');
                if (!val) return;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(val).then(function () {
                        RM.toast('Copied ' + val + ' to clipboard', 'success');
                    }).catch(function () {
                        RM.toast('Email: ' + val, 'info');
                    });
                } else {
                    RM.toast('Email: ' + val, 'info');
                }
            });
        });

        RM.$$('[data-open-copilot]').forEach(function (btn) {
            RM.on(scope, btn, 'click', function () {
                var orb = RM.$('#copilot-orb');
                if (orb) orb.click();
            });
        });
    }

    /* ----------------------------------------------------------------------
       Contact form (/contact) — client + server validation
       ---------------------------------------------------------------------- */
    function initContactForm(scope) {
        var form = RM.$('#contact-form');
        if (!form) return;

        var statusBox = RM.$('#contact-form-status', form);
        var submitBtn = RM.$('button[type="submit"]', form);
        var mailtoWrap = RM.$('#contact-mailto-fallback', form);

        function setFieldError(name, msg) {
            var input = RM.$('[name="' + name + '"]', form);
            var err = RM.$('[data-error-for="' + name + '"]', form);
            if (input) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
            if (err) RM.txt(err, msg || '');
        }

        RM.on(scope, form, 'submit', function (event) {
            event.preventDefault();
            ['name', 'email', 'message'].forEach(function (f) { setFieldError(f, ''); });
            if (statusBox) { statusBox.hidden = true; RM.txt(statusBox, ''); }
            if (mailtoWrap) mailtoWrap.hidden = true;

            var payload = {
                name: (RM.$('[name="name"]', form) || {}).value || '',
                email: (RM.$('[name="email"]', form) || {}).value || '',
                subject: (RM.$('[name="subject"]', form) || {}).value || '',
                message: (RM.$('[name="message"]', form) || {}).value || '',
                website: (RM.$('[name="website"]', form) || {}).value || ''
            };

            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.dataset.origText = submitBtn.textContent;
                submitBtn.textContent = 'SENDING...';
            }

            fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })
            .then(function (res) { return res.json().then(function (d) { return { ok: res.ok, data: d }; }); })
            .then(function (res) {
                var data = res.data || {};
                if (!res.ok || data.success === false) {
                    if (data.fields) {
                        Object.keys(data.fields).forEach(function (k) { setFieldError(k, data.fields[k]); });
                    }
                    if (statusBox) {
                        statusBox.hidden = false;
                        statusBox.dataset.state = 'error';
                        RM.txt(statusBox, data.error || data.message || 'Please check the fields and try again.');
                    }
                    return;
                }
                form.reset();
                if (statusBox) {
                    statusBox.hidden = false;
                    statusBox.dataset.state = 'success';
                    RM.txt(statusBox, data.message || 'Message validated!');
                }
                if (mailtoWrap && data.mailto) {
                    var link = RM.$('a', mailtoWrap);
                    if (link) link.href = data.mailto;
                    mailtoWrap.hidden = false;
                }
                RM.toast('Message prepared — ready to send!', 'success');
            })
            .catch(function () {
                if (statusBox) {
                    statusBox.hidden = false;
                    statusBox.dataset.state = 'error';
                    RM.txt(statusBox, 'Network error. Please use the direct email button below.');
                }
            })
            .finally(function () {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = submitBtn.dataset.origText || 'SEND MESSAGE';
                }
            });
        });
    }

    /* ----------------------------------------------------------------------
       Resume actions (/resume)
       ---------------------------------------------------------------------- */
    function initResumeActions(scope) {
        var printBtn = RM.$('#resume-print-btn');
        var frame = RM.$('#cv-iframe');
        if (!printBtn || !frame) return;

        RM.on(scope, printBtn, 'click', function () {
            try {
                if (frame.contentWindow && typeof frame.contentWindow.print === 'function') {
                    frame.contentWindow.focus();
                    frame.contentWindow.print();
                    return;
                }
            } catch (e) {}
            window.open('/cv_raw', '_blank', 'noopener,noreferrer');
        });
    }

    /* ----------------------------------------------------------------------
       Interactive Stacked Certificate Deck (/journey)
       ---------------------------------------------------------------------- */
    function initCertStack(scope) {
        var showcase = RM.$('#cert-stack');
        var deck = RM.$('#cert-deck');
        if (!showcase || !deck) return;

        var cards = RM.$$('.cert-card', deck);
        if (!cards.length) return;

        var total = cards.length;
        var activeIdx = 0;
        var mode = 'stacked';
        var busy = false;

        var counterEl = RM.$('#cert-counter', showcase);
        var titleEl = RM.$('#cert-active-title', showcase);
        var orgEl = RM.$('#cert-active-org', showcase);
        var descEl = RM.$('#cert-active-desc', showcase);
        var dots = RM.$$('.cert-dot', showcase);
        var modeBtns = RM.$$('[data-cert-mode]', showcase);
        var modal = RM.$('#cert-modal');
        var modalImg = RM.$('#cert-modal-img');
        var modalCap = RM.$('#cert-modal-caption');

        function syncMeta() {
            var card = cards[activeIdx];
            if (!card) return;
            var pad = activeIdx + 1 < 10 ? '0' + (activeIdx + 1) : String(activeIdx + 1);
            var tot = total < 10 ? '0' + total : String(total);
            if (counterEl) RM.txt(counterEl, pad + ' / ' + tot);
            if (titleEl) RM.txt(titleEl, card.getAttribute('data-title') || '');
            if (orgEl) RM.txt(orgEl, card.getAttribute('data-org') || '');
            if (descEl) RM.txt(descEl, card.getAttribute('data-desc') || '');
            dots.forEach(function (dot, i) {
                var on = i === activeIdx;
                dot.classList.toggle('is-active', on);
                dot.setAttribute('aria-selected', on ? 'true' : 'false');
            });
        }

        function assignPositions() {
            cards.forEach(function (card, i) {
                var pos = (i - activeIdx + total) % total;
                card.setAttribute('data-stack-pos', String(pos));
                card.classList.toggle('is-front', pos === 0);
            });
            syncMeta();
        }

        function stepTo(nextIdx, direction) {
            if (busy || nextIdx === activeIdx) return;
            var prevCard = cards[activeIdx];
            if (mode === 'spread' || RM.reduced()) {
                activeIdx = nextIdx;
                assignPositions();
                return;
            }

            busy = true;
            var animClass = direction < 0 ? 'is-peeling-prev' : 'is-peeling-next';
            prevCard.classList.add(animClass);

            RM.after(scope, function () {
                activeIdx = nextIdx;
                assignPositions();
            }, 190);

            RM.after(scope, function () {
                prevCard.classList.remove('is-peeling-next', 'is-peeling-prev');
                busy = false;
            }, 480);
        }

        function next() { stepTo((activeIdx + 1) % total, 1); }
        function prev() { stepTo((activeIdx - 1 + total) % total, -1); }

        function openModal(card) {
            if (!modal || !card) return;
            var img = RM.$('img', card);
            if (modalImg && img) {
                modalImg.src = img.currentSrc || img.src;
                modalImg.alt = img.alt || '';
            }
            if (modalCap) RM.txt(modalCap, (card.getAttribute('data-title') || '') + ' — ' + (card.getAttribute('data-org') || ''));
            modal.hidden = false;
            RM.after(scope, function () { modal.classList.add('is-open'); }, 15);
        }

        function closeModal() {
            if (!modal) return;
            modal.classList.remove('is-open');
            RM.after(scope, function () { modal.hidden = true; }, 220);
        }

        var prevBtn = RM.$('#cert-prev-btn', showcase);
        var nextBtn = RM.$('#cert-next-btn', showcase);
        var inspectBtn = RM.$('#cert-inspect-btn', showcase);
        if (prevBtn) RM.on(scope, prevBtn, 'click', prev);
        if (nextBtn) RM.on(scope, nextBtn, 'click', next);
        if (inspectBtn) RM.on(scope, inspectBtn, 'click', function () { openModal(cards[activeIdx]); });

        dots.forEach(function (dot) {
            RM.on(scope, dot, 'click', function () {
                var idx = parseInt(dot.getAttribute('data-cert-idx'), 10);
                if (!isNaN(idx)) stepTo(idx, idx > activeIdx ? 1 : -1);
            });
        });

        modeBtns.forEach(function (btn) {
            RM.on(scope, btn, 'click', function () {
                var m = btn.getAttribute('data-cert-mode') || 'stacked';
                if (m === mode) return;
                mode = m;
                modeBtns.forEach(function (b) {
                    var on = b === btn;
                    b.classList.toggle('is-active', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                deck.classList.toggle('is-stacked', mode === 'stacked');
                deck.classList.toggle('is-spread', mode === 'spread');
            });
        });

        cards.forEach(function (card, idx) {
            RM.on(scope, card, 'click', function () {
                if (mode === 'spread') {
                    activeIdx = idx;
                    assignPositions();
                    openModal(card);
                    return;
                }
                if (idx === activeIdx) next();
                else stepTo(idx, 1);
            });
        });

        RM.on(scope, deck, 'keydown', function (event) {
            if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
            else if (event.key === 'ArrowLeft') { event.preventDefault(); prev(); }
            else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openModal(cards[activeIdx]); }
        });

        var touchStartX = null;
        RM.on(scope, deck, 'touchstart', function (e) {
            touchStartX = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : null;
        }, { passive: true });
        RM.on(scope, deck, 'touchend', function (e) {
            if (touchStartX == null) return;
            var dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : touchStartX) - touchStartX;
            touchStartX = null;
            if (Math.abs(dx) < 36) return;
            if (dx < 0) next(); else prev();
        }, { passive: true });

        if (modal) {
            RM.$$('[data-cert-close]', modal).forEach(function (el) {
                RM.on(scope, el, 'click', closeModal);
            });
            RM.on(scope, document, 'keydown', function (e) {
                if (e.key === 'Escape' && !modal.hidden) closeModal();
            });
        }

        assignPositions();
    }

    /* ----------------------------------------------------------------------
       Entry point
       ---------------------------------------------------------------------- */
    RM.initFeatures = function (scope) {
        initAnchors(scope);
        initNav(scope);
        initSkillNetwork(scope);
        initCertStack(scope);
        initTilt(scope);
        initPointerGlow(scope);
        initSchematic(scope);
        initTerminal(scope);
        initProjectFilter(scope);
        initActionTriggers(scope);
        initContactForm(scope);
        initResumeActions(scope);
        initPalette();
        initScrollProgress();
    };
})();
