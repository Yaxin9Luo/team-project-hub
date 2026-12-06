(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  var state = {
    sortKey: "score",
    sortDir: "desc",
    onlyDivergent: true,
    matrixCategory: "all",
    showScaffoldHelp: false,
    expandedStrategy: null,
    contrastFilter: "all",
    checkTargetFilter: "all",
    stage0TechOpen: false,
    anchorTableOpen: false,
    archiveOpen: false
  };

  function nativeTotal(s) {
    var nt = s.native_tools || {};
    var sum = 0;
    Object.keys(nt).forEach(function (k) {
      sum += Number(nt[k]) || 0;
    });
    return sum;
  }

  function sortStrategies(list) {
    var copy = list.slice();
    var key = state.sortKey;
    var dir = state.sortDir === "asc" ? 1 : -1;
    copy.sort(function (a, b) {
      var av = key === "native_total" ? nativeTotal(a) : a[key];
      var bv = key === "native_total" ? nativeTotal(b) : b[key];
      if (typeof av === "string" || typeof bv === "string") {
        return String(av).localeCompare(String(bv)) * dir;
      }
      var diff = (Number(av) || 0) - (Number(bv) || 0);
      if (diff !== 0) {
        return diff * dir;
      }
      return String(a.candidate_id).localeCompare(String(b.candidate_id));
    });
    return copy;
  }

  function fmtNullableTool(v) {
    if (v === null || v === undefined) {
      return '<span style="color:var(--text-dim);">—</span>';
    }
    return PH.esc(String(v));
  }

  function buildAxisMap(data) {
    var map = {};
    var axes = (data.project && data.project.mechanism_axes) || [];
    axes.forEach(function (ax) {
      map[ax.id] = "机制 " + ax.index + " · " + (ax.dimension_zh || ax.dimension);
    });
    return map;
  }

  function renderPlannedSweepSection(sweep, axisMap) {
    if (!sweep) {
      return "";
    }
    var axes = sweep.axes || [];
    var cells = sweep.cells || [];
    var contrasts = sweep.contrasts || [];
    var controls = sweep.controls || [];
    var checks = sweep.verification_checks || [];
    var designCounts = sweep.design_counts || {};
    var checkCounts = sweep.check_counts || {};
    var checkTargets = Object.keys(checkCounts);
    var inertInfo = sweep.inert_when_single || null;
    var inertLevelsLabel = inertInfo
      ? (Array.isArray(inertInfo.levels) ? inertInfo.levels.join(" / ") : (inertInfo.level || "single"))
      : "";

    var mainCount = contrasts.filter(function (c) { return c.kind === "main_effect"; }).length;
    var pairCount = contrasts.filter(function (c) { return c.kind === "pair"; }).length;
    var filteredContrasts = contrasts.filter(function (c) {
      return state.contrastFilter === "all" || c.kind === state.contrastFilter;
    });

    var filteredChecks = checks.filter(function (chk) {
      return state.checkTargetFilter === "all" || chk.target === state.checkTargetFilter;
    });

    var html =
      '<section id="sec-planned-sweep" class="view-stack" style="gap:16px;">' +
      '<div class="card card-elevated">' +
      '<div class="section-header" style="margin-bottom:10px;">' +
      '<div>' +
      '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
      '<span class="badge badge-indigo">Planned · 计划消融</span>' +
      PH.statusBadge(sweep.status) +
      '<span class="badge badge-cyan mono">' + PH.esc(sweep.cell_count) + " 组计划配置 / " + PH.esc(sweep.contrast_count) + " 组统计对比</span>" +
      '<span class="badge badge-emerald mono">' + PH.esc(checks.length) + " 项验证检查</span>" +
      "</div>" +
      '<h2 class="section-title">' + PH.mdInline(sweep.title) + "</h2>" +
      '<p class="section-desc">' + PH.mdInline(sweep.summary) + "</p>" +
      "</div>" +
      "</div>";

    html +=
      '<div class="plain-takeaway" style="margin-bottom:14px;">' +
      "<strong>怎么读这 " + PH.esc(cells.length) + " 组实验？</strong>" +
      "我们以默认基线配置为锚点，逐个开关单条机制轴，并在严格匹配的 Token 预算（原始总 Token 与缓存加权双口径）与墙钟时间下与控制基线对照。" +
      "</div>";

    html +=
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
      '<h3 class="section-title" style="font-size:14.5px;">' + PH.esc(cells.length) + " 组实验在测什么问题（一图读懂）</h3>" +
      '<span style="font-size:12px;color:var(--text-muted);">目标任务集：' + PH.mdInline(sweep.task_set) + "</span>" +
      "</div>" +
      '<div class="cell-card-grid" style="margin-bottom:14px;">' +
      cells
        .map(function (cell) {
          var isBase = cell.role === "baseline";
          var isCtrl = cell.role === "control";
          var borderStyle = isBase
            ? "border-left:3px solid var(--accent-indigo);"
            : isCtrl
            ? "border-left:3px solid var(--accent-amber);"
            : "";
          var humanQ = cell.question_zh || cell.question || "";
          return (
            '<div class="adr-field" style="padding:10px 12px;display:flex;flex-direction:column;gap:5px;' + borderStyle + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
            '<code style="font-weight:700;font-size:11.5px;">' + PH.esc(cell.id) + "</code>" +
            PH.statusBadge(cell.role) +
            "</div>" +
            '<div style="font-weight:700;font-size:13px;color:var(--text-primary);">' + PH.mdInline(cell.label) + "</div>" +
            '<div style="font-size:12px;color:var(--text-secondary);line-height:1.45;">' + PH.mdInline(humanQ) + "</div>" +
            "</div>"
          );
        })
        .join("") +
      "</div>";

    if (controls.length) {
      html +=
        '<div style="margin-bottom:14px;">' +
        '<div class="adr-field-label" style="margin-bottom:8px;">公平对照基线（Matched-Budget Controls · ' + PH.esc(controls.length) + " 项）</div>" +
        '<div class="grid-3">' +
        controls
          .map(function (ctrl) {
            return (
              '<div class="adr-field" style="border-left:3px solid var(--accent-amber);display:flex;flex-direction:column;gap:5px;padding:10px 12px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
              '<strong style="font-size:13px;">' + PH.mdInline(ctrl.title) + "</strong>" +
              '<span class="badge badge-amber mono">' + PH.esc(ctrl.id) + "</span>" +
              "</div>" +
              '<div style="font-size:12px;color:var(--text-secondary);">' + PH.mdInline(ctrl.detail) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div>";
    }

    // Collapsible Panel: Technical Matrix + Contrasts + Verification Checks
    html +=
      '<details id="stage0-tech-details" class="collapsible-panel" ' + (state.stage0TechOpen ? "open" : "") + ">" +
      '<summary class="collapsible-summary">' +
      "<span>技术细节：展开 " + PH.esc(axes.length) + " 轴因子全矩阵（" + PH.esc(cells.length) + " cells）、" + PH.esc(contrasts.length) + " 组对比配对与 " + PH.esc(checks.length) + " 项验证清单</span>" +
      '<span class="badge badge-neutral mono">' + PH.esc(sweep.factor_space) + " · 全因子 " + PH.esc(sweep.full_factorial_cells || "—") + "</span>" +
      "</summary>" +
      '<div class="collapsible-body">';

    if (sweep.execution) {
      html +=
        '<div class="adr-field" style="padding:9px 12px;border-left:3px solid var(--accent-amber);"><div class="adr-field-label">执行门禁 Execution Gate</div><div>' + PH.mdInline(sweep.execution) + "</div></div>";
    }

    html +=
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
      '<h3 class="section-title" style="font-size:14px;">' + PH.esc(cells.length) + " 组计划 Cell 因子全表（<code>" + PH.esc(sweep.factor_space_path || sweep.factor_space) + "</code> · OAT " + PH.esc(designCounts.one_at_a_time || 0) + " + Pair " + PH.esc(designCounts.matched_pairs || 0) + "）</h3>" +
      '<span style="font-size:12px;color:var(--text-muted);">高亮芯片表示相对基线变动的因子；灰显表示当前拓扑下的惰性轴。</span>' +
      "</div>" +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      "<th>Cell & 角色</th><th>设计目标</th><th>Design</th><th>机制轴</th>" +
      axes
        .map(function (ax) {
          return '<th class="mono" style="font-size:11px;">' + PH.esc(ax) + "</th>";
        })
        .join("") +
      "</tr></thead><tbody>";

    cells.forEach(function (cell) {
      var variesMap = {};
      (cell.varies || []).forEach(function (v) {
        variesMap[v.axis] = true;
      });
      var inertMap = {};
      (cell.inert_axes || []).forEach(function (ax) {
        inertMap[ax] = true;
      });
      var mechLabel = cell.mechanism_axis ? axisMap[cell.mechanism_axis] || cell.mechanism_axis : "全局 / 对照";

      html +=
        '<tr id="cell-' + PH.esc(cell.id) + '" class="' + (cell.role === "baseline" ? "row-baseline-highlight" : "") + '">' +
        '<td style="min-width:170px;">' +
        '<div class="mono" style="font-weight:700;color:var(--text-primary);">' + PH.esc(cell.id) + "</div>" +
        '<div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap;">' + PH.statusBadge(cell.role) + "</div>" +
        "</td>" +
        '<td style="min-width:210px;">' +
        '<div style="font-weight:650;margin-bottom:2px;">' + PH.mdInline(cell.label) + "</div>" +
        '<div style="font-size:12px;color:var(--text-secondary);">' + PH.mdInline(cell.question) + "</div>" +
        "</td>" +
        '<td style="white-space:nowrap;"><span class="badge badge-neutral mono">' + PH.esc(cell.design) + "</span></td>" +
        '<td style="white-space:nowrap;"><span class="badge ' + (cell.mechanism_axis ? "badge-indigo" : "badge-neutral") + '">' + PH.esc(mechLabel) + "</span></td>" +
        axes
          .map(function (ax) {
            var val = cell.factors && cell.factors[ax];
            var valStr = String(val);
            if (inertMap[ax]) {
              return (
                '<td><span class="factor-pill factor-pill-inert" title="' +
                PH.esc((inertInfo && inertInfo.note) || "Inert under single-agent topology") +
                '">' +
                PH.esc(valStr) +
                " (inert)</span></td>"
              );
            }
            if (variesMap[ax]) {
              return '<td><span class="factor-pill factor-pill-varies">' + PH.esc(valStr) + "</span></td>";
            }
            if (cell.role === "baseline") {
              return '<td><span class="factor-pill factor-pill-base">' + PH.esc(valStr) + "</span></td>";
            }
            return '<td><span class="factor-pill">' + PH.esc(valStr) + "</span></td>";
          })
          .join("") +
        "</tr>";
    });

    html += "</tbody></table></div>";

    if (inertInfo && inertInfo.note) {
      html +=
        '<div class="table-legend">' +
        '<span><strong>惰性轴说明（<code>' + PH.esc(inertInfo.axis) + "=" + PH.esc(inertLevelsLabel) + "</code>）：</strong>" +
        PH.mdInline(inertInfo.note) +
        "（涉及 <code>" + PH.esc((inertInfo.inert_axes || []).join("</code>, <code>")) + "</code>）。</span>" +
        "</div>";
    }

    html +=
      '<div class="section-header" style="margin-top:6px;">' +
      '<div><h3 class="section-title" style="font-size:14px;">' + PH.esc(contrasts.length) + " 组单轴与配对对比（Contrasts）</h3>" +
      '<p class="section-desc">每条对比明确声明基线 cell、变体 cell 与唯一变动因子轴。</p></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
      '<button type="button" class="pill-btn ' + (state.contrastFilter === "all" ? "active" : "") + '" data-contrast-kind="all">全部 (' + contrasts.length + ")</button>" +
      '<button type="button" class="pill-btn ' + (state.contrastFilter === "main_effect" ? "active" : "") + '" data-contrast-kind="main_effect">单轴主效应 (' + mainCount + ")</button>" +
      '<button type="button" class="pill-btn ' + (state.contrastFilter === "pair" ? "active" : "") + '" data-contrast-kind="pair">配对对照 Pair (' + pairCount + ")</button>" +
      "</div></div>" +
      '<div class="grid-3">' +
      filteredContrasts
        .map(function (c) {
          var mechLabel = c.mechanism_axis ? axisMap[c.mechanism_axis] || c.mechanism_axis : "全局 / 终止";
          return (
            '<div class="adr-field" style="display:flex;flex-direction:column;gap:6px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
            '<span class="badge ' + (c.kind === "pair" ? "badge-violet" : "badge-indigo") + ' mono">' + PH.esc(c.id) + "</span>" +
            '<span class="badge badge-neutral">' + PH.esc(mechLabel) + "</span>" +
            "</div>" +
            '<div class="mono" style="font-size:12px;color:var(--text-primary);font-weight:600;">' +
            PH.esc(c.baseline_cell) + ' <span style="color:var(--accent-cyan);">vs</span> ' + PH.esc(c.variant_cell) +
            "</div>" +
            '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
            (c.axes || []).map(function (ax) {
              return '<span class="factor-pill factor-pill-varies">' + PH.esc(ax) + "</span>";
            }).join("") +
            "</div>" +
            '<div style="font-size:12px;color:var(--text-secondary);line-height:1.45;">' + PH.mdInline(c.reads_as) + "</div>" +
            "</div>"
          );
        })
        .join("") +
      "</div>";

    html +=
      '<div class="section-header" style="margin-top:6px;">' +
      '<div><h3 class="section-title" style="font-size:14px;">上线前验证清单（' + PH.esc(checks.length) + " 项 Verification Checks）</h3>" +
      '<p class="section-desc">离线端到端与遥测交叉检查：全部通过后方可放行真实运行。</p></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
      '<button type="button" class="pill-btn ' + (state.checkTargetFilter === "all" ? "active" : "") + '" data-check-target="all">全部 (' + checks.length + ")</button>" +
      checkTargets
        .map(function (tgt) {
          return '<button type="button" class="pill-btn ' + (state.checkTargetFilter === tgt ? "active" : "") + '" data-check-target="' + PH.esc(tgt) + '">' + PH.esc(tgt) + " (" + PH.esc(checkCounts[tgt]) + ")</button>";
        })
        .join("") +
      "</div></div>" +
      '<div class="grid-2">' +
      filteredChecks
        .map(function (chk, idx) {
          var issueRefs = chk.issue_refs || chk.friction_refs || [];
          var borderCol = idx % 2 === 0 ? "var(--accent-emerald)" : "var(--accent-cyan)";
          return (
            '<div id="chk-' + PH.esc(chk.id) + '" class="adr-field" style="display:flex;flex-direction:column;gap:6px;border-left:3px solid ' + borderCol + ';">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span class="badge badge-cyan mono">' + PH.esc(chk.target) + "</span>" +
            '<code style="font-size:11.5px;">' + PH.esc(chk.id) + "</code>" +
            "</div>" +
            '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
            issueRefs.map(function (fid) {
              return '<button type="button" class="badge badge-amber badge-link mono" data-jump-view="issues" data-jump-id="' + PH.esc(fid) + '">' + PH.esc(fid) + "</button>";
            }).join("") +
            (chk.decision_refs || []).map(function (did) {
              return '<button type="button" class="badge badge-indigo badge-link mono" data-jump-view="decisions" data-jump-id="' + PH.esc(did) + '">' + PH.esc(did) + "</button>";
            }).join("") +
            "</div></div>" +
            '<div style="font-size:13px;font-weight:700;">' + PH.mdInline(chk.title) + "</div>" +
            '<div style="font-size:12px;color:var(--text-secondary);line-height:1.45;">' + PH.mdInline(chk.detail) + "</div>" +
            "</div>"
          );
        })
        .join("") +
      "</div>" +
      "</div></details>";

    html += "</div></section>";
    return html;
  }

  function renderExternalAnchorsSection(ea) {
    if (!ea) {
      return "";
    }
    var tasks = ea.tasks || [];
    var entries = ea.entries || [];
    var sum = ea.summary || {};
    var scoring = ea.scoring || {};
    var feas = ea.feasibility || {};
    var sources = ea.sources || [];
    var scoreName = scoring.score_name || "Score";

    var anchorEntry = entries.filter(function (e) { return e.role === "anchor"; })[0] || entries[0];
    var leaderEntry = entries.filter(function (e) { return e.id === sum.leader_id; })[0] || entries[0];

    var html =
      '<section id="sec-external-anchors" class="view-stack" style="gap:16px;">' +
      '<div class="card">' +
      '<div class="section-header" style="margin-bottom:10px;">' +
      '<div>' +
      '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
      '<span class="badge badge-violet">Published by Others（外部公开榜单 · 非本项目本地实测）</span>' +
      '<span class="badge badge-neutral mono">as of ' + PH.esc(ea.as_of) + "</span>" +
      '<span class="badge badge-neutral mono">' + PH.esc(ea.leaderboard_size) + " models · " + PH.esc(ea.horizon_hours) + "h horizon</span>" +
      "</div>" +
      '<h2 class="section-title">' + PH.esc(ea.benchmark) + " · 外部能力参照（花多少钱，跑多高）</h2>" +
      '<p class="section-desc">' + PH.mdInline(ea.as_of_note || "") + "</p>" +
      "</div>" +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
      sources
        .map(function (src) {
          var safeHref = PH.safeUrl(src.url);
          if (!safeHref || !PH.isExternalUrl(safeHref)) {
            return "";
          }
          return (
            '<a class="btn btn-secondary btn-sm" href="' + PH.esc(safeHref) + '" target="_blank" rel="noopener noreferrer">' +
            PH.mdInline(src.label) + " " + PH.icon("external") +
            "</a>"
          );
        })
        .join("") +
      "</div></div>";

    html +=
      '<div class="plain-takeaway" style="margin-bottom:14px;">' +
      "<strong>一句话读懂外部榜单：</strong>" +
      "锚点配置（<code>" + PH.esc(anchorEntry ? anchorEntry.model : "Anchor") + "</code>）跑完 " + PH.esc(tasks.length) + " 个任务只花了 <strong>" + PH.fmtUsd(anchorEntry ? anchorEntry.total_api_usd : 0) + "</strong>（" + PH.esc(scoreName) + " " + PH.esc(anchorEntry ? Number(anchorEntry.eci_live).toFixed(2) : "—") + "），距离榜首（<code>" + PH.esc(leaderEntry ? leaderEntry.model : "Leader") + "</code> " + PH.fmtUsd(leaderEntry ? leaderEntry.total_api_usd : 0) + " / " + PH.esc(leaderEntry ? Number(leaderEntry.eci_live).toFixed(2) : "—") + "）还有 +" + PH.esc(Number(sum.eci_live_headroom || 0).toFixed(2)) + " 的提升空间，且小规模算力即可覆盖其中 " + PH.esc(sum.feasible_task_count || 0) + "/" + PH.esc(sum.task_count || tasks.length) + " 个任务。" +
      "</div>";

    html +=
      '<div class="kpi-grid kpi-grid-4" style="margin-bottom:14px;">' +
      '<div class="kpi-card tone-positive">' +
      '<div class="kpi-label">锚点配置 API 花费</div>' +
      '<div class="kpi-value">' + PH.fmtUsd(anchorEntry ? anchorEntry.total_api_usd : 0) + ' <span style="font-size:13px;font-weight:500;">(' + PH.fmtUsd(sum.anchor_usd_per_task, 2) + "/task)</span></div>" +
      '<div class="kpi-detail">' + PH.esc(anchorEntry ? anchorEntry.display : "—") + "</div>" +
      "</div>" +
      '<div class="kpi-card">' +
      '<div class="kpi-label">锚点 → 榜首 ' + PH.esc(scoreName) + ' 空间</div>' +
      '<div class="kpi-value">+' + PH.esc(Number(sum.eci_live_headroom || 0).toFixed(2)) + ' <span style="font-size:13px;font-weight:500;">(Blog +' + PH.esc(Number(sum.eci_blog_headroom || 0).toFixed(2)) + ")</span></div>" +
      '<div class="kpi-detail">Live ' + PH.esc(anchorEntry ? Number(anchorEntry.eci_live).toFixed(2) : "—") + " → " + PH.esc(leaderEntry ? Number(leaderEntry.eci_live).toFixed(2) : "—") + "</div>" +
      "</div>" +
      '<div class="kpi-card tone-warning">' +
      '<div class="kpi-label">榜首相对花费倍数</div>' +
      '<div class="kpi-value">' + PH.esc(sum.leader_cost_multiple || "—") + "×</div>" +
      '<div class="kpi-detail">' + PH.esc(leaderEntry ? leaderEntry.model + " " + PH.fmtUsd(leaderEntry.total_api_usd) : "—") + " vs 锚点 " + PH.fmtUsd(anchorEntry ? anchorEntry.total_api_usd : 0) + "</div>" +
      "</div>" +
      '<div class="kpi-card">' +
      '<div class="kpi-label">Stage 1 硬件可覆盖任务</div>' +
      '<div class="kpi-value">' + PH.esc(sum.feasible_task_count || 0) + " / " + PH.esc(sum.task_count || tasks.length) + "</div>" +
      '<div class="kpi-detail">' + PH.esc(feas.gpu_budget || "1–2× GPU") + "：" + PH.esc((feas.task_ids || []).join(", ")) + "</div>" +
      "</div>" +
      "</div>";

    html +=
      '<div class="chart-card" style="padding:14px;border-radius:var(--radius-sm);background:var(--bg-inset);border:1px solid var(--border-subtle);margin-bottom:14px;">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
      '<strong style="font-size:13.5px;">外部榜单图 · 总 API 花费 vs ' + PH.esc(scoreName) + " Live</strong>" +
      '<span class="badge badge-violet">仅外部公开数据</span>' +
      "</div>" +
      PH.charts.renderAnchorCostEciChart(ea) +
      "</div>";

    html +=
      '<details id="anchor-table-details" class="collapsible-panel" ' + (state.anchorTableOpen ? "open" : "") + ">" +
      '<summary class="collapsible-summary">' +
      "<span>展开完整 " + PH.esc(entries.length) + "×" + PH.esc(tasks.length) + " 外部榜单细表（含双口径得分、任务硬件与解读前提）</span>" +
      '<span class="badge badge-violet">' + PH.esc(entries.length) + " 模型 · " + PH.esc(tasks.length) + " 任务</span>" +
      "</summary>" +
      '<div class="collapsible-body">';

    if (ea.caveats && ea.caveats.length) {
      html +=
        '<div class="caveat-inline-strip" style="padding:10px 12px;flex-direction:column;align-items:flex-start;gap:5px;">' +
        '<strong style="color:var(--accent-amber);">外部快照解读前提（Published by Others · 非本地实测）：</strong>' +
        '<ul class="bullet-list" style="font-size:12px;">' +
        ea.caveats.map(function (c) { return "<li>" + PH.mdInline(c) + "</li>"; }).join("") +
        "</ul></div>";
    }

    html +=
      '<h3 class="section-title" style="font-size:14px;">' + PH.esc(entries.length) + " 模型外部锚点榜单</h3>" +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th>模型 & Runner</th><th class="num-col">Live 排名</th><th class="num-col">总花费</th><th class="num-col">' + PH.esc(scoreName) + ' (Blog)</th><th class="num-col">' + PH.esc(scoreName) + ' (Live)</th><th class="num-col">距锚点差</th>' +
      tasks
        .map(function (t) {
          return (
            '<th class="num-col" title="' + PH.esc(t.domain + " · " + t.gpus + " GPU · " + t.accepted) + '">' +
            PH.esc(t.label) +
            (t.feasible_on_1_2_gpu ? '<div style="font-size:9.5px;color:var(--accent-emerald);">1–2 GPU</div>' : '<div style="font-size:9.5px;color:var(--text-dim);">' + PH.esc(t.gpus) + " GPU</div>") +
            "</th>"
          );
        })
        .join("") +
      "</tr></thead><tbody>";

    entries.forEach(function (entry) {
      var isAnchor = entry.role === "anchor";
      var isLeader = entry.id === sum.leader_id;
      html +=
        '<tr id="anchor-' + PH.esc(entry.id) + '" class="' + (isAnchor ? "row-baseline-highlight" : "") + '">' +
        '<td style="min-width:210px;">' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
        "<strong>" + PH.esc(entry.model) + "</strong>" +
        (isAnchor ? '<span class="badge badge-emerald">锚点配置</span>' : "") +
        (isLeader ? '<span class="badge badge-violet">#1 Leader</span>' : "") +
        "</div>" +
        '<div style="font-size:11.5px;color:var(--text-muted);">Runner: <code>' + PH.esc(entry.harness) + "</code> · " + PH.mdInline(entry.note) + "</div>" +
        "</td>" +
        '<td class="num-col"><strong>#' + PH.esc(entry.rank_live) + "</strong></td>" +
        '<td class="num-col"><strong>' + PH.fmtUsd(entry.total_api_usd) + '</strong><div style="font-size:11px;color:var(--text-muted);">' + PH.fmtUsd(entry.usd_per_task, 2) + "/task · " + PH.esc(entry.cost_multiple_of_anchor) + "×</div></td>" +
        '<td class="num-col"><strong>' + Number(entry.eci_blog).toFixed(2) + "</strong></td>" +
        '<td class="num-col"><strong style="color:' + (isAnchor ? "var(--accent-emerald)" : isLeader ? "var(--accent-violet)" : "var(--text-primary)") + ';">' + Number(entry.eci_live).toFixed(2) + "</strong></td>" +
        '<td class="num-col">' + (isAnchor ? '<span class="badge badge-neutral">基准</span>' : "+" + Number(entry.eci_live_gap_to_anchor).toFixed(2)) + "</td>" +
        tasks
          .map(function (t) {
            var sp = entry.speedups && entry.speedups[t.id];
            return '<td class="num-col">' + (sp !== undefined && sp !== null ? Number(sp).toFixed(2) + "×" : "—") + "</td>";
          })
          .join("") +
        "</tr>";
    });
    html += "</tbody></table></div>";

    html +=
      '<h3 class="section-title" style="font-size:14px;">' + PH.esc(ea.benchmark) + " 任务硬件需求</h3>" +
      '<div class="task-anchor-grid">' +
      tasks
        .map(function (t) {
          return (
            '<div class="adr-field" style="padding:10px 12px;display:flex;flex-direction:column;gap:5px;' + (t.feasible_on_1_2_gpu ? "border-left:3px solid var(--accent-emerald);" : "") + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
            '<strong style="font-size:13.5px;">' + PH.esc(t.label) + "</strong>" +
            '<span class="badge ' + (t.feasible_on_1_2_gpu ? "badge-emerald" : "badge-neutral") + ' mono">' + PH.esc(t.gpus) + " GPU</span>" +
            "</div>" +
            '<div style="display:flex;gap:5px;flex-wrap:wrap;font-size:11.5px;">' +
            '<span class="badge badge-neutral">' + PH.esc(t.domain) + "</span>" +
            '<span class="badge badge-cyan mono">' + PH.esc(t.accepted) + "</span>" +
            "</div>" +
            '<div class="mono" style="font-size:11px;color:var(--text-dim);">id: ' + PH.esc(t.id) + (t.feasible_on_1_2_gpu ? " · Stage 1 可覆盖" : "") + "</div>" +
            "</div>"
          );
        })
        .join("") +
      "</div>";

    html +=
      '<div class="grid-2">' +
      '<div class="adr-field"><div class="adr-field-label">硬件可行性说明（' + PH.esc(feas.gpu_budget || "1–2× GPU") + "）</div>" +
      '<div style="font-size:12.5px;color:var(--text-secondary);line-height:1.55;">' + PH.mdInline(feas.note || "") + "</div>" +
      (scoring.detail
        ? '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--text-muted);"><strong>' + PH.esc(scoreName) + " 口径：</strong>" + PH.mdInline(scoring.detail) + "</div>"
        : "") +
      "</div>" +
      '<div class="adr-field"><div class="adr-field-label">锚点关键结论 Takeaways</div>' +
      '<ul class="bullet-list" style="font-size:12.5px;">' +
      (ea.takeaways || []).map(function (tk) { return "<li>" + PH.mdInline(tk) + "</li>"; }).join("") +
      "</ul></div>" +
      "</div>";

    html += "</div></details></div></section>";
    return html;
  }

  PH.views.experiments = function (data, root, opts) {
    var batches = (data.experiments && data.experiments.batches) || [];
    var plannedSweeps = (data.experiments && data.experiments.planned_sweeps) || [];
    var externalAnchors = (data.experiments && data.experiments.external_anchors) || null;
    var axisMap = buildAxisMap(data);

    if (opts && opts.targetId) {
      if (/^(cell-|chk-)/.test(opts.targetId)) {
        state.stage0TechOpen = true;
      }
      if (/^anchor-/.test(opts.targetId)) {
        state.anchorTableOpen = true;
      }
      if (/^(strat-|rc-|kt-|sec-phase1-archive)/.test(opts.targetId)) {
        state.archiveOpen = true;
      }
    }

    if (!PH.state.selectedBatchId && batches.length) {
      PH.state.selectedBatchId =
        (data.stats && data.stats.experiments && data.stats.experiments.latest_batch_id) ||
        batches[0].id;
    }

    function render() {
      var batch = batches.length ? (PH.getBatchById(data, PH.state.selectedBatchId) || batches[0]) : null;
      var primarySweep = plannedSweeps[0] || null;
      var checkTotal = primarySweep && primarySweep.verification_checks ? primarySweep.verification_checks.length : 0;
      var html = '<div class="view-stack">';

      // Top Evidence-Separation Navigation Banner
      html +=
        '<section class="card" style="padding:16px 20px;">' +
        '<div class="section-header" style="margin-bottom:10px;">' +
        '<div><h2 class="section-title">实验证据三层隔离视图（计划 / 外部公开 / 历史冻结严禁混画）</h2>' +
        '<p class="section-desc">先看懂计划消融在测什么，再对照行业外部水平，底层详细矩阵与历史实测按需展开。</p></div>' +
        "</div>" +
        '<div class="grid-3">' +
        '<a href="#sec-planned-sweep" class="tier-nav-card tier-planned" data-scroll-sec="sec-planned-sweep">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span class="badge badge-indigo">Section 1 · Planned</span><span class="mono" style="font-size:11.5px;color:var(--text-muted);">' + PH.esc(primarySweep ? primarySweep.cell_count + " cells" : "0") + "</span></div>" +
        '<strong style="font-size:13.5px;">计划消融矩阵</strong>' +
        '<span style="font-size:12px;color:var(--text-muted);">' + PH.esc(primarySweep ? primarySweep.cell_count + " cells / " + primarySweep.contrast_count + " contrasts / " + checkTotal + " 验证项" : "暂未配置计划") + "</span>" +
        "</a>" +
        '<a href="#sec-external-anchors" class="tier-nav-card tier-external" data-scroll-sec="sec-external-anchors">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span class="badge badge-violet">Section 2 · Published</span><span class="mono" style="font-size:11.5px;color:var(--text-muted);">' + PH.esc(externalAnchors && externalAnchors.entries ? externalAnchors.entries.length + " models" : "0") + "</span></div>" +
        '<strong style="font-size:13.5px;">外部基准锚点</strong>' +
        '<span style="font-size:12px;color:var(--text-muted);">' + (externalAnchors ? "外部公开快照 (as of " + PH.esc(externalAnchors.as_of || "—") + ")" : "暂未配置外部锚点") + "</span>" +
        "</a>" +
        '<a href="#sec-phase1-archive" class="tier-nav-card tier-archive" data-scroll-sec="sec-phase1-archive">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span class="badge badge-archived">Section 3 · Measured Archive</span><span class="mono" style="font-size:11.5px;color:var(--text-muted);">' + PH.esc(batches.length) + " batch</span></div>" +
        '<strong style="font-size:13.5px;">历史基线实测归档</strong>' +
        '<span style="font-size:12px;color:var(--text-muted);">' + (batch ? "折叠保存 " + PH.esc(batch.strategies ? batch.strategies.length : 0) + " 组策略实测图表与根因" : "暂无历史实测批次") + "</span>" +
        "</a>" +
        "</div></section>";

      // SECTION 1: Planned Sweep(s)
      plannedSweeps.forEach(function (sw) {
        html += renderPlannedSweepSection(sw, axisMap);
      });

      // SECTION 2: External Benchmark Anchors
      if (externalAnchors) {
        html += renderExternalAnchorsSection(externalAnchors);
      }

      // SECTION 3: Measured Batch Archive (Collapsed by Default)
      if (batch) {
        var strategies = sortStrategies(batch.strategies || []);
        var rawStrategies = batch.strategies || [];
        var matrixSummary = batch.matrix_summary || {};
        var strategyIds = matrixSummary.strategy_ids || rawStrategies.map(function (s) { return s.candidate_id; });
        var scaffoldCmd = "uv run python scripts/sync_data.py --scaffold-batch <external_batch_dir>";
        var archiveLabel = batch.archive_note || "Historical Baseline (n=1, within single-run noise)";
        var toolKeys = rawStrategies[0] && rawStrategies[0].native_tools ? Object.keys(rawStrategies[0].native_tools) : [];

        html +=
          '<section id="sec-phase1-archive">' +
          '<details id="phase1-archive-details" class="collapsible-panel" ' + (state.archiveOpen ? "open" : "") + ">" +
          '<summary class="collapsible-summary">' +
          '<div style="display:flex;flex-direction:column;gap:4px;min-width:0;">' +
          '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">' +
          '<span class="badge badge-archived">Section 3 · Measured Archive（历史冻结实测）</span>' +
          '<span class="badge badge-rose">n=' + PH.esc(batch.replicates) + " · 仅作基线定标</span>" +
          '<span class="badge badge-neutral mono">' + PH.esc(batch.date) + " · " + PH.esc(batch.task_id) + "</span>" +
          "</div>" +
          '<div style="font-size:14.5px;font-weight:700;color:var(--text-primary);">' + PH.mdInline(batch.title) + "</div>" +
          '<div style="font-size:12px;font-weight:400;color:var(--text-muted);">' + PH.esc(archiveLabel) + "</div>" +
          "</div>" +
          "</summary>" +
          '<div class="collapsible-body" style="gap:18px;background:var(--bg-canvas);padding:18px;">';

        html +=
          '<div class="card">' +
          '<div class="section-header" style="margin-bottom:10px;">' +
          '<div>' +
          '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">' +
          '<span class="badge badge-archived">' + PH.esc(batch.phase + " · " + batch.stage) + "</span>" +
          '<span class="badge badge-emerald">' + PH.esc(batch.status) + "</span>" +
          '<span class="badge badge-cyan mono">' + PH.esc(batch.model) + " · effort=" + PH.esc(batch.reasoning_effort) + "</span>" +
          '<span class="badge badge-neutral mono">replicates=' + PH.esc(batch.replicates) + " · concurrency=" + PH.esc(batch.max_concurrency) + "</span>" +
          "</div>" +
          '<p class="section-desc" style="margin-top:0;">' + PH.mdInline(batch.headline) + "</p>" +
          "</div>" +
          '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">' +
          (batches.length > 1
            ? '<select id="batch-selector" class="form-control" aria-label="选择实验批次">' +
              batches
                .map(function (b) {
                  return (
                    '<option value="' + PH.esc(b.id) + '" ' + (b.id === batch.id ? "selected" : "") + ">" +
                    PH.esc(b.date + " · " + b.id) +
                    "</option>"
                  );
                })
                .join("") +
              "</select>"
            : '<span class="badge badge-neutral mono">' + PH.esc(batch.id) + "</span>") +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-scaffold">' +
          (state.showScaffoldHelp ? "收起追加指南" : "+ 如何追加新批次") +
          "</button>" +
          "</div></div>";

        if (state.showScaffoldHelp) {
          html +=
            '<div class="adr-field" style="margin-bottom:12px;">' +
            '<div style="font-weight:700;margin-bottom:6px;">追加新实验批次的标准流程（不复制任何运行产物入库）</div>' +
            '<ol style="margin:0 0 8px;padding-left:18px;font-size:12.5px;color:var(--text-secondary);">' +
            "<li>在项目根目录运行下方 <code>--scaffold-batch</code> 命令，只读解析外部批次目录并输出结构化 YAML 骨架；</li>" +
            "<li>补充人工提炼的 <code>caveats</code>、<code>root_causes</code>、<code>visual_review</code> 与 <code>key_takeaways</code> 后追加进 <code>data/experiments.yaml</code>；</li>" +
            "<li>运行 <code>sync_data.py</code> 并通过 <code>pytest -v</code> 校验策略通过数与矩阵一致。</li>" +
            "</ol>" +
            '<div class="cmd-box">' +
            '<code class="cmd-box-code">' + PH.esc(scaffoldCmd) + "</code>" +
            '<button type="button" class="btn btn-secondary btn-sm" data-copy="' + PH.esc(scaffoldCmd) + '" data-copy-label="新批次脚手架命令">' +
            PH.icon("copy") + " 复制</button></div></div>";
        }

        var ext = batch.external_paths || {};
        var extEntries = Object.keys(ext).map(function (k) {
          return [k, ext[k]];
        });
        html +=
          '<div class="path-chips-row">' +
          extEntries
            .filter(function (e) { return Boolean(e[1]); })
            .map(function (e) {
              return (
                '<button type="button" class="path-chip" data-copy="' + PH.esc(e[1]) + '" data-copy-label="' + PH.esc(e[0]) + '" title="点击复制：' + PH.esc(e[1]) + '">' +
                '<span class="path-chip-label">' + PH.esc(e[0]) + "</span>" +
                '<span class="path-chip-val">' + PH.esc(e[1]) + "</span>" +
                PH.icon("copy") +
                "</button>"
              );
            })
            .join("") +
          "</div></div>";

        html +=
          '<div class="caveat-banner">' +
          '<div class="caveat-banner-header">' +
          '<span>方法学边界与阅读前提（务必先读再解读图表）</span>' +
          '<span class="badge badge-rose">n=' + PH.esc(batch.replicates) + " 探索批次</span>" +
          "</div>" +
          '<div class="caveat-list">' +
          (batch.caveats || [])
            .map(function (c) {
              return (
                '<div class="caveat-item caveat-item-' + PH.esc(c.severity) + '">' +
                '<div class="caveat-item-title">' +
                PH.severityBadge(c.severity) +
                "<span>" + PH.mdInline(c.title) + "</span>" +
                "</div>" +
                '<div style="color:var(--text-secondary);line-height:1.5;">' + PH.mdInline(c.detail) + "</div>" +
                "</div>"
              );
            })
            .join("") +
          "</div></div>";

        if (batch.summary_kpis && batch.summary_kpis.length) {
          html +=
            '<div class="kpi-grid kpi-grid-4">' +
            batch.summary_kpis
              .map(function (k) {
                return (
                  '<div class="kpi-card ' + PH.toneClass(k.tone) + '">' +
                  '<div class="kpi-label">' + PH.mdInline(k.label) + "</div>" +
                  '<div class="kpi-value" style="font-size:19px;">' + PH.esc(k.value) + "</div>" +
                  '<div class="kpi-detail">' + PH.mdInline(k.detail) + "</div>" +
                  "</div>"
                );
              })
              .join("") +
            "</div>";
        }

        var sortCols = [
          { key: "score", label: "得分 Score" },
          { key: "turns", label: "轮次 Turns" },
          { key: "wall_seconds", label: "Wall Time" },
          { key: "prompt_tokens", label: "Prompt Tokens" },
          { key: "cache_hit_rate", label: "KV 缓存命中" },
          { key: "strict_errors", label: "Strict Errors" },
          { key: "native_total", label: "原生工具调用" },
          { key: "bash_writes", label: "Shell 写仓" }
        ];

        var sortIndicator = function (k) {
          if (state.sortKey !== k) {
            return " ↕";
          }
          return state.sortDir === "asc" ? " ↑" : " ↓";
        };

        html +=
          '<div class="card">' +
          '<div class="section-header">' +
          '<div><h3 class="section-title">' + PH.esc(strategies.length) + " 策略成绩单与遥测总表（点击表头排序 · 点击行展开细节）</h3>" +
          '<p class="section-desc">任务：<code>' + PH.esc(batch.task_id) + "</code>（revision <code>" + PH.esc(batch.task_revision) + "</code>）· 路由：<code>" + PH.esc(batch.route) + "</code></p></div>" +
          "</div>" +
          '<div class="table-wrap"><table class="data-table"><thead><tr>' +
          "<th>策略 Strategy</th>" +
          sortCols
            .map(function (c) {
              return (
                '<th class="num-col sortable ' +
                (state.sortKey === c.key ? "sort-active" : "") +
                '" data-sort-col="' + PH.esc(c.key) + '">' +
                PH.esc(c.label) + sortIndicator(c.key) +
                "</th>"
              );
            })
            .join("") +
          '<th class="num-col">' + PH.esc(toolKeys.map(function (k) { return k.charAt(0); }).join(" / ") || "tools") + "</th>" +
          "</tr></thead><tbody>";

        strategies.forEach(function (s) {
          var nt = s.native_tools || {};
          var isExp = state.expandedStrategy === s.candidate_id;
          var localPct = s.wall_seconds > 0 ? (100 * s.local_seconds) / s.wall_seconds : 0;
          var toolVals = toolKeys.map(function (k) { return fmtNullableTool(nt[k]); }).join(" / ") || "—";
          html +=
            '<tr id="strat-' + PH.esc(s.candidate_id) + '" class="row-clickable ' + (isExp ? "row-expanded" : "") + '" data-expand-strat="' + PH.esc(s.candidate_id) + '">' +
            '<td><div class="strategy-cell">' +
            '<div class="strategy-id-row">' +
            "<span>" + PH.esc(s.candidate_id) + "</span>" +
            (s.pareto_frontier ? '<span class="badge badge-emerald">Pareto ★</span>' : "") +
            "</div>" +
            '<div class="strategy-axis">' + PH.mdInline(s.axis_label) + "</div>" +
            "</div></td>" +
            '<td class="num-col"><strong>' + PH.fmtScore(s.score) + '</strong><div style="font-size:11px;color:var(--text-muted);">' + s.passed_items + "/" + s.total_items + " (sim " + s.sim_passed + "/" + s.sim_total + ", web " + s.browser_passed + "/" + s.browser_total + ")</div></td>" +
            '<td class="num-col">' + PH.fmtInt(s.turns) + '<div style="font-size:11px;color:var(--text-muted);">' + s.tool_calls + " calls</div></td>" +
            '<td class="num-col">' + PH.fmtSeconds(s.wall_seconds) + '<div style="font-size:11px;color:' + (localPct >= 50 ? "var(--accent-rose)" : "var(--text-muted)") + ';">local ' + localPct.toFixed(1) + "%</div></td>" +
            '<td class="num-col">' + PH.fmtTokens(s.prompt_tokens) + '<div style="font-size:11px;color:var(--text-muted);">peak ' + PH.fmtTokens(s.peak_context_tokens) + " (" + s.peak_utilization_pct.toFixed(1) + "%)</div></td>" +
            '<td class="num-col"><span style="color:var(--accent-emerald);font-weight:700;">' + PH.fmtPct(s.cache_hit_rate, 2) + '</span><div style="font-size:11px;color:var(--text-muted);">breaks=' + s.prefix_breaks + "</div></td>" +
            '<td class="num-col"><strong>' + s.strict_errors + '</strong><div style="font-size:11px;color:var(--text-muted);">reported ' + s.reported_errors + "</div></td>" +
            '<td class="num-col">' + nativeTotal(s) + '<div style="font-size:11px;color:var(--text-muted);">shell ' + s.bash_calls + "</div></td>" +
            '<td class="num-col">' + s.bash_writes + '<div style="font-size:11px;color:var(--text-muted);">pkill ' + s.pkill_count + "</div></td>" +
            '<td class="num-col" style="white-space:nowrap;">' + toolVals + "</td></tr>";

          if (isExp) {
            html +=
              '<tr><td colspan="10" style="background:var(--bg-inset);padding:14px 16px;">' +
              '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;font-size:12px;">' +
              '<span class="badge badge-neutral mono">run_id: ' + PH.esc(s.run_id) + "</span>" +
              '<span class="badge badge-neutral mono">rev: ' + PH.esc(s.revision_id) + "</span>" +
              '<span class="badge badge-neutral mono">uncached: ' + PH.fmtInt(s.uncached_tokens) + "</span>" +
              '<span class="badge badge-neutral mono">completion: ' + PH.fmtInt(s.completion_tokens) + "</span>" +
              '<span class="badge badge-neutral mono">TTFT: ' + s.median_ttft_ms + "ms · call: " + s.median_call_ms + "ms</span>" +
              '<span class="badge badge-neutral mono">assets: ' + s.asset_count + "</span>" +
              '<span class="badge badge-neutral mono">empty_reasoning: ' + s.empty_reasoning_turns + "</span>" +
              "</div>" +
              '<ul class="bullet-list" style="font-size:12.5px;">' +
              (s.notes || []).map(function (n) { return "<li>" + PH.mdInline(n) + "</li>"; }).join("") +
              "</ul></td></tr>";
          }
        });

        html +=
          "</tbody></table></div>" +
          '<div class="table-legend">' +
          '<span><code>—</code> 表示该策略未暴露此原生工具（与暴露但调用 <code>0</code> 次严格区分）。</span>' +
          '<span><code>strict_errors</code> = shell 非零退出与工具拦截；<code>reported_errors</code> = 含日志模式匹配的宽松统计。</span>' +
          "</div></div>";

        var slowestLocal = null;
        strategies.forEach(function (st) {
          if (!slowestLocal || (st.local_seconds || 0) > (slowestLocal.local_seconds || 0)) {
            slowestLocal = st;
          }
        });
        var wallDesc = slowestLocal && slowestLocal.wall_seconds > 0
          ? "对比各策略 API 推理与本地执行耗时（最高本地占比：<code>" + PH.esc(slowestLocal.candidate_id) + "</code> " + PH.fmtSeconds(slowestLocal.wall_seconds) + " 中 " + PH.fmtPct((100 * slowestLocal.local_seconds) / slowestLocal.wall_seconds, 1) + " 为本地执行）。"
          : "对比各策略 API 推理耗时与本地执行耗时占比。";

        html +=
          '<div class="card chart-card">' +
          '<div class="section-header" style="margin-bottom:4px;">' +
          '<div><h3 class="section-title">归档图表 1 · Pareto 前沿（得分 × 累计 Prompt Tokens）</h3>' +
          '<p class="section-desc">仅含历史实测批次 · 悬浮或聚焦各点查看详情。</p></div>' +
          "</div>" +
          PH.renderHighCaveatStrip(batch) +
          PH.charts.renderParetoChart(batch) +
          "</div>";

        html +=
          '<div class="grid-2">' +
          '<div class="card chart-card">' +
          '<div class="section-header" style="margin-bottom:4px;">' +
          '<div><h3 class="section-title">归档图表 2 · Wall Time 拆解（API vs 本地执行）</h3>' +
          '<p class="section-desc">' + wallDesc + "</p></div>" +
          "</div>" +
          PH.renderHighCaveatStrip(batch) +
          PH.charts.renderWallTimeChart(batch) +
          "</div>" +
          '<div class="card chart-card">' +
          '<div class="section-header" style="margin-bottom:4px;">' +
          '<div><h3 class="section-title">归档图表 3 · 工具面使用 vs Shell 写仓绕过</h3>' +
          '<p class="section-desc">对比原生结构化工具调用、shell 写仓次数与其余 shell 调用。</p></div>' +
          "</div>" +
          PH.renderHighCaveatStrip(batch) +
          PH.charts.renderToolUsageChart(batch) +
          "</div></div>";

        var allItems = batch.matrix_items || [];
        var totalMatrixItems = matrixSummary.total_items || allItems.length;
        var filteredItems = allItems.filter(function (it) {
          if (state.onlyDivergent && !it.has_divergence) {
            return false;
          }
          if (state.matrixCategory !== "all" && it.category !== state.matrixCategory) {
            return false;
          }
          return true;
        });
        var catTotals = matrixSummary.category_totals || {};

        html +=
          '<div class="card">' +
          '<div class="section-header">' +
          '<div><h3 class="section-title">' + PH.esc(strategyIds.length) + " × " + PH.esc(totalMatrixItems) + " 评测矩阵</h3>" +
          '<p class="section-desc">全通过一致项 ' + PH.esc(matrixSummary.unanimous_pass_items) + " · 存在差异项 " + PH.esc(matrixSummary.divergent_items) + " · 全失败项 " + PH.esc(matrixSummary.unanimous_fail_items) + "。</p></div>" +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
          '<button type="button" id="btn-toggle-divergent" class="pill-btn ' + (state.onlyDivergent ? "active" : "") + '">' +
          "仅看存在差异项 (" + PH.esc(matrixSummary.divergent_items) + "/" + PH.esc(totalMatrixItems) + ")" +
          "</button>" +
          '<button type="button" class="pill-btn ' + (state.matrixCategory === "all" ? "active" : "") + '" data-matrix-cat="all">全部类别</button>' +
          Object.keys(catTotals)
            .map(function (cat) {
              return (
                '<button type="button" class="pill-btn ' + (state.matrixCategory === cat ? "active" : "") + '" data-matrix-cat="' + PH.esc(cat) + '">' +
                PH.esc(cat) + " (" + catTotals[cat] + ")</button>"
              );
            })
            .join("") +
          "</div></div>" +
          '<div class="table-wrap"><table class="data-table"><thead><tr>' +
          "<th>检查项 Item</th><th>类别</th>" +
          strategyIds.map(function (sid) { return '<th class="matrix-cell">' + PH.esc(sid) + "</th>"; }).join("") +
          "</tr></thead><tbody>";

        filteredItems.forEach(function (it) {
          var catCls =
            it.category === "browser"
              ? "badge-cyan"
              : it.category === "rules_assets"
              ? "badge-violet"
              : "badge-indigo";
          html +=
            '<tr class="' + (it.has_divergence ? "matrix-row-divergent" : "") + '">' +
            '<td><div style="font-family:var(--font-mono);font-weight:700;font-size:12px;">' + PH.esc(it.item_id) + "</div>" +
            '<div style="font-size:12px;color:var(--text-muted);">' + PH.esc(it.label) + "</div></td>" +
            '<td><span class="badge ' + catCls + ' mono">' + PH.esc(it.category) + "</span></td>" +
            strategyIds
              .map(function (sid) {
                var res = it.results && it.results[sid];
                if (res === "pass") {
                  return '<td class="matrix-cell"><span class="cell-pass">PASS</span></td>';
                }
                if (res === "fail") {
                  return '<td class="matrix-cell"><span class="cell-fail">FAIL</span></td>';
                }
                return '<td class="matrix-cell"><span class="badge badge-neutral">—</span></td>';
              })
              .join("") +
            "</tr>";
        });

        html +=
          '<tr style="background:var(--bg-inset);font-weight:700;">' +
          '<td colspan="2">总计通过项（全部 ' + PH.esc(totalMatrixItems) + " 项）</td>" +
          strategyIds
            .map(function (sid) {
              var cnt = (matrixSummary.pass_counts && matrixSummary.pass_counts[sid]) || 0;
              return '<td class="matrix-cell">' + cnt + " / " + PH.esc(totalMatrixItems) + "</td>";
            })
            .join("") +
          "</tr></tbody></table></div></div>";

        var rootCauses = batch.root_causes || [];
        html +=
          '<div class="card">' +
          '<div class="section-header">' +
          '<div><h3 class="section-title">代码级失分根因拆解 (' + PH.esc(rootCauses.length) + " 项)</h3>" +
          '<p class="section-desc">各配置失分收敛于以下 ' + PH.esc(rootCauses.length) + " 个边界契约与初始化细节。</p></div>" +
          "</div>" +
          '<div style="display:flex;flex-direction:column;gap:12px;">' +
          rootCauses
            .map(function (rc, idx) {
              var evidenceList = Array.isArray(rc.code_evidence) ? rc.code_evidence : [];
              return (
                '<details id="rc-' + PH.esc(rc.id) + '" class="expand-card" ' + (idx === 0 ? "open" : "") + ">" +
                "<summary>" +
                '<div style="display:flex;flex-direction:column;gap:6px;min-width:0;">' +
                '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">' +
                '<span class="badge badge-rose mono">' + PH.esc(rc.id) + "</span>" +
                '<span class="badge badge-neutral mono">' + PH.esc(rc.source_section) + "</span>" +
                (rc.failed_strategies || []).map(function (fsId) {
                  return '<span class="badge badge-rose mono">FAIL: ' + PH.esc(fsId) + "</span>";
                }).join("") +
                (rc.passed_strategies || []).map(function (psId) {
                  return '<span class="badge badge-emerald mono">PASS: ' + PH.esc(psId) + "</span>";
                }).join("") +
                "</div>" +
                '<div style="font-size:14.5px;font-weight:700;">' + PH.mdInline(rc.title) + "</div>" +
                "</div>" +
                '<span style="color:var(--text-muted);flex-shrink:0;">' + PH.icon("chevron") + "</span>" +
                "</summary>" +
                '<div class="expand-card-body">' +
                '<div><div class="adr-field-label">Grader 原始报错（Verbatim）</div><pre><code>' + PH.esc(rc.error_message) + "</code></pre></div>" +
                '<div class="adr-field"><div class="adr-field-label">机制机理</div><div>' + PH.mdInline(rc.mechanism) + "</div></div>" +
                '<div><div class="adr-field-label">逐策略源码证据</div>' +
                '<div style="display:flex;flex-direction:column;gap:6px;">' +
                evidenceList
                  .map(function (ev) {
                    var outcome = String((ev && ev.outcome) || "").toLowerCase();
                    return (
                      '<div class="adr-field" style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;">' +
                      '<span class="badge ' + (outcome === "pass" ? "badge-emerald" : "badge-rose") + ' mono">' +
                      PH.esc(ev.strategy) + " · " + PH.esc(outcome ? outcome.toUpperCase() : "N/A") +
                      "</span>" +
                      '<div style="flex:1;min-width:0;font-size:12.5px;">' + PH.mdInline(ev.detail) + "</div></div>"
                    );
                  })
                  .join("") +
                "</div></div>" +
                '<div class="adr-field" style="border-left:3px solid var(--accent-indigo);"><div class="adr-field-label">研究洞察</div><div>' + PH.mdInline(rc.insight) + "</div></div>" +
                (rc.related_ideas && rc.related_ideas.length
                  ? '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;"><span style="font-size:12px;color:var(--text-muted);">关联后续假设：</span>' +
                    rc.related_ideas
                      .map(function (iid) {
                        return '<button type="button" class="badge badge-indigo badge-link mono" data-jump-view="ideas" data-jump-id="' + PH.esc(iid) + '">' + PH.esc(iid) + " →</button>";
                      })
                      .join("") +
                    "</div>"
                  : "") +
                "</div></details>"
              );
            })
            .join("") +
          "</div></div>";

        var vr = batch.visual_review || {};
        var assetCounts = vr.asset_counts || {};
        var stillCount = Array.isArray(vr.stills) ? vr.stills.length : 0;
        if (vr.summary) {
          html +=
            '<div class="card">' +
            '<div class="section-header">' +
            '<div><h3 class="section-title">产物与轨迹审查摘要（Artifact Audit）</h3>' +
            '<p class="section-desc">' + PH.mdInline(vr.summary || "") + "</p></div>" +
            '<span class="badge badge-violet">' + PH.esc(stillCount) + " 份外部产物（不入库）</span>" +
            "</div>" +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">' +
            Object.keys(assetCounts)
              .map(function (sid) {
                return '<span class="badge badge-neutral mono">' + PH.esc(sid) + ": " + assetCounts[sid] + " artifacts</span>";
              })
              .join("") +
            "</div>" +
            '<div class="grid-3" style="margin-bottom:12px;">' +
            (vr.highlights || [])
              .map(function (h) {
                var kindBadge =
                  h.kind === "strength"
                    ? '<span class="badge badge-emerald">优势</span>'
                    : h.kind === "defect"
                    ? '<span class="badge badge-rose">缺陷</span>'
                    : '<span class="badge badge-amber">轻微瑕疵</span>';
                return (
                  '<div class="adr-field" style="display:flex;flex-direction:column;gap:6px;">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                  kindBadge +
                  '<span class="mono" style="font-size:11px;color:var(--text-dim);">' + PH.esc(h.id) + "</span>" +
                  "</div>" +
                  '<div style="font-weight:700;font-size:13.5px;">' + PH.esc(h.title) + "</div>" +
                  '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
                  (h.strategies || []).map(function (sid) {
                    return '<span class="badge badge-indigo mono">' + PH.esc(sid) + "</span>";
                  }).join("") +
                  "</div>" +
                  '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(h.detail) + "</div>" +
                  '<div class="mono" style="font-size:11px;color:var(--text-muted);margin-top:auto;">Ref: ' + PH.esc(h.still) + "</div>" +
                  "</div>"
                );
              })
              .join("") +
            "</div>" +
            (vr.stills && vr.stills.length
              ? '<div class="adr-field" style="margin-bottom:10px;">' +
                '<div class="adr-field-label">外部密封产物索引（存放在外部运行目录，不入库）</div>' +
                '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
                vr.stills.map(function (st) { return '<code style="font-size:11.5px;">' + PH.esc(st) + "</code>"; }).join("") +
                "</div>" +
                '<div style="font-size:12px;color:var(--text-muted);">' + PH.mdInline(vr.stills_location || "") + "</div>" +
                "</div>"
              : "") +
            (vr.blind_spot_note
              ? '<div class="caveat-inline-strip"><strong style="color:var(--accent-violet);">Audit Note：</strong><span>' +
                PH.mdInline(vr.blind_spot_note) +
                "</span></div>"
              : "") +
            "</div>";
        }

        html +=
          '<div class="card">' +
          '<div class="section-header">' +
          '<div><h3 class="section-title">可复用工程启示 (' + (batch.key_takeaways || []).length + " 条)</h3>" +
          '<p class="section-desc">从历史基座沉淀出的通用原则，直接指导后续实验设计。</p></div>' +
          "</div>" +
          '<div class="grid-2">' +
          (batch.key_takeaways || [])
            .map(function (kt) {
              return (
                '<div id="kt-' + PH.esc(kt.id) + '" class="adr-field" style="display:flex;flex-direction:column;gap:8px;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                '<span class="badge badge-indigo mono">' + PH.esc(kt.id) + "</span>" +
                '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
                (kt.evidence_strategies || []).map(function (sid) {
                  return '<span class="badge badge-neutral mono">' + PH.esc(sid) + "</span>";
                }).join("") +
                "</div></div>" +
                '<div style="font-size:14px;font-weight:700;">' + PH.mdInline(kt.title) + "</div>" +
                '<div style="font-size:12.5px;color:var(--text-secondary);line-height:1.55;">' + PH.mdInline(kt.detail) + "</div>" +
                (kt.follow_ups && kt.follow_ups.length
                  ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:auto;padding-top:4px;">' +
                    kt.follow_ups.map(function (fid) {
                      return '<button type="button" class="badge badge-cyan badge-link mono" data-jump-view="ideas" data-jump-id="' + PH.esc(fid) + '">跟进 ' + PH.esc(fid) + " →</button>";
                    }).join("") +
                    "</div>"
                  : "") +
                "</div>"
              );
            })
            .join("") +
          "</div></div>";

        var fc = batch.fixed_controls || {};
        var fcEntries = Object.keys(fc).filter(function (k) { return k !== "notes"; });
        html +=
          '<details class="expand-card">' +
          '<summary><div style="font-weight:700;font-size:13.5px;">固定实验控制条件 (fixed_controls)</div><span style="color:var(--text-muted);">' + PH.icon("chevron") + "</span></summary>" +
          '<div class="expand-card-body">' +
          '<div class="grid-3">' +
          fcEntries
            .map(function (k) {
              return '<div class="adr-field"><div class="adr-field-label">' + PH.esc(k) + '</div><div class="mono" style="font-weight:600;">' + PH.esc(String(fc[k])) + "</div></div>";
            })
            .join("") +
          "</div>" +
          (fc.notes && fc.notes.length
            ? '<ul class="bullet-list" style="font-size:12.5px;">' +
              fc.notes.map(function (n) { return "<li>" + PH.mdInline(n) + "</li>"; }).join("") +
              "</ul>"
            : "") +
          "</div></details>";

        html += "</div></details></section>";
      }

      html += "</div>";
      root.innerHTML = html;

      root.querySelectorAll("[data-scroll-sec]").forEach(function (a) {
        a.addEventListener("click", function (e) {
          e.preventDefault();
          var secId = a.getAttribute("data-scroll-sec");
          if (secId === "sec-phase1-archive") {
            state.archiveOpen = true;
            var det = document.getElementById("phase1-archive-details");
            if (det) {
              det.open = true;
            }
          }
          var el = document.getElementById(secId);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      });

      var stage0TechDetails = document.getElementById("stage0-tech-details");
      if (stage0TechDetails) {
        stage0TechDetails.addEventListener("toggle", function () {
          state.stage0TechOpen = stage0TechDetails.open;
        });
      }

      var anchorTableDetails = document.getElementById("anchor-table-details");
      if (anchorTableDetails) {
        anchorTableDetails.addEventListener("toggle", function () {
          state.anchorTableOpen = anchorTableDetails.open;
        });
      }

      var archiveDetails = document.getElementById("phase1-archive-details");
      if (archiveDetails) {
        archiveDetails.addEventListener("toggle", function () {
          state.archiveOpen = archiveDetails.open;
        });
      }

      root.querySelectorAll("[data-contrast-kind]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.contrastFilter = btn.getAttribute("data-contrast-kind") || "all";
          state.stage0TechOpen = true;
          render();
        });
      });

      root.querySelectorAll("[data-check-target]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.checkTargetFilter = btn.getAttribute("data-check-target") || "all";
          state.stage0TechOpen = true;
          render();
        });
      });

      var batchSel = document.getElementById("batch-selector");
      if (batchSel) {
        batchSel.addEventListener("change", function () {
          PH.state.selectedBatchId = batchSel.value;
          state.expandedStrategy = null;
          render();
        });
      }

      var btnScaffold = document.getElementById("btn-toggle-scaffold");
      if (btnScaffold) {
        btnScaffold.addEventListener("click", function () {
          state.showScaffoldHelp = !state.showScaffoldHelp;
          render();
        });
      }

      root.querySelectorAll("[data-sort-col]").forEach(function (th) {
        th.addEventListener("click", function () {
          var col = th.getAttribute("data-sort-col");
          if (state.sortKey === col) {
            state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
          } else {
            state.sortKey = col;
            state.sortDir = col === "wall_seconds" || col === "prompt_tokens" || col === "strict_errors" ? "asc" : "desc";
          }
          render();
        });
      });

      root.querySelectorAll("[data-expand-strat]").forEach(function (tr) {
        tr.addEventListener("click", function () {
          var sid = tr.getAttribute("data-expand-strat");
          state.expandedStrategy = state.expandedStrategy === sid ? null : sid;
          render();
        });
      });

      var btnDiv = document.getElementById("btn-toggle-divergent");
      if (btnDiv) {
        btnDiv.addEventListener("click", function () {
          state.onlyDivergent = !state.onlyDivergent;
          render();
        });
      }

      root.querySelectorAll("[data-matrix-cat]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.matrixCategory = btn.getAttribute("data-matrix-cat") || "all";
          render();
        });
      });
    }

    render();
  };
})();
