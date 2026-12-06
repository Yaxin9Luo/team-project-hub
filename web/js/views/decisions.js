(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  var state = {
    milestone: "all",
    category: "all",
    status: "all",
    query: "",
    archiveOpen: false
  };

  function nextAdrId(decisions) {
    var maxN = 0;
    (decisions || []).forEach(function (d) {
      var m = String(d.id || "").match(/^ADR-(\d+)$/);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxN) {
          maxN = n;
        }
      }
    });
    var next = maxN + 1;
    return "ADR-" + (next < 10 ? "00" : next < 100 ? "0" : "") + next;
  }

  function collectMilestones(decisions, project) {
    var list = [];
    var seen = {};
    (decisions || []).forEach(function (d) {
      if (d.milestone && !seen[d.milestone]) {
        seen[d.milestone] = true;
        list.push(d.milestone);
      }
    });
    // Put active milestone first if not already; keep frozen/foundation last
    var activeMs = project && project.active_milestone;
    list.sort(function (a, b) {
      if (activeMs && a === activeMs && b !== activeMs) {
        return -1;
      }
      if (activeMs && b === activeMs && a !== activeMs) {
        return 1;
      }
      var aFrozen = /frozen|foundation/i.test(a) ? 1 : 0;
      var bFrozen = /frozen|foundation/i.test(b) ? 1 : 0;
      if (aFrozen !== bFrozen) {
        return aFrozen - bFrozen;
      }
      return String(b).localeCompare(String(a));
    });
    return list;
  }

  function openAdrDraftModal(data, milestones) {
    var defaultId = nextAdrId(data.decisions);
    var defaultOwner = (data.project && data.project.owner) || "team-member";
    var today = PH.todayISO();
    var msOptions = milestones.length ? milestones : ["Stage 0", "Frozen Foundation"];

    var formHtml =
      '<p style="margin:0;font-size:13px;color:var(--text-muted);">填写后自动生成符合 <code>data/decisions.yaml</code> 规范的 YAML 片段，一键复制并提交 PR 即可入库。</p>' +
      '<div class="form-grid">' +
      '<div class="form-field"><label class="form-label" for="adr-f-id">决策编号 ID</label><input id="adr-f-id" class="form-control mono" value="' + PH.esc(defaultId) + '"></div>' +
      '<div class="form-field"><label class="form-label" for="adr-f-date">日期 (YYYY-MM-DD)</label><input id="adr-f-date" class="form-control mono" value="' + PH.esc(today) + '"></div>' +
      '<div class="form-field full"><label class="form-label" for="adr-f-title">决策标题 Title</label><input id="adr-f-title" class="form-control" placeholder="例如：明确 Stage 0 缓存对齐与验证门契约"></div>' +
      '<div class="form-field"><label class="form-label" for="adr-f-milestone">里程碑 Milestone</label><select id="adr-f-milestone" class="form-control">' +
      msOptions.map(function (ms, idx) {
        return '<option value="' + PH.esc(ms) + '"' + (idx === 0 ? " selected" : "") + ">" + PH.esc(ms) + "</option>";
      }).join("") +
      "</select></div>" +
      '<div class="form-field"><label class="form-label" for="adr-f-cat">分类 Category</label><select id="adr-f-cat" class="form-control">' +
      ["architecture", "research-direction", "telemetry", "experiment-design", "evaluation", "prompt", "process", "security-ops"]
        .map(function (c) { return '<option value="' + c + '">' + c + "</option>"; })
        .join("") +
      "</select></div>" +
      '<div class="form-field"><label class="form-label" for="adr-f-status">状态 Status</label><select id="adr-f-status" class="form-control">' +
      '<option value="accepted">accepted</option><option value="active">active</option><option value="superseded">superseded</option>' +
      "</select></div>" +
      '<div class="form-field"><label class="form-label" for="adr-f-owner">负责人 Owner</label><input id="adr-f-owner" class="form-control" value="' + PH.esc(defaultOwner) + '"></div>' +
      '<div class="form-field full"><label class="form-label" for="adr-f-context">背景 Context</label><textarea id="adr-f-context" class="form-control" placeholder="为什么要做这个决定？观察到了什么现象或约束？"></textarea></div>' +
      '<div class="form-field full"><label class="form-label" for="adr-f-decision">决定 Decision</label><textarea id="adr-f-decision" class="form-control" placeholder="最终选择的方案是什么？"></textarea></div>' +
      '<div class="form-field full"><label class="form-label" for="adr-f-rationale">理由 Rationale</label><textarea id="adr-f-rationale" class="form-control" placeholder="为什么选它而不是其他备选方案？"></textarea></div>' +
      '<div class="form-field full"><label class="form-label" for="adr-f-cons">影响与后果 Consequences（每行一条）</label><textarea id="adr-f-cons" class="form-control" placeholder="每行填写一条具体影响或后续约束"></textarea></div>' +
      '<div class="form-field full"><label class="form-label" for="adr-f-refs">关联路径或链接 References（每行一条仓库相对路径或 https:// 链接）</label><textarea id="adr-f-refs" class="form-control mono" placeholder="README.md&#10;TASKS.md"></textarea></div>' +
      "</div>" +
      '<div class="yaml-preview-box">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
      '<span class="form-label">生成的 YAML 片段（追加至 <code>data/decisions.yaml</code> 的 <code>decisions:</code> 末尾）</span>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btn-copy-adr-yaml">' + PH.icon("copy") + " 复制 YAML</button>" +
      "</div>" +
      '<pre><code id="adr-yaml-output"></code></pre>' +
      "</div>";

    PH.openModal("起草新决策 · ADR YAML 生成器", formHtml, function (container) {
      var outEl = container.querySelector("#adr-yaml-output");
      var getVal = function (id) {
        var el = container.querySelector("#" + id);
        return el ? el.value : "";
      };

      function buildYaml() {
        var id = getVal("adr-f-id").trim() || defaultId;
        var title = getVal("adr-f-title").trim() || "待补充决策标题";
        var date = getVal("adr-f-date").trim() || today;
        var milestone = getVal("adr-f-milestone").trim() || msOptions[0];
        var status = getVal("adr-f-status").trim() || "accepted";
        var category = getVal("adr-f-cat").trim() || "architecture";
        var owner = getVal("adr-f-owner").trim() || defaultOwner;
        var context = getVal("adr-f-context").trim() || "待补充背景。";
        var decision = getVal("adr-f-decision").trim() || "待补充决定内容。";
        var rationale = getVal("adr-f-rationale").trim() || "待补充取舍理由。";
        var cons = getVal("adr-f-cons").split("\n").filter(function (s) { return s.trim(); });
        var refs = getVal("adr-f-refs").split("\n").filter(function (s) { return s.trim(); });
        if (!refs.length) {
          refs = ["README.md"];
        }

        var yaml = [
          "  - id: " + PH.yamlQuote(id),
          "    title: " + PH.yamlQuote(title),
          "    date: " + PH.yamlQuote(date),
          "    status: " + status,
          "    milestone: " + PH.yamlQuote(milestone),
          "    category: " + category,
          "    owner: " + PH.yamlQuote(owner),
          "    context: " + PH.yamlQuote(context),
          "    decision: " + PH.yamlQuote(decision),
          "    rationale: " + PH.yamlQuote(rationale),
          "    consequences:",
          PH.yamlListLines(cons, "      "),
          "    references:",
          PH.yamlListLines(refs, "      ")
        ].join("\n");
        outEl.textContent = yaml;
        return yaml;
      }

      container.querySelectorAll("input, select, textarea").forEach(function (inp) {
        inp.addEventListener("input", buildYaml);
        inp.addEventListener("change", buildYaml);
      });

      var copyBtn = container.querySelector("#btn-copy-adr-yaml");
      if (copyBtn) {
        copyBtn.addEventListener("click", function () {
          PH.copyText(buildYaml(), "新 ADR YAML 片段");
        });
      }

      buildYaml();
    });
  }

  function renderAdrCard(d, docPaths, activeMilestone) {
    var isActiveMs = activeMilestone ? d.milestone === activeMilestone : !/frozen|foundation/i.test(d.milestone || "");
    return (
      '<article id="' + PH.esc(d.id) + '" class="card">' +
      '<div class="section-header" style="margin-bottom:12px;">' +
      '<div style="min-width:0;">' +
      '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
      '<span class="badge badge-indigo mono">' + PH.esc(d.id) + "</span>" +
      (d.milestone
        ? '<span class="badge ' + (isActiveMs ? "badge-violet" : "badge-archived") + '">' + PH.esc(d.milestone) + "</span>"
        : "") +
      PH.statusBadge(d.status) +
      '<span class="badge badge-cyan mono">' + PH.esc(d.category) + "</span>" +
      '<span class="badge badge-neutral mono">' + PH.esc(d.date) + "</span>" +
      '<span class="badge badge-neutral">Owner: ' + PH.esc(d.owner) + "</span>" +
      "</div>" +
      '<h3 style="margin:0;font-size:15.5px;font-weight:700;line-height:1.4;">' + PH.mdInline(d.title) + "</h3>" +
      "</div></div>" +
      '<div class="adr-meta-grid" style="margin-bottom:10px;">' +
      '<div class="adr-field"><div class="adr-field-label">背景 Context</div><div>' + PH.mdInline(d.context) + "</div></div>" +
      '<div class="adr-field" style="border-left:3px solid var(--accent-indigo);"><div class="adr-field-label">决定 Decision</div><div>' + PH.mdInline(d.decision) + "</div></div>" +
      "</div>" +
      '<div class="adr-meta-grid" style="margin-bottom:10px;">' +
      '<div class="adr-field"><div class="adr-field-label">理由 Rationale</div><div>' + PH.mdInline(d.rationale) + "</div></div>" +
      '<div class="adr-field"><div class="adr-field-label">后果与约束 Consequences</div><ul class="bullet-list" style="font-size:12.5px;">' +
      (d.consequences || []).map(function (c) { return "<li>" + PH.mdInline(c) + "</li>"; }).join("") +
      "</ul></div></div>" +
      '<div class="path-chips-row">' +
      (d.references || [])
        .map(function (ref) {
          return PH.renderRefChip(ref, docPaths);
        })
        .join("") +
      "</div></article>"
    );
  }

  PH.views.decisions = function (data, root, opts) {
    if (opts && opts.targetId) {
      state.milestone = "all";
      state.category = "all";
      state.status = "all";
      state.query = "";
      state.archiveOpen = true;
    }
    var decisions = data.decisions || [];
    var docPaths = {};
    (data.docs || []).forEach(function (d) {
      docPaths[d.path] = true;
    });

    var milestones = collectMilestones(decisions, data.project);
    var primaryMilestone = (data.project && data.project.active_milestone) || milestones[0] || null;

    var categories = [];
    var seenCat = {};
    decisions.forEach(function (d) {
      if (d.category && !seenCat[d.category]) {
        seenCat[d.category] = true;
        categories.push(d.category);
      }
    });

    var statuses = ["accepted", "active", "superseded"];

    function render() {
      var q = state.query.trim().toLowerCase();
      var filtered = decisions.filter(function (d) {
        if (state.milestone !== "all" && d.milestone !== state.milestone) {
          return false;
        }
        if (state.category !== "all" && d.category !== state.category) {
          return false;
        }
        if (state.status !== "all" && d.status !== state.status) {
          return false;
        }
        if (q) {
          var hay = [d.id, d.title, d.milestone, d.category, d.context, d.decision, d.rationale, (d.consequences || []).join(" ")]
            .join(" ")
            .toLowerCase();
          if (hay.indexOf(q) === -1) {
            return false;
          }
        }
        return true;
      });

      var html = '<div class="view-stack">';

      var idRange = decisions.length > 1
        ? decisions[0].id + "–" + decisions[decisions.length - 1].id
        : decisions.length === 1
        ? decisions[0].id
        : "0 条";
      html +=
        '<section class="card">' +
        '<div class="section-header">' +
        '<div><h2 class="section-title">关键架构与实验决策台账（' +
        PH.esc(idRange) +
        " · 共 " + PH.esc(decisions.length) + " 条）</h2>" +
        '<p class="section-desc">按里程碑分组记录不可轻易推翻的工程与方法学决定。数据源：<code>data/decisions.yaml</code></p></div>' +
        '<button type="button" class="btn btn-primary" id="btn-draft-adr">' + PH.icon("plus") + " 起草新决策 (生成 YAML)</button>" +
        "</div>";

      if (milestones.length) {
        html +=
          '<div class="filter-bar">' +
          '<button type="button" class="pill-btn ' + (state.milestone === "all" ? "active" : "") + '" data-adr-ms="all">全部里程碑 (' + decisions.length + ")</button>" +
          milestones
            .map(function (ms) {
              var cnt = decisions.filter(function (d) { return d.milestone === ms; }).length;
              return (
                '<button type="button" class="pill-btn ' + (state.milestone === ms ? "active" : "") + '" data-adr-ms="' + PH.esc(ms) + '">' +
                PH.esc(ms) + " (" + cnt + ")</button>"
              );
            })
            .join("") +
          '<span style="width:1px;height:18px;background:var(--border-subtle);margin:0 4px;"></span>' +
          '<button type="button" class="pill-btn ' + (state.status === "all" ? "active" : "") + '" data-adr-status="all">全部状态</button>' +
          statuses
            .map(function (st) {
              var count = decisions.filter(function (d) { return d.status === st; }).length;
              if (!count && st === "superseded") {
                return "";
              }
              return (
                '<button type="button" class="pill-btn ' + (state.status === st ? "active" : "") + '" data-adr-status="' + st + '">' +
                st + " (" + count + ")</button>"
              );
            })
            .join("") +
          '<input id="adr-search-input" class="filter-input" type="search" placeholder="搜索 ADR 标题、背景、理由…" value="' + PH.esc(state.query) + '">' +
          "</div>";
      }

      html +=
        '<div class="filter-bar" style="margin-bottom:0;">' +
        '<button type="button" class="pill-btn ' + (state.category === "all" ? "active" : "") + '" data-adr-cat="all">全部分类</button>' +
        categories
          .map(function (cat) {
            return (
              '<button type="button" class="pill-btn ' + (state.category === cat ? "active" : "") + '" data-adr-cat="' + PH.esc(cat) + '">' +
              PH.esc(cat) + "</button>"
            );
          })
          .join("") +
        "</div></section>";

      if (!filtered.length) {
        html += '<div class="card"><div class="empty-state">没有匹配的决策记录</div></div>';
      } else {
        var groupOrder = milestones.slice();
        var hasUnassigned = filtered.some(function (d) { return !d.milestone; });
        if (hasUnassigned) {
          groupOrder.push("");
        }

        groupOrder.forEach(function (ms) {
          var groupItems = filtered.filter(function (d) {
            return (d.milestone || "") === ms;
          });
          if (!groupItems.length) {
            return;
          }
          var isPrimary = ms === primaryMilestone;
          var rangeTxt = groupItems[0].id + (groupItems.length > 1 ? "–" + groupItems[groupItems.length - 1].id : "");
          if (isPrimary || state.milestone === ms || q || state.category !== "all" || state.status !== "all") {
            html +=
              '<section class="view-stack" style="gap:12px;">' +
              '<div class="group-divider">' +
              '<span class="badge ' + (isPrimary ? "badge-violet" : "badge-archived") + '">' +
              PH.esc(ms || "未分组") +
              "</span>" +
              '<span class="mono" style="font-size:12px;color:var(--text-muted);">' +
              PH.esc(rangeTxt) +
              " · " + groupItems.length + " 条决策</span>" +
              "</div>" +
              '<div class="adr-grid">' +
              groupItems.map(function (d) { return renderAdrCard(d, docPaths, primaryMilestone); }).join("") +
              "</div></section>";
          } else {
            html +=
              '<details id="adr-phase1-details" class="collapsible-panel" ' + (state.archiveOpen ? "open" : "") + ">" +
              '<summary class="collapsible-summary">' +
              "<span>" + PH.esc(ms || "历史里程碑") + " 历史决策（" + PH.esc(rangeTxt) + " · " + groupItems.length + " 条）</span>" +
              '<span class="badge badge-archived">历史归档决策</span>' +
              "</summary>" +
              '<div class="collapsible-body"><div class="adr-grid">' +
              groupItems.map(function (d) { return renderAdrCard(d, docPaths, primaryMilestone); }).join("") +
              "</div></div></details>";
          }
        });
      }

      html += "</div>";
      root.innerHTML = html;

      var draftBtn = document.getElementById("btn-draft-adr");
      if (draftBtn) {
        draftBtn.addEventListener("click", function () {
          openAdrDraftModal(data, milestones);
        });
      }

      root.querySelectorAll("[data-adr-ms]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.milestone = btn.getAttribute("data-adr-ms") || "all";
          render();
        });
      });

      root.querySelectorAll("[data-adr-status]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.status = btn.getAttribute("data-adr-status") || "all";
          render();
        });
      });

      root.querySelectorAll("[data-adr-cat]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.category = btn.getAttribute("data-adr-cat") || "all";
          render();
        });
      });

      var adrPhase1Details = document.getElementById("adr-phase1-details");
      if (adrPhase1Details) {
        adrPhase1Details.addEventListener("toggle", function () {
          state.archiveOpen = adrPhase1Details.open;
        });
      }

      var searchEl = document.getElementById("adr-search-input");
      if (searchEl) {
        searchEl.addEventListener("input", function () {
          state.query = searchEl.value;
          var pos = searchEl.selectionStart;
          render();
          var nextEl = document.getElementById("adr-search-input");
          if (nextEl) {
            nextEl.focus();
            try { nextEl.setSelectionRange(pos, pos); } catch (_e) { /* ignore */ }
          }
        });
      }
    }

    render();
  };
})();
