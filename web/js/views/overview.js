(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  PH.views.overview = function (data, root) {
    var project = data.project || {};
    var focus = project.current_focus || {};
    var rq = project.research_question || null;
    var axes = Array.isArray(project.mechanism_axes) ? project.mechanism_axes : [];
    var starter = project.starter_option || null;
    var docSync = project.doc_sync || null;
    var naming = project.naming || null;
    var boundary = project.system_boundary || null;
    var survey = project.survey_highlights || null;
    var stats = data.stats || {};
    var latestWeek = PH.getWeekById(data);
    var tasks = data.tasks || {};
    var gateItems = tasks.open_gate_items || [];
    var roadmap = data.roadmap || [];
    var activeSpace = PH.getActiveFactorSpace(data);
    var ea = (data.experiments && data.experiments.external_anchors) || null;
    var eaSum = (ea && ea.summary) || {};
    var anchorEntry = eaSum.anchor_id ? PH.getAnchorEntryById(data, eaSum.anchor_id) : null;
    var leaderEntry = eaSum.leader_id ? PH.getAnchorEntryById(data, eaSum.leader_id) : null;
    var externalLinks = Array.isArray(data.external_links) ? data.external_links : [];
    var docPaths = {};
    (data.docs || []).forEach(function (d) {
      docPaths[d.path] = true;
    });

    var brandName = project.brand_name || (naming && naming.confirmed_name) || project.title || "Project Hub";
    var activePhaseLabel = focus.phase || "Stage 0";
    var phaseSubtitle = focus.phase_badge || "Active Stage";
    var openP0 = (stats.ideas && stats.ideas.open_p0) || 0;
    var activeIdeaCount = (stats.ideas && stats.ideas.total) || 0;
    var plannedCells = (stats.experiments && stats.experiments.planned_cells) || 0;
    var issueStats = stats.issues || { total: 0, fixed: 0, local_fix: 0, open: 0 };
    var issueRange = PH.getIssueRangeLabel(data);
    var decisions = data.decisions || [];
    var adrRange = decisions.length > 1
      ? decisions[0].id + " – " + decisions[decisions.length - 1].id
      : decisions.length === 1
      ? decisions[0].id
      : "暂无 ADR";

    var syncSafeUrl = docSync && docSync.url ? PH.safeUrl(docSync.url) : null;
    var syncIsExt = syncSafeUrl && PH.isExternalUrl(syncSafeUrl);

    var html = '<div class="view-stack">';

    // 1. 5-Second Hero Summary Card
    html +=
      '<section class="card card-hero">' +
      '<div class="hero-eyebrow">' +
      '<span class="badge badge-emerald">' + PH.esc(brandName) + "</span>" +
      '<span class="badge badge-indigo">' + PH.esc(activePhaseLabel + " · " + phaseSubtitle) + "</span>" +
      '<span class="badge badge-neutral">Owner: ' + PH.esc(project.owner || "—") + "</span>" +
      '<span class="badge badge-neutral">更新: ' + PH.esc(project.updated || "—") + "</span>" +
      (latestWeek
        ? '<button type="button" class="badge badge-cyan badge-link" data-jump-view="weekly">最新周报: ' +
          PH.esc(latestWeek.id) +
          "</button>"
        : "") +
      (docSync && syncIsExt
        ? '<a class="badge badge-violet badge-link" href="' +
          PH.esc(syncSafeUrl) +
          '" target="_blank" rel="noopener noreferrer" title="打开外部同步文档">' +
          PH.esc(docSync.title || "同步文档") + " v" + PH.esc(docSync.step_version) + " " + PH.icon("external") +
          "</a>"
        : "") +
      "</div>" +
      '<h2 class="hero-title">' + PH.mdInline(focus.headline || project.title) + "</h2>" +
      (rq && rq.statement_zh
        ? '<div class="plain-takeaway" style="margin:10px 0 12px;"><strong>一句话核心命题：</strong>' +
          PH.mdInline(rq.statement_zh) +
          "</div>"
        : "") +
      '<p class="hero-summary">' + PH.mdInline(focus.summary || project.mission || project.tagline) + "</p>" +
      '<ul class="bullet-list">' +
      (focus.bullets || [])
        .map(function (b) {
          return "<li>" + PH.mdInline(b) + "</li>";
        })
        .join("") +
      "</ul>" +
      "</section>";

    // 2. 5 Key Metric Cards
    var scoreName = (ea && ea.scoring && ea.scoring.score_name) || "Score";
    html +=
      '<section class="kpi-grid" aria-label="核心指标">' +
      '<div class="kpi-card clickable tone-positive" data-jump-view="experiments">' +
      '<div class="kpi-top"><span class="kpi-label">' + PH.esc(activePhaseLabel) + ' 计划消融</span><span class="badge badge-indigo mono">' +
      PH.esc(activeSpace ? activeSpace.name : "active") +
      "</span></div>" +
      '<div class="kpi-value">' +
      PH.esc(plannedCells + " cells · " + (activeSpace ? activeSpace.axis_count + " 轴" : "0 轴")) +
      "</div>" +
      '<div class="kpi-detail">' + PH.mdInline(focus.cells_summary || "受控机制消融与公平基线对照矩阵") + "</div>" +
      "</div>" +

      '<div class="kpi-card clickable" data-jump-view="experiments" data-jump-id="sec-external-anchors">' +
      '<div class="kpi-top"><span class="kpi-label">外部能力参照空间</span><span class="badge badge-violet">公开榜单</span></div>' +
      '<div class="kpi-value">' +
      (anchorEntry && leaderEntry
        ? PH.esc(Number(anchorEntry.eci_live).toFixed(2) + " → " + Number(leaderEntry.eci_live).toFixed(2))
        : "—") +
      "</div>" +
      '<div class="kpi-detail">' +
      (anchorEntry && leaderEntry
        ? "锚点模型仅花 " + PH.fmtUsd(anchorEntry.total_api_usd) + "，榜首 " + PH.fmtUsd(leaderEntry.total_api_usd) + " (" + PH.esc(eaSum.leader_cost_multiple) + "× · " + PH.esc(scoreName) + ")"
        : "外部公开榜单参考锚点") +
      "</div>" +
      "</div>" +

      '<div class="kpi-card clickable tone-positive" data-jump-view="roadmap">' +
      '<div class="kpi-top"><span class="kpi-label">工程准备度</span><span class="badge badge-emerald">' +
      PH.fmtPct(stats.tasks && stats.tasks.progress_pct, 1) +
      "</span></div>" +
      '<div class="kpi-value">' +
      PH.esc((stats.tasks ? stats.tasks.completed : 0) + " / " + (stats.tasks ? stats.tasks.total : 0)) +
      "</div>" +
      '<div class="kpi-detail">剩余 ' +
      PH.esc(stats.tasks ? stats.tasks.open_gate_items : 0) +
      " 项待确认推进门（Pre-Live Gate）</div>" +
      "</div>" +

      '<div class="kpi-card clickable" data-jump-view="decisions">' +
      '<div class="kpi-top"><span class="kpi-label">关键决策与假设</span><span class="badge badge-rose">' +
      PH.esc(openP0) +
      " P0 待推进</span></div>" +
      '<div class="kpi-value">' +
      PH.esc((stats.decisions ? stats.decisions.total : 0) + " ADR · " + activeIdeaCount + " 想法") +
      "</div>" +
      '<div class="kpi-detail">' + PH.esc(adrRange) + " · 含架构决策与研究假设池</div>" +
      "</div>" +

      '<div class="kpi-card clickable tone-warning" data-jump-view="issues">' +
      '<div class="kpi-top"><span class="kpi-label">问题与改进台账</span><span class="badge badge-amber">' +
      PH.esc(issueStats.local_fix) +
      " 本地已修</span></div>" +
      '<div class="kpi-value">' +
      PH.esc(issueStats.fixed + " 修 / " + issueStats.open + " 开") +
      "</div>" +
      '<div class="kpi-detail">' +
      PH.esc(issueRange) + " 共 " +
      PH.esc(issueStats.total) +
      " 条追踪记录</div>" +
      "</div>" +
      "</section>";

    // 3. Optional Survey / Highlights Strip
    if (survey && Array.isArray(survey.cards) && survey.cards.length) {
      var surveySafeUrl = survey.external_url ? PH.safeUrl(survey.external_url) : null;
      var surveyIsExt = surveySafeUrl && PH.isExternalUrl(surveySafeUrl);
      html +=
        '<section class="card">' +
        '<div class="section-header">' +
        '<div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">' +
        (survey.badge ? '<span class="badge badge-cyan">' + PH.esc(survey.badge) + "</span>" : "") +
        (survey.status_badge ? '<span class="badge badge-emerald">' + PH.esc(survey.status_badge) + "</span>" : "") +
        "</div>" +
        '<h3 class="section-title">' + PH.mdInline(survey.title) + "</h3>" +
        (survey.subtitle ? '<p class="section-desc">' + PH.mdInline(survey.subtitle) + "</p>" : "") +
        "</div>" +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
        (survey.doc_path ? PH.renderRefChip(survey.doc_path, docPaths) : "") +
        (surveyIsExt
          ? '<a class="btn btn-primary btn-sm" href="' + PH.esc(surveySafeUrl) + '" target="_blank" rel="noopener noreferrer">' + PH.esc(survey.external_label || "查看详情") + " " + PH.icon("external") + "</a>"
          : "") +
        "</div></div>" +
        '<div class="frontier-highlight-strip">' +
        survey.cards
          .map(function (c, idx) {
            var borders = ["var(--accent-indigo)", "var(--accent-cyan)", "var(--accent-emerald)"];
            return (
              '<div class="adr-field" style="border-left:3px solid ' + borders[idx % borders.length] + ';">' +
              '<div class="adr-field-label">' + PH.esc(c.eyebrow || "") + "</div>" +
              '<div style="font-weight:700;font-size:13px;margin-bottom:4px;">' + PH.mdInline(c.title) + "</div>" +
              '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(c.detail) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></section>";
    }

    // 4. Orthogonal Mechanism Axes + Matched-Budget Baselines
    if (axes.length) {
      html +=
        '<section class="card">' +
        '<div class="section-header">' +
        '<div><h3 class="section-title">我们在测哪几件事？（' + PH.esc(brandName) + ' 核心机制轴）</h3>' +
        '<p class="section-desc">拆解可独立开关的设计变量，并在同等预算下对比公平控制基线。</p></div>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="experiments" data-jump-id="sec-planned-sweep">查看 ' + PH.esc(plannedCells) + " 组消融设计 →</button>" +
        "</div>" +
        '<div class="grid-3">' +
        axes
          .map(function (ax) {
            return (
              '<article class="adr-field axis-pillar-card">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
              '<span class="badge badge-indigo mono">机制 ' + PH.esc(ax.index) + " · " + PH.esc(ax.dimension_zh || ax.dimension) + "</span>" +
              "</div>" +
              '<div style="font-size:14.5px;font-weight:700;color:var(--text-primary);">' + PH.esc(ax.title_zh || ax.title) + "</div>" +
              '<div style="font-size:12.5px;color:var(--text-primary);line-height:1.55;">' + PH.mdInline(ax.question) + "</div>" +
              '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
              (ax.factor_axes || [])
                .map(function (fa) {
                  return '<span class="level-chip is-default">' + PH.esc(fa) + "</span>";
                })
                .join("") +
              "</div>" +
              '<div><div class="adr-field-label">当前阶段核心对比</div><ul class="bullet-list" style="font-size:12px;">' +
              (ax.stage0_contrasts || [])
                .map(function (c) {
                  return "<li>" + PH.mdInline(c) + "</li>";
                })
                .join("") +
              "</ul></div>" +
              "</article>"
            );
          })
          .join("") +
        "</div>";

      if (rq && Array.isArray(rq.controls) && rq.controls.length) {
        html +=
          '<div style="margin-top:14px;">' +
          '<div class="adr-field-label" style="margin-bottom:8px;">公平对比基线（匹配预算与墙钟时间，必须清晰胜出才算成立）</div>' +
          '<div class="grid-3">' +
          rq.controls
            .map(function (ctrl) {
              return (
                '<div class="adr-field" style="border-left:3px solid var(--accent-amber);">' +
                '<div style="font-weight:700;font-size:13px;margin-bottom:4px;">' + PH.mdInline(ctrl.title) + "</div>" +
                '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(ctrl.detail) + "</div>" +
                "</div>"
              );
            })
            .join("") +
          "</div></div>";
      }
      html += "</section>";
    }

    // 5. Lower Split: Roadmap Strip + Pre-Live Gates & Quick Entry
    html += '<section class="grid-split">';
    html +=
      '<div class="card">' +
      '<div class="section-header" style="margin-bottom:10px;">' +
      '<div><h3 class="section-title">' + PH.esc(project.roadmap_title || "分阶段路线图") + "</h3>" +
      '<p class="section-desc">' + PH.mdInline(project.roadmap_subtitle || "先低成本跑通契约、遥测与裁判，再逐级放大到全量实验。") + "</p></div>" +
      '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="roadmap">详情与任务列表 →</button>' +
      "</div>" +
      '<div class="phase-strip">' +
      roadmap
        .map(function (phase) {
          var isActive = phase.status === "active";
          var isFrozen = Boolean(phase.frozen);
          return (
            '<button type="button" class="phase-strip-card ' +
            (isActive ? "active-phase" : "") +
            (isFrozen ? " frozen-phase" : "") +
            '" data-jump-view="roadmap" data-jump-id="' +
            PH.esc(phase.id) +
            '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
            '<span class="mono" style="font-size:12px;font-weight:700;color:' + (isFrozen ? "var(--text-muted)" : "var(--accent-indigo)") + ';">' +
            PH.esc(phase.label) +
            "</span>" +
            (isFrozen ? '<span class="badge badge-archived">已冻结基座</span>' : PH.statusBadge(phase.status)) +
            "</div>" +
            '<div style="font-size:13.5px;font-weight:700;color:var(--text-primary);margin-bottom:4px;">' +
            PH.esc(phase.title_zh || phase.title) +
            "</div>" +
            (phase.entry_gate
              ? '<div class="mono" style="font-size:11px;color:var(--accent-cyan);">准入门槛: ' + PH.esc(phase.entry_gate) + "</div>"
              : "") +
            "</button>"
          );
        })
        .join("") +
      "</div></div>";

    var combinedGates = (focus.next_gate && focus.next_gate.length)
      ? focus.next_gate.map(function (text) { return { text: text }; })
      : gateItems.map(function (it) { return { text: it.text }; });

    html +=
      '<div style="display:flex;flex-direction:column;gap:16px;min-width:0;">' +
      '<div class="gate-callout">' +
      '<div class="section-header" style="margin-bottom:10px;">' +
      '<div><h3 class="section-title" style="color:var(--accent-amber);">待确认推进门 Gate (' +
      PH.esc(combinedGates.length) +
      ")</h3>" +
      '<p class="section-desc" style="color:var(--text-secondary);">付费调用与阶段跃迁前需由 Owner 确认。</p></div>' +
      "</div>" +
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      (combinedGates.length
        ? combinedGates
            .map(function (item, idx) {
              return (
                '<div class="gate-item">' +
                '<span class="badge badge-amber mono">G' + (idx + 1) + "</span>" +
                '<div style="flex:1;min-width:0;">' + PH.mdInline(item.text) + "</div>" +
                "</div>"
              );
            })
            .join("")
        : '<div class="empty-state" style="padding:12px;">当前无阻塞推进门</div>') +
      "</div></div>" +
      '<div class="card">' +
      '<h3 class="section-title" style="margin-bottom:10px;">常用直达入口</h3>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      '<button type="button" class="btn btn-primary" data-action="open-presentation">进入周会汇报模式 (P)</button>' +
      '<button type="button" class="btn btn-secondary" data-jump-view="experiments">查看实验矩阵 (' + PH.esc(plannedCells) + " cells)</button>" +
      '<button type="button" class="btn btn-secondary" data-jump-view="issues">问题台账 (' + PH.esc(issueRange) + ")</button>" +
      '<button type="button" class="btn btn-secondary" data-jump-view="docs">活文档中心 (' + PH.esc((stats.docs ? stats.docs.total : 0) + externalLinks.length) + ")</button>" +
      '<button type="button" class="btn btn-secondary" data-action="copy-weekly-md">复制本周周报 Markdown</button>' +
      "</div></div></div></section>";

    // 6. Optional Naming Confirmation & History (collapsed by default)
    if (naming) {
      var confirmedName = naming.confirmed_name || brandName;
      html +=
        '<details class="collapsible-panel">' +
        '<summary class="collapsible-summary">' +
        '<span>项目命名规范：<code>' + PH.esc(confirmedName) + "</code>" +
        (naming.pinned_backend_id ? "（内部 ID：<code>" + PH.esc(naming.pinned_backend_id) + "</code>）" : "") +
        "</span>" +
        '<span class="badge badge-emerald">' + PH.esc(naming.status || "confirmed") + "</span>" +
        "</summary>" +
        '<div class="collapsible-body">' +
        '<p style="margin:0;font-size:13px;color:var(--text-secondary);">' + PH.mdInline(naming.note || "") + "</p>" +
        '<div class="rebrand-grid">' +
        (naming.candidates || [])
          .map(function (c) {
            var isTop = c.rank === 1;
            return (
              '<div class="adr-field ' + (isTop ? "rebrand-top" : "") + '" style="display:flex;flex-direction:column;gap:6px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
              '<span class="badge ' + (isTop ? "badge-emerald" : "badge-neutral") + ' mono">#' + PH.esc(c.rank) + " · " + PH.esc(c.recommendation) + "</span>" +
              "</div>" +
              '<div style="font-size:14.5px;font-weight:750;color:var(--text-primary);">' + PH.esc(c.name) + "</div>" +
              '<code style="align-self:flex-start;font-size:11.5px;">' + PH.esc(c.repo_slug) + "</code>" +
              '<div style="font-size:12px;color:var(--text-secondary);line-height:1.5;">' + PH.mdInline(c.rationale) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div></details>";
    }

    // 7. Collapsible Panel: Technical Skeleton, Benchmark & System Boundary
    if (starter || (rq && rq.benchmark) || boundary) {
      html +=
        '<details class="collapsible-panel">' +
        '<summary class="collapsible-summary">' +
        '<span>底层架构与职责边界详情（统一底座 · 目标基准协议 · 模块分工）</span>' +
        '<span class="badge badge-neutral">技术细节</span>' +
        "</summary>" +
        '<div class="collapsible-body">';

      if (starter) {
        html +=
          '<div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
          '<span class="badge badge-emerald">' + PH.esc(starter.label || "Base") + "</span>" +
          "<strong>" + PH.esc(starter.title_zh || starter.title) + "</strong>" +
          "</div>" +
          '<p style="margin:0 0 10px;font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(starter.summary) + "</p>" +
          '<div class="grid-2">' +
          (starter.components || [])
            .map(function (comp) {
              return (
                '<div class="adr-field" style="padding:8px 10px;display:flex;gap:10px;align-items:flex-start;">' +
                '<span style="flex-shrink:0;font-weight:700;">' + PH.mdInline(comp.name) + "</span>" +
                '<span style="font-size:12px;color:var(--text-secondary);">' + PH.mdInline(comp.role) + "</span>" +
                "</div>"
              );
            })
            .join("") +
          "</div></div>";
      }

      if (rq && rq.benchmark && rq.benchmark.name) {
        var bm = rq.benchmark;
        html +=
          '<div class="adr-field" style="display:flex;flex-direction:column;gap:8px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
          '<span><span class="badge badge-violet">Target Benchmark</span> <strong>' + PH.esc(bm.name) + "</strong> <code>" + PH.esc(bm.repo) + "</code></span>" +
          '<span class="badge badge-neutral mono">' + PH.esc(bm.task_count) + " tasks · " + PH.esc(bm.horizon_hours) + "h</span>" +
          "</div>" +
          '<div style="font-size:12px;color:var(--text-secondary);"><strong>Judge：</strong>' + PH.mdInline(bm.judge) + "</div>" +
          '<div class="grid-2">' +
          (bm.branches || [])
            .map(function (br) {
              return (
                '<div style="font-size:12px;padding:6px 9px;border-radius:var(--radius-xs);background:var(--bg-surface);border:1px solid var(--border-subtle);">' +
                '<code style="font-weight:700;">' + PH.esc(br.name) + "</code> — " + PH.mdInline(br.role) +
                "</div>"
              );
            })
            .join("") +
          "</div></div>";
      }

      if (boundary) {
        html +=
          '<div class="contrast-grid">' +
          '<div class="contrast-col contrast-col-hub">' +
          '<h3><span>' + PH.esc(boundary.hub_title || (brandName + " Hub 负责")) + '</span><span class="badge badge-indigo">研究层</span></h3>' +
          '<div class="contrast-items">' +
          (boundary.hub_owns || [])
            .map(function (item) {
              return '<div class="contrast-item"><strong>' + PH.esc(item.topic) + "</strong><span>" + PH.mdInline(item.detail) + "</span></div>";
            })
            .join("") +
          "</div></div>" +
          '<div class="contrast-col contrast-col-evo">' +
          '<h3><span>' + PH.esc(boundary.external_title || "执行与评测引擎负责") + '</span><span class="badge badge-cyan">' + PH.esc(boundary.external_badge || "Runner") + "</span></h3>" +
          '<div class="contrast-items">' +
          (boundary.external_owns || [])
            .map(function (item) {
              return '<div class="contrast-item"><strong>' + PH.esc(item.topic) + "</strong><span>" + PH.mdInline(item.detail) + "</span></div>";
            })
            .join("") +
          "</div></div>" +
          "</div>" +
          (boundary.inspect_cmd
            ? '<div class="cmd-box"><code class="cmd-box-code">' + PH.esc(boundary.inspect_cmd) + "</code>" +
              '<button type="button" class="btn btn-secondary btn-sm" data-copy="' + PH.esc(boundary.inspect_cmd) + '" data-copy-label="查看命令">' +
              PH.icon("copy") + " 复制命令</button></div>"
            : "");
      }

      html += "</div></details>";
    }

    html += "</div>";
    root.innerHTML = html;
  };
})();
