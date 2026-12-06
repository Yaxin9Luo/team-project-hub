(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.charts = PH.charts || {};

  var tooltipInitialized = false;

  PH.initChartTooltips = function () {
    if (tooltipInitialized) {
      return;
    }
    tooltipInitialized = true;
    var tip = document.getElementById("hb-chart-tooltip");
    if (!tip) {
      return;
    }

    function positionTip(clientX, clientY) {
      var pad = 14;
      var rect = tip.getBoundingClientRect();
      var left = clientX + pad;
      var top = clientY + pad;
      if (left + rect.width > window.innerWidth - 10) {
        left = Math.max(10, clientX - rect.width - pad);
      }
      if (top + rect.height > window.innerHeight - 10) {
        top = Math.max(10, clientY - rect.height - pad);
      }
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    }

    function showTip(el, clientX, clientY) {
      var title = el.getAttribute("data-tip-title") || "";
      var rawRows = el.getAttribute("data-tip-rows") || "[]";
      var rows = [];
      try {
        rows = JSON.parse(rawRows);
      } catch (_e) {
        rows = [];
      }
      var html = '<div class="chart-tooltip-title">' + PH.esc(title) + "</div>";
      for (var i = 0; i < rows.length; i++) {
        html +=
          '<div class="chart-tooltip-row"><span>' +
          PH.esc(rows[i][0]) +
          "</span><span>" +
          PH.esc(rows[i][1]) +
          "</span></div>";
      }
      tip.innerHTML = html;
      tip.hidden = false;
      positionTip(clientX, clientY);
    }

    document.addEventListener("mousemove", function (e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-tip-title]") : null;
      if (!target) {
        tip.hidden = true;
        return;
      }
      showTip(target, e.clientX, e.clientY);
    });

    document.addEventListener("mouseleave", function () {
      tip.hidden = true;
    });

    document.addEventListener("scroll", function () {
      tip.hidden = true;
    }, true);

    document.addEventListener("focusin", function (e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-tip-title]") : null;
      if (!target) {
        return;
      }
      var rect = target.getBoundingClientRect();
      showTip(target, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });

    document.addEventListener("focusout", function (e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-tip-title]") : null;
      if (target) {
        tip.hidden = true;
      }
    });
  };

  function encodeTipRows(rows) {
    return PH.esc(JSON.stringify(rows));
  }

  var TOPIC_PALETTE = ["var(--accent-indigo)", "var(--accent-cyan)", "var(--accent-violet)", "var(--accent-amber)"];

  function topicColor(topic, index) {
    if (topic === "baseline") {
      return "var(--accent-indigo)";
    }
    if (topic === "topic-1") {
      return "var(--accent-cyan)";
    }
    if (topic === "topic-2") {
      return "var(--accent-violet)";
    }
    return TOPIC_PALETTE[index % TOPIC_PALETTE.length];
  }

  /* ------------------------------------------------------------------------
     1. Pareto Frontier Chart (Score vs Cumulative Prompt Tokens)
     ------------------------------------------------------------------------ */

  PH.charts.renderParetoChart = function (batch, options) {
    var opts = options || {};
    var compact = Boolean(opts.compact);
    var strategies = (batch && batch.strategies) || [];
    if (!strategies.length) {
      return '<div class="empty-state">暂无策略数据</div>';
    }

    var W = compact ? 580 : 660;
    var H = compact ? 290 : 340;
    var padL = 56;
    var padR = 32;
    var padT = 26;
    var padB = 46;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var maxTokensM = 0;
    var minScore = 1;
    for (var i = 0; i < strategies.length; i++) {
      var m = (strategies[i].prompt_tokens || 0) / 1000000;
      if (m > maxTokensM) {
        maxTokensM = m;
      }
      if (strategies[i].score < minScore) {
        minScore = strategies[i].score;
      }
    }
    var xMax = Math.max(2, Math.ceil((maxTokensM * 1.15) / 2) * 2);
    var yMin = Math.max(0, Math.floor((minScore - 0.08) * 20) / 20);
    var yMax = 1.0;

    function xPos(tokens) {
      return padL + ((tokens / 1000000) / xMax) * plotW;
    }
    function yPos(score) {
      return padT + ((yMax - score) / (yMax - yMin || 0.25)) * plotH;
    }

    var gridHtml = "";
    var yStep = (yMax - yMin) <= 0.3 ? 0.05 : 0.1;
    for (var yv = yMin; yv <= yMax + 0.001; yv += yStep) {
      var roundedY = Number(yv.toFixed(2));
      var py = yPos(roundedY);
      gridHtml +=
        '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="var(--chart-grid)" stroke-width="1" />' +
        '<text x="' + (padL - 8) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" fill="var(--chart-muted)" font-size="11" font-family="var(--font-mono)">' + roundedY.toFixed(2) + "</text>";
    }

    var xStep = xMax <= 6 ? 1 : xMax <= 20 ? 5 : 10;
    for (var xv = 0; xv <= xMax; xv += xStep) {
      var px = padL + (xv / xMax) * plotW;
      gridHtml +=
        '<line x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--chart-grid)" stroke-width="1" />' +
        '<text x="' + px.toFixed(1) + '" y="' + (H - padB + 17) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11" font-family="var(--font-mono)">' + xv + "M</text>";
    }

    var frontier = strategies
      .filter(function (s) {
        return s.pareto_frontier;
      })
      .sort(function (a, b) {
        return a.prompt_tokens - b.prompt_tokens;
      });

    var frontierSvg = "";
    if (frontier.length >= 2) {
      var pts = frontier
        .map(function (s) {
          return xPos(s.prompt_tokens).toFixed(1) + "," + yPos(s.score).toFixed(1);
        })
        .join(" ");
      frontierSvg +=
        '<polyline points="' +
        pts +
        '" fill="none" stroke="var(--accent-emerald)" stroke-width="2.2" stroke-dasharray="6 4" opacity="0.9" />';
    }

    var nodes = strategies.map(function (s, idx) {
      var cx = xPos(s.prompt_tokens);
      var cy = yPos(s.score);
      var dx = cx > W - padR - 120 ? -10 : 10;
      var dy = cy < padT + 28 ? 16 : -10;
      var anchor = cx > W - padR - 120 ? "end" : "start";
      return {
        s: s,
        idx: idx,
        cx: cx,
        cy: cy,
        lx: cx + dx,
        ly: cy + dy,
        anchor: anchor
      };
    });

    for (var pass = 0; pass < 4; pass++) {
      for (var a = 0; a < nodes.length; a++) {
        for (var b = a + 1; b < nodes.length; b++) {
          var na = nodes[a];
          var nb = nodes[b];
          if (Math.abs(na.lx - nb.lx) < 92 && Math.abs(na.ly - nb.ly) < 16) {
            if (na.ly <= nb.ly) {
              na.ly -= 9;
              nb.ly += 11;
            } else {
              nb.ly -= 9;
              na.ly += 11;
            }
          }
        }
      }
    }

    var seenTopics = {};
    var topicList = [];
    var pointsSvg = "";
    nodes.forEach(function (n) {
      var s = n.s;
      if (s.topic && !seenTopics[s.topic]) {
        seenTopics[s.topic] = true;
        topicList.push(s.topic);
      }
      var color = s.pareto_frontier ? "var(--accent-emerald)" : topicColor(s.topic, n.idx);
      var r = s.pareto_frontier ? 7 : 5.5;
      var tipRows = [
        ["得分", PH.fmtScore(s.score) + " (" + s.passed_items + "/" + s.total_items + ")"],
        ["Prompt Tokens", PH.fmtTokens(s.prompt_tokens) + " (" + PH.fmtInt(s.prompt_tokens) + ")"],
        ["轮次 / 调用", s.turns + " 轮 / " + s.tool_calls + " 次"],
        ["Wall Time", PH.fmtSeconds(s.wall_seconds) + " (local " + PH.fmtPct((100 * s.local_seconds) / (s.wall_seconds || 1), 1) + ")"],
        ["KV 缓存命中", PH.fmtPct(s.cache_hit_rate, 2) + " (breaks=" + s.prefix_breaks + ")"],
        ["Pareto 前沿", s.pareto_frontier ? "是 ★" : "否"]
      ];
      var ly = Math.max(padT + 11, Math.min(H - padB - 6, n.ly));
      var lx = Math.max(padL + 6, Math.min(W - padR - 6, n.lx));

      pointsSvg +=
        '<g class="chart-interactive" tabindex="0" data-tip-title="' +
        PH.esc(s.candidate_id) +
        '" data-tip-rows="' +
        encodeTipRows(tipRows) +
        '">';
      if (s.pareto_frontier) {
        pointsSvg +=
          '<circle cx="' + n.cx.toFixed(1) + '" cy="' + n.cy.toFixed(1) + '" r="12" fill="var(--accent-emerald)" opacity="0.18" />';
      }
      pointsSvg +=
        '<circle cx="' +
        n.cx.toFixed(1) +
        '" cy="' +
        n.cy.toFixed(1) +
        '" r="' +
        r +
        '" fill="' +
        color +
        '" stroke="var(--chart-dot-stroke)" stroke-width="2" />' +
        '<text x="' +
        lx.toFixed(1) +
        '" y="' +
        ly.toFixed(1) +
        '" text-anchor="' +
        n.anchor +
        '" fill="var(--chart-text)" font-size="11" font-weight="' +
        (s.pareto_frontier ? "700" : "600") +
        '" font-family="var(--font-mono)">' +
        PH.esc(s.candidate_id) +
        (s.pareto_frontier ? " ★" : "") +
        "</text></g>";
    });

    var svg =
      '<div class="chart-svg-wrap">' +
      '<svg class="chart-svg" viewBox="0 0 ' +
      W +
      " " +
      H +
      '" role="img" aria-label="Pareto Frontier: Score vs Prompt Tokens">' +
      gridHtml +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke="var(--chart-axis)" stroke-width="1.2" />' +
      '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke="var(--chart-axis)" stroke-width="1.2" />' +
      '<text x="' + (padL + plotW / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11.5">累计 Prompt Tokens（越左越省）</text>' +
      '<text x="16" y="' + (padT + plotH / 2).toFixed(1) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11.5" transform="rotate(-90 16 ' + (padT + plotH / 2).toFixed(1) + ')">得分 Score（越高越好）</text>' +
      frontierSvg +
      pointsSvg +
      "</svg></div>";

    var legend =
      '<div class="chart-legend">' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-emerald);"></span>Pareto 前沿策略 ★</span>' +
      topicList
        .map(function (tp, idx) {
          return '<span class="chart-legend-item"><span class="chart-swatch" style="background:' + topicColor(tp, idx) + ';"></span>' + PH.esc(tp) + "</span>";
        })
        .join("") +
      "</div>";

    var basis =
      !opts.hideBasis && batch.pareto_basis
        ? '<div class="chart-basis-note">' + PH.mdInline(batch.pareto_basis) + "</div>"
        : "";

    return svg + legend + basis;
  };

  /* ------------------------------------------------------------------------
     2. Wall Time Breakdown Chart (API seconds vs Local seconds)
     ------------------------------------------------------------------------ */

  PH.charts.renderWallTimeChart = function (batch, options) {
    var opts = options || {};
    var strategies = (batch && batch.strategies) || [];
    if (!strategies.length) {
      return '<div class="empty-state">暂无耗时数据</div>';
    }

    var W = opts.compact ? 580 : 660;
    var rowH = 38;
    var padL = 136;
    var padR = 130;
    var padT = 18;
    var padB = 34;
    var H = padT + strategies.length * rowH + padB;
    var plotW = W - padL - padR;

    var maxWall = 0;
    strategies.forEach(function (s) {
      if (s.wall_seconds > maxWall) {
        maxWall = s.wall_seconds;
      }
    });
    var xMax = Math.max(100, Math.ceil((maxWall * 1.1) / 100) * 100);

    var gridSvg = "";
    var step = xMax <= 400 ? 100 : xMax <= 1500 ? 300 : 500;
    for (var xv = 0; xv <= xMax; xv += step) {
      var gx = padL + (xv / xMax) * plotW;
      gridSvg +=
        '<line x1="' + gx.toFixed(1) + '" y1="' + padT + '" x2="' + gx.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--chart-grid)" stroke-width="1" />' +
        '<text x="' + gx.toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11" font-family="var(--font-mono)">' + xv + "s</text>";
    }

    var barsSvg = "";
    strategies.forEach(function (s, idx) {
      var y = padT + idx * rowH + 7;
      var barH = 22;
      var apiW = (s.api_seconds / xMax) * plotW;
      var localW = (s.local_seconds / xMax) * plotW;
      var totalW = apiW + localW;
      var localPct = s.wall_seconds > 0 ? (100 * s.local_seconds) / s.wall_seconds : 0;
      var isHighLocal = localPct >= 50;

      var tipRows = [
        ["总耗时 Wall Time", PH.fmtSeconds(s.wall_seconds) + " (" + PH.fmtDurationMin(s.wall_seconds) + ")"],
        ["模型 API 耗时", PH.fmtSeconds(s.api_seconds) + " (" + PH.fmtPct(100 - localPct, 1) + ")"],
        ["本地执行耗时", PH.fmtSeconds(s.local_seconds) + " (" + PH.fmtPct(localPct, 1) + ")"],
        ["中位 TTFT / Call", s.median_ttft_ms + "ms / " + s.median_call_ms + "ms"]
      ];

      barsSvg +=
        '<g class="chart-interactive" data-tip-title="' +
        PH.esc(s.candidate_id) +
        ' · 耗时拆解" data-tip-rows="' +
        encodeTipRows(tipRows) +
        '">' +
        '<text x="' + (padL - 10) + '" y="' + (y + 15) + '" text-anchor="end" fill="var(--chart-text)" font-size="11.5" font-weight="600" font-family="var(--font-mono)">' +
        PH.esc(s.candidate_id) +
        "</text>" +
        '<rect x="' + padL + '" y="' + y + '" width="' + Math.max(1, apiW).toFixed(1) + '" height="' + barH + '" rx="4" fill="var(--accent-indigo)" />' +
        '<rect x="' + (padL + apiW).toFixed(1) + '" y="' + y + '" width="' + Math.max(1, localW).toFixed(1) + '" height="' + barH + '" rx="4" fill="' + (isHighLocal ? "var(--accent-rose)" : "var(--accent-amber)") + '" />' +
        '<text x="' + (padL + totalW + 8).toFixed(1) + '" y="' + (y + 15) + '" text-anchor="start" fill="' + (isHighLocal ? "var(--accent-rose)" : "var(--chart-text)") + '" font-size="11" font-weight="' + (isHighLocal ? "700" : "600") + '" font-family="var(--font-mono)">' +
        Math.round(s.wall_seconds) + "s · " + localPct.toFixed(1) + "% local" +
        "</text></g>";
    });

    var svg =
      '<div class="chart-svg-wrap">' +
      '<svg class="chart-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Wall Time Breakdown: API vs Local">' +
      gridSvg +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke="var(--chart-axis)" stroke-width="1.2" />' +
      barsSvg +
      "</svg></div>";

    var legend =
      '<div class="chart-legend">' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-indigo);"></span>API 耗时 (api_seconds)</span>' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-amber);"></span>本地执行 (&lt;50%)</span>' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-rose);"></span>本地瓶颈 (&ge;50%)</span>' +
      "</div>";

    return svg + legend;
  };

  /* ------------------------------------------------------------------------
     3. Tool Surface & Shell Usage Chart
     ------------------------------------------------------------------------ */

  PH.charts.renderToolUsageChart = function (batch, options) {
    var opts = options || {};
    var strategies = (batch && batch.strategies) || [];
    if (!strategies.length) {
      return '<div class="empty-state">暂无工具调用数据</div>';
    }

    var W = opts.compact ? 580 : 660;
    var rowH = 38;
    var padL = 136;
    var padR = 132;
    var padT = 18;
    var padB = 34;
    var H = padT + strategies.length * rowH + padB;
    var plotW = W - padL - padR;

    var maxCalls = 0;
    strategies.forEach(function (s) {
      if (s.tool_calls > maxCalls) {
        maxCalls = s.tool_calls;
      }
    });
    var xMax = Math.max(40, Math.ceil((maxCalls * 1.1) / 20) * 20);

    var gridSvg = "";
    var step = xMax <= 120 ? 20 : 40;
    for (var xv = 0; xv <= xMax; xv += step) {
      var gx = padL + (xv / xMax) * plotW;
      gridSvg +=
        '<line x1="' + gx.toFixed(1) + '" y1="' + padT + '" x2="' + gx.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--chart-grid)" stroke-width="1" />' +
        '<text x="' + gx.toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11" font-family="var(--font-mono)">' + xv + "</text>";
    }

    var barsSvg = "";
    strategies.forEach(function (s, idx) {
      var nt = s.native_tools || {};
      var nativeCount = 0;
      Object.keys(nt).forEach(function (k) {
        nativeCount += Number(nt[k]) || 0;
      });
      var bashWrites = Math.min(s.bash_calls || 0, s.bash_writes || 0);
      var bashOther = Math.max(0, (s.bash_calls || 0) - bashWrites);
      var total = nativeCount + bashWrites + bashOther;
      var nativePct = total > 0 ? (100 * nativeCount) / total : 0;

      var y = padT + idx * rowH + 7;
      var barH = 22;
      var wNative = (nativeCount / xMax) * plotW;
      var wBashWrite = (bashWrites / xMax) * plotW;
      var wBashOther = (bashOther / xMax) * plotW;
      var totalW = wNative + wBashWrite + wBashOther;

      var toolSummary = Object.keys(nt)
        .map(function (k) {
          var v = nt[k];
          return k + "=" + (v === null || v === undefined ? "—" : v);
        })
        .join(", ");

      var tipRows = [
        ["总工具调用", String(s.tool_calls)],
        ["原生结构化工具", nativeCount + " 次 (" + nativePct.toFixed(1) + "%)"],
        ["工具明细", toolSummary || "—"],
        ["Shell 写仓 (bypass)", bashWrites + " 次"],
        ["其他 Shell 调用", bashOther + " 次"]
      ];

      barsSvg +=
        '<g class="chart-interactive" data-tip-title="' +
        PH.esc(s.candidate_id) +
        ' · 工具面分布" data-tip-rows="' +
        encodeTipRows(tipRows) +
        '">' +
        '<text x="' + (padL - 10) + '" y="' + (y + 15) + '" text-anchor="end" fill="var(--chart-text)" font-size="11.5" font-weight="600" font-family="var(--font-mono)">' +
        PH.esc(s.candidate_id) +
        "</text>";

      if (wNative > 0) {
        barsSvg +=
          '<rect x="' + padL + '" y="' + y + '" width="' + wNative.toFixed(1) + '" height="' + barH + '" rx="3" fill="var(--accent-emerald)" />';
      }
      if (wBashWrite > 0) {
        barsSvg +=
          '<rect x="' + (padL + wNative).toFixed(1) + '" y="' + y + '" width="' + wBashWrite.toFixed(1) + '" height="' + barH + '" rx="3" fill="var(--accent-amber)" />';
      }
      if (wBashOther > 0) {
        barsSvg +=
          '<rect x="' + (padL + wNative + wBashWrite).toFixed(1) + '" y="' + y + '" width="' + wBashOther.toFixed(1) + '" height="' + barH + '" rx="3" fill="var(--chart-bar-other)" />';
      }

      barsSvg +=
        '<text x="' + (padL + totalW + 8).toFixed(1) + '" y="' + (y + 15) + '" text-anchor="start" fill="var(--chart-text)" font-size="11" font-weight="600" font-family="var(--font-mono)">' +
        total + " · " + nativePct.toFixed(0) + "% native" +
        "</text></g>";
    });

    var svg =
      '<div class="chart-svg-wrap">' +
      '<svg class="chart-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Tool Surface vs Shell Writes">' +
      gridSvg +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke="var(--chart-axis)" stroke-width="1.2" />' +
      barsSvg +
      "</svg></div>";

    var legend =
      '<div class="chart-legend">' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-emerald);"></span>原生结构化工具</span>' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-amber);"></span>Shell 写仓 (Bypass)</span>' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--chart-bar-other);"></span>其他 Shell（验证/运行/检查）</span>' +
      "</div>";

    return svg + legend;
  };

  /* ------------------------------------------------------------------------
     4. External Benchmark Anchors Chart (Spend vs Score)
     ------------------------------------------------------------------------ */

  PH.charts.renderAnchorCostEciChart = function (externalAnchors, options) {
    var opts = options || {};
    var compact = Boolean(opts.compact);
    var ea = externalAnchors || {};
    var entries = Array.isArray(ea.entries) ? ea.entries : [];
    var tasks = Array.isArray(ea.tasks) ? ea.tasks : [];
    var scoreName = (ea.scoring && ea.scoring.score_name) || "Score";
    if (Array.isArray(opts.filterIds) && opts.filterIds.length) {
      var idSet = {};
      opts.filterIds.forEach(function (id) {
        idSet[id] = true;
      });
      entries = entries.filter(function (e) {
        return Boolean(idSet[e.id]);
      });
    }
    if (!entries.length) {
      return '<div class="empty-state">暂无外部基准锚点数据</div>';
    }

    var W = compact ? 580 : 680;
    var H = compact ? 270 : 330;
    var padL = 56;
    var padR = 40;
    var padT = 26;
    var padB = 46;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var maxUsd = 0;
    var maxScore = 40;
    entries.forEach(function (e) {
      if ((e.total_api_usd || 0) > maxUsd) {
        maxUsd = e.total_api_usd || 0;
      }
      var topScore = Math.max(Number(e.eci_live) || 0, Number(e.eci_blog) || 0);
      if (topScore > maxScore) {
        maxScore = topScore;
      }
    });

    var xMax = Math.max(100, Math.ceil((maxUsd * 1.15) / 100) * 100);
    var yMin = 0;
    var yMax = Math.max(50, Math.ceil((maxScore + 8) / 10) * 10);

    function xPos(usd) {
      return padL + (usd / xMax) * plotW;
    }
    function yPos(score) {
      return padT + ((yMax - score) / (yMax - yMin || 50)) * plotH;
    }

    var gridHtml = "";
    var yStep = yMax <= 60 ? 10 : 20;
    for (var yv = yMin; yv <= yMax; yv += yStep) {
      var py = yPos(yv);
      gridHtml +=
        '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="var(--chart-grid)" stroke-width="1" />' +
        '<text x="' + (padL - 8) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" fill="var(--chart-muted)" font-size="11" font-family="var(--font-mono)">' + yv + "</text>";
    }

    var xStep = xMax <= 400 ? 50 : 100;
    for (var xv = 0; xv <= xMax; xv += xStep) {
      var px = xPos(xv);
      gridHtml +=
        '<line x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--chart-grid)" stroke-width="1" />' +
        '<text x="' + px.toFixed(1) + '" y="' + (H - padB + 17) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11" font-family="var(--font-mono)">$' + xv + "</text>";
    }

    var anchorEntry = null;
    var leaderEntry = null;
    entries.forEach(function (e) {
      if (e.role === "anchor") {
        anchorEntry = e;
      }
      if (!leaderEntry || (Number(e.eci_live) || 0) > (Number(leaderEntry.eci_live) || 0)) {
        leaderEntry = e;
      }
    });

    var headroomSvg = "";
    if (anchorEntry && leaderEntry && anchorEntry.id !== leaderEntry.id) {
      var ax = xPos(anchorEntry.total_api_usd);
      var ay = yPos(anchorEntry.eci_live);
      var lx = xPos(leaderEntry.total_api_usd);
      var ly = yPos(leaderEntry.eci_live);
      var gap = (Number(leaderEntry.eci_live) - Number(anchorEntry.eci_live)).toFixed(2);
      var mult = leaderEntry.cost_multiple_of_anchor ? leaderEntry.cost_multiple_of_anchor + "× spend" : "";
      var midX = (ax + lx) / 2;
      var midY = (ay + ly) / 2;
      headroomSvg +=
        '<line x1="' + ax.toFixed(1) + '" y1="' + ay.toFixed(1) + '" x2="' + lx.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="var(--accent-cyan)" stroke-width="1.8" stroke-dasharray="5 5" opacity="0.65" />' +
        '<text x="' + midX.toFixed(1) + '" y="' + (midY - 8).toFixed(1) + '" text-anchor="middle" fill="var(--accent-cyan)" font-size="10.5" font-weight="600" font-family="var(--font-mono)">+' + PH.esc(gap) + " " + PH.esc(scoreName) + " headroom (" + PH.esc(mult) + ")</text>";
    }

    var nodes = entries.map(function (e) {
      var cx = xPos(e.total_api_usd);
      var cy = yPos(e.eci_live);
      var rightSide = cx > W - padR - 150;
      return {
        e: e,
        cx: cx,
        cy: cy,
        lx: cx + (rightSide ? -10 : 10),
        ly: cy + (cy < padT + 28 ? 16 : -10),
        anchor: rightSide ? "end" : "start"
      };
    });

    for (var pass = 0; pass < 4; pass++) {
      for (var a = 0; a < nodes.length; a++) {
        for (var b = a + 1; b < nodes.length; b++) {
          var na = nodes[a];
          var nb = nodes[b];
          if (Math.abs(na.lx - nb.lx) < 115 && Math.abs(na.ly - nb.ly) < 16) {
            if (na.ly <= nb.ly) {
              na.ly -= 9;
              nb.ly += 11;
            } else {
              nb.ly -= 9;
              na.ly += 11;
            }
          }
        }
      }
    }

    var pointsSvg = "";
    nodes.forEach(function (n) {
      var e = n.e;
      var isAnchor = e.role === "anchor";
      var isLeader = leaderEntry && e.id === leaderEntry.id;
      var color = isAnchor
        ? "var(--accent-emerald)"
        : isLeader
        ? "var(--accent-violet)"
        : "var(--accent-indigo)";
      var r = isAnchor || isLeader ? 7 : 5.5;
      var sp = e.speedups || {};
      var tipRows = [
        ["角色 / Live 排名", (isAnchor ? "被测模型锚点" : "外部参考") + " · #" + e.rank_live],
        [scoreName + " (Live / Blog)", Number(e.eci_live).toFixed(2) + " / " + Number(e.eci_blog).toFixed(2)],
        [tasks.length + " 任务 API 总花费", PH.fmtUsd(e.total_api_usd) + " (" + PH.fmtUsd(e.usd_per_task, 2) + "/task)"],
        ["相对锚点倍数 / 差距", e.cost_multiple_of_anchor + "× · +" + Number(e.eci_live_gap_to_anchor).toFixed(2) + " " + scoreName]
      ];
      tasks.slice(0, 3).forEach(function (tk) {
        if (sp[tk.id] !== undefined) {
          tipRows.push([tk.label, sp[tk.id] + "×"]);
        }
      });

      var ly = Math.max(padT + 12, Math.min(H - padB - 6, n.ly));
      var lx = Math.max(padL + 6, Math.min(W - padR - 6, n.lx));
      var shortLabel = e.model + " ($" + e.total_api_usd + ")";

      pointsSvg +=
        '<g class="chart-interactive" tabindex="0" data-tip-title="' +
        PH.esc(e.display) +
        '" data-tip-rows="' +
        encodeTipRows(tipRows) +
        '">';
      if (isAnchor || isLeader) {
        pointsSvg +=
          '<circle cx="' + n.cx.toFixed(1) + '" cy="' + n.cy.toFixed(1) + '" r="12" fill="' + color + '" opacity="0.18" />';
      }
      pointsSvg +=
        '<circle cx="' + n.cx.toFixed(1) + '" cy="' + n.cy.toFixed(1) + '" r="' + r + '" fill="' + color + '" stroke="var(--chart-dot-stroke)" stroke-width="2" />' +
        '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + n.anchor + '" fill="var(--chart-text)" font-size="10.8" font-weight="' + (isAnchor || isLeader ? "700" : "600") + '" font-family="var(--font-mono)">' +
        PH.esc(shortLabel) +
        "</text></g>";
    });

    var svg =
      '<div class="chart-svg-wrap">' +
      '<svg class="chart-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="External Benchmark Anchors: Total API Spend vs Score">' +
      gridHtml +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke="var(--chart-axis)" stroke-width="1.2" />' +
      '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke="var(--chart-axis)" stroke-width="1.2" />' +
      '<text x="' + (padL + plotW / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11.5">总 API 花费 USD（越左越省 · 外部公开数据）</text>' +
      '<text x="16" y="' + (padT + plotH / 2).toFixed(1) + '" text-anchor="middle" fill="var(--chart-muted)" font-size="11.5" transform="rotate(-90 16 ' + (padT + plotH / 2).toFixed(1) + ')">' + PH.esc(scoreName) + ' Live 得分（越高越好）</text>' +
      headroomSvg +
      pointsSvg +
      "</svg></div>";

    var legend =
      '<div class="chart-legend">' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-emerald);"></span>被测模型外部锚点 (Anchor)</span>' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-violet);"></span>榜单榜首 (Leader)</span>' +
      '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--accent-indigo);"></span>其他公开参考模型</span>' +
      '<span class="chart-legend-item" style="margin-left:auto;">数据来源：外部公开快照 (as of ' + PH.esc(ea.as_of || "—") + ")</span>" +
      "</div>";

    return svg + legend;
  };

  /* ------------------------------------------------------------------------
     5. Circular Progress Ring (Roadmap & Tasks)
     ------------------------------------------------------------------------ */

  PH.charts.renderProgressRing = function (pct, label, size) {
    var sz = size || 68;
    var r = (sz - 10) / 2;
    var circ = 2 * Math.PI * r;
    var clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    var offset = circ * (1 - clamped / 100);
    return (
      '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 ' + sz + " " + sz + '" role="img" aria-label="' + PH.esc(label || clamped + "%") + '">' +
      '<circle cx="' + sz / 2 + '" cy="' + sz / 2 + '" r="' + r.toFixed(1) + '" fill="none" stroke="var(--border-subtle)" stroke-width="6" />' +
      '<circle cx="' + sz / 2 + '" cy="' + sz / 2 + '" r="' + r.toFixed(1) + '" fill="none" stroke="var(--accent-emerald)" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '" transform="rotate(-90 ' + sz / 2 + " " + sz / 2 + ')" />' +
      '<text x="' + sz / 2 + '" y="' + (sz / 2 + 4) + '" text-anchor="middle" fill="var(--text-primary)" font-size="13" font-weight="700" font-family="var(--font-mono)">' + clamped.toFixed(0) + "%</text>" +
      "</svg>"
    );
  };
})();
