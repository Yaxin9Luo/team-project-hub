(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});

  function getRouteMeta(viewId, data) {
    var project = (data && data.project) || {};
    var stats = (data && data.stats) || {};
    var brand = project.brand_name || project.title || "Project Hub";
    var decisions = (data && data.decisions) || [];
    var adrRange = decisions.length > 1
      ? decisions[0].id + " – " + decisions[decisions.length - 1].id
      : decisions.length === 1
      ? decisions[0].id
      : "暂无";
    var issueRange = PH.getIssueRangeLabel(data);
    var cellCount = (stats.experiments && stats.experiments.planned_cells) || 0;
    var map = {
      overview: { title: "项目总览", subtitle: brand + " 研究问题、核心进展与机制框架" },
      roadmap: { title: "路线图与进度", subtitle: "阶段门槛、因子空间与实时任务状态" },
      experiments: {
        title: "实验成果与发现",
        subtitle: "白话导览 · 外部能力参照 · " + cellCount + " 组计划消融 · 历史基线归档"
      },
      decisions: { title: "关键决策台账", subtitle: "架构与方法学决策记录（" + adrRange + "）" },
      docs: { title: "活文档中心", subtitle: "推荐必读、技术规范与全量仓库文档" },
      issues: { title: "问题与改进台账", subtitle: "已知缺陷、工作绕行与工程改进队列（" + issueRange + "）" },
      ideas: { title: "想法与假设池", subtitle: "活跃研究假设、工程改进与历史储备" },
      weekly: { title: "每周组会与共享", subtitle: "Weekly Digest、周次切换与投屏汇报" }
    };
    return map[viewId] || map.overview;
  }

  var VALID_VIEWS = {
    overview: true,
    roadmap: true,
    experiments: true,
    decisions: true,
    docs: true,
    issues: true,
    friction: true,
    ideas: true,
    weekly: true
  };

  function closeMobileDrawer() {
    var sb = document.getElementById("sidebar");
    var bd = document.getElementById("sidebar-backdrop");
    var btn = document.getElementById("btn-mobile-menu");
    if (sb) {
      sb.classList.remove("open");
    }
    if (bd) {
      bd.classList.remove("open");
    }
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
    }
  }

  function openMobileDrawer() {
    var sb = document.getElementById("sidebar");
    var bd = document.getElementById("sidebar-backdrop");
    var btn = document.getElementById("btn-mobile-menu");
    if (sb) {
      sb.classList.add("open");
    }
    if (bd) {
      bd.classList.add("open");
    }
    if (btn) {
      btn.setAttribute("aria-expanded", "true");
    }
  }

  function renderSidebar(data) {
    var stats = data.stats || {};
    var navEl = document.getElementById("sidebar-nav");
    if (!navEl) {
      return;
    }

    var taskBadge = stats.tasks ? stats.tasks.completed + "/" + stats.tasks.total : "—";
    var expBadge =
      stats.experiments && stats.experiments.planned_cells
        ? stats.experiments.planned_cells + " cells"
        : stats.experiments
        ? stats.experiments.strategies + " 策略"
        : "—";
    var adrBadge = stats.decisions ? String(stats.decisions.total) : "0";
    var ideaBadge = stats.ideas ? String(stats.ideas.total) : "0";
    var docCount = (stats.docs ? stats.docs.total : 0) + (stats.docs ? stats.docs.external_links || 0 : 0);
    var docBadge = String(docCount);
    var issueStats = stats.issues || stats.friction || { open: 0 };
    var issueBadge = issueStats.open + " 开";
    var weekBadge = (stats.weekly && stats.weekly.latest_week_id)
      ? stats.weekly.latest_week_id.replace(/^\d{4}-/, "")
      : "—";

    var groups = [
      {
        label: "总览与规划",
        items: [
          { id: "overview", label: "项目总览", icon: "overview", badge: "" },
          { id: "roadmap", label: "路线图与进度", icon: "roadmap", badge: taskBadge }
        ]
      },
      {
        label: "研究与证据",
        items: [
          { id: "experiments", label: "实验成果与发现", icon: "experiments", badge: expBadge },
          { id: "decisions", label: "关键决策 (ADR)", icon: "decisions", badge: adrBadge },
          { id: "ideas", label: "想法与假设池", icon: "ideas", badge: ideaBadge }
        ]
      },
      {
        label: "知识与协同",
        items: [
          { id: "docs", label: "活文档中心", icon: "docs", badge: docBadge },
          { id: "issues", label: "问题与改进台账", icon: "issues", badge: issueBadge },
          { id: "weekly", label: "每周组会与共享", icon: "weekly", badge: weekBadge }
        ]
      }
    ];

    navEl.innerHTML = groups
      .map(function (g) {
        return (
          '<div class="nav-group">' +
          '<div class="nav-group-label">' + PH.esc(g.label) + "</div>" +
          '<div class="nav-group-list">' +
          g.items
            .map(function (it) {
              return (
                '<a href="#' + it.id + '" class="nav-item" data-nav="' + it.id + '">' +
                '<span class="nav-item-icon">' + PH.icon(it.icon) + "</span>" +
                '<span class="nav-item-label">' + PH.esc(it.label) + "</span>" +
                (it.badge ? '<span class="nav-badge">' + PH.esc(it.badge) + "</span>" : "") +
                "</a>"
              );
            })
            .join("") +
          "</div></div>"
        );
      })
      .join("");

    var project = data.project || {};
    var naming = project.naming || {};
    var meta = data.meta || {};
    var brandDisplay = project.brand_name || naming.confirmed_name || project.title || "Project Hub";
    var brandSub = project.brand_subtitle || naming.pinned_backend_id || meta.repo_name || "Git-First Hub";

    var brandNameEl = document.getElementById("brand-name");
    if (brandNameEl) {
      brandNameEl.textContent = brandDisplay;
    }
    var brandSubEl = document.getElementById("brand-sub");
    if (brandSubEl) {
      brandSubEl.textContent = brandSub;
    }
    document.title = brandDisplay + " · Project Hub";

    var phasePill = document.getElementById("sidebar-phase-pill");
    if (phasePill) {
      var activePhase =
        (project.current_focus && project.current_focus.phase) ||
        (function () {
          var rm = data.roadmap || [];
          for (var i = 0; i < rm.length; i++) {
            if (rm[i].status === "active") {
              return rm[i].label;
            }
          }
          return "Active";
        })();
      phasePill.textContent = activePhase + " · Active";
    }
    var modePill = document.getElementById("sidebar-mode-pill");
    if (modePill) {
      modePill.hidden = !PH.isStatic();
    }

    var git = meta.git || {};
    var commitEl = document.getElementById("meta-commit");
    if (commitEl) {
      commitEl.textContent = git.available && git.commit_short
        ? (git.branch ? git.branch + "@" : "") + git.commit_short
        : "n/a";
    }
    var syncedEl = document.getElementById("meta-synced");
    if (syncedEl) {
      syncedEl.textContent = PH.fmtTimestamp(meta.generated_at);
    }

    var warnBox = document.getElementById("meta-warnings-box");
    if (warnBox) {
      var warnings = meta.warnings || [];
      if (warnings.length) {
        warnBox.hidden = false;
        warnBox.textContent = "数据告警 (" + warnings.length + ")：" + warnings.join("；");
      } else {
        warnBox.hidden = true;
      }
    }
  }

  PH.updateNavActive = function (viewId) {
    var normalized = viewId === "friction" ? "issues" : viewId;
    document.querySelectorAll(".nav-item").forEach(function (el) {
      el.classList.toggle("active", el.getAttribute("data-nav") === normalized);
    });
    var meta = getRouteMeta(normalized, PH.state.data);
    var tEl = document.getElementById("topbar-title");
    var sEl = document.getElementById("topbar-subtitle");
    if (tEl) {
      tEl.textContent = meta.title;
    }
    if (sEl) {
      sEl.textContent = meta.subtitle;
    }
  };

  function parseRouteFromHash() {
    var raw = (window.location.hash || "#overview").replace(/^#/, "").trim();
    var view = raw.split("/")[0] || "overview";
    if (!VALID_VIEWS[view]) {
      return "overview";
    }
    return view === "friction" ? "issues" : view;
  }

  function scrollToAndHighlight(targetId) {
    if (!targetId) {
      return;
    }
    window.setTimeout(function () {
      var el = document.getElementById(targetId);
      if (!el) {
        return;
      }
      var cur = el;
      while (cur && cur !== document.body) {
        if (cur.tagName === "DETAILS") {
          cur.open = true;
        }
        cur = cur.parentElement;
      }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("hb-highlight-flash");
      void el.offsetWidth;
      el.classList.add("hb-highlight-flash");
    }, 60);
  }

  PH.navigate = function (viewId, opts) {
    var options = opts || {};
    var normalized = viewId === "friction" ? "issues" : viewId;
    var route = VALID_VIEWS[normalized] ? normalized : "overview";
    PH.state.view = route;
    closeMobileDrawer();

    if (window.location.hash !== "#" + route) {
      window.history.pushState(null, "", "#" + route);
    }
    renderCurrentView(options);
  };

  function renderCurrentView(opts) {
    var options = opts || {};
    var data = PH.state.data;
    var root = document.getElementById("main-content");
    if (!data || !root) {
      return;
    }
    var view = PH.state.view || "overview";
    PH.updateNavActive(view);

    if (view === "issues") {
      PH.views.docs(data, root, {
        subTab: "issues",
        expandIssueId:
          options.expandIssueId ||
          options.expandFrictionId ||
          (options.targetId && /^(?:ISS|F|ISSUE)-\d+$/.test(options.targetId) ? options.targetId : null)
      });
    } else if (view === "docs") {
      PH.views.docs(data, root, { subTab: "docs", targetId: options.targetId || null });
    } else if (typeof PH.views[view] === "function") {
      PH.views[view](data, root, options);
    } else {
      PH.views.overview(data, root, options);
    }

    if (options.targetId) {
      scrollToAndHighlight(options.targetId);
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function triggerLiveSync() {
    if (PH.isStatic()) {
      return;
    }
    var btn = document.getElementById("btn-sync");
    var icon = btn ? btn.querySelector(".sync-icon") : null;
    if (btn) {
      btn.disabled = true;
    }
    if (icon) {
      icon.classList.add("spinning");
    }
    fetch("/api/sync", { method: "POST", cache: "no-store" })
      .then(function (resp) {
        return resp.json().then(function (body) {
          if (!resp.ok || !body.ok) {
            throw new Error((body && body.error) || ("HTTP " + resp.status));
          }
          return body;
        });
      })
      .then(function () {
        return PH.loadData();
      })
      .then(function (freshData) {
        PH.state.data = freshData;
        renderSidebar(freshData);
        PH.search.init(freshData);
        renderCurrentView();
        PH.toast("已重新同步仓库数据 (" + PH.fmtTimestamp(freshData.meta && freshData.meta.generated_at) + ")", "success");
      })
      .catch(function (err) {
        PH.toast("同步失败：" + err.message, "error");
      })
      .finally(function () {
        if (btn) {
          btn.disabled = false;
        }
        if (icon) {
          icon.classList.remove("spinning");
        }
      });
  }

  function wireGlobalEvents() {
    var btnMenu = document.getElementById("btn-mobile-menu");
    if (btnMenu) {
      btnMenu.addEventListener("click", function () {
        var sb = document.getElementById("sidebar");
        if (sb && sb.classList.contains("open")) {
          closeMobileDrawer();
        } else {
          openMobileDrawer();
        }
      });
    }

    var backdrop = document.getElementById("sidebar-backdrop");
    if (backdrop) {
      backdrop.addEventListener("click", closeMobileDrawer);
    }

    var btnTheme = document.getElementById("btn-theme");
    if (btnTheme) {
      btnTheme.addEventListener("click", PH.toggleTheme);
    }

    var btnSearch = document.getElementById("btn-search");
    if (btnSearch) {
      btnSearch.addEventListener("click", function () {
        PH.search.open();
      });
    }

    var btnPresent = document.getElementById("btn-present");
    if (btnPresent) {
      btnPresent.addEventListener("click", function () {
        PH.presentation.open(0);
      });
    }

    var btnCopyMd = document.getElementById("btn-copy-weekly-md");
    if (btnCopyMd) {
      btnCopyMd.addEventListener("click", function () {
        var md = PH.buildWeeklyMarkdown(PH.state.data, PH.state.selectedWeekId);
        PH.copyText(md, "本周周报 Markdown");
      });
    }

    var btnSync = document.getElementById("btn-sync");
    if (btnSync) {
      btnSync.hidden = PH.isStatic();
      btnSync.addEventListener("click", triggerLiveSync);
    }

    var modalClose = document.getElementById("generic-modal-close");
    if (modalClose) {
      modalClose.addEventListener("click", PH.closeModal);
    }
    var modalOverlay = document.getElementById("generic-modal");
    if (modalOverlay) {
      modalOverlay.addEventListener("click", function (e) {
        if (e.target === modalOverlay) {
          PH.closeModal();
        }
      });
    }

    document.addEventListener("click", function (e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-copy], [data-jump-view], [data-action], .inline-doc-ref") : null;
      if (!target) {
        return;
      }

      if (target.hasAttribute("data-copy")) {
        e.stopPropagation();
        PH.copyText(target.getAttribute("data-copy"), target.getAttribute("data-copy-label") || "内容");
        return;
      }

      if (target.hasAttribute("data-jump-view")) {
        e.preventDefault();
        var v = target.getAttribute("data-jump-view");
        var jid = target.getAttribute("data-jump-id") || null;
        PH.navigate(v, { targetId: jid });
        return;
      }

      if (target.hasAttribute("data-action")) {
        var act = target.getAttribute("data-action");
        if (act === "open-presentation") {
          PH.presentation.open(0);
        } else if (act === "copy-weekly-md") {
          PH.copyText(PH.buildWeeklyMarkdown(PH.state.data, PH.state.selectedWeekId), "本周周报 Markdown");
        }
        return;
      }

      if (target.classList.contains("inline-doc-ref")) {
        var ref = target.getAttribute("data-doc-ref") || "";
        var docs = (PH.state.data && PH.state.data.docs) || [];
        var matched = null;
        for (var i = 0; i < docs.length; i++) {
          if (docs[i].path === ref || docs[i].path.endsWith("/" + ref)) {
            matched = docs[i];
            break;
          }
        }
        if (matched) {
          PH.navigate("docs", { targetId: "doc-" + matched.path.replace(/[^a-zA-Z0-9]+/g, "-") });
        } else {
          PH.copyText(ref, "引用路径 " + ref);
        }
      }
    });

    window.addEventListener("hashchange", function () {
      var route = parseRouteFromHash();
      if (route !== PH.state.view) {
        PH.state.view = route;
        renderCurrentView();
      }
    });

    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (PH.presentation.isOpen()) {
          return;
        }
        if (PH.search.isOpen()) {
          PH.search.close();
        } else {
          PH.search.open();
        }
        return;
      }

      if (PH.presentation.isOpen()) {
        return;
      }

      var tag = (e.target && e.target.tagName) || "";
      var isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target && e.target.isContentEditable);

      var genericModal = document.getElementById("generic-modal");
      var modalOpen = genericModal && !genericModal.hidden;

      if (e.key === "Escape") {
        if (PH.search.isOpen()) {
          PH.search.close();
        } else if (modalOpen) {
          PH.closeModal();
        } else {
          closeMobileDrawer();
        }
        return;
      }

      if (isEditable || modalOpen || PH.search.isOpen() || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        PH.presentation.open(0);
      } else if (e.key === "/") {
        e.preventDefault();
        PH.search.open();
      }
    });
  }

  function bootstrap() {
    PH.initTheme();
    PH.initChartTooltips();
    wireGlobalEvents();

    PH.loadData()
      .then(function (data) {
        PH.state.data = data;
        PH.state.view = parseRouteFromHash();
        renderSidebar(data);
        PH.search.init(data);
        renderCurrentView();
      })
      .catch(function (err) {
        var root = document.getElementById("main-content");
        if (root) {
          root.innerHTML =
            '<div class="card">' +
            '<h2 class="section-title" style="color:var(--accent-rose);">无法加载 Project Hub 数据</h2>' +
            '<p style="color:var(--text-secondary);">错误详情：<code>' + PH.esc(err.message) + "</code></p>" +
            '<p style="color:var(--text-muted);font-size:13px;">如果直接通过 <code>file://</code> 打开了 <code>web/index.html</code>，浏览器会拦截本地 JSON 请求。请使用 <code>uv run python scripts/serve.py</code> 启动预览，或打开打包后的离线单页 <code>dist/team-project-hub.html</code>。</p>' +
            "</div>";
        }
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})();
