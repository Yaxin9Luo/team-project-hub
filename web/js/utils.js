(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};
  PH.state = PH.state || {
    data: null,
    view: "overview",
    subTab: null,
    selectedBatchId: null,
    selectedWeekId: null,
    highlightId: null
  };

  /* ------------------------------------------------------------------------
     Data Loading & Delivery Mode
     ------------------------------------------------------------------------ */

  PH.isStatic = function () {
    return window.__BOARD_MODE__ === "static";
  };

  PH.loadData = function () {
    if (window.__BOARD_DATA__) {
      return Promise.resolve(window.__BOARD_DATA__);
    }
    return fetch("data/board-data.json", { cache: "no-store" }).then(function (response) {
      if (!response.ok) {
        throw new Error("board-data.json: HTTP " + response.status);
      }
      return response.json();
    });
  };

  /* ------------------------------------------------------------------------
     Safe HTML Escaping, URL Validation & Inline Markdown Renderer
     ------------------------------------------------------------------------ */

  var ESC_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };

  PH.esc = function (value) {
    if (value === null || value === undefined) {
      return "";
    }
    return String(value).replace(/[&<>"']/g, function (ch) {
      return ESC_MAP[ch];
    });
  };

  PH.safeUrl = function (rawUrl) {
    if (rawUrl === null || rawUrl === undefined) {
      return null;
    }
    var trimmed = String(rawUrl).trim();
    if (!trimmed) {
      return null;
    }
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
      return null;
    }
    if (/^(https?|file):\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.indexOf("//") === 0 || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      return null;
    }
    return trimmed;
  };

  PH.isExternalUrl = function (rawUrl) {
    var safe = PH.safeUrl(rawUrl);
    return Boolean(safe && /^https?:\/\//i.test(safe));
  };

  PH.mdInline = function (value) {
    if (value === null || value === undefined) {
      return "";
    }
    var raw = String(value);
    var codeSlots = [];
    var linkSlots = [];

    var masked = raw.replace(/`([^`\n]+)`/g, function (_m, inner) {
      var idx = codeSlots.length;
      codeSlots.push("<code>" + PH.esc(inner) + "</code>");
      return "\u0000CODE" + idx + "\u0000";
    });

    masked = masked.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_m, label, href) {
      var idx = linkSlots.length;
      var safeHref = PH.safeUrl(href);
      var renderedLabel = PH.esc(label);
      if (safeHref && /^https?:\/\//i.test(safeHref)) {
        linkSlots.push(
          '<a href="' +
            PH.esc(safeHref) +
            '" target="_blank" rel="noopener noreferrer">' +
            renderedLabel +
            "</a>"
        );
      } else if (safeHref && /^file:\/\//i.test(safeHref)) {
        linkSlots.push('<a href="' + PH.esc(safeHref) + '">' + renderedLabel + "</a>");
      } else if (safeHref) {
        linkSlots.push(
          '<button type="button" class="inline-doc-ref" data-doc-ref="' +
            PH.esc(safeHref) +
            '" title="跳转到文档或复制路径">' +
            renderedLabel +
            "</button>"
        );
      } else {
        linkSlots.push(renderedLabel);
      }
      return "\u0000LINK" + idx + "\u0000";
    });

    var escaped = PH.esc(masked);
    escaped = escaped.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    escaped = escaped.replace(/\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*/g, "<em>$1</em>");

    escaped = escaped.replace(/\u0000LINK(\d+)\u0000/g, function (_m, idx) {
      return linkSlots[Number(idx)] || "";
    });
    return escaped.replace(/\u0000CODE(\d+)\u0000/g, function (_m, idx) {
      return codeSlots[Number(idx)] || "";
    });
  };

  /* ------------------------------------------------------------------------
     Formatting Helpers
     ------------------------------------------------------------------------ */

  PH.fmtInt = function (n) {
    if (n === null || n === undefined || isNaN(Number(n))) {
      return "—";
    }
    return Number(n).toLocaleString("en-US");
  };

  PH.fmtTokens = function (n) {
    if (n === null || n === undefined || isNaN(Number(n))) {
      return "—";
    }
    var num = Number(n);
    if (num >= 1000000) {
      return (num / 1000000).toFixed(2) + "M";
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + "k";
    }
    return String(num);
  };

  PH.fmtSeconds = function (sec) {
    if (sec === null || sec === undefined || isNaN(Number(sec))) {
      return "—";
    }
    return Number(sec).toFixed(1) + "s";
  };

  PH.fmtDurationMin = function (sec) {
    if (sec === null || sec === undefined || isNaN(Number(sec))) {
      return "—";
    }
    var n = Number(sec);
    if (n < 60) {
      return n.toFixed(0) + "s";
    }
    var mins = Math.floor(n / 60);
    var rem = Math.round(n % 60);
    return mins + "m " + (rem < 10 ? "0" : "") + rem + "s";
  };

  PH.fmtPct = function (val, digits) {
    if (val === null || val === undefined || isNaN(Number(val))) {
      return "—";
    }
    var d = digits === undefined ? 1 : digits;
    return Number(val).toFixed(d) + "%";
  };

  PH.fmtScore = function (val) {
    if (val === null || val === undefined || isNaN(Number(val))) {
      return "—";
    }
    return Number(val).toFixed(2);
  };

  PH.fmtUsd = function (val, digits) {
    if (val === null || val === undefined || isNaN(Number(val))) {
      return "—";
    }
    var d = digits === undefined ? 0 : digits;
    return "$" + Number(val).toFixed(d);
  };

  PH.fmtTimestamp = function (iso) {
    if (!iso) {
      return "—";
    }
    var s = String(iso);
    var m = s.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
    if (m) {
      return m[1] + " " + m[2] + " UTC";
    }
    return s;
  };

  /* ------------------------------------------------------------------------
     Theme Manager
     ------------------------------------------------------------------------ */

  var THEME_KEY = "project-hub-theme";

  PH.getTheme = function () {
    return document.documentElement.getAttribute("data-theme") || "dark";
  };

  PH.setTheme = function (theme, persist) {
    var next = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    if (persist !== false) {
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch (_e) {
        // ignore storage errors in restricted environments
      }
    }
    var sun = document.getElementById("icon-theme-sun");
    var moon = document.getElementById("icon-theme-moon");
    if (sun && moon) {
      sun.hidden = next === "light";
      moon.hidden = next !== "light";
    }
  };

  PH.toggleTheme = function () {
    PH.setTheme(PH.getTheme() === "dark" ? "light" : "dark", true);
    PH.toast("已切换为" + (PH.getTheme() === "dark" ? "深色模式" : "浅色模式"), "info");
  };

  PH.initTheme = function () {
    var saved = null;
    try {
      saved = window.localStorage.getItem(THEME_KEY);
    } catch (_e) {
      saved = null;
    }
    if (saved === "light" || saved === "dark") {
      PH.setTheme(saved, false);
    } else {
      var prefersLight =
        window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
      PH.setTheme(prefersLight ? "light" : "dark", false);
    }
    if (window.matchMedia) {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      var onChange = function (e) {
        try {
          if (window.localStorage.getItem(THEME_KEY)) {
            return;
          }
        } catch (_err) {
          // ignore
        }
        PH.setTheme(e.matches ? "dark" : "light", false);
      };
      if (mq.addEventListener) {
        mq.addEventListener("change", onChange);
      }
    }
  };

  /* ------------------------------------------------------------------------
     Clipboard & Toast Notifications
     ------------------------------------------------------------------------ */

  PH.toast = function (message, kind) {
    var container = document.getElementById("toast-container");
    if (!container) {
      return;
    }
    var el = document.createElement("div");
    el.className = "toast toast-" + (kind || "info");
    el.textContent = String(message);
    container.appendChild(el);
    window.setTimeout(function () {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      window.setTimeout(function () {
        if (el.parentNode) {
          el.parentNode.removeChild(el);
        }
      }, 220);
    }, 2600);
  };

  PH.copyText = function (text, label) {
    var str = String(text || "");
    var done = function () {
      PH.toast(label ? "已复制：" + label : "已复制到剪贴板", "success");
    };
    var fallback = function () {
      try {
        var ta = document.createElement("textarea");
        ta.value = str;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        done();
      } catch (_err) {
        PH.toast("复制失败，请手动选中复制", "error");
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(done, fallback);
    } else {
      fallback();
    }
  };

  /* ------------------------------------------------------------------------
     Generic Modal
     ------------------------------------------------------------------------ */

  PH.openModal = function (title, bodyHtml, onMount) {
    var overlay = document.getElementById("generic-modal");
    var titleEl = document.getElementById("generic-modal-title");
    var bodyEl = document.getElementById("generic-modal-body");
    if (!overlay || !titleEl || !bodyEl) {
      return;
    }
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    overlay.hidden = false;
    if (typeof onMount === "function") {
      onMount(bodyEl);
    }
  };

  PH.closeModal = function () {
    var overlay = document.getElementById("generic-modal");
    if (overlay) {
      overlay.hidden = true;
    }
  };

  /* ------------------------------------------------------------------------
     Badge & Label Helpers
     ------------------------------------------------------------------------ */

  var STATUS_LABELS = {
    confirmed: { text: "已确认 Confirmed", cls: "badge-emerald" },
    active: { text: "进行中 Active", cls: "badge-indigo" },
    planned: { text: "规划中 Planned", cls: "badge-neutral" },
    running: { text: "运行中 Running", cls: "badge-cyan" },
    done: { text: "已完成 Done", cls: "badge-emerald" },
    deferred: { text: "已搁置 Deferred", cls: "badge-deferred" },
    archived: { text: "已归档 Archived", cls: "badge-archived" },
    archive: { text: "归档 Archive", cls: "badge-archived" },
    accepted: { text: "Accepted", cls: "badge-emerald" },
    superseded: { text: "Superseded", cls: "badge-neutral" },
    living: { text: "Living", cls: "badge-cyan" },
    fixed: { text: "已上游修复", cls: "badge-emerald" },
    local_fix: { text: "本地已修待合并", cls: "badge-amber" },
    open: { text: "待跟进 Open", cls: "badge-rose" },
    detail_only: { text: "仅详情未入表", cls: "badge-amber" },
    discussing: { text: "讨论中", cls: "badge-indigo" },
    ready: { text: "待执行 Ready", cls: "badge-emerald" },
    consensus: { text: "已达共识", cls: "badge-cyan" },
    backlog: { text: "Backlog", cls: "badge-neutral" },
    completed: { text: "Completed", cls: "badge-emerald" },
    frozen_baseline: { text: "冻结基线 Frozen", cls: "badge-archived" },
    pivot: { text: "阶段更新 Pivot", cls: "badge-violet" },
    digest: { text: "常规周报 Digest", cls: "badge-indigo" },
    baseline: { text: "Baseline", cls: "badge-indigo" },
    variant: { text: "Variant", cls: "badge-cyan" },
    control: { text: "Control 对照", cls: "badge-amber" },
    clean: { text: "clean", cls: "badge-emerald" },
    modified: { text: "modified", cls: "badge-amber" },
    untracked: { text: "untracked", cls: "badge-cyan" },
    unknown: { text: "unknown", cls: "badge-neutral" }
  };

  PH.statusBadge = function (status, customText) {
    var meta = STATUS_LABELS[status] || { text: String(status || ""), cls: "badge-neutral" };
    return '<span class="badge ' + meta.cls + '">' + PH.esc(customText || meta.text) + "</span>";
  };

  PH.severityBadge = function (severity) {
    var map = {
      high: { text: "高优先级 / 强注意", cls: "badge-rose" },
      medium: { text: "中", cls: "badge-amber" },
      low: { text: "低", cls: "badge-cyan" }
    };
    var meta = map[severity] || { text: String(severity || ""), cls: "badge-neutral" };
    return '<span class="badge ' + meta.cls + '">' + PH.esc(meta.text) + "</span>";
  };

  PH.priorityBadge = function (priority) {
    var map = {
      P0: "badge-rose",
      P1: "badge-amber",
      P2: "badge-cyan"
    };
    return '<span class="badge ' + (map[priority] || "badge-neutral") + '">' + PH.esc(priority) + "</span>";
  };

  PH.trackBadge = function (track) {
    var map = {
      active: { text: "当前主线", cls: "badge-indigo" },
      research: { text: "研究主线", cls: "badge-indigo" },
      platform: { text: "工程底座", cls: "badge-amber" },
      frozen: { text: "已冻结储备", cls: "badge-archived" },
      archive: { text: "历史归档", cls: "badge-archived" },
      shared: { text: "通用规范", cls: "badge-cyan" },
      external: { text: "外部链接", cls: "badge-violet" }
    };
    var meta = map[track] || { text: String(track || ""), cls: "badge-neutral" };
    return '<span class="badge ' + meta.cls + '">' + PH.esc(meta.text) + "</span>";
  };

  PH.toneClass = function (tone) {
    if (tone === "positive" || tone === "warning" || tone === "negative") {
      return "tone-" + tone;
    }
    return "tone-neutral";
  };

  PH.toneBadgeClass = function (tone) {
    var map = {
      positive: "badge-emerald",
      warning: "badge-amber",
      negative: "badge-rose",
      neutral: "badge-neutral"
    };
    return map[tone] || "badge-neutral";
  };

  PH.renderRefChip = function (ref, docPaths) {
    var str = String(ref || "").trim();
    if (!str) {
      return "";
    }
    if (PH.isExternalUrl(str)) {
      var safeHref = PH.safeUrl(str);
      return (
        '<a class="path-chip path-chip-external" href="' +
        PH.esc(safeHref) +
        '" target="_blank" rel="noopener noreferrer" title="在新标签页打开外部链接">' +
        '<span class="path-chip-val">' +
        PH.esc(str) +
        "</span>" +
        PH.icon("external") +
        "</a>"
      );
    }
    if (/^ADR-\d+$/.test(str)) {
      return (
        '<button type="button" class="badge badge-indigo badge-link mono" data-jump-view="decisions" data-jump-id="' +
        PH.esc(str) +
        '">' +
        PH.esc(str) +
        "</button>"
      );
    }
    if (/^(?:ISS|F|ISSUE)-\d+$/.test(str)) {
      return (
        '<button type="button" class="badge badge-amber badge-link mono" data-jump-view="issues" data-jump-id="' +
        PH.esc(str) +
        '">' +
        PH.esc(str) +
        "</button>"
      );
    }
    if (/^IDEA-\d+$/.test(str)) {
      return (
        '<button type="button" class="badge badge-violet badge-link mono" data-jump-view="ideas" data-jump-id="' +
        PH.esc(str) +
        '">' +
        PH.esc(str) +
        "</button>"
      );
    }
    if (docPaths && docPaths[str]) {
      return (
        '<button type="button" class="path-chip" data-jump-view="docs" data-jump-id="doc-' +
        PH.esc(str.replace(/[^a-zA-Z0-9]+/g, "-")) +
        '" title="在活文档中心查看">' +
        '<span class="path-chip-val">' +
        PH.esc(str) +
        "</span> →</button>"
      );
    }
    return (
      '<button type="button" class="path-chip" data-copy="' +
      PH.esc(str) +
      '" data-copy-label="路径 ' +
      PH.esc(str) +
      '" title="点击复制路径">' +
      '<span class="path-chip-val">' +
      PH.esc(str) +
      "</span>" +
      PH.icon("copy") +
      "</button>"
    );
  };

  /* ------------------------------------------------------------------------
     YAML Serialization Helpers (for PR Draft Generators)
     ------------------------------------------------------------------------ */

  PH.yamlQuote = function (val) {
    var s = String(val === null || val === undefined ? "" : val).replace(/\r\n/g, "\n");
    return (
      '"' +
      s
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\n") +
      '"'
    );
  };

  PH.yamlListLines = function (items, indent) {
    var pad = indent || "    ";
    var clean = (items || [])
      .map(function (x) {
        return String(x || "").trim();
      })
      .filter(Boolean);
    if (!clean.length) {
      return pad + "- " + PH.yamlQuote("待补充");
    }
    return clean
      .map(function (item) {
        return pad + "- " + PH.yamlQuote(item);
      })
      .join("\n");
  };

  PH.todayISO = function () {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return (
      d.getFullYear() +
      "-" +
      (m < 10 ? "0" : "") +
      m +
      "-" +
      (day < 10 ? "0" : "") +
      day
    );
  };

  /* ------------------------------------------------------------------------
     Schema v2 Lookup Helpers
     ------------------------------------------------------------------------ */

  PH.getIssueLedger = function (data) {
    return (data && (data.issue_ledger || data.friction_ledger)) || {
      path: "",
      rule: "",
      items: [],
      counts: { total: 0, fixed: 0, local_fix: 0, open: 0 },
      missing_details: [],
      missing_rows: []
    };
  };

  PH.getOrderedFactorSpaces = function (data) {
    var raw =
      data && Array.isArray(data.factor_spaces) && data.factor_spaces.length
        ? data.factor_spaces.slice()
        : data && data.factor_space && data.factor_space.name
        ? [data.factor_space]
        : [];
    raw.sort(function (a, b) {
      var rankA = a.role === "active" ? 0 : 1;
      var rankB = b.role === "active" ? 0 : 1;
      if (rankA !== rankB) {
        return rankA - rankB;
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    return raw;
  };

  PH.getActiveFactorSpace = function (data) {
    var spaces = PH.getOrderedFactorSpaces(data);
    return spaces[0] || null;
  };

  PH.getPlannedSweepById = function (data, sweepId) {
    var sweeps = (data && data.experiments && data.experiments.planned_sweeps) || [];
    if (!sweeps.length) {
      return null;
    }
    if (!sweepId) {
      return sweeps[0];
    }
    for (var i = 0; i < sweeps.length; i++) {
      if (sweeps[i].id === sweepId) {
        return sweeps[i];
      }
    }
    return null;
  };

  PH.getAnchorEntryById = function (data, entryId) {
    var entries =
      (data &&
        data.experiments &&
        data.experiments.external_anchors &&
        data.experiments.external_anchors.entries) ||
      [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].id === entryId) {
        return entries[i];
      }
    }
    return null;
  };

  PH.getLatestBatch = function (data) {
    var batches = (data && data.experiments && data.experiments.batches) || [];
    if (!batches.length) {
      return null;
    }
    var latestId = data.stats && data.stats.experiments && data.stats.experiments.latest_batch_id;
    for (var i = 0; i < batches.length; i++) {
      if (batches[i].id === latestId) {
        return batches[i];
      }
    }
    return batches[0];
  };

  PH.getBatchById = function (data, batchId) {
    var batches = (data && data.experiments && data.experiments.batches) || [];
    for (var i = 0; i < batches.length; i++) {
      if (batches[i].id === batchId) {
        return batches[i];
      }
    }
    return batches[0] || null;
  };

  PH.getWeekById = function (data, weekId) {
    var weeks = (data && data.weekly && data.weekly.weeks) || [];
    var target = weekId || (data && data.weekly && data.weekly.latest_week_id);
    for (var i = 0; i < weeks.length; i++) {
      if (weeks[i].id === target) {
        return weeks[i];
      }
    }
    return weeks[0] || null;
  };

  PH.getIssueRangeLabel = function (data) {
    var items = PH.getIssueLedger(data).items || [];
    if (!items.length) {
      return "0 条";
    }
    if (items.length === 1) {
      return items[0].id;
    }
    return items[0].id + "–" + items[items.length - 1].id;
  };

  /* ------------------------------------------------------------------------
     Weekly Markdown Exporter (Schema v2 aware)
     ------------------------------------------------------------------------ */

  PH.buildWeeklyMarkdown = function (data, weekId) {
    var week = PH.getWeekById(data, weekId);
    var brand = (data && data.project && (data.project.brand_name || data.project.title)) || "Project Hub";
    if (!week) {
      return "# " + brand + " 周报\n\n暂无周报数据。\n";
    }
    var batch = week.experiment_spotlight_batch_id ? PH.getBatchById(data, week.experiment_spotlight_batch_id) : null;
    var sweep = week.spotlight_sweep_id ? PH.getPlannedSweepById(data, week.spotlight_sweep_id) : null;
    var anchorIds = Array.isArray(week.spotlight_anchor_ids) ? week.spotlight_anchor_ids : [];
    var anchors = anchorIds
      .map(function (aid) {
        return PH.getAnchorEntryById(data, aid);
      })
      .filter(Boolean);

    var lines = [];
    lines.push("# " + week.id + " · " + week.title);
    lines.push("");
    lines.push(
      "> 日期：" +
        week.date +
        "（周期 " +
        week.week_start +
        " ~ " +
        week.week_end +
        "）｜汇报人：" +
        week.presenter +
        (week.milestone ? "｜里程碑：" + week.milestone : "")
    );
    lines.push("");
    lines.push(week.headline);
    lines.push("");
    lines.push("## 本周关键数字");
    lines.push("");
    (week.kpis || []).forEach(function (k) {
      lines.push("- **" + k.label + "**: `" + k.value + "` — " + k.detail);
    });
    lines.push("");
    lines.push("## 本周完成");
    lines.push("");
    (week.completed_this_week || []).forEach(function (item) {
      lines.push("- **[" + item.date + "] " + item.title + "**：" + item.detail);
    });

    if (sweep) {
      lines.push("");
      lines.push("## [计划中] 计划消融：" + sweep.title);
      lines.push("");
      lines.push("- 因子空间：`" + sweep.factor_space + "`（" + sweep.cell_count + " cells / " + sweep.contrast_count + " contrasts）");
      (sweep.cells || []).forEach(function (c) {
        lines.push("- `" + c.id + "` (" + c.role + "): **" + c.label + "** — " + c.question);
      });
    }

    if (anchors.length) {
      var ea = data && data.experiments && data.experiments.external_anchors;
      var scoreName = (ea && ea.scoring && ea.scoring.score_name) || "Score";
      lines.push("");
      lines.push("## [外部公开锚点] " + ((ea && ea.benchmark) || "External Benchmark") + (ea && ea.as_of ? " (as of " + ea.as_of + ")" : ""));
      lines.push("");
      lines.push("| 模型 (Runner) | 角色 | 总 API 花费 | " + scoreName + " (Blog) | " + scoreName + " (Live) | Live 排名 |");
      lines.push("| --- | --- | ---: | ---: | ---: | ---: |");
      anchors.forEach(function (a) {
        lines.push(
          "| " +
            a.display +
            " | " +
            a.role +
            " | " +
            PH.fmtUsd(a.total_api_usd) +
            " | " +
            Number(a.eci_blog).toFixed(2) +
            " | " +
            Number(a.eci_live).toFixed(2) +
            " | #" +
            a.rank_live +
            " |"
        );
      });
    }

    if (batch) {
      lines.push("");
      lines.push("## [" + (batch.lifecycle === "archive" ? "冻结历史实测" : "实测批次") + "] " + batch.title);
      lines.push("");
      if (batch.archive_note) {
        lines.push("> **归档说明**：" + batch.archive_note);
        lines.push("");
      }
      lines.push("| 策略 | 得分 | 通过项 | 轮次 | Wall Time | Prompt Tokens | KV 缓存命中 | Strict Errors |");
      lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
      (batch.strategies || []).forEach(function (s) {
        lines.push(
          "| `" +
            s.candidate_id +
            "`" +
            (s.pareto_frontier ? " ★" : "") +
            " | " +
            PH.fmtScore(s.score) +
            " | " +
            s.passed_items +
            "/" +
            s.total_items +
            " | " +
            s.turns +
            " | " +
            PH.fmtSeconds(s.wall_seconds) +
            " | " +
            PH.fmtTokens(s.prompt_tokens) +
            " | " +
            PH.fmtPct(s.cache_hit_rate, 2) +
            " | " +
            s.strict_errors +
            " |"
        );
      });
      lines.push("");
      (batch.caveats || [])
        .filter(function (c) {
          return c.severity === "high";
        })
        .forEach(function (c) {
          lines.push("> **注意（" + c.title + "）**：" + c.detail);
        });
    }
    lines.push("");
    lines.push("## 核心发现");
    lines.push("");
    (week.top_findings || []).forEach(function (f) {
      lines.push("- **" + f.title + "**：" + f.evidence + " → 启示：" + f.implication);
    });
    lines.push("");
    lines.push("## 关键决策与问题改进");
    lines.push("");
    (week.decisions_and_transfers || []).forEach(function (d) {
      lines.push("- `" + d.ref + "` (" + d.status + ") **" + d.title + "**：" + d.note);
    });
    lines.push("");
    lines.push("## 阻塞项与风险");
    lines.push("");
    (week.blockers_and_risks || []).forEach(function (r) {
      lines.push("- **[" + r.severity.toUpperCase() + "] " + r.title + "**：" + r.detail + "（缓解：" + r.mitigation + "）");
    });
    lines.push("");
    lines.push("## 组会讨论议题");
    lines.push("");
    (week.discussion_topics || []).forEach(function (t, i) {
      lines.push((i + 1) + ". **" + t.title + "**：" + t.question);
      (t.options || []).forEach(function (opt) {
        lines.push("   - 选项：" + opt);
      });
    });
    lines.push("");
    lines.push("## 下周计划");
    lines.push("");
    (week.next_week_plan || []).forEach(function (p) {
      lines.push(
        "- [" +
          p.priority +
          "]" +
          (p.gate ? " **[Pre-Live Gate]**" : "") +
          " **" +
          p.title +
          "**：" +
          p.detail
      );
    });
    lines.push("");
    return lines.join("\n");
  };

  /* ------------------------------------------------------------------------
     Inline SVG Icon Library
     ------------------------------------------------------------------------ */

  var ICONS = {
    overview:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>',
    roadmap:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"></circle><circle cx="18" cy="18" r="3"></circle><path d="M9 6h5a4 4 0 0 1 0 8H10a4 4 0 0 0 0 8h5"></path></svg>',
    experiments:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"></path><path d="M10 3v6.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V3"></path><path d="M7.5 15h9"></path></svg>',
    decisions:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>',
    docs:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"></path></svg>',
    issues:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    ideas:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"></path></svg>',
    weekly:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
    copy:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    chevron:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>',
    plus:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
    external:
      '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>'
  };

  PH.icon = function (name) {
    return ICONS[name] || "";
  };

  /* ------------------------------------------------------------------------
     High-Severity Caveats Strip Helper
     ------------------------------------------------------------------------ */

  PH.renderHighCaveatStrip = function (batch) {
    var highs = ((batch && batch.caveats) || []).filter(function (c) {
      return c.severity === "high";
    });
    if (!highs.length) {
      return "";
    }
    var pills = highs
      .map(function (c) {
        return (
          '<span class="badge badge-rose" title="' +
          PH.esc(c.detail) +
          '">! ' +
          PH.mdInline(c.title) +
          "</span>"
        );
      })
      .join("");
    return (
      '<div class="caveat-inline-strip">' +
      '<strong style="color:var(--accent-amber);">解读边界：</strong>' +
      pills +
      "</div>"
    );
  };
})();
