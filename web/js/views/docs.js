(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  var state = {
    subTab: "docs", // docs | issues
    docTrack: "all",
    docCategory: "all",
    onlyRecommended: false,
    docQuery: "",
    docsMoreOpen: false,
    issueStatus: "all",
    issueQuery: "",
    issueTableOpen: false,
    expandedIssueId: null
  };

  var NOTE_LABELS = [
    ["date_context", "日期与上下文 Date / Context"],
    ["observed", "实测现象 Observed"],
    ["expected", "期望行为 Expected"],
    ["workaround", "当前绕行方案 Workaround"],
    ["candidate_transfer", "候选改进模块 Candidate Module"],
    ["resolution", "解决方案 Resolution"],
    ["remaining", "遗留问题 Remaining"]
  ];

  var TRACK_LABELS = {
    active: "当前主线",
    research: "研究主线",
    shared: "通用规范",
    external: "外部链接",
    archive: "历史归档",
    frozen: "已冻结储备"
  };

  PH.views.docs = function (data, root, options) {
    if (options && options.subTab) {
      state.subTab = options.subTab === "friction" ? "issues" : options.subTab;
    }
    var expandId = options && (options.expandIssueId || options.expandFrictionId);
    if (expandId) {
      state.subTab = "issues";
      state.issueStatus = "all";
      state.issueQuery = "";
      state.issueTableOpen = true;
      state.expandedIssueId = expandId;
    }
    if (options && options.targetId && /^(doc-|ext-)/.test(options.targetId)) {
      state.docTrack = "all";
      state.docCategory = "all";
      state.onlyRecommended = false;
      state.docQuery = "";
      state.docsMoreOpen = true;
    }

    var docs = data.docs || [];
    var externalLinks = data.external_links || [];
    var ledger = PH.getIssueLedger(data);
    var issueItems = ledger.items || [];
    var iCounts = ledger.counts || { total: issueItems.length, fixed: 0, local_fix: 0, open: 0 };
    var missingRows = Array.isArray(ledger.missing_rows) ? ledger.missing_rows : [];

    var docPaths = {};
    docs.forEach(function (d) {
      docPaths[d.path] = true;
    });

    var mergedDocs = docs
      .map(function (d) {
        return { _kind: "doc", order: d.order || 999, track: d.track || "shared", item: d };
      })
      .concat(
        externalLinks.map(function (ext) {
          return { _kind: "external", order: ext.order || 999, track: "external", item: ext };
        })
      );
    mergedDocs.sort(function (a, b) {
      return (a.order || 999) - (b.order || 999);
    });

    var docCategories = [];
    var seenCat = {};
    docs.forEach(function (d) {
      if (d.category && !seenCat[d.category]) {
        seenCat[d.category] = true;
        docCategories.push(d.category);
      }
    });

    var trackOrder = [];
    var seenTracks = {};
    mergedDocs.forEach(function (entry) {
      if (entry.track && !seenTracks[entry.track]) {
        seenTracks[entry.track] = true;
        trackOrder.push(entry.track);
      }
    });

    function renderDocsTab() {
      var q = state.docQuery.trim().toLowerCase();
      var filtered = mergedDocs.filter(function (entry) {
        var it = entry.item;
        if (state.onlyRecommended && !it.recommended_start) {
          return false;
        }
        if (state.docTrack !== "all" && entry.track !== state.docTrack) {
          return false;
        }
        if (state.docCategory !== "all") {
          if (entry._kind === "external") {
            return false;
          }
          if (it.category !== state.docCategory) {
            return false;
          }
        }
        if (q) {
          var hay =
            entry._kind === "external"
              ? [it.id, it.title, it.url, it.kind, it.summary, it.mirrors || ""].join(" ").toLowerCase()
              : [it.path, it.h1_title, it.summary, it.track || "", (it.h2_headings || []).join(" "), (it.audience || []).join(" ")].join(" ").toLowerCase();
          if (hay.indexOf(q) === -1) {
            return false;
          }
        }
        return true;
      });

      var recCount = mergedDocs.filter(function (e) { return Boolean(e.item.recommended_start); }).length;

      var html =
        '<div class="card">' +
        '<div class="filter-bar">' +
        '<button type="button" class="pill-btn ' + (state.onlyRecommended ? "active" : "") + '" id="btn-doc-rec">★ 推荐先读 (' + recCount + ")</button>" +
        '<button type="button" class="pill-btn ' + (state.docTrack === "all" ? "active" : "") + '" data-doc-track="all">全部轨道 (' + mergedDocs.length + ")</button>" +
        trackOrder
          .map(function (tr) {
            var cnt = mergedDocs.filter(function (e) { return e.track === tr; }).length;
            if (!cnt) {
              return "";
            }
            return (
              '<button type="button" class="pill-btn ' + (state.docTrack === tr ? "active" : "") + '" data-doc-track="' + PH.esc(tr) + '">' +
              PH.esc(TRACK_LABELS[tr] || tr) + " (" + cnt + ")</button>"
            );
          })
          .join("") +
        '<input id="doc-search-input" class="filter-input" type="search" placeholder="搜索文档路径、外部链接、摘要、章节…" value="' + PH.esc(state.docQuery) + '">' +
        "</div>" +
        '<div class="filter-bar">' +
        '<button type="button" class="pill-btn ' + (state.docCategory === "all" ? "active" : "") + '" data-doc-cat="all">全部类别</button>' +
        docCategories
          .map(function (c) {
            return '<button type="button" class="pill-btn ' + (state.docCategory === c ? "active" : "") + '" data-doc-cat="' + PH.esc(c) + '">' + PH.esc(c) + "</button>";
          })
          .join("") +
        "</div>";

      function renderDocCard(entry) {
        if (entry._kind === "external") {
          var ext = entry.item;
          var safeHref = PH.safeUrl(ext.url);
          var isExt = safeHref && PH.isExternalUrl(safeHref);
          return (
            '<article id="ext-' + PH.esc(ext.id) + '" class="adr-field external-doc-card" style="display:flex;flex-direction:column;gap:9px;background:var(--bg-surface);padding:16px;">' +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">' +
            (ext.recommended_start ? '<span class="badge badge-amber">★ 优先阅读</span>' : "") +
            PH.trackBadge("external") +
            (ext.status ? PH.statusBadge(ext.status) : "") +
            '<span class="badge badge-neutral mono">' + PH.esc(ext.kind || "link") + "</span>" +
            (ext.step_version ? '<span class="badge badge-violet mono">stepVersion ' + PH.esc(ext.step_version) + "</span>" : "") +
            "</div>" +
            (isExt
              ? '<a class="btn btn-primary btn-sm" href="' + PH.esc(safeHref) + '" target="_blank" rel="noopener noreferrer">打开链接 ' + PH.icon("external") + "</a>"
              : "") +
            "</div>" +
            '<div><div style="font-size:14px;font-weight:700;color:var(--text-primary);">' + PH.mdInline(ext.title) + "</div>" +
            '<div class="mono" style="font-size:11.5px;color:var(--text-muted);margin-top:2px;word-break:break-all;">' + PH.esc(ext.url) + "</div>" +
            "</div>" +
            '<p style="margin:0;font-size:13px;color:var(--text-secondary);line-height:1.55;">' + PH.mdInline(ext.summary) + "</p>" +
            (ext.mirrors
              ? '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px;font-size:12px;color:var(--text-muted);">' +
                "<span>对应仓库真源：</span>" +
                PH.renderRefChip(ext.mirrors, docPaths) +
                "</div>"
              : "") +
            "</article>"
          );
        }

        var d = entry.item;
        var slugId = "doc-" + d.path.replace(/[^a-zA-Z0-9]+/g, "-");
        var isArchived = d.status === "archived";
        return (
          '<article id="' + PH.esc(slugId) + '" class="adr-field ' + (isArchived ? "doc-card-archived" : "") + '" style="display:flex;flex-direction:column;gap:9px;background:var(--bg-surface);padding:16px;">' +
          '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">' +
          (d.recommended_start ? '<span class="badge badge-amber">★ 优先阅读</span>' : "") +
          (d.track ? PH.trackBadge(d.track) : "") +
          PH.statusBadge(d.status) +
          '<span class="badge badge-indigo mono">' + PH.esc(d.category) + "</span>" +
          PH.statusBadge(d.git_status, "git:" + d.git_status) +
          "</div>" +
          '<button type="button" class="btn btn-secondary btn-sm" data-copy="' + PH.esc(d.path) + '" data-copy-label="路径 ' + PH.esc(d.path) + '">' +
          PH.icon("copy") + " 复制路径</button>" +
          "</div>" +
          '<div><div class="mono" style="font-size:13.5px;font-weight:700;color:var(--text-primary);">' + PH.esc(d.path) + "</div>" +
          (d.h1_title ? '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">' + PH.mdInline(d.h1_title) + "</div>" : "") +
          "</div>" +
          '<p style="margin:0;font-size:13px;color:var(--text-secondary);line-height:1.55;">' + PH.mdInline(d.summary) + "</p>" +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:11.5px;color:var(--text-muted);">' +
          '<span class="mono">' + PH.fmtInt(d.line_count) + " 行 · " + PH.fmtInt(d.char_count) + " 字符</span>" +
          (d.last_modified ? '<span class="mono">· ' + PH.esc(PH.fmtTimestamp(d.last_modified)) + "</span>" : "") +
          "</div>" +
          '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
          (d.audience || []).map(function (a) {
            return '<span class="badge badge-neutral">受众: ' + PH.esc(a) + "</span>";
          }).join("") +
          "</div>" +
          (d.h2_headings && d.h2_headings.length
            ? '<details style="margin-top:2px;"><summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--accent-indigo);">查看章节目录 (' + d.h2_headings.length + " 节)</summary>" +
              '<ul class="bullet-list" style="margin-top:6px;font-size:12px;">' +
              d.h2_headings.map(function (h) { return "<li>" + PH.mdInline(h) + "</li>"; }).join("") +
              "</ul></details>"
            : "") +
          "</article>"
        );
      }

      var isDefaultDocsView = !state.onlyRecommended && state.docTrack === "all" && state.docCategory === "all" && !q;
      if (!filtered.length) {
        html += '<div class="grid-2"><div class="empty-state" style="grid-column:1/-1;">没有匹配的文档或外部链接</div></div>';
      } else if (isDefaultDocsView) {
        var primaryDocs = filtered.filter(function (e) { return Boolean(e.item.recommended_start); });
        var restDocs = filtered.filter(function (e) { return !e.item.recommended_start; });
        if (primaryDocs.length) {
          html +=
            '<div class="plain-takeaway" style="margin-bottom:12px;">' +
            "<strong>阅读建议：</strong>新人与评审优先看下方 <strong>" + primaryDocs.length + " 篇推荐入口</strong>；其余参考文档已折叠在底部。" +
            "</div>" +
            '<div class="grid-2" style="margin-bottom:14px;">' +
            primaryDocs.map(renderDocCard).join("") +
            "</div>";
        } else {
          html += '<div class="grid-2" style="margin-bottom:14px;">' + filtered.map(renderDocCard).join("") + "</div>";
        }
        if (primaryDocs.length && restDocs.length) {
          html +=
            '<details id="docs-more-details" class="collapsible-panel" ' + (state.docsMoreOpen ? "open" : "") + ">" +
            '<summary class="collapsible-summary">' +
            "<span>其余参考文档与归档规范（" + restDocs.length + " 篇）</span>" +
            '<span class="badge badge-neutral">' + restDocs.length + " 篇</span>" +
            "</summary>" +
            '<div class="collapsible-body"><div class="grid-2">' +
            restDocs.map(renderDocCard).join("") +
            "</div></div></details>";
        }
      } else {
        html += '<div class="grid-2">' + filtered.map(renderDocCard).join("") + "</div>";
      }

      html += "</div>";
      return html;
    }

    function renderIssuesTab() {
      var q = state.issueQuery.trim().toLowerCase();
      var filtered = issueItems.filter(function (it) {
        if (state.issueStatus !== "all" && it.status !== state.issueStatus) {
          return false;
        }
        if (q) {
          var hay = [it.id, it.title, it.subsystem, it.symptom, it.workaround, it.transfer_status, it.source]
            .join(" ")
            .toLowerCase();
          if (hay.indexOf(q) === -1) {
            return false;
          }
        }
        return true;
      });

      var rangeLabel = PH.getIssueRangeLabel(data);
      var openHighlights = issueItems.filter(function (it) {
        return it.status === "open";
      });
      var forceTableOpen = Boolean(q || state.issueStatus !== "all" || state.expandedIssueId || state.issueTableOpen || openHighlights.length === 0);

      var html =
        '<div class="view-stack" style="gap:14px;">' +
        (ledger.rule
          ? '<div class="plain-takeaway">' +
            '<strong>台账规范（<code>' + PH.esc(ledger.path || "ISSUES.md") + "</code>）：</strong>" +
            PH.mdInline(ledger.rule || "") +
            "</div>"
          : "") +
        '<div class="kpi-grid kpi-grid-4">' +
        '<div class="kpi-card"><div class="kpi-label">台账总记录</div><div class="kpi-value">' + PH.esc(iCounts.total) + '</div><div class="kpi-detail">' + PH.esc(rangeLabel) + ' 追踪条目</div></div>' +
        '<div class="kpi-card tone-positive"><div class="kpi-label">已上游修复</div><div class="kpi-value">' + PH.esc(iCounts.fixed) + '</div><div class="kpi-detail">已在主干落地验证</div></div>' +
        '<div class="kpi-card tone-warning"><div class="kpi-label">本地已修待合并</div><div class="kpi-value">' + PH.esc(iCounts.local_fix) + '</div><div class="kpi-detail">等待合入上游分支</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">待跟进 Open</div><div class="kpi-value">' + PH.esc(iCounts.open) + '</div><div class="kpi-detail">含并发、隔离与预算边界项</div></div>' +
        "</div>";

      if (openHighlights.length) {
        html +=
          '<div class="card" style="padding:14px 16px;">' +
          '<div class="section-header" style="margin-bottom:8px;">' +
          '<div><h3 class="section-title" style="font-size:14.5px;">当前待跟进重点项 (' + openHighlights.length + " 项)</h3>" +
          '<p class="section-desc">点击卡片下方「展开完整技术详情」，自动展开全表并定位。</p></div>' +
          "</div>" +
          '<div class="grid-2">' +
          openHighlights
            .map(function (it) {
              return (
                '<div class="adr-field" style="padding:10px 12px;display:flex;flex-direction:column;gap:5px;border-left:3px solid var(--accent-amber);">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                '<code style="font-weight:700;">' + PH.esc(it.id) + "</code>" +
                PH.statusBadge(it.status) +
                "</div>" +
                '<div style="font-weight:700;font-size:13px;">' + PH.mdInline(it.title || it.subsystem) + "</div>" +
                '<div style="font-size:12px;color:var(--text-secondary);">' + PH.mdInline(it.symptom || "") + "</div>" +
                '<div style="margin-top:auto;padding-top:4px;"><button type="button" class="badge badge-indigo badge-link mono" data-quick-expand-issue="' + PH.esc(it.id) + '">展开完整技术详情 →</button></div>' +
                "</div>"
              );
            })
            .join("") +
          "</div></div>";
      }

      if (missingRows.length) {
        html +=
          '<div class="caveat-inline-strip" style="padding:10px 14px;font-size:12px;border-color:rgba(129, 140, 248, 0.35);">' +
          '<strong style="color:var(--accent-indigo);">仅详情记录（<code>detail_only</code> · ' + missingRows.length + " 条）：</strong>" +
          "<span>" + PH.esc(missingRows.join(", ")) + " 已写入 Detailed Notes 但尚未补齐汇总表行。</span>" +
          "</div>";
      }

      html +=
        '<details id="issue-table-details" class="collapsible-panel" ' + (forceTableOpen ? "open" : "") + ">" +
        '<summary class="collapsible-summary">' +
        "<span>展开全部 " + PH.esc(iCounts.total) + " 条问题台账明细表与检索器（" + PH.esc(rangeLabel) + "）</span>" +
        '<span class="badge badge-neutral mono">' + PH.esc(filtered.length) + " / " + PH.esc(iCounts.total) + " 条</span>" +
        "</summary>" +
        '<div class="collapsible-body">' +
        '<div class="filter-bar">' +
        '<button type="button" class="pill-btn ' + (state.issueStatus === "all" ? "active" : "") + '" data-i-status="all">全部 (' + iCounts.total + ")</button>" +
        '<button type="button" class="pill-btn ' + (state.issueStatus === "fixed" ? "active" : "") + '" data-i-status="fixed">已修复 (' + iCounts.fixed + ")</button>" +
        '<button type="button" class="pill-btn ' + (state.issueStatus === "local_fix" ? "active" : "") + '" data-i-status="local_fix">本地已修 (' + iCounts.local_fix + ")</button>" +
        '<button type="button" class="pill-btn ' + (state.issueStatus === "open" ? "active" : "") + '" data-i-status="open">待跟进 (' + iCounts.open + ")</button>" +
        '<input id="issue-search-input" class="filter-input" type="search" placeholder="搜索 ' + PH.esc(rangeLabel) + '、子系统或 workaround…" value="' + PH.esc(state.issueQuery) + '">' +
        "</div>" +
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        "<th>ID & 来源</th><th>日期</th><th>子系统 Subsystem</th><th>现象 Symptom</th><th>状态</th>" +
        "</tr></thead><tbody>";

      if (!filtered.length) {
        html += '<tr><td colspan="5"><div class="empty-state">暂无匹配的问题条目</div></td></tr>';
      } else {
        filtered.forEach(function (it) {
          var isExp = state.expandedIssueId === it.id;
          var isDetailOnly = it.source === "detail_only";
          var dateDisplay = it.date ? PH.esc(it.date) : '<span style="color:var(--text-dim);">—</span>';
          html +=
            '<tr id="' + PH.esc(it.id) + '" class="row-clickable ' + (isExp ? "row-expanded" : "") + '" data-expand-issue="' + PH.esc(it.id) + '">' +
            '<td class="mono" style="font-weight:700;white-space:nowrap;">' +
            "<div>" + PH.esc(it.id) + "</div>" +
            (isDetailOnly ? '<div style="margin-top:4px;"><span class="badge badge-amber" title="仅写入 Detailed Notes，尚未补齐汇总表行">detail_only</span></div>' : "") +
            "</td>" +
            '<td class="mono" style="white-space:nowrap;color:var(--text-muted);">' + dateDisplay + "</td>" +
            '<td style="min-width:170px;">' + (it.subsystem ? PH.mdInline(it.subsystem) : '<span style="color:var(--text-dim);">—</span>') + "</td>" +
            '<td style="min-width:260px;">' +
            (it.title ? '<div style="font-weight:600;margin-bottom:2px;">' + PH.mdInline(it.title) + "</div>" : "") +
            '<div style="color:var(--text-secondary);">' + PH.mdInline(it.symptom || "") + "</div>" +
            "</td>" +
            '<td style="white-space:nowrap;">' + PH.statusBadge(it.status) + "</td>" +
            "</tr>";

          if (isExp) {
            var notes = it.notes || {};
            var blocksHtml = NOTE_LABELS
              .filter(function (pair) { return Boolean(notes[pair[0]]); })
              .map(function (pair) {
                return (
                  '<div class="friction-note-block">' +
                  '<div class="friction-note-label">' + PH.esc(pair[1]) + "</div>" +
                  "<div>" + PH.mdInline(notes[pair[0]]) + "</div>" +
                  "</div>"
                );
              })
              .join("");

            (it.extra_notes || []).forEach(function (ex) {
              blocksHtml +=
                '<div class="friction-note-block">' +
                '<div class="friction-note-label">' + PH.esc(ex.label) + "</div>" +
                "<div>" + PH.mdInline(ex.value) + "</div>" +
                "</div>";
            });

            var lineInfo = (ledger.path || "ISSUES.md") +
              (it.line ? " L" + PH.esc(it.line) : "") +
              (it.detail_line && it.detail_line !== it.line ? " · 详情 L" + PH.esc(it.detail_line) : "");

            html +=
              '<tr><td colspan="5" style="padding:12px 14px;background:var(--bg-canvas);">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;font-size:12px;">' +
              '<span><strong>原始状态记录：</strong>' + PH.mdInline(it.transfer_status) + (isDetailOnly ? ' <span class="badge badge-amber mono">source: detail_only</span>' : "") + "</span>" +
              '<span class="mono" style="color:var(--text-dim);">' + lineInfo + "</span>" +
              "</div>" +
              '<div class="friction-detail-panel">' + blocksHtml + "</div>" +
              "</td></tr>";
          }
        });
      }

      html += "</tbody></table></div></div></details></div>";
      return html;
    }

    function render() {
      var html =
        '<div class="view-stack">' +
        '<section class="card" style="padding:16px 20px;">' +
        '<div class="section-header" style="margin-bottom:0;align-items:center;">' +
        '<div><h2 class="section-title">活文档中心与问题改进台账</h2>' +
        '<p class="section-desc">实时解析自仓库文件：共 ' +
        PH.esc(docs.length) + " 篇活文档（" + PH.fmtInt(data.stats && data.stats.docs ? data.stats.docs.total_lines : 0) + " 行）、" +
        PH.esc(externalLinks.length) + " 条外部链接、" +
        PH.esc(iCounts.total) + " 条问题追踪记录（" + PH.esc(PH.getIssueRangeLabel(data)) + "）。</p></div>" +
        '<div class="sub-tabs" role="tablist">' +
        '<button type="button" role="tab" aria-selected="' + (state.subTab === "docs") + '" class="sub-tab-btn ' + (state.subTab === "docs" ? "active" : "") + '" data-subtab="docs">活文档与外链 (' + mergedDocs.length + ")</button>" +
        '<button type="button" role="tab" aria-selected="' + (state.subTab === "issues") + '" class="sub-tab-btn ' + (state.subTab === "issues" ? "active" : "") + '" data-subtab="issues">问题与改进台账 (' + iCounts.total + ")</button>" +
        "</div></div></section>" +
        (state.subTab === "issues" ? renderIssuesTab() : renderDocsTab()) +
        "</div>";

      root.innerHTML = html;

      root.querySelectorAll("[data-subtab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var next = btn.getAttribute("data-subtab");
          state.subTab = next;
          if (window.location.hash !== "#" + next) {
            window.history.replaceState(null, "", "#" + next);
          }
          PH.updateNavActive(next);
          render();
        });
      });

      var recBtn = document.getElementById("btn-doc-rec");
      if (recBtn) {
        recBtn.addEventListener("click", function () {
          state.onlyRecommended = !state.onlyRecommended;
          render();
        });
      }

      root.querySelectorAll("[data-doc-track]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.docTrack = btn.getAttribute("data-doc-track") || "all";
          render();
        });
      });

      root.querySelectorAll("[data-doc-cat]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.docCategory = btn.getAttribute("data-doc-cat") || "all";
          render();
        });
      });

      var docSearch = document.getElementById("doc-search-input");
      if (docSearch) {
        docSearch.addEventListener("input", function () {
          state.docQuery = docSearch.value;
          var pos = docSearch.selectionStart;
          render();
          var el = document.getElementById("doc-search-input");
          if (el) {
            el.focus();
            try { el.setSelectionRange(pos, pos); } catch (_e) { /* ignore */ }
          }
        });
      }

      root.querySelectorAll("[data-i-status]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.issueStatus = btn.getAttribute("data-i-status") || "all";
          render();
        });
      });

      var iSearch = document.getElementById("issue-search-input");
      if (iSearch) {
        iSearch.addEventListener("input", function () {
          state.issueQuery = iSearch.value;
          var pos = iSearch.selectionStart;
          render();
          var el = document.getElementById("issue-search-input");
          if (el) {
            el.focus();
            try { el.setSelectionRange(pos, pos); } catch (_e) { /* ignore */ }
          }
        });
      }

      var docsMoreDetails = document.getElementById("docs-more-details");
      if (docsMoreDetails) {
        docsMoreDetails.addEventListener("toggle", function () {
          state.docsMoreOpen = docsMoreDetails.open;
        });
      }

      var issueTableDetails = document.getElementById("issue-table-details");
      if (issueTableDetails) {
        issueTableDetails.addEventListener("toggle", function () {
          state.issueTableOpen = issueTableDetails.open;
        });
      }

      root.querySelectorAll("[data-quick-expand-issue]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var fid = btn.getAttribute("data-quick-expand-issue");
          state.issueStatus = "all";
          state.issueQuery = "";
          state.issueTableOpen = true;
          state.expandedIssueId = fid;
          render();
          var targetRow = document.getElementById(fid);
          if (targetRow) {
            targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
      });

      root.querySelectorAll("[data-expand-issue]").forEach(function (tr) {
        tr.addEventListener("click", function () {
          var fid = tr.getAttribute("data-expand-issue");
          state.expandedIssueId = state.expandedIssueId === fid ? null : fid;
          render();
        });
      });
    }

    render();
  };
})();
