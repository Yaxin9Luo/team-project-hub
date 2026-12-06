(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});

  var openState = false;
  var selectedIndex = 0;
  var currentMatches = [];
  var searchCorpus = [];
  var sampleHints = [];

  function buildCorpus(data) {
    var items = [];
    var hints = [];
    if (!data) {
      return items;
    }

    (data.decisions || []).forEach(function (d) {
      if (hints.length < 1) {
        hints.push(d.id);
      }
      items.push({
        type: "ADR 决策",
        badge: "badge-indigo",
        id: d.id,
        title: d.id + " · " + d.title,
        snippet: (d.milestone ? "[" + d.milestone + "] " : "") + (d.decision || d.context || ""),
        haystack: [d.id, d.title, d.milestone, d.category, d.context, d.decision, d.rationale].join(" ").toLowerCase(),
        view: "decisions",
        targetId: d.id
      });
    });

    ((data.experiments && data.experiments.planned_sweeps) || []).forEach(function (sw) {
      (sw.cells || []).forEach(function (c, idx) {
        if (idx === 0) {
          hints.push(c.id);
        }
        items.push({
          type: "计划 Cell",
          badge: "badge-indigo",
          id: c.id,
          title: c.id + " · " + c.label,
          snippet: c.question || "",
          haystack: [sw.id, c.id, c.label, c.role, c.design, c.question, c.mechanism_axis || ""].join(" ").toLowerCase(),
          view: "experiments",
          targetId: "cell-" + c.id
        });
      });
      (sw.verification_checks || []).forEach(function (chk) {
        var issueRefs = chk.issue_refs || chk.friction_refs || [];
        items.push({
          type: "验证检查",
          badge: "badge-cyan",
          id: chk.id,
          title: chk.id + " (" + chk.target + ") · " + chk.title,
          snippet: chk.detail || "",
          haystack: [chk.id, chk.target, chk.title, chk.detail, issueRefs.join(" "), (chk.decision_refs || []).join(" ")].join(" ").toLowerCase(),
          view: "experiments",
          targetId: "chk-" + chk.id
        });
      });
    });

    var ea = data.experiments && data.experiments.external_anchors;
    if (ea && Array.isArray(ea.entries)) {
      ea.entries.forEach(function (entry) {
        items.push({
          type: "外部锚点",
          badge: "badge-violet",
          id: entry.id,
          title: entry.display + " · " + Number(entry.eci_live).toFixed(2) + " / " + PH.fmtUsd(entry.total_api_usd),
          snippet: entry.note || "",
          haystack: [ea.benchmark, entry.id, entry.model, entry.harness, entry.display, entry.role, entry.note].join(" ").toLowerCase(),
          view: "experiments",
          targetId: "anchor-" + entry.id
        });
      });
    }

    ((data.experiments && data.experiments.batches) || []).forEach(function (b) {
      (b.strategies || []).forEach(function (s) {
        items.push({
          type: "实验策略",
          badge: "badge-emerald",
          id: s.candidate_id,
          title: s.candidate_id + " · 得分 " + PH.fmtScore(s.score) + " (" + s.passed_items + "/" + s.total_items + ")",
          snippet: s.axis_label + " · " + (s.notes || []).join(" "),
          haystack: [b.id, s.candidate_id, s.axis_label, s.topic, (s.notes || []).join(" ")].join(" ").toLowerCase(),
          view: "experiments",
          batchId: b.id,
          targetId: "strat-" + s.candidate_id
        });
      });

      (b.root_causes || []).forEach(function (rc) {
        items.push({
          type: "失分根因",
          badge: "badge-rose",
          id: rc.id,
          title: rc.id + " · " + rc.title,
          snippet: rc.error_message + " — " + rc.insight,
          haystack: [rc.id, rc.title, rc.error_message, rc.mechanism, rc.insight].join(" ").toLowerCase(),
          view: "experiments",
          batchId: b.id,
          targetId: "rc-" + rc.id
        });
      });

      (b.key_takeaways || []).forEach(function (kt) {
        items.push({
          type: "工程启示",
          badge: "badge-cyan",
          id: kt.id,
          title: kt.id + " · " + kt.title,
          snippet: kt.detail,
          haystack: [kt.id, kt.title, kt.detail].join(" ").toLowerCase(),
          view: "experiments",
          batchId: b.id,
          targetId: "kt-" + kt.id
        });
      });
    });

    (data.docs || []).forEach(function (doc) {
      items.push({
        type: "活文档",
        badge: "badge-neutral",
        id: doc.path,
        title: doc.path + (doc.h1_title ? " — " + doc.h1_title : ""),
        snippet: doc.summary,
        haystack: [doc.path, doc.h1_title, doc.summary, (doc.h2_headings || []).join(" ")].join(" ").toLowerCase(),
        view: "docs",
        targetId: "doc-" + doc.path.replace(/[^a-zA-Z0-9]+/g, "-")
      });
    });

    (data.external_links || []).forEach(function (ext) {
      items.push({
        type: "外部链接",
        badge: "badge-violet",
        id: ext.id,
        title: ext.title,
        snippet: ext.summary || ext.url,
        haystack: [ext.id, ext.title, ext.kind, ext.url, ext.summary, ext.mirrors || ""].join(" ").toLowerCase(),
        view: "docs",
        targetId: "ext-" + ext.id
      });
    });

    var ledger = PH.getIssueLedger(data);
    (ledger.items || []).forEach(function (f, idx) {
      if (idx === 0) {
        hints.push(f.id);
      }
      items.push({
        type: "问题台账",
        badge: "badge-amber",
        id: f.id,
        title: f.id + " · " + (f.title || f.subsystem),
        snippet: f.symptom,
        haystack: [f.id, f.title, f.subsystem, f.symptom, f.workaround, f.transfer_status].join(" ").toLowerCase(),
        view: "issues",
        expandIssueId: f.id,
        targetId: f.id
      });
    });

    (data.ideas || []).forEach(function (idea, idx) {
      if (idx === 0) {
        hints.push(idea.id);
      }
      items.push({
        type: "研究想法",
        badge: "badge-violet",
        id: idea.id,
        title: idea.id + " · " + idea.title,
        snippet: idea.hypothesis,
        haystack: [idea.id, idea.title, idea.hypothesis, idea.phase, idea.priority, (idea.tags || []).join(" ")].join(" ").toLowerCase(),
        view: "ideas",
        targetId: idea.id
      });
    });

    ((data.tasks && data.tasks.sections) || []).forEach(function (sec) {
      (sec.items || []).forEach(function (it) {
        items.push({
          type: it.done ? "任务(已完成)" : "任务(待办)",
          badge: it.done ? "badge-emerald" : "badge-amber",
          id: "L" + it.line,
          title: (sec.name || sec.title) + " · L" + it.line,
          snippet: it.text,
          haystack: [sec.title, it.text, it.subsection || ""].join(" ").toLowerCase(),
          view: "roadmap",
          targetId: "task-line-" + it.line
        });
      });
    });

    sampleHints = hints;
    return items;
  }

  function renderResults(query) {
    var listEl = document.getElementById("search-results");
    if (!listEl) {
      return;
    }
    var q = String(query || "").trim().toLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];

    if (!terms.length) {
      currentMatches = searchCorpus.slice(0, 12);
    } else {
      currentMatches = searchCorpus
        .filter(function (item) {
          for (var i = 0; i < terms.length; i++) {
            if (item.haystack.indexOf(terms[i]) === -1) {
              return false;
            }
          }
          return true;
        })
        .slice(0, 24);
    }

    if (selectedIndex >= currentMatches.length) {
      selectedIndex = 0;
    }

    if (!currentMatches.length) {
      var hintHtml = sampleHints.length
        ? sampleHints.map(function (h) { return "<code>" + PH.esc(h) + "</code>"; }).join("、")
        : "<code>ADR-001</code>、<code>IDEA-001</code>";
      listEl.innerHTML = '<div class="empty-state">未找到匹配结果，试试 ' + hintHtml + "</div>";
      return;
    }

    listEl.innerHTML = currentMatches
      .map(function (m, idx) {
        return (
          '<button type="button" role="option" aria-selected="' + (idx === selectedIndex) + '" class="search-result-item ' + (idx === selectedIndex ? "selected" : "") + '" data-search-idx="' + idx + '">' +
          '<div style="min-width:0;flex:1;">' +
          '<div class="search-result-title">' + PH.esc(m.title) + "</div>" +
          '<div class="search-result-snippet">' + PH.esc(m.snippet) + "</div>" +
          "</div>" +
          '<span class="badge ' + m.badge + '">' + PH.esc(m.type) + "</span>" +
          "</button>"
        );
      })
      .join("");

    listEl.querySelectorAll("[data-search-idx]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = parseInt(btn.getAttribute("data-search-idx"), 10);
        activateResult(idx);
      });
    });

    var activeEl = listEl.querySelector(".search-result-item.selected");
    if (activeEl && activeEl.scrollIntoView) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }

  function activateResult(idx) {
    var item = currentMatches[idx];
    if (!item) {
      return;
    }
    close();
    if (item.batchId) {
      PH.state.selectedBatchId = item.batchId;
    }
    PH.navigate(item.view, {
      targetId: item.targetId,
      expandIssueId: item.expandIssueId || null
    });
  }

  function open() {
    var modal = document.getElementById("search-modal");
    var input = document.getElementById("global-search-input");
    if (!modal || !input) {
      return;
    }
    openState = true;
    selectedIndex = 0;
    modal.hidden = false;
    input.value = "";
    renderResults("");
    window.setTimeout(function () {
      input.focus();
    }, 10);
  }

  function close() {
    var modal = document.getElementById("search-modal");
    if (modal) {
      modal.hidden = true;
    }
    openState = false;
  }

  function init(data) {
    searchCorpus = buildCorpus(data);
    var input = document.getElementById("global-search-input");
    var modal = document.getElementById("search-modal");
    if (input && !input.dataset.bound) {
      input.dataset.bound = "1";
      input.addEventListener("input", function () {
        selectedIndex = 0;
        renderResults(input.value);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (currentMatches.length) {
            selectedIndex = (selectedIndex + 1) % currentMatches.length;
            renderResults(input.value);
          }
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (currentMatches.length) {
            selectedIndex = (selectedIndex - 1 + currentMatches.length) % currentMatches.length;
            renderResults(input.value);
          }
        } else if (e.key === "Enter") {
          e.preventDefault();
          activateResult(selectedIndex);
        } else if (e.key === "Escape") {
          e.preventDefault();
          close();
        }
      });
    }
    if (modal && !modal.dataset.bound) {
      modal.dataset.bound = "1";
      modal.addEventListener("click", function (e) {
        if (e.target === modal) {
          close();
        }
      });
    }
  }

  PH.search = {
    init: init,
    open: open,
    close: close,
    isOpen: function () {
      return openState;
    }
  };
})();
