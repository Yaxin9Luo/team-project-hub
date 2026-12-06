(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});

  var active = false;
  var slideIndex = 0; // 0..5
  var showNotes = false;

  function isOpen() {
    return active;
  }

  function renderPivotSlide3(data, week, batch, slideTitle) {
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

    var html =
      '<div class="pres-slide-eyebrow">SLIDE 3 / 6 · ' + PH.esc(week.id) + " · 三层证据严格隔离</div>" +
      '<h1 class="pres-slide-h1">' + PH.mdInline(slideTitle || "数据与计划") + "</h1>";

    if (sweep) {
      html +=
        '<div class="card" style="padding:14px 16px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
        '<span class="badge badge-indigo">Planned · 计划中（尚无运行）</span>' +
        '<strong style="font-size:14px;">' + PH.mdInline(sweep.title) + "</strong>" +
        "</div>" +
        '<span class="badge badge-cyan mono">' + PH.esc(sweep.factor_space) + " · " + PH.esc(sweep.cell_count) + " cells / " + PH.esc(sweep.contrast_count) + " contrasts</span>" +
        "</div>" +
        '<div class="grid-3" style="grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:8px;">' +
        (sweep.cells || [])
          .map(function (cell) {
            var varyTxt = (cell.varies || []).length
              ? cell.varies.map(function (v) { return v.axis + "=" + String(v.level); }).join(", ")
              : "全部默认水平";
            return (
              '<div class="adr-field" style="padding:7px 10px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">' +
              '<code style="font-weight:700;font-size:11px;">' + PH.esc(cell.id) + "</code>" +
              PH.statusBadge(cell.role) +
              "</div>" +
              '<div style="font-size:12px;font-weight:650;margin-top:2px;">' + PH.mdInline(cell.label) + "</div>" +
              (cell.question_zh ? '<div style="font-size:11px;color:var(--text-secondary);margin-top:2px;">' + PH.mdInline(cell.question_zh) + "</div>" : "") +
              '<div class="mono" style="font-size:10.5px;color:var(--accent-cyan);margin-top:2px;">' + PH.esc(varyTxt) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div>";
    }

    html += '<div class="grid-2">';

    if (anchors.length && ea) {
      html +=
        '<div class="card chart-card" style="padding:14px 16px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
        '<span class="badge badge-violet">Published by Others · 外部公开锚点</span>' +
        '<span class="badge badge-neutral mono">' + PH.esc(ea.benchmark) + " · " + PH.esc(ea.as_of) + "</span>" +
        "</div>" +
        PH.charts.renderAnchorCostEciChart(ea, { compact: true, filterIds: anchorIds }) +
        '<div style="display:flex;flex-direction:column;gap:5px;">' +
        anchors
          .map(function (a) {
            var isAnchor = a.role === "anchor";
            var isLeader = a.id === leaderId;
            return (
              '<div class="adr-field" style="padding:6px 9px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;' +
              (isAnchor ? "border-left:3px solid var(--accent-emerald);" : isLeader ? "border-left:3px solid var(--accent-violet);" : "") +
              '">' +
              "<span><strong>" + PH.esc(a.model) + "</strong> <code style='font-size:11px;'>" + PH.esc(a.harness) + "</code></span>" +
              '<span class="mono" style="white-space:nowrap;">' + PH.fmtUsd(a.total_api_usd) + " · " + PH.esc(scoreName) + " <strong>" + Number(a.eci_live).toFixed(2) + "</strong> (blog " + Number(a.eci_blog).toFixed(2) + ")</span>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div>";
    }

    if (batch) {
      html +=
        '<div class="card chart-card" style="padding:14px 16px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
        '<span class="badge badge-archived">Measured · 冻结历史实测 (n=' + PH.esc(batch.replicates) + ")</span>" +
        '<span class="badge badge-neutral mono">' + PH.esc(batch.task_id) + "</span>" +
        "</div>" +
        (batch.archive_note
          ? '<div style="font-size:11.5px;color:var(--text-muted);">' + PH.esc(batch.archive_note) + "</div>"
          : "") +
        PH.renderHighCaveatStrip(batch) +
        PH.charts.renderParetoChart(batch, { compact: true, hideBasis: true }) +
        "</div>";
    }

    html += "</div>";

    if (week.spotlight_notes && week.spotlight_notes.length) {
      html +=
        '<ul class="bullet-list" style="font-size:12.5px;">' +
        week.spotlight_notes.map(function (n) { return "<li>" + PH.mdInline(n) + "</li>"; }).join("") +
        "</ul>";
    }

    return html;
  }

  function renderSlideContent(idx, data, week, batch) {
    var notes = (week.speaker_notes || [])[idx] || { slide_index: idx + 1, title: "", notes: "" };
    var slideTitle = notes.title || ("Slide " + (idx + 1));
    var weekKind = week.kind || "digest";

    if (idx === 0) {
      return (
        '<div class="pres-slide-eyebrow">SLIDE 1 / 6 · ' +
        PH.esc(week.id) +
        (week.milestone ? " · " + PH.esc(week.milestone) : "") +
        " · " + PH.esc(week.date) +
        " · " + PH.esc(week.presenter) +
        "</div>" +
        '<h1 class="pres-slide-h1">' + PH.mdInline(week.title) + "</h1>" +
        '<p class="pres-slide-lead">' + PH.mdInline(week.headline) + "</p>" +
        '<div class="kpi-grid kpi-grid-6" style="margin-top:8px;">' +
        (week.kpis || [])
          .map(function (k) {
            return (
              '<div class="kpi-card ' + PH.toneClass(k.tone) + '" style="padding:18px;">' +
              '<div class="kpi-label">' + PH.esc(k.label) + "</div>" +
              '<div class="kpi-value" style="font-size:28px;">' + PH.esc(k.value) + "</div>" +
              '<div class="kpi-detail" style="font-size:13px;">' + PH.mdInline(k.detail) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div>"
      );
    }

    if (idx === 1) {
      var roadmap = data.roadmap || [];
      var stripCls = roadmap.length >= 4 ? "phase-strip phase-strip-4" : "phase-strip";
      return (
        '<div class="pres-slide-eyebrow">SLIDE 2 / 6 · ' + PH.esc(week.id) + " · " + PH.esc(weekKind) + "</div>" +
        '<h1 class="pres-slide-h1">' + PH.mdInline(slideTitle) + "</h1>" +
        '<div class="' + stripCls + '">' +
        roadmap
          .map(function (ph) {
            var isFrozen = Boolean(ph.frozen);
            return (
              '<div class="phase-strip-card ' +
              (ph.status === "active" ? "active-phase" : "") +
              (isFrozen ? " frozen-phase" : "") +
              '" style="cursor:default;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">' +
              '<span class="mono" style="font-weight:700;color:' + (isFrozen ? "var(--text-muted)" : "var(--accent-indigo)") + ';">' + PH.esc(ph.label) + "</span>" +
              (isFrozen ? '<span class="badge badge-archived">冻结</span>' : PH.statusBadge(ph.status)) +
              "</div>" +
              '<div style="font-weight:700;font-size:13.5px;">' + PH.esc(ph.title_zh || ph.title) + "</div>" +
              (ph.entry_gate ? '<div class="mono" style="font-size:11px;color:var(--accent-cyan);margin-top:3px;">' + PH.esc(ph.entry_gate) + "</div>" : "") +
              "</div>"
            );
          })
          .join("") +
        "</div>" +
        '<div class="grid-2">' +
        (week.completed_this_week || [])
          .map(function (c) {
            return (
              '<div class="card" style="padding:14px 16px;">' +
              '<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:5px;">' +
              '<strong style="font-size:14px;">' + PH.mdInline(c.title) + "</strong>" +
              '<span class="badge badge-neutral mono">' + PH.esc(c.date) + "</span>" +
              "</div>" +
              '<div style="font-size:13px;color:var(--text-secondary);">' + PH.mdInline(c.detail) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div>"
      );
    }

    if (idx === 2) {
      var hasPivotSpotlight = Boolean(
        week.spotlight_sweep_id ||
        (Array.isArray(week.spotlight_anchor_ids) && week.spotlight_anchor_ids.length)
      );
      if (hasPivotSpotlight) {
        return renderPivotSlide3(data, week, batch, slideTitle);
      }

      if (!batch) {
        return '<div class="empty-state">暂无实验聚焦批次</div>';
      }
      var miniTable =
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th>策略</th><th class="num-col">得分</th><th class="num-col">轮次</th><th class="num-col">Prompt Tokens</th><th class="num-col">Wall Time</th><th class="num-col">KV 命中</th>' +
        "</tr></thead><tbody>" +
        (batch.strategies || [])
          .map(function (s) {
            return (
              "<tr>" +
              '<td class="mono" style="font-weight:700;">' + PH.esc(s.candidate_id) + (s.pareto_frontier ? ' <span class="badge badge-emerald">★</span>' : "") + "</td>" +
              '<td class="num-col"><strong>' + PH.fmtScore(s.score) + "</strong> (" + s.passed_items + "/" + s.total_items + ")</td>" +
              '<td class="num-col">' + s.turns + "</td>" +
              '<td class="num-col">' + PH.fmtTokens(s.prompt_tokens) + "</td>" +
              '<td class="num-col">' + PH.fmtSeconds(s.wall_seconds) + "</td>" +
              '<td class="num-col" style="color:var(--accent-emerald);font-weight:700;">' + PH.fmtPct(s.cache_hit_rate, 2) + "</td>" +
              "</tr>"
            );
          })
          .join("") +
        "</tbody></table></div>";

      return (
        '<div class="pres-slide-eyebrow">SLIDE 3 / 6 · ' + PH.esc(slideTitle) + " · " + PH.esc(batch.task_id) + "</div>" +
        '<h1 class="pres-slide-h1">' + PH.mdInline(batch.title) + "</h1>" +
        PH.renderHighCaveatStrip(batch) +
        '<div class="grid-2">' +
        '<div class="card chart-card" style="padding:14px;">' +
        '<div style="font-weight:700;font-size:13.5px;">Pareto 前沿（得分 × Prompt Tokens）</div>' +
        PH.charts.renderParetoChart(batch, { compact: true, hideBasis: true }) +
        "</div>" +
        '<div class="card chart-card" style="padding:14px;">' +
        '<div style="font-weight:700;font-size:13.5px;">Wall Time 拆解（API vs 本地执行）</div>' +
        PH.charts.renderWallTimeChart(batch, { compact: true }) +
        "</div></div>" +
        miniTable +
        '<ul class="bullet-list" style="font-size:13px;">' +
        (week.spotlight_notes || []).map(function (n) { return "<li>" + PH.mdInline(n) + "</li>"; }).join("") +
        "</ul>"
      );
    }

    if (idx === 3) {
      return (
        '<div class="pres-slide-eyebrow">SLIDE 4 / 6 · ' + PH.esc(week.id) + " · " + (week.top_findings || []).length + " 项核心依据</div>" +
        '<h1 class="pres-slide-h1">' + PH.mdInline(slideTitle) + "</h1>" +
        '<div class="grid-2">' +
        (week.top_findings || [])
          .map(function (f) {
            return (
              '<div class="card" style="padding:15px 16px;display:flex;flex-direction:column;gap:6px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
              '<span class="badge ' + PH.toneBadgeClass(f.tone) + ' mono">' + PH.esc(f.id) + "</span>" +
              '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
              (f.idea_refs || []).map(function (id) { return '<span class="badge badge-indigo mono">' + PH.esc(id) + "</span>"; }).join("") +
              "</div></div>" +
              '<div style="font-size:15px;font-weight:700;">' + PH.mdInline(f.title) + "</div>" +
              '<div style="font-size:13px;color:var(--text-secondary);"><strong>实证：</strong>' + PH.mdInline(f.evidence) + "</div>" +
              '<div style="font-size:13px;color:var(--text-primary);"><strong>启示：</strong>' + PH.mdInline(f.implication) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div>"
      );
    }

    if (idx === 4) {
      return (
        '<div class="pres-slide-eyebrow">SLIDE 5 / 6 · ' + PH.esc(week.id) + "</div>" +
        '<h1 class="pres-slide-h1">' + PH.mdInline(slideTitle) + "</h1>" +
        '<div class="grid-2">' +
        '<div class="card" style="padding:16px;">' +
        '<h3 class="section-title" style="margin-bottom:10px;">关键决策与问题改进</h3>' +
        '<div style="display:flex;flex-direction:column;gap:7px;">' +
        (week.decisions_and_transfers || [])
          .map(function (d) {
            return (
              '<div class="adr-field" style="padding:8px 10px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px;">' +
              '<span><code style="font-weight:700;">' + PH.esc(d.ref) + "</code> <strong>" + PH.mdInline(d.title) + "</strong></span>" +
              PH.statusBadge(d.status) +
              "</div>" +
              '<div style="font-size:12px;color:var(--text-secondary);">' + PH.mdInline(d.note) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div>" +
        '<div class="card" style="padding:16px;">' +
        '<h3 class="section-title" style="margin-bottom:10px;">阻塞项与核心风险</h3>' +
        '<div style="display:flex;flex-direction:column;gap:9px;">' +
        (week.blockers_and_risks || [])
          .map(function (r) {
            return (
              '<div class="caveat-item caveat-item-' + PH.esc(r.severity) + '">' +
              '<div class="caveat-item-title">' + PH.severityBadge(r.severity) + "<span>" + PH.mdInline(r.title) + "</span></div>" +
              '<div style="color:var(--text-secondary);margin-bottom:4px;">' + PH.mdInline(r.detail) + "</div>" +
              '<div style="font-size:12px;"><strong>缓解：</strong>' + PH.mdInline(r.mitigation) + "</div>" +
              "</div>"
            );
          })
          .join("") +
        "</div></div></div>"
      );
    }

    return (
      '<div class="pres-slide-eyebrow">SLIDE 6 / 6 · ' + PH.esc(week.id) + "</div>" +
      '<h1 class="pres-slide-h1">' + PH.mdInline(slideTitle) + "</h1>" +
      '<div class="grid-2">' +
      '<div class="card" style="padding:16px;">' +
      '<h3 class="section-title" style="margin-bottom:10px;">组会讨论议题 (' + (week.discussion_topics || []).length + ")</h3>" +
      '<div style="display:flex;flex-direction:column;gap:9px;">' +
      (week.discussion_topics || [])
        .map(function (t, i) {
          return (
            '<div class="adr-field" style="padding:10px 12px;">' +
            '<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px;">' +
            "<strong>" + (i + 1) + ". " + PH.mdInline(t.title) + "</strong>" +
            (t.needs_owner_decision ? '<span class="badge badge-amber">需拍板</span>' : "") +
            "</div>" +
            '<div style="font-size:12.5px;margin-bottom:5px;">' + PH.mdInline(t.question) + "</div>" +
            '<ul class="bullet-list" style="font-size:12px;">' +
            (t.options || []).map(function (o) { return "<li>" + PH.mdInline(o) + "</li>"; }).join("") +
            "</ul></div>"
          );
        })
        .join("") +
      "</div></div>" +
      '<div class="card" style="padding:16px;">' +
      '<h3 class="section-title" style="margin-bottom:10px;">下周行动计划</h3>' +
      '<div style="display:flex;flex-direction:column;gap:9px;">' +
      (week.next_week_plan || [])
        .map(function (p) {
          return (
            '<div class="adr-field" style="' + (p.gate ? "border-left:3px solid var(--accent-amber);" : "") + 'padding:10px 12px;">' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">' +
            PH.priorityBadge(p.priority) +
            (p.gate ? '<span class="badge badge-amber">Pre-Live Gate</span>' : "") +
            "<strong>" + PH.mdInline(p.title) + "</strong>" +
            "</div>" +
            '<div style="font-size:12.5px;color:var(--text-secondary);">' + PH.mdInline(p.detail) + "</div>" +
            "</div>"
          );
        })
        .join("") +
      "</div></div></div>"
    );
  }

  function renderOverlay() {
    var overlay = document.getElementById("presentation-overlay");
    var data = PH.state.data;
    if (!overlay || !data) {
      return;
    }
    var weeks = (data.weekly && data.weekly.weeks) || [];
    var week = PH.getWeekById(data, PH.state.selectedWeekId);
    if (!week) {
      return;
    }
    var batch = week.experiment_spotlight_batch_id ? PH.getBatchById(data, week.experiment_spotlight_batch_id) : null;
    var speakerNotes = week.speaker_notes || [];
    var totalSlides = 6;
    var currentNote = speakerNotes[slideIndex] || { title: "", notes: "" };
    var pct = ((slideIndex + 1) / totalSlides) * 100;

    var pillsHtml = "";
    for (var i = 0; i < totalSlides; i++) {
      var sn = speakerNotes[i] || { title: "Slide " + (i + 1) };
      pillsHtml +=
        '<button type="button" class="pres-pill ' + (i === slideIndex ? "active" : "") + '" data-pres-goto="' + i + '">' +
        (i + 1) + ". " + PH.esc(sn.title) +
        "</button>";
    }

    var weekSelectHtml =
      weeks.length > 1
        ? '<select id="pres-week-select" class="form-control mono" style="height:28px;padding:0 8px;font-size:11.5px;" aria-label="切换汇报周次">' +
          weeks
            .map(function (w) {
              return '<option value="' + PH.esc(w.id) + '" ' + (w.id === week.id ? "selected" : "") + ">" + PH.esc(w.id) + "</option>";
            })
            .join("") +
          "</select>"
        : '<span class="badge badge-indigo mono">' + PH.esc(week.id) + "</span>";

    overlay.innerHTML =
      '<div class="pres-progress-track"><div class="pres-progress-fill" style="width:' + pct.toFixed(1) + '%;"></div></div>' +
      '<div class="pres-topbar">' +
      '<div style="display:flex;align-items:center;gap:8px;">' +
      weekSelectHtml +
      '<span class="mono" style="font-size:13px;font-weight:700;">' + (slideIndex + 1) + " / " + totalSlides + "</span>" +
      "</div>" +
      '<div class="pres-slide-pills">' + pillsHtml + "</div>" +
      '<div style="display:flex;align-items:center;gap:6px;">' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pres-btn-notes">' + (showNotes ? "隐藏讲者备注 (N)" : "讲者备注 (N)") + "</button>" +
      '<button type="button" class="btn btn-secondary btn-sm" id="pres-btn-theme">主题 (T)</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pres-btn-exit">退出 (Esc)</button>' +
      "</div></div>" +
      '<div class="pres-stage"><div class="pres-slide-inner">' +
      renderSlideContent(slideIndex, data, week, batch) +
      "</div></div>" +
      (showNotes
        ? '<div class="pres-notes-drawer">' +
          '<div style="font-size:11.5px;font-weight:700;color:var(--accent-indigo);margin-bottom:4px;">讲者备注 · Slide ' +
          (slideIndex + 1) + " (" + PH.esc(currentNote.title) + ")</div>" +
          "<div>" + PH.mdInline(currentNote.notes) + "</div></div>"
        : "") +
      '<div class="pres-footer">' +
      '<div>快捷键：<kbd class="kbd-chip">←</kbd> <kbd class="kbd-chip">→</kbd> / <kbd class="kbd-chip">Space</kbd> 翻页 · <kbd class="kbd-chip">1</kbd>–<kbd class="kbd-chip">6</kbd> 直达 · <kbd class="kbd-chip">N</kbd> 备注 · <kbd class="kbd-chip">T</kbd> 主题 · <kbd class="kbd-chip">Esc</kbd> 退出</div>' +
      '<div style="display:flex;gap:8px;">' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pres-btn-prev" ' + (slideIndex === 0 ? "disabled" : "") + ">← 上一页</button>" +
      '<button type="button" class="btn btn-primary btn-sm" id="pres-btn-next" ' + (slideIndex === totalSlides - 1 ? "disabled" : "") + ">下一页 →</button>" +
      "</div></div>";

    var weekSel = overlay.querySelector("#pres-week-select");
    if (weekSel) {
      weekSel.addEventListener("change", function () {
        PH.state.selectedWeekId = weekSel.value;
        slideIndex = 0;
        renderOverlay();
      });
    }

    overlay.querySelectorAll("[data-pres-goto]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        slideIndex = parseInt(btn.getAttribute("data-pres-goto"), 10) || 0;
        renderOverlay();
      });
    });

    var prevBtn = overlay.querySelector("#pres-btn-prev");
    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        if (slideIndex > 0) {
          slideIndex -= 1;
          renderOverlay();
        }
      });
    }

    var nextBtn = overlay.querySelector("#pres-btn-next");
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        if (slideIndex < totalSlides - 1) {
          slideIndex += 1;
          renderOverlay();
        }
      });
    }

    var notesBtn = overlay.querySelector("#pres-btn-notes");
    if (notesBtn) {
      notesBtn.addEventListener("click", function () {
        showNotes = !showNotes;
        renderOverlay();
      });
    }

    var themeBtn = overlay.querySelector("#pres-btn-theme");
    if (themeBtn) {
      themeBtn.addEventListener("click", function () {
        PH.toggleTheme();
      });
    }

    var exitBtn = overlay.querySelector("#pres-btn-exit");
    if (exitBtn) {
      exitBtn.addEventListener("click", close);
    }
  }

  function open(startIdx) {
    if (!PH.state.data) {
      return;
    }
    active = true;
    slideIndex = typeof startIdx === "number" ? Math.max(0, Math.min(5, startIdx)) : 0;
    var overlay = document.getElementById("presentation-overlay");
    if (overlay) {
      overlay.hidden = false;
    }
    document.body.style.overflow = "hidden";
    renderOverlay();
  }

  function close() {
    active = false;
    var overlay = document.getElementById("presentation-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.innerHTML = "";
    }
    document.body.style.overflow = "";
  }

  document.addEventListener("keydown", function (e) {
    if (!active) {
      return;
    }
    var tag = (e.target && e.target.tagName) || "";
    if (tag === "SELECT" && e.key !== "Escape") {
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
      e.preventDefault();
      if (slideIndex < 5) {
        slideIndex += 1;
        renderOverlay();
      }
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      if (slideIndex > 0) {
        slideIndex -= 1;
        renderOverlay();
      }
    } else if (e.key >= "1" && e.key <= "6") {
      e.preventDefault();
      slideIndex = parseInt(e.key, 10) - 1;
      renderOverlay();
    } else if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      showNotes = !showNotes;
      renderOverlay();
    } else if (e.key === "t" || e.key === "T") {
      e.preventDefault();
      PH.toggleTheme();
    }
  });

  PH.presentation = {
    open: open,
    close: close,
    isOpen: isOpen
  };
})();
