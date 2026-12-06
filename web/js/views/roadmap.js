(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  var taskFilterStatus = "all"; // all | open | done
  var taskSearchQuery = "";

  function renderFactorSpaceAxes(fs) {
    return (
      '<div class="axis-grid">' +
      (fs.axes || [])
        .map(function (axis) {
          var defStr = String(axis["default"]);
          var levelsHtml = (axis.levels || [])
            .map(function (lv) {
              var lvStr = String(lv);
              var isDef = lvStr === defStr;
              return (
                '<span class="level-chip ' + (isDef ? "is-default" : "") + '">' +
                PH.esc(lvStr) +
                (isDef ? " ★default" : "") +
                "</span>"
              );
            })
            .join("");
          return (
            '<div class="axis-card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
            '<code style="font-weight:700;">' + PH.esc(axis.name) + "</code>" +
            '<span class="badge badge-neutral mono">' + PH.esc(axis.level_count) + " levels</span>" +
            "</div>" +
            '<div class="level-chips">' + levelsHtml + "</div>" +
            '<div style="font-size:12px;color:var(--text-muted);line-height:1.45;">' +
            PH.esc(axis.description) +
            "</div></div>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  PH.views.roadmap = function (data, root) {
    var roadmap = data.roadmap || [];
    var competencies = data.competencies || [];
    var factorSpaces = PH.getOrderedFactorSpaces(data);
    var planDoc = data.plan_doc || data.pivot_plan || null;
    var desc = data.harness_descriptor || {};
    var tasks = data.tasks || {};
    var totals = tasks.totals || { completed: 0, open: 0, total: 0, progress_pct: 0 };

    var phaseLabelMap = {};
    roadmap.forEach(function (ph) {
      phaseLabelMap[ph.id] = ph.label;
    });

    function render() {
      var html = '<div class="view-stack">';

      // 1. Milestone Roadmap Cards
      html += '<section class="view-stack" style="gap:16px;">';
      roadmap.forEach(function (phase) {
        var stages = phase.stages || [];
        var isFrozen = Boolean(phase.frozen);
        var cardClass = phase.status === "active"
          ? "card card-elevated roadmap-active-card"
          : isFrozen
          ? "card roadmap-frozen-card"
          : "card";

        html +=
          '<article id="' + PH.esc(phase.id) + '" class="' + cardClass + '">' +
          '<div class="section-header">' +
          '<div>' +
          '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">' +
          '<span class="badge ' + (isFrozen ? "badge-archived" : "badge-indigo") + ' mono">' + PH.esc(phase.label) + "</span>" +
          (isFrozen ? '<span class="badge badge-archived">冻结基线 Frozen</span>' : "") +
          PH.statusBadge(phase.status) +
          (phase.entry_gate
            ? '<span class="badge badge-cyan">入口门禁: ' + PH.esc(phase.entry_gate) + "</span>"
            : "") +
          (phase.spec_doc
            ? '<button type="button" class="badge badge-neutral badge-link mono" data-jump-view="docs" data-jump-id="doc-' +
              PH.esc(phase.spec_doc.replace(/[^a-zA-Z0-9]+/g, "-")) +
              '">' +
              PH.esc(phase.spec_doc) +
              "</button>"
            : "") +
          "</div>" +
          '<h2 class="section-title">' +
          PH.esc(phase.title_zh || phase.title) +
          (phase.title_zh && phase.title !== phase.title_zh
            ? ' <span style="font-weight:500;color:var(--text-muted);font-size:13.5px;">(' + PH.mdInline(phase.title) + ")</span>"
            : "") +
          "</h2>" +
          "</div></div>" +
          '<p style="margin:0 0 12px;color:var(--text-secondary);">' + PH.mdInline(phase.summary) + "</p>" +
          '<div class="grid-2" style="margin-bottom:4px;">' +
          '<div class="adr-field"><div class="adr-field-label">核心观测信号 Key Signals</div>' +
          '<ul class="bullet-list">' +
          (phase.key_signals || [])
            .map(function (s) {
              return "<li>" + PH.mdInline(s) + "</li>";
            })
            .join("") +
          "</ul></div>" +
          '<div class="adr-field"><div class="adr-field-label">阶段退出标准 Exit Criteria</div>' +
          '<ul class="bullet-list">' +
          (phase.exit_criteria || [])
            .map(function (s) {
              return "<li>" + PH.mdInline(s) + "</li>";
            })
            .join("") +
          "</ul></div>" +
          "</div>";

        if (stages.length) {
          html +=
            '<div class="stage-grid">' +
            stages
              .map(function (st) {
                var isDeferred = st.status === "deferred";
                return (
                  '<div class="stage-card ' +
                  (st.status === "active" ? "stage-card-active" : "") +
                  (isDeferred ? " stage-card-deferred" : "") +
                  '">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
                  '<span class="mono" style="font-size:12px;font-weight:700;color:' + (isDeferred ? "var(--text-muted)" : "var(--accent-cyan)") + ';">' +
                  PH.esc(st.label) +
                  "</span>" +
                  PH.statusBadge(st.status) +
                  "</div>" +
                  '<div style="font-size:13.5px;font-weight:700;margin-bottom:5px;">' +
                  PH.mdInline(st.title) +
                  "</div>" +
                  '<div style="font-size:12.5px;color:var(--text-secondary);line-height:1.5;">' +
                  PH.mdInline(st.summary) +
                  "</div>" +
                  (st.items && st.items.length
                    ? '<ul class="bullet-list" style="margin-top:8px;font-size:12px;">' +
                      st.items
                        .map(function (it) {
                          return "<li>" + PH.mdInline(it) + "</li>";
                        })
                        .join("") +
                      "</ul>"
                    : "") +
                  "</div>"
                );
              })
              .join("") +
            "</div>";
        }
        html += "</article>";
      });
      html += "</section>";

      // 2. Factor Spaces (active first, frozen collapsed)
      if (factorSpaces.length) {
        html += '<section class="view-stack" style="gap:16px;">';
        factorSpaces.forEach(function (fs) {
          var isFrozenSpace = fs.role === "frozen_baseline";
          var constraintNote = Array.isArray(fs.constraints) && fs.constraints.length > 0
            ? "包含 " + fs.constraints.length + " 条约束规则。"
            : "无约束正交设计，全部对比可识别。";
          var badgesHtml =
            '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
            (isFrozenSpace
              ? '<span class="badge badge-archived">Frozen Baseline · 冻结基线</span>'
              : '<span class="badge badge-emerald">Active · 当前活跃</span>') +
            '<span class="badge badge-indigo mono">' + PH.esc(fs.axis_count) + " 轴</span>" +
            '<span class="badge badge-cyan mono">全因子 ' + PH.esc(fs.full_factorial_cells) + " (" + PH.esc(fs.full_factorial_formula) + ")</span>" +
            '<span class="badge badge-neutral mono">OAT ' + PH.esc(fs.oat_cells) + " cells</span>" +
            "</div>";

          if (isFrozenSpace) {
            html +=
              '<details id="fs-' + PH.esc(fs.name) + '" class="expand-card roadmap-frozen-card">' +
              "<summary>" +
              '<div style="min-width:0;">' +
              '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:4px;">' +
              '<span class="badge badge-archived">冻结基线因子空间</span>' +
              '<code style="font-weight:700;font-size:13.5px;">' + PH.esc(fs.name) + "</code>" +
              '<span class="mono" style="font-size:12px;color:var(--text-muted);">' + PH.esc(fs.path) + "</span>" +
              "</div>" +
              '<div style="font-size:12.5px;color:var(--text-muted);">历史基座（' +
              PH.esc(fs.axis_count) + " 轴 · 全因子 " + PH.esc(fs.full_factorial_cells) + " · OAT " + PH.esc(fs.oat_cells) + " cells · " + PH.esc(constraintNote) + "）— 点击展开查看全部轴定义</div>" +
              "</div>" +
              '<span style="color:var(--text-muted);flex-shrink:0;">' + PH.icon("chevron") + "</span>" +
              "</summary>" +
              '<div class="expand-card-body">' +
              badgesHtml +
              renderFactorSpaceAxes(fs) +
              "</div></details>";
          } else {
            html +=
              '<div id="fs-' + PH.esc(fs.name) + '" class="card card-elevated">' +
              '<div class="section-header">' +
              '<div><h3 class="section-title">当前活跃因子空间 · <code>' + PH.esc(fs.name || "—") + "</code></h3>" +
              '<p class="section-desc">实时读取自 <code>' + PH.esc(fs.path || "") + "</code> · " + PH.esc(constraintNote) + "</p></div>" +
              badgesHtml +
              "</div>" +
              renderFactorSpaceAxes(fs) +
              "</div>";
          }
        });
        html += "</section>";
      }

      // 3. Plan Invariants + Optional Runner Descriptor
      if ((planDoc && planDoc.invariants && planDoc.invariants.length) || (desc && desc.harness_id)) {
        html += '<section class="grid-split">';

        html += '<div class="card">';
        if (planDoc && planDoc.invariants && planDoc.invariants.length) {
          html +=
            '<div class="section-header">' +
            '<div><h3 class="section-title">架构契约与不变量 (' + PH.esc(planDoc.invariants.length) + " 条)</h3>" +
            '<p class="section-desc">实时解析自 <code>' + PH.esc(planDoc.path) + "</code>，保障遥测、隔离与防作弊边界。</p></div>" +
            '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="docs" data-jump-id="doc-' +
            PH.esc(String(planDoc.path || "").replace(/[^a-zA-Z0-9]+/g, "-")) +
            '">查看原文档 →</button>' +
            "</div>" +
            '<div style="display:flex;flex-direction:column;gap:8px;">' +
            planDoc.invariants
              .map(function (inv) {
                var issueRefs = inv.issue_refs || inv.friction_refs || [];
                return (
                  '<div class="adr-field" style="padding:10px 12px;">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:4px;">' +
                  '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
                  '<span class="badge badge-indigo mono">#' + PH.esc(inv.index) + "</span>" +
                  '<strong style="font-size:13px;">' + PH.mdInline(inv.title) + "</strong>" +
                  "</div>" +
                  '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
                  issueRefs
                    .map(function (fid) {
                      return '<button type="button" class="badge badge-amber badge-link mono" data-jump-view="issues" data-jump-id="' + PH.esc(fid) + '">' + PH.esc(fid) + "</button>";
                    })
                    .join("") +
                  "</div></div>" +
                  '<div style="font-size:12px;color:var(--text-secondary);line-height:1.5;">' + PH.mdInline(inv.detail) + "</div>" +
                  "</div>"
                );
              })
              .join("") +
            "</div>";
        } else {
          html += '<div class="empty-state">暂无架构不变量记录</div>';
        }
        html += "</div>";

        if (desc && desc.harness_id) {
          var tf = desc.tool_families || {};
          var tfChips = Object.keys(tf)
            .map(function (k) {
              var isSpecial = tf[k] === "verifier" || tf[k] === "subagent";
              return '<span class="level-chip ' + (isSpecial ? "is-default" : "") + '">' + PH.esc(k) + " → " + PH.esc(tf[k]) + "</span>";
            })
            .join("");

          html +=
            '<div class="card">' +
            '<div class="section-header">' +
            '<div><h3 class="section-title">运行器描述符摘要</h3>' +
            '<p class="section-desc">实时读取自 <code>' + PH.esc(desc.path || "") + "</code></p></div>" +
            '<span class="badge badge-emerald mono">Format v' + PH.esc(desc.format_version) + "</span>" +
            "</div>" +
            '<div style="display:flex;flex-direction:column;gap:8px;font-size:12.5px;">' +
            '<div class="adr-field"><strong>Backend ID：</strong><code>' + PH.esc(desc.backend_id) + "</code> · <strong>Tier：</strong><code>" + PH.esc(desc.tier) + "</code></div>" +
            '<div class="adr-field"><strong>Model API：</strong><code>' + PH.esc(desc.model_api) + "</code> · <strong>Sandbox：</strong><code>agent_tools=" + PH.esc(String(desc.sandbox && desc.sandbox.agent_tools)) + "</code></div>" +
            '<div class="adr-field"><strong>启动命令：</strong><code>' + PH.esc((desc.argv || []).join(" ")) + "</code></div>" +
            '<div class="adr-field"><div class="adr-field-label">Tool Families (' + Object.keys(tf).length + ')</div><div class="level-chips" style="margin:4px 0 0;">' + tfChips + "</div></div>" +
            (desc.required_bundle_files && desc.required_bundle_files.length
              ? '<div class="adr-field"><div class="adr-field-label">Required Files (' + desc.required_bundle_files.length + ')</div><div class="level-chips" style="margin:4px 0 0;">' +
                desc.required_bundle_files
                  .map(function (f) {
                    return '<span class="level-chip">' + PH.esc(f) + "</span>";
                  })
                  .join("") +
                "</div></div>"
              : "") +
            '<div class="adr-field"><div class="adr-field-label">Reasoning Efforts (' + (desc.reasoning_efforts || []).length + ")</div>" +
            '<div class="level-chips" style="margin:4px 0 0;">' +
            (desc.reasoning_efforts || [])
              .map(function (e) {
                return '<span class="level-chip">' + PH.esc(e) + "</span>";
              })
              .join("") +
            "</div></div>" +
            "</div></div>";
        } else {
          html += '<div class="card"><div class="empty-state">未配置运行器描述符</div></div>';
        }
        html += "</section>";
      }

      // 4. Engineering Competencies Grid
      if (competencies.length) {
        html +=
          '<section class="card">' +
          '<div class="section-header">' +
          '<div><h3 class="section-title">核心工程能力支柱 (' + PH.esc(competencies.length) + ")</h3>" +
          '<p class="section-desc">将研究命题映射到可复用的系统工程能力与遥测证据。</p></div>' +
          "</div>" +
          '<div class="grid-3">' +
          competencies
            .map(function (c) {
              var relLabel = phaseLabelMap[c.related_phase] || c.related_phase;
              return (
                '<div class="adr-field" style="display:flex;flex-direction:column;gap:7px;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                '<span class="badge ' + (c.related_phase === "frozen-foundation" ? "badge-archived" : "badge-indigo") + ' mono">' + PH.esc(relLabel) + "</span>" +
                "</div>" +
                '<div style="font-size:14px;font-weight:700;color:var(--text-primary);">' +
                PH.esc(c.title_zh || c.title) +
                "</div>" +
                '<div style="font-size:11.5px;color:var(--text-muted);">' + PH.esc(c.title) + "</div>" +
                '<div style="font-size:12.5px;color:var(--text-secondary);line-height:1.5;">' +
                PH.mdInline(c.how) +
                "</div>" +
                '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:auto;padding-top:4px;">' +
                (c.artifacts || [])
                  .map(function (a) {
                    return '<span class="badge badge-neutral" style="white-space:normal;word-break:break-word;">' + PH.mdInline(a) + "</span>";
                  })
                  .join("") +
                "</div></div>"
              );
            })
            .join("") +
          "</div></section>";
      }

      // 5. Live TASKS.md Execution Timeline
      html += '<section id="tasks-timeline" class="card">';
      html +=
        '<div class="section-header">' +
        '<div style="display:flex;align-items:center;gap:14px;">' +
        PH.charts.renderProgressRing(totals.progress_pct, "TASKS 完成度", 64) +
        '<div><h3 class="section-title">实时任务执行时间线 (<code>' + PH.esc(tasks.path || "TASKS.md") + "</code>)</h3>" +
        '<p class="section-desc">' +
        PH.mdInline(tasks.intro || "") +
        "（已完成 <strong>" +
        totals.completed +
        "</strong> / " +
        totals.total +
        "，待完成 <strong>" +
        totals.open +
        "</strong>）</p></div>" +
        "</div></div>";

      var gateItems = tasks.open_gate_items || [];
      if (gateItems.length) {
        html +=
          '<div class="gate-callout" style="margin-bottom:16px;">' +
          '<div style="font-size:13px;font-weight:700;color:var(--accent-amber);margin-bottom:8px;">Open Pre-Live Gate（等待团队确认 · ' +
          gateItems.length +
          " 项）</div>" +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
          gateItems
            .map(function (item) {
              return (
                '<div class="gate-item">' +
                '<span class="task-check open">○</span>' +
                '<div style="flex:1;min-width:0;">' +
                PH.mdInline(item.text) +
                ' <span class="mono" style="font-size:11px;color:var(--text-dim);">L' +
                PH.esc(item.line) +
                "</span></div></div>"
              );
            })
            .join("") +
          "</div></div>";
      }

      html +=
        '<div class="filter-bar">' +
        '<button type="button" class="pill-btn ' + (taskFilterStatus === "all" ? "active" : "") + '" data-task-status="all">全部 (' + totals.total + ")</button>" +
        '<button type="button" class="pill-btn ' + (taskFilterStatus === "open" ? "active" : "") + '" data-task-status="open">未完成 (' + totals.open + ")</button>" +
        '<button type="button" class="pill-btn ' + (taskFilterStatus === "done" ? "active" : "") + '" data-task-status="done">已完成 (' + totals.completed + ")</button>" +
        '<input id="task-search-input" class="filter-input" type="search" placeholder="过滤任务条目关键词…" value="' +
        PH.esc(taskSearchQuery) +
        '">' +
        "</div>";

      var q = taskSearchQuery.trim().toLowerCase();
      var sectionsHtml = "";
      (tasks.sections || []).forEach(function (sec) {
        var matching = (sec.items || []).filter(function (it) {
          if (taskFilterStatus === "open" && it.done) {
            return false;
          }
          if (taskFilterStatus === "done" && !it.done) {
            return false;
          }
          if (q && it.text.toLowerCase().indexOf(q) === -1 && sec.title.toLowerCase().indexOf(q) === -1) {
            return false;
          }
          return true;
        });
        if (!matching.length) {
          return;
        }
        var pct = sec.total > 0 ? Math.round((100 * sec.completed) / sec.total) : 100;
        var shouldOpen = Boolean(sec.open > 0 || (sec.round && sec.round >= 2) || q || taskFilterStatus === "open");
        sectionsHtml +=
          '<details id="task-sec-' + PH.esc(sec.id) + '" class="task-section-card" ' + (shouldOpen ? "open" : "") + ">" +
          '<summary class="task-section-summary">' +
          '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0;">' +
          '<span style="font-weight:700;font-size:13.5px;">' + PH.mdInline(sec.name || sec.title) + "</span>" +
          (sec.date ? '<span class="badge badge-neutral mono">' + PH.esc(sec.date) + "</span>" : "") +
          (sec.is_open_gate && sec.open > 0 ? '<span class="badge badge-amber">Open Gate</span>' : "") +
          (sec.note ? '<span style="font-size:12px;color:var(--text-muted);">' + PH.mdInline(sec.note) + "</span>" : "") +
          "</div>" +
          '<div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">' +
          '<span class="mono" style="font-size:12px;color:var(--text-muted);">' + sec.completed + "/" + sec.total + "</span>" +
          '<div class="progress-track" style="width:72px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
          "</div>" +
          "</summary>" +
          '<div class="task-item-list">' +
          matching
            .map(function (it) {
              return (
                '<div id="task-line-' + PH.esc(it.line) + '" class="task-row ' + (it.done ? "" : "is-open") + '">' +
                '<span class="task-check ' + (it.done ? "done" : "open") + '">' + (it.done ? "✓" : "○") + "</span>" +
                '<div style="flex:1;min-width:0;">' +
                (it.subsection ? '<span class="badge badge-neutral" style="margin-right:6px;">' + PH.esc(it.subsection) + "</span>" : "") +
                PH.mdInline(it.text) +
                ' <span class="mono" style="font-size:11px;color:var(--text-dim);">L' + PH.esc(it.line) + "</span>" +
                "</div></div>"
              );
            })
            .join("") +
          "</div></details>";
      });

      html +=
        '<div style="display:flex;flex-direction:column;gap:10px;">' +
        (sectionsHtml || '<div class="empty-state">暂无匹配的任务条目</div>') +
        "</div></section>";

      html += "</div>";
      root.innerHTML = html;

      root.querySelectorAll("[data-task-status]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          taskFilterStatus = btn.getAttribute("data-task-status") || "all";
          render();
        });
      });

      var searchEl = document.getElementById("task-search-input");
      if (searchEl) {
        searchEl.addEventListener("input", function () {
          taskSearchQuery = searchEl.value;
          var pos = searchEl.selectionStart;
          render();
          var nextInput = document.getElementById("task-search-input");
          if (nextInput) {
            nextInput.focus();
            try {
              nextInput.setSelectionRange(pos, pos);
            } catch (_e) {
              // ignore
            }
          }
        });
      }
    }

    render();
  };
})();
