/* ==========================================================================
   bokeh-charts.js — Low-Cognitive-Load BokehJS 3.6.3 Visualizations
   Editorial Tufte principles: quiet obsidian ground, high data-ink ratio,
   restrained tonal hierarchy, zero decorative clutter, horizontal bars for
   multi-word categories, and clean interactive inspection.
   ========================================================================== */
(function () {
    'use strict';

    var RM = window.RM = window.RM || {};
    var BOKEH_CORE = 'https://cdn.bokeh.org/bokeh/release/bokeh-3.6.3.min.js';
    var BOKEH_API = 'https://cdn.bokeh.org/bokeh/release/bokeh-api-3.6.3.min.js';

    var bokehLoader = null;

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var existing = document.querySelector('script[src="' + src + '"]');
            if (existing) {
                if (existing.dataset.loaded === 'true') { resolve(); return; }
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', reject, { once: true });
                return;
            }
            var s = document.createElement('script');
            s.src = src;
            s.defer = true;
            s.addEventListener('load', function () {
                s.dataset.loaded = 'true';
                resolve();
            }, { once: true });
            s.addEventListener('error', reject, { once: true });
            document.head.appendChild(s);
        });
    }

    function ensureBokeh() {
        if (window.Bokeh && window.Bokeh.Plotting && window.Bokeh.Models) {
            return Promise.resolve(window.Bokeh);
        }
        if (bokehLoader) return bokehLoader;
        bokehLoader = loadScript(BOKEH_CORE)
            .then(function () { return loadScript(BOKEH_API); })
            .then(function () {
                if (!window.Bokeh || !window.Bokeh.Plotting) {
                    throw new Error('Bokeh Plotting API unavailable');
                }
                return window.Bokeh;
            })
            .catch(function (err) {
                bokehLoader = null;
                throw err;
            });
        return bokehLoader;
    }

    function styleAxis(axis, hideLine) {
        if (!axis) return;
        axis.major_label_text_color = '#94A3B8';
        axis.axis_label_text_color = '#8E99A8';
        axis.major_label_text_font = 'JetBrains Mono, monospace';
        axis.major_label_text_font_size = '11px';
        axis.axis_label_text_font = 'JetBrains Mono, monospace';
        axis.axis_label_text_font_size = '11px';
        axis.axis_line_color = hideLine ? null : 'rgba(180, 187, 196, 0.14)';
        axis.major_tick_line_color = null;
        axis.minor_tick_line_color = null;
    }

    function styleGrid(grid, visible) {
        if (!grid) return;
        if (!visible) {
            grid.visible = false;
            grid.grid_line_alpha = 0;
            return;
        }
        grid.visible = true;
        grid.grid_line_color = '#94A3B8';
        grid.grid_line_alpha = 0.1;
        grid.grid_line_dash = [];
    }

    function applyFigureStyling(fig, opts) {
        var below = fig.below || [];
        var left = fig.left || [];
        var center = fig.center || [];
        var i;

        for (i = 0; i < below.length; i++) {
            styleAxis(below[i], !!opts.horizontal);
        }
        for (i = 0; i < left.length; i++) {
            styleAxis(left[i], !opts.horizontal);
        }
        for (i = 0; i < center.length; i++) {
            var item = center[i];
            if (!item || (item.type !== 'Grid' && typeof item.dimension === 'undefined')) continue;
            var wantVisible = opts.horizontal ? (item.dimension === 0) : (item.dimension === 1);
            styleGrid(item, wantVisible);
        }
    }

    function baseFigure(Bokeh, opts) {
        var fig = Bokeh.Plotting.figure({
            height: opts.height || 308,
            sizing_mode: 'stretch_width',
            x_range: opts.x_range,
            y_range: opts.y_range,
            x_axis_type: opts.x_axis_type || 'auto',
            tools: 'pan,reset',
            toolbar_location: 'above',
            background_fill_color: null,
            border_fill_color: null,
            outline_line_color: null,
            min_border_left: opts.left_pad != null ? opts.left_pad : 40,
            min_border_right: 18,
            min_border_top: 8,
            min_border_bottom: 30
        });

        if (fig.toolbar) {
            fig.toolbar.logo = null;
            fig.toolbar.autohide = true;
        }

        applyFigureStyling(fig, opts);

        var left = fig.left || [];
        var below = fig.below || [];
        if (opts.y_label && left[0]) left[0].axis_label = opts.y_label;
        if (opts.x_label && below[0]) below[0].axis_label = opts.x_label;
        return fig;
    }

    function addHover(Bokeh, fig, tooltips, renderers) {
        var HoverTool = Bokeh.Models.HoverTool || Bokeh.HoverTool;
        if (!HoverTool) return;
        var hover = new HoverTool({
            tooltips: tooltips,
            renderers: renderers || 'auto',
            mode: 'mouse'
        });
        fig.add_tools(hover);
    }

    function addValueLabels(Bokeh, fig, source, horizontal) {
        var LabelSet = Bokeh.Models.LabelSet || Bokeh.LabelSet;
        if (!LabelSet) return;
        var labels = new LabelSet({
            x: { field: horizontal ? 'right' : 'x' },
            y: { field: horizontal ? 'y' : 'top' },
            text: { field: 'value_label' },
            x_offset: horizontal ? 8 : 0,
            y_offset: horizontal ? -6 : 6,
            text_align: horizontal ? 'left' : 'center',
            text_font: 'JetBrains Mono, monospace',
            text_font_size: '11px',
            text_color: '#CBD5E1',
            source: source
        });
        fig.add_layout(labels);
    }

    function mount(Bokeh, hostEl, fig, scope) {
        if (!hostEl) return Promise.resolve();
        hostEl.textContent = '';
        return Bokeh.Plotting.show(fig, hostEl).then(function (view) {
            if (scope && typeof RM.onTeardown === 'function') {
                RM.onTeardown(scope, function () {
                    try {
                        if (view && typeof view.remove === 'function') view.remove();
                    } catch (e) {}
                    if (hostEl) hostEl.textContent = '';
                });
            }
            return view;
        });
    }

    /* Tonal hierarchy: signature electric blue/cyan highlights peaks, calm slate for peers. */
    function tonalColors(values) {
        var peak = Math.max.apply(null, values.concat([0]));
        return values.map(function (v) {
            return v === peak && peak > 0 ? '#4D9FFF' : '#263244';
        });
    }

    function tonalBorders(values) {
        var peak = Math.max.apply(null, values.concat([0]));
        return values.map(function (v) {
            return v === peak && peak > 0 ? '#62E6E8' : '#3E4C63';
        });
    }

    /* ----------------------------------------------------------------------
       1. GitHub Repositories & Primary Languages (Tonal bar chart)
       ---------------------------------------------------------------------- */
    function renderGithubReposChart(hostEl, data, mode, scope) {
        return ensureBokeh().then(function (Bokeh) {
            var labels = [];
            var values = [];
            var valueLabels = [];
            var details = [];

            if (mode === 'stars') {
                var repos = (data.repos || []).slice(0, 6);
                if (!repos.length) return false;
                labels = repos.map(function (r) { return String(r.name || 'repo').slice(0, 16); });
                values = repos.map(function (r) { return Number(r.stars) || 0; });
                valueLabels = values.map(function (v) { return String(v); });
                details = repos.map(function (r) { return (r.language || 'Code') + ' \u00B7 ' + (r.stars || 0) + ' stars'; });
            } else {
                var langs = data.languages || {};
                var names = Object.keys(langs).slice(0, 6);
                if (!names.length) return false;
                labels = names;
                values = names.map(function (k) { return Number(langs[k]) || 0; });
                valueLabels = values.map(function (v) { return v + '%'; });
                details = names.map(function (k, i) { return values[i] + '% of repositories'; });
            }

            var maxVal = Math.max.apply(null, values.concat([1]));
            var source = new Bokeh.ColumnDataSource({
                data: {
                    x: labels,
                    top: values,
                    value_label: valueLabels,
                    fill: tonalColors(values),
                    edge: tonalBorders(values),
                    detail: details
                }
            });

            var fig = baseFigure(Bokeh, {
                height: 308,
                x_range: labels,
                y_range: [0, Math.ceil(maxVal * 1.24)]
            });

            var bars = fig.vbar({
                x: { field: 'x' },
                top: { field: 'top' },
                width: 0.48,
                fill_color: { field: 'fill' },
                fill_alpha: 0.9,
                line_color: { field: 'edge' },
                line_width: 1.5,
                hover_fill_color: '#62E6E8',
                hover_fill_alpha: 1,
                source: source
            });

            addValueLabels(Bokeh, fig, source, false);
            addHover(Bokeh, fig, [
                [mode === 'stars' ? 'Repo' : 'Language', '@x'],
                [mode === 'stars' ? 'Stars' : 'Share', '@value_label'],
                ['Context', '@detail']
            ], [bars]);

            return mount(Bokeh, hostEl, fig, scope).then(function () { return true; });
        });
    }

    /* ----------------------------------------------------------------------
       2. GitHub Activity Timeline (Minimal area + curve)
       ---------------------------------------------------------------------- */
    function renderGithubTimelineChart(hostEl, activity, scope) {
        return ensureBokeh().then(function (Bokeh) {
            var events = activity || [];
            if (!events.length) return false;

            var byDay = {};
            var summaryByDay = {};
            events.forEach(function (ev) {
                var ms = Date.parse(ev.timestamp);
                if (!isFinite(ms)) return;
                var day = new Date(ms).toISOString().slice(0, 10);
                byDay[day] = (byDay[day] || 0) + 1;
                summaryByDay[day] = summaryByDay[day] || [];
                if (summaryByDay[day].length < 2) summaryByDay[day].push(ev.title || ev.type || 'PUSH');
            });

            var days = Object.keys(byDay).sort();
            if (!days.length) return false;

            var xs = days.map(function (d) { return Date.parse(d + 'T00:00:00Z'); });
            var ys = days.map(function (d) { return byDay[d]; });
            var maxY = Math.max.apply(null, ys.concat([2]));

            var source = new Bokeh.ColumnDataSource({
                data: {
                    x: xs,
                    y: ys,
                    day: days,
                    summary: days.map(function (d) { return summaryByDay[d].join(' | ').slice(0, 48); })
                }
            });

            var fig = baseFigure(Bokeh, {
                height: 308,
                x_axis_type: 'datetime',
                y_range: [0, maxY + 1]
            });

            fig.varea({
                x: { field: 'x' },
                y1: 0,
                y2: { field: 'y' },
                fill_color: '#62E6E8',
                fill_alpha: 0.1,
                source: source
            });

            var line = fig.line({
                x: { field: 'x' },
                y: { field: 'y' },
                line_color: '#62E6E8',
                line_width: 2.25,
                source: source
            });

            var pts = fig.scatter({
                x: { field: 'x' },
                y: { field: 'y' },
                size: 8,
                fill_color: '#07090C',
                line_color: '#62E6E8',
                line_width: 2,
                hover_fill_color: '#D6AE68',
                hover_line_color: '#F4F5F7',
                source: source
            });

            addHover(Bokeh, fig, [
                ['Date', '@day'],
                ['Events', '@y'],
                ['Latest', '@summary']
            ], [pts, line]);

            return mount(Bokeh, hostEl, fig, scope).then(function () { return true; });
        });
    }

    /* ----------------------------------------------------------------------
       3. LeetCode Difficulty (Quiet semantic vertical bars) & Topics (Horizontal)
       ---------------------------------------------------------------------- */
    function renderLeetcodeChart(hostEl, data, mode, scope) {
        return ensureBokeh().then(function (Bokeh) {
            if (mode === 'topics') {
                var skills = (data.skills || []).slice(0, 8);
                if (!skills.length) return false;

                // Sort ascending so highest-count topic sits cleanly at top of y-axis.
                skills.sort(function (a, b) { return (Number(a.count) || 0) - (Number(b.count) || 0); });
                var yLabels = skills.map(function (s) { return String(s.name || 'Topic'); });
                var counts = skills.map(function (s) { return Number(s.count) || 0; });
                var maxTopic = Math.max.apply(null, counts.concat([1]));

                var topicSource = new Bokeh.ColumnDataSource({
                    data: {
                        y: yLabels,
                        right: counts,
                        value_label: counts.map(function (v) { return String(v); }),
                        fill: tonalColors(counts),
                        edge: tonalBorders(counts),
                        tier: skills.map(function (s) { return String(s.level || 'core').toUpperCase(); })
                    }
                });

                var hFig = baseFigure(Bokeh, {
                    height: 308,
                    horizontal: true,
                    left_pad: 120,
                    x_range: [0, Math.ceil(maxTopic * 1.24)],
                    y_range: yLabels
                });

                var hBars = hFig.hbar({
                    y: { field: 'y' },
                    right: { field: 'right' },
                    height: 0.54,
                    fill_color: { field: 'fill' },
                    fill_alpha: 0.9,
                    line_color: { field: 'edge' },
                    line_width: 1.5,
                    hover_fill_color: '#62E6E8',
                    hover_fill_alpha: 1,
                    source: topicSource
                });

                addValueLabels(Bokeh, hFig, topicSource, true);
                addHover(Bokeh, hFig, [
                    ['Topic', '@y'],
                    ['Solved', '@right'],
                    ['Tier', '@tier']
                ], [hBars]);

                return mount(Bokeh, hostEl, hFig, scope).then(function () { return true; });
            }

            var stats = data.statistics || {};
            var total = Number(stats.total) || 0;
            if (!total) return false;
            var pct = stats.percentages || {};
            var labels = ['Easy', 'Medium', 'Hard'];
            var diffCounts = [Number(stats.easy) || 0, Number(stats.medium) || 0, Number(stats.hard) || 0];
            var diffColors = ['#51D88A', '#D6AE68', '#E06C75'];
            var maxDiff = Math.max.apply(null, diffCounts.concat([1]));

            var source = new Bokeh.ColumnDataSource({
                data: {
                    x: labels,
                    top: diffCounts,
                    color: diffColors,
                    value_label: diffCounts.map(function (v) { return String(v); }),
                    note: [
                        (pct.easy || 0) + '% of solved',
                        (pct.medium || 0) + '% of solved',
                        (pct.hard || 0) + '% of solved'
                    ]
                }
            });

            var fig = baseFigure(Bokeh, {
                height: 308,
                x_range: labels,
                y_range: [0, Math.ceil(maxDiff * 1.24)]
            });

            var bars = fig.vbar({
                x: { field: 'x' },
                top: { field: 'top' },
                width: 0.42,
                fill_color: { field: 'color' },
                fill_alpha: 0.82,
                line_color: { field: 'color' },
                line_width: 1.5,
                hover_fill_alpha: 1,
                source: source
            });

            addValueLabels(Bokeh, fig, source, false);
            addHover(Bokeh, fig, [
                ['Tier', '@x'],
                ['Solved', '@top'],
                ['Share', '@note']
            ], [bars]);

            return mount(Bokeh, hostEl, fig, scope).then(function () { return true; });
        });
    }

    function renderTopicMasteryChart(hostEl, skills, scope) {
        return renderLeetcodeChart(hostEl, { skills: skills }, 'topics', scope);
    }

    RM.ensureBokeh = ensureBokeh;
    RM.bokeh = {
        renderGithubReposChart: renderGithubReposChart,
        renderGithubTimelineChart: renderGithubTimelineChart,
        renderLeetcodeChart: renderLeetcodeChart,
        renderTopicMasteryChart: renderTopicMasteryChart
    };
})();
