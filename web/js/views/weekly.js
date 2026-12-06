(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  function renderAnchorMiniCard(entry, isLeader, scoreName) {
    var isAnchor = entry.role === "anchor";
    return (
      '<div class="adr-field" style="padding:10px 12px;display:flex;flex-direction:column;gap:5px;' +
      (isAnchor ? "border-left:3px solid var(--accent-emerald);" : isLeader ? "border-left:3px solid var(--accent-violet);" : "") +
      '">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
      '<strong style="font-size:13px;">' + PH.esc(entry.model) + "</strong>" +
      '<span class="badge ' + (isAnchor ? "badge-emerald" : isLeader ? "badge-violet" : "badge-neutral") + ' mono">#' + PH.esc(entry.rank_live) + "</span>" +
      "</div>" +
      '<div style="font-size:11.5px;color:var(--text-muted);">Runner: <code>' + PH.esc(entry.harness) + "</code> · " + (isAnchor ? "锚点配置" : entry.cost_multiple_of_anchor + "× 锚点花费") + "</div>" +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:var(--font-mono);font-size:12px;">' +
      "<span>Spend: <strong>" + PH.fmtUsd(entry.total_api_usd) + "</strong></span>" +
      "<span>" + PH.esc(scoreName) + ": <strong>" + Number(entry.eci_live).toFixed(2) + '</strong> <span style="color:var(--text-muted);font-size:11px;">(blog ' + Number(entry.eci_blog).toFixed(2) + ")</span></span>" +
      "</div></div>"
    );
  }

  PH.views.weekly = function (data, root) {
    var weeks = (data.weekly && data.weekly.weeks) || [];
    if (!weeks.length) {
      root.innerHTML = '<div class="card"><div class="empty-state">暂无周报数据</div></div>';
      return;
    }

    if (!PH.state.selectedWeekId) {
      PH.state.selectedWeekId =
        (data.weekly && data.weekly.latest_week_id) || weeks[0].id;
    }

    var docPaths = {};
    (data.docs || []).forEach(function (d) {
      docPaths[d.path] = true;
    });

    function render() {
      var week = PH.getWeekById(data, PH.state.selectedWeekId) || weeks[0];
      var weekKind = week.kind || "digest";
      var batch = week.experiment_spotlight_batch_id ? PH.getBatchById(data, week.experiment_spotlight_batch_id) : null;
      var sweep = week.spotlight_sweep_id ? PH.getPlannedSweepById(data, week.spotlight_sweep_id) : null;
      var anchorIds = Array.isArray(week.spotlight_anchor_ids) ? week.spotlight_anchor_ids : [];
      var anchors = anchorIds
        .map(function (aid) {
          return PH.getAnchorEntryById(data, aid);
        })
        .filter(Boolean);
      var ea = (data.experiments && data.experiments.external_anchors) || null;
      var leaderId = ea && ea.summary ? ea.summary.leader_id : null;
      var scoreName = (ea && ea.scoring && ea.scoring.score_name) || "Score";
      var commands = (data.project && data.project.commands) || [];

      var html = '<div class="view-stack">';

      var switcherHtml = "";
      if (weeks.length > 1) {
        switcherHtml =
          '<div class="week-switcher" role="tablist" aria-label="切换周报版本">' +
          weeks
            .map(function (w) {
              var wkKind = w.kind || "digest";
              var isSel = w.id === week.id;
              return (
                '<button type="button" role="tab" aria-selected="' + isSel + '" class="week-tab-btn ' + (isSel ? "active" : "") + '" data-select-week="' + PH.esc(w.id) + '">' +
                '<span class="mono" style="font-weight:700;">' + PH.esc(w.id) + "</span>" +
                (w.milestone
                  ? '<span class="week-tab-sub">' + PH.esc(w.milestone) + "</span>"
                  : '<span class="week-tab-sub">' + PH.esc(wkKind === "pivot" ? "阶段转向" : "常规周报") + "</span>") +
                "</button>"
              );
            })
            .join("") +
          "</div>";
      }

      html +=
        '<section class="card card-hero">' +
        (switcherHtml ? '<div style="margin-bottom:14px;">' + switcherHtml + "</div>" : "") +
        '<div class="section-header" style="margin-bottom:10px;">' +
        '<div>' +
        '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
        '<span class="badge badge-indigo mono">' + PH.esc(week.id) + "</span>" +
        PH.statusBadge(weekKind) +
        (week.milestone ? '<span class="badge badge-neutral">' + PH.esc(week.milestone) + "</span>" : "") +
        '<span class="badge badge-neutral mono">' + PH.esc(week.week_start + " ~ " + week.week_end) + "</span>" +
        '<span class="badge badge-neutral">分享日：' + PH.esc(week.date) + "</span>" +
        '<span class="badge badge-cyan">汇报人：' + PH.esc(week.presenter) + "</span>" +
        "</div>" +
        '<h2 class="hero-title" style="margin-bottom:6px;">' + PH.mdInline(week.title) + "</h2>" +
        '<p class="hero-summary" style="margin-bottom:0;">' + PH.mdInline(week.headline) + "</p>" +
        "</div>" +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
        '<button type="button" class="btn btn-primary" data-action="open-presentation">进入全屏投屏汇报 (P)</button>' +
        '<button type="button" class="btn btn-secondary" data-action="copy-weekly-md">' + PH.icon("copy") + " 复制 Markdown 周报</button>" +
        "</div></div></section>";

      html +=
        '<section class="kpi-grid kpi-grid-6">' +
        (week.kpis || [])
          .map(function (k) {
            return (
              '<div class="kpi-card ' + PH.toneClass(k.tone) + '">' +
              '<div class="kpi-label">' + PH.esc(k.label) + "</div>" +
              '<div class="kpi-value" style="font-size:20px;">' + PH.esc(k.value) + "</div>" +
              '<div class="kpi-detail">' + PH.mdInline(k.detail) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</section>";

      html +=
        '<section class="card">' +
        '<div class="section-header">' +
        '<div><h3 class="section-title">本周完成 (' + (week.completed_this_week || []).length + ")</h3>" +
        '<p class="section-desc">按时间线汇总里程碑、架构评审与工程落地。</p></div></div>' +
        '<div class="grid-2">' +
        (week.completed_this_week || [])
          .map(function (c) {
            var refsHtml = (c.refs || [])
              .map(function (r) {
                return PH.renderRefChip(r, docPaths);
              })
              .join("");
            return (
              '<div class="adr-field" style="display:flex;flex-direction:column;gap:6px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
              '<strong style="font-size:13.5px;">' + PH.mdInline(c.title) + "</strong>" +
              '<div style="display:flex;gap:5px;"><span class="badge badge-cyan mono">' + PH.esc(c.category) + '</span><span class="badge badge-neutral mono">' + PH.esc(c.date) + "</span></div>" +
              "</div>" +
              '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(c.detail) + "</div>" +
              (refsHtml ? '<div class="path-chips-row" style="margin-top:auto;">' + refsHtml + "</div>" : "") +
              "</div>"
            );
          })
          .join("") +
        "</div></section>";

      if (sweep || anchors.length) {
        html += '<section class="view-stack" style="gap:16px;">';

        if (sweep) {
          html +=
            '<div class="card">' +
            '<div class="section-header" style="margin-bottom:10px;">' +
            '<div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px;">' +
            '<span class="badge badge-indigo">Planned · 计划消融（暂无运行结果）</span>' +
            '<span class="badge badge-cyan mono">' + PH.esc(sweep.factor_space) + " · " + PH.esc(sweep.cell_count) + " cells</span>" +
            "</div>" +
            '<h3 class="section-title">' + PH.mdInline(sweep.title) + "</h3>" +
            "</div>" +
            '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="experiments" data-jump-id="sec-planned-sweep">查看完整 ' + PH.esc(sweep.cell_count) + " 组 Cell 矩阵 →</button>" +
            "</div>" +
            '<div class="grid-3">' +
            (sweep.cells || [])
              .map(function (cell) {
                var varyText = (cell.varies || []).length
                  ? cell.varies.map(function (v) { return v.axis + "=" + String(v.level); }).join(", ")
                  : "全部默认水平";
                return (
                  '<div class="adr-field" style="padding:9px 11px;display:flex;flex-direction:column;gap:4px;">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;">' +
                  '<code style="font-weight:700;font-size:11.5px;">' + PH.esc(cell.id) + "</code>" +
                  PH.statusBadge(cell.role) +
                  "</div>" +
                  '<div style="font-weight:650;font-size:12.5px;">' + PH.mdInline(cell.label) + "</div>" +
                  '<div class="mono" style="font-size:11px;color:var(--accent-cyan);">' + PH.esc(varyText) + "</div>" +
                  "</div>"
                );
              })
              .join("") +
            "</div></div>";
        }

        if (anchors.length && ea) {
          html +=
            '<div class="card">' +
            '<div class="section-header" style="margin-bottom:10px;">' +
            '<div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px;">' +
            '<span class="badge badge-violet">Published by Others · 外部公开锚点</span>' +
            '<span class="badge badge-neutral mono">' + PH.esc(ea.benchmark) + " · as of " + PH.esc(ea.as_of) + "</span>" +
            "</div>" +
            '<h3 class="section-title">外部基准榜单锚点（' + anchors.length + " 个参考模型）</h3>" +
            "</div>" +
            '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="experiments" data-jump-id="sec-external-anchors">查看完整榜单 →</button>' +
            "</div>" +
            '<div class="grid-split">' +
            '<div class="chart-card">' +
            PH.charts.renderAnchorCostEciChart(ea, { compact: true, filterIds: anchorIds }) +
            "</div>" +
            '<div style="display:flex;flex-direction:column;gap:8px;">' +
            anchors.map(function (entry) { return renderAnchorMiniCard(entry, entry.id === leaderId, scoreName); }).join("") +
            "</div></div></div>";
        }

        if (batch) {
          html +=
            '<div class="card chart-card">' +
            '<div class="section-header" style="margin-bottom:4px;">' +
            '<div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px;">' +
            '<span class="badge badge-archived">Measured Archive · 冻结历史实测</span>' +
            '<span class="badge badge-neutral mono">' + PH.esc(batch.task_id) + "</span>" +
            "</div>" +
            '<h3 class="section-title">' + PH.mdInline(batch.title) + "</h3>" +
            (batch.archive_note ? '<p class="section-desc">' + PH.esc(batch.archive_note) + "</p>" : "") +
            "</div>" +
            '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="experiments" data-jump-id="sec-phase1-archive">展开归档批次 →</button>' +
            "</div>" +
            PH.renderHighCaveatStrip(batch) +
            PH.charts.renderParetoChart(batch, { compact: true }) +
            (week.spotlight_notes && week.spotlight_notes.length
              ? '<ul class="bullet-list" style="font-size:12.5px;margin-top:4px;">' +
                week.spotlight_notes.map(function (n) { return "<li>" + PH.mdInline(n) + "</li>"; }).join("") +
                "</ul>"
              : "") +
            "</div>";
        }
        html += "</section>";
      } else if (batch) {
        html +=
          '<section class="card chart-card">' +
          '<div class="section-header" style="margin-bottom:4px;">' +
          '<div><h3 class="section-title">实验聚焦 · ' + PH.esc(batch.task_id) + "</h3>" +
          '<p class="section-desc">' + PH.mdInline(batch.headline) + "</p></div>" +
          '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="experiments" data-jump-id="sec-phase1-archive">查看完整批次 →</button>' +
          "</div>" +
          PH.renderHighCaveatStrip(batch) +
          PH.charts.renderParetoChart(batch, { compact: true }) +
          '<ul class="bullet-list" style="font-size:12.5px;margin-top:4px;">' +
          (week.spotlight_notes || []).map(function (n) { return "<li>" + PH.mdInline(n) + "</li>"; }).join("") +
          "</ul></section>";
      }

      html +=
        '<section class="card">' +
        '<div class="section-header">' +
        '<div><h3 class="section-title">' +
        PH.esc((week.speaker_notes && week.speaker_notes[3] && week.speaker_notes[3].title) || "本周核心发现") +
        " (" + (week.top_findings || []).length + ")</h3>" +
        '<p class="section-desc">每条依据对应明确证据与后续研究假设。</p></div></div>' +
        '<div class="grid-2">' +
        (week.top_findings || [])
          .map(function (f) {
            return (
              '<div class="adr-field" style="display:flex;flex-direction:column;gap:7px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
              '<span class="badge ' + PH.toneBadgeClass(f.tone) + ' mono">' + PH.esc(f.id) + "</span>" +
              '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
              (f.strategies || []).map(function (s) { return '<span class="badge badge-neutral mono">' + PH.esc(s) + "</span>"; }).join("") +
              "</div></div>" +
              '<div style="font-size:14px;font-weight:700;">' + PH.mdInline(f.title) + "</div>" +
              '<div style="font-size:12.5px;color:var(--text-secondary);"><strong>证据：</strong>' + PH.mdInline(f.evidence) + "</div>" +
              '<div style="font-size:12.5px;color:var(--text-primary);"><strong>启示：</strong>' + PH.mdInline(f.implication) + "</div>" +
              (f.idea_refs && f.idea_refs.length
                ? '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:auto;padding-top:3px;">' +
                  f.idea_refs.map(function (id) {
                    return '<button type="button" class="badge badge-indigo badge-link mono" data-jump-view="ideas" data-jump-id="' + PH.esc(id) + '">' + PH.esc(id) + " →</button>";
                  }).join("") +
                  "</div>"
                : "") +
              "</div>"
            );
          })
          .join("") +
        "</div></section>";

      html += '<section class="grid-2">';

      html +=
        '<div class="card">' +
        '<h3 class="section-title" style="margin-bottom:12px;">关键决策与问题改进</h3>' +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
        (week.decisions_and_transfers || [])
          .map(function (d) {
            var targetView = d.kind === "decision" ? "decisions" : "issues";
            return (
              '<div class="adr-field" style="display:flex;flex-direction:column;gap:5px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<div style="display:flex;align-items:center;gap:6px;">' +
              '<button type="button" class="badge ' + (d.kind === "decision" ? "badge-indigo" : "badge-cyan") + ' badge-link mono" data-jump-view="' + targetView + '" data-jump-id="' + PH.esc(d.ref) + '">' + PH.esc(d.ref) + "</button>" +
              '<strong style="font-size:13px;">' + PH.mdInline(d.title) + "</strong>" +
              "</div>" +
              PH.statusBadge(d.status) +
              "</div>" +
              '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(d.note) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div>";

      html +=
        '<div class="card">' +
        '<h3 class="section-title" style="margin-bottom:12px;">阻塞项与风险 (' + (week.blockers_and_risks || []).length + ")</h3>" +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
        (week.blockers_and_risks || [])
          .map(function (r) {
            return (
              '<div class="caveat-item caveat-item-' + PH.esc(r.severity) + '">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">' +
              '<div style="display:flex;align-items:center;gap:6px;">' + PH.severityBadge(r.severity) + "<strong>" + PH.mdInline(r.title) + "</strong></div>" +
              '<span class="badge badge-neutral">' + PH.esc(r.owner) + "</span>" +
              "</div>" +
              '<div style="color:var(--text-secondary);margin-bottom:4px;">' + PH.mdInline(r.detail) + "</div>" +
              '<div style="color:var(--text-primary);font-size:12px;"><strong>缓解措施：</strong>' + PH.mdInline(r.mitigation) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div></section>";

      html += '<section class="grid-2">';

      html +=
        '<div class="card">' +
        '<h3 class="section-title" style="margin-bottom:12px;">组会讨论议题 (' + (week.discussion_topics || []).length + ")</h3>" +
        '<div style="display:flex;flex-direction:column;gap:10px;">' +
        (week.discussion_topics || [])
          .map(function (t, i) {
            return (
              '<div class="adr-field" style="display:flex;flex-direction:column;gap:6px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<strong style="font-size:13.5px;">' + (i + 1) + ". " + PH.mdInline(t.title) + "</strong>" +
              (t.needs_owner_decision ? '<span class="badge badge-amber">需 Owner 拍板</span>' : "") +
              "</div>" +
              '<div style="font-size:12.5px;color:var(--text-primary);">' + PH.mdInline(t.question) + "</div>" +
              '<ul class="bullet-list" style="font-size:12px;">' +
              (t.options || []).map(function (o) { return "<li>" + PH.mdInline(o) + "</li>"; }).join("") +
              "</ul>" +
              '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
              (t.idea_refs || []).map(function (id) {
                return '<button type="button" class="badge badge-indigo badge-link mono" data-jump-view="ideas" data-jump-id="' + PH.esc(id) + '">' + PH.esc(id) + "</button>";
              }).join("") +
              "</div></div>"
            );
          })
          .join("") +
        "</div></div>";

      html +=
        '<div class="card">' +
        '<h3 class="section-title" style="margin-bottom:12px;">下周行动计划 (' + (week.next_week_plan || []).length + ")</h3>" +
        '<div style="display:flex;flex-direction:column;gap:10px;">' +
        (week.next_week_plan || [])
          .map(function (p) {
            return (
              '<div class="adr-field" style="' + (p.gate ? "border-left:3px solid var(--accent-amber);" : "") + 'display:flex;flex-direction:column;gap:5px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              PH.priorityBadge(p.priority) +
              (p.gate ? '<span class="badge badge-amber">Pre-Live Gate</span>' : "") +
              '<strong style="font-size:13.5px;">' + PH.mdInline(p.title) + "</strong>" +
              "</div>" +
              '<span class="badge badge-neutral">' + PH.esc(p.owner) + "</span>" +
              "</div>" +
              '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(p.detail) + "</div>" +
              (p.idea_refs && p.idea_refs.length
                ? '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
                  p.idea_refs.map(function (id) {
                    return '<button type="button" class="badge badge-cyan badge-link mono" data-jump-view="ideas" data-jump-id="' + PH.esc(id) + '">' + PH.esc(id) + "</button>";
                  }).join("") +
                  "</div>"
                : "") +
              "</div>"
            );
          })
          .join("") +
        "</div></div></section>";

      if (commands.length) {
        html +=
          '<section class="card">' +
          '<div class="section-header">' +
          '<div><h3 class="section-title">团队协作工作流与离线分享命令</h3>' +
          '<p class="section-desc">所有策展内容以 Git 管理的 <code>data/*.yaml</code> 为唯一真源：提 PR 更新 YAML → 运行同步 → 打包单页 HTML 离线转发或静态部署。</p></div>' +
          "</div>" +
          '<div class="grid-2">' +
          commands
            .map(function (cmd) {
              return (
                '<div class="adr-field" style="display:flex;flex-direction:column;gap:8px;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                "<strong>" + PH.esc(cmd.label) + "</strong>" +
                '<span class="badge badge-neutral mono">' + PH.esc(cmd.id) + "</span>" +
                "</div>" +
                '<div class="cmd-box">' +
                '<code class="cmd-box-code">' + PH.esc(cmd.command) + "</code>" +
                '<button type="button" class="btn btn-secondary btn-sm" data-copy="' + PH.esc(cmd.command) + '" data-copy-label="' + PH.esc(cmd.label) + '">' +
                PH.icon("copy") + " 复制</button>" +
                "</div>" +
                '<div style="font-size:12px;color:var(--text-muted);">' + PH.mdInline(cmd.note) + "</div>" +
                "</div>"
              );
            })
            .join("") +
          "</div></section>";
      }

      html += "</div>";
      root.innerHTML = html;

      root.querySelectorAll("[data-select-week]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          PH.state.selectedWeekId = btn.getAttribute("data-select-week");
          render();
        });
      });
    }

    render();
  };
})();
