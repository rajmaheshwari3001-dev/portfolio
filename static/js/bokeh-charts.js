/* ==========================================================================
   bokeh-charts.js — interactive BokehJS 3.6.3 visualizations
   Powers dynamic, interactive plots (HoverTool, Pan, WheelZoom, BoxZoom,
   Reset, Save) on /dashboard and /activity with zero server-side bundle bloat.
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

    function styleAxis(axis) {
        if (!axis) return;
        axis.major_label_text_color = '#CBD5E1';
        axis.axis_label_text_color = '#E2E8F0';
        axis.major_label_text_font = 'JetBrains Mono, monospace';
        axis.major_label_text_font_size = '12px';
        axis.axis_label_text_font = 'JetBrains Mono, monospace';
        axis.axis_label_text_font_size = '12px';
        axis.axis_line_color = 'rgba(203, 213, 225, 0.28)';
        axis.major_tick_line_color = 'rgba(203, 213, 225, 0.28)';
        axis.minor_tick_line_color = null;
    }

    function styleGrid(grid) {
        if (!grid) return;
        grid.grid_line_color = 'rgba(180, 187, 196, 0.13)';
        grid.grid_line_dash = [4, 4];
    }

    function baseFigure(Bokeh, opts) {
        var fig = Bokeh.Plotting.figure({
            height: opts.height || 324,
            sizing_mode: 'stretch_width',
            x_range: opts.x_range,
            y_range: opts.y_range,
            x_axis_type: opts.x_axis_type || 'auto',
            tools: 'pan,wheel_zoom,box_zoom,reset,save',
            toolbar_location: 'above',
            background_fill_color: '#07090C',
            border_fill_color: '#0B0F15',
            outline_line_color: 'rgba(180, 187, 196, 0.12)',
            min_border_left: 44,
            min_border_right: 18,
            min_border_top: 14,
            min_border_bottom: 38
        });

        styleAxis(fig.xaxis[0]);
        styleAxis(fig.yaxis[0]);
        styleGrid(fig.xgrid[0]);
        styleGrid(fig.ygrid[0]);
        if (opts.x_grid === false && fig.xgrid[0]) fig.xgrid[0].grid_line_color = null;
        if (opts.y_label && fig.yaxis[0]) fig.yaxis[0].axis_label = opts.y_label;
        if (opts.x_label && fig.xaxis[0]) fig.xaxis[0].axis_label = opts.x_label;

        var CrosshairTool = Bokeh.Models.CrosshairTool || Bokeh.CrosshairTool;
        if (CrosshairTool) {
            fig.add_tools(new CrosshairTool({
                line_color: 'rgba(98, 230, 232, 0.32)',
                line_width: 1
            }));
        }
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

    /* ----------------------------------------------------------------------
       1. GitHub Repositories & Primary Languages (with live mode switch)
       ---------------------------------------------------------------------- */
    function renderGithubReposChart(hostEl, data, mode, scope) {
        return ensureBokeh().then(function (Bokeh) {
            var palette = ['#62E6E8', '#D6AE68', '#51D88A', '#4D9FFF', '#FFB45E', '#FF6978'];
            var labels = [];
            var values = [];
            var details = [];

            if (mode === 'stars') {
                var repos = (data.repos || []).slice(0, 6);
                if (!repos.length) return false;
                labels = repos.map(function (r) { return String(r.name || 'repo').slice(0, 18); });
                values = repos.map(function (r) { return Number(r.stars) || 0; });
                details = repos.map(function (r) { return (r.language || 'Code') + ' • ' + (r.stars || 0) + ' stars'; });
            } else {
                var langs = data.languages || {};
                var names = Object.keys(langs).slice(0, 6);
                if (!names.length) return false;
                labels = names;
                values = names.map(function (k) { return Number(langs[k]) || 0; });
                details = names.map(function (k, i) { return values[i] + '% of repositories'; });
            }

            var colors = labels.map(function (_, i) { return palette[i % palette.length]; });
            var maxVal = Math.max.apply(null, values.concat([1]));

            var source = new Bokeh.ColumnDataSource({
                data: {
                    x: labels,
                    top: values,
                    color: colors,
                    detail: details
                }
            });

            var fig = baseFigure(Bokeh, {
                height: 324,
                x_range: labels,
                y_range: [0, Math.ceil(maxVal * 1.22)],
                x_grid: false,
                y_label: mode === 'stars' ? 'GitHub Stars' : 'Repository Share (%)'
            });

            var bars = fig.vbar({
                x: { field: 'x' },
                top: { field: 'top' },
                width: 0.56,
                fill_color: { field: 'color' },
                fill_alpha: 0.84,
                line_color: { field: 'color' },
                line_width: 2,
                hover_fill_alpha: 1,
                hover_line_color: '#F4F5F7',
                source: source
            });

            var dots = fig.scatter({
                x: { field: 'x' },
                y: { field: 'top' },
                size: 10,
                fill_color: '#07090C',
                line_color: { field: 'color' },
                line_width: 2.5,
                source: source
            });

            addHover(Bokeh, fig, [
                ['Item', '@x'],
                [mode === 'stars' ? 'Stars' : 'Share', '@top'],
                ['Details', '@detail']
            ], [bars, dots]);

            return mount(Bokeh, hostEl, fig, scope).then(function () { return true; });
        });
    }

    /* ----------------------------------------------------------------------
       2. GitHub Activity Timeline (Bokeh interactive time series)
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
                if (summaryByDay[day].length < 3) summaryByDay[day].push(ev.type || 'EVENT');
            });

            var days = Object.keys(byDay).sort();
            if (!days.length) return false;

            var xs = days.map(function (d) { return Date.parse(d + 'T00:00:00Z'); });
            var ys = days.map(function (d) { return byDay[d]; });
            var labels = days;
            var types = days.map(function (d) { return summaryByDay[d].join(', '); });
            var maxY = Math.max.apply(null, ys.concat([2]));

            var source = new Bokeh.ColumnDataSource({
                data: {
                    x: xs,
                    y: ys,
                    day: labels,
                    types: types
                }
            });

            var fig = baseFigure(Bokeh, {
                height: 324,
                x_axis_type: 'datetime',
                y_range: [0, maxY + 1],
                y_label: 'Public Events'
            });

            fig.varea({
                x: { field: 'x' },
                y1: 0,
                y2: { field: 'y' },
                fill_color: '#62E6E8',
                fill_alpha: 0.16,
                source: source
            });

            var line = fig.line({
                x: { field: 'x' },
                y: { field: 'y' },
                line_color: '#62E6E8',
                line_width: 3,
                source: source
            });

            var pts = fig.scatter({
                x: { field: 'x' },
                y: { field: 'y' },
                size: 11,
                fill_color: '#D6AE68',
                line_color: '#07090C',
                line_width: 2,
                hover_fill_color: '#FFF0C2',
                hover_line_color: '#62E6E8',
                source: source
            });

            addHover(Bokeh, fig, [
                ['Date', '@day'],
                ['Events', '@y'],
                ['Types', '@types']
            ], [pts, line]);

            return mount(Bokeh, hostEl, fig, scope).then(function () { return true; });
        });
    }

    /* ----------------------------------------------------------------------
       3. LeetCode Difficulty / Topic Mastery (Bokeh interactive plot)
       ---------------------------------------------------------------------- */
    function renderLeetcodeChart(hostEl, data, mode, scope) {
        return ensureBokeh().then(function (Bokeh) {
            var labels = [];
            var counts = [];
            var colors = [];
            var notes = [];

            if (mode === 'topics') {
                var skills = (data.skills || []).slice(0, 8);
                if (!skills.length) return false;
                var topicPalette = ['#62E6E8', '#4D9FFF', '#51D88A', '#D6AE68', '#FFB45E', '#A78BFA', '#38BDF8', '#FF6978'];
                labels = skills.map(function (s) { return String(s.name || 'Topic'); });
                counts = skills.map(function (s) { return Number(s.count) || 0; });
                colors = skills.map(function (_, i) { return topicPalette[i % topicPalette.length]; });
                notes = skills.map(function (s) { return String(s.level || 'core').toUpperCase() + ' TIER'; });
            } else {
                var stats = data.statistics || {};
                var total = Number(stats.total) || 0;
                if (!total) return false;
                var pct = stats.percentages || {};
                labels = ['Easy', 'Medium', 'Hard'];
                counts = [Number(stats.easy) || 0, Number(stats.medium) || 0, Number(stats.hard) || 0];
                colors = ['#00FF88', '#FFD700', '#FF1744'];
                notes = [
                    (pct.easy || 0) + '% of total solved',
                    (pct.medium || 0) + '% of total solved',
                    (pct.hard || 0) + '% of total solved'
                ];
            }

            var maxVal = Math.max.apply(null, counts.concat([1]));
            var source = new Bokeh.ColumnDataSource({
                data: {
                    x: labels,
                    top: counts,
                    color: colors,
                    note: notes
                }
            });

            var fig = baseFigure(Bokeh, {
                height: 324,
                x_range: labels,
                y_range: [0, Math.ceil(maxVal * 1.2)],
                x_grid: false,
                y_label: 'Problems Solved'
            });

            if (mode === 'topics' && fig.xaxis[0]) {
                fig.xaxis[0].major_label_orientation = 0.45;
            }

            var bars = fig.vbar({
                x: { field: 'x' },
                top: { field: 'top' },
                width: mode === 'topics' ? 0.62 : 0.46,
                fill_color: { field: 'color' },
                fill_alpha: 0.86,
                line_color: { field: 'color' },
                line_width: 2,
                hover_fill_alpha: 1,
                hover_line_color: '#F4F5F7',
                source: source
            });

            addHover(Bokeh, fig, [
                ['Category', '@x'],
                ['Solved', '@top'],
                ['Context', '@note']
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
