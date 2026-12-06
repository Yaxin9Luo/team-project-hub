(function () {
  "use strict";

  var PH = (window.ProjectHub = window.ProjectHub || {});
  PH.views = PH.views || {};

  var DRAFT_KEY = "project-hub-local-idea-drafts-v1";
  var COMMENT_DRAFT_KEY = "project-hub-local-idea-comments-v1";

  var state = {
    layout: "kanban", // kanban | list
    track: "all",
    phase: "all",
    priority: "all",
    query: "",
    showFrozen: false
  };

  var TRACK_ORDER = {
    active: 0,
    research: 0,
    platform: 1,
    frozen: 2
  };

  var TRACK_LABELS = {
    active: "当前主线",
    research: "研究主线",
    platform: "工程底座",
    frozen: "已冻结储备"
  };

  function loadLocalDrafts() {
    try {
      var raw = window.localStorage.getItem(DRAFT_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_e) {
      return [];
    }
  }

  function saveLocalDrafts(arr) {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(arr));
    } catch (_e) {
      // ignore
    }
  }

  function loadLocalComments() {
    try {
      var raw = window.localStorage.getItem(COMMENT_DRAFT_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === "object" ? obj : {};
    } catch (_e) {
      return {};
    }
  }

  function saveLocalComments(obj) {
    try {
      window.localStorage.setItem(COMMENT_DRAFT_KEY, JSON.stringify(obj));
    } catch (_e) {
      // ignore
    }
  }

  function nextIdeaId(ideas) {
    var maxN = 0;
    (ideas || []).forEach(function (it) {
      var m = String(it.id || "").match(/^IDEA-(\d+)$/);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxN) {
          maxN = n;
        }
      }
    });
    var next = maxN + 1;
    return "IDEA-" + (next < 10 ? "00" : next < 100 ? "0" : "") + next;
  }

  function openIdeaModal(data, tracks, phases, onChange) {
    var allIdeas = (data.ideas || []).concat(loadLocalDrafts());
    var defaultId = nextIdeaId(allIdeas);
    var today = PH.todayISO();
    var defaultAuthor = (data.project && data.project.owner) || "teammate";
    var modalTab = "new";
    var trackOptions = tracks.length ? tracks : ["active", "platform", "frozen"];
    var phaseOptions = phases.length ? phases : ["Stage 0", "Stage 1", "Stage 2"];

    var bodyHtml =
      '<div class="sub-tabs" style="align-self:flex-start;">' +
      '<button type="button" class="sub-tab-btn active" data-idea-tab="new">新建研究想法 / 假设</button>' +
      '<button type="button" class="sub-tab-btn" data-idea-tab="comment">为已有想法追加讨论评论</button>' +
      "</div>" +
      '<div id="idea-pane-new" style="display:flex;flex-direction:column;gap:12px;">' +
      '<div class="form-grid">' +
      '<div class="form-field"><label class="form-label" for="id-f-id">编号 ID</label><input id="id-f-id" class="form-control mono" value="' + PH.esc(defaultId) + '"></div>' +
      '<div class="form-field"><label class="form-label" for="id-f-track">轨道 Track</label><select id="id-f-track" class="form-control">' +
      trackOptions.map(function (t, i) {
        return '<option value="' + PH.esc(t) + '"' + (i === 0 ? " selected" : "") + ">" + PH.esc(t + (TRACK_LABELS[t] ? " (" + TRACK_LABELS[t] + ")" : "")) + "</option>";
      }).join("") +
      "</select></div>" +
      '<div class="form-field"><label class="form-label" for="id-f-phase">阶段 Phase</label><select id="id-f-phase" class="form-control">' +
      phaseOptions.map(function (p, i) {
        return '<option value="' + PH.esc(p) + '"' + (i === 0 ? " selected" : "") + ">" + PH.esc(p) + "</option>";
      }).join("") +
      "</select></div>" +
      '<div class="form-field"><label class="form-label" for="id-f-prio">优先级 Priority</label><select id="id-f-prio" class="form-control"><option value="P0">P0</option><option value="P1" selected>P1</option><option value="P2">P2</option></select></div>' +
      '<div class="form-field full"><label class="form-label" for="id-f-title">标题 Title</label><input id="id-f-title" class="form-control" placeholder="例如：检验自适应压缩阈值在长程优化上的成本拐点"></div>' +
      '<div class="form-field"><label class="form-label" for="id-f-status">状态 Status</label><select id="id-f-status" class="form-control"><option value="discussing">discussing</option><option value="ready">ready</option><option value="consensus">consensus</option><option value="backlog">backlog</option></select></div>' +
      '<div class="form-field"><label class="form-label" for="id-f-proposer">提出人 Proposer</label><input id="id-f-proposer" class="form-control" value="' + PH.esc(defaultAuthor) + '"></div>' +
      '<div class="form-field full"><label class="form-label" for="id-f-tags">标签 Tags（逗号分隔）</label><input id="id-f-tags" class="form-control mono" placeholder="kv-cache, compaction, ablation"></div>' +
      '<div class="form-field full"><label class="form-label" for="id-f-hyp">核心假设 Hypothesis</label><textarea id="id-f-hyp" class="form-control" placeholder="机制变动预期带来什么可测变化？代价是什么？"></textarea></div>' +
      '<div class="form-field full"><label class="form-label" for="id-f-sketch">设计草图 Design Sketch（每行一条）</label><textarea id="id-f-sketch" class="form-control" placeholder="实验水平、对照组、核心观测指标"></textarea></div>' +
      '<div class="form-field full"><label class="form-label" for="id-f-qs">开放问题 Open Questions（每行一条）</label><textarea id="id-f-qs" class="form-control" placeholder="需要组会拍板或预实验验证的问题"></textarea></div>' +
      "</div>" +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
      '<span class="form-label">生成的 YAML（追加至 <code>data/ideas.yaml</code>）</span>' +
      '<div style="display:flex;gap:8px;">' +
      '<button type="button" class="btn btn-secondary btn-sm" id="btn-save-local-idea">暂存到本地预览</button>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btn-copy-idea-yaml">' + PH.icon("copy") + " 复制 YAML</button>" +
      "</div></div>" +
      '<pre><code id="idea-yaml-out"></code></pre>' +
      "</div>" +
      '<div id="idea-pane-comment" style="display:flex;flex-direction:column;gap:12px;" hidden>' +
      '<div class="form-grid">' +
      '<div class="form-field full"><label class="form-label" for="cm-f-target">目标想法 Idea</label><select id="cm-f-target" class="form-control">' +
      (data.ideas || []).map(function (it) {
        return '<option value="' + PH.esc(it.id) + '">' + PH.esc(it.id + " · " + it.title) + "</option>";
      }).join("") +
      "</select></div>" +
      '<div class="form-field"><label class="form-label" for="cm-f-author">评论人 Author</label><input id="cm-f-author" class="form-control" value="' + PH.esc(defaultAuthor) + '"></div>' +
      '<div class="form-field"><label class="form-label" for="cm-f-date">日期 Date</label><input id="cm-f-date" class="form-control mono" value="' + PH.esc(today) + '"></div>' +
      '<div class="form-field full"><label class="form-label" for="cm-f-note">讨论意见 / 证据补充 Note</label><textarea id="cm-f-note" class="form-control" placeholder="写下你的判断、实验证据或折中方案…"></textarea></div>' +
      "</div>" +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
      '<span class="form-label">生成的评论 YAML（粘贴到该想法的 <code>discussions:</code> 列表末尾）</span>' +
      '<div style="display:flex;gap:8px;">' +
      '<button type="button" class="btn btn-secondary btn-sm" id="btn-save-local-comment">暂存到本地预览</button>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btn-copy-comment-yaml">' + PH.icon("copy") + " 复制 YAML</button>" +
      "</div></div>" +
      '<pre><code id="comment-yaml-out"></code></pre>' +
      "</div>";

    PH.openModal("新建想法 / 追加评论 · YAML 草案生成器", bodyHtml, function (container) {
      var paneNew = container.querySelector("#idea-pane-new");
      var paneComment = container.querySelector("#idea-pane-comment");
      var getVal = function (id) {
        var el = container.querySelector("#" + id);
        return el ? el.value : "";
      };

      function buildIdeaObj() {
        var tags = getVal("id-f-tags").split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean);
        var sketch = getVal("id-f-sketch").split("\n").map(function (t) { return t.trim(); }).filter(Boolean);
        var qs = getVal("id-f-qs").split("\n").map(function (t) { return t.trim(); }).filter(Boolean);
        return {
          id: getVal("id-f-id").trim() || defaultId,
          title: getVal("id-f-title").trim() || "待补充想法标题",
          phase: getVal("id-f-phase") || phaseOptions[0],
          track: getVal("id-f-track") || trackOptions[0],
          priority: getVal("id-f-prio") || "P1",
          status: getVal("id-f-status") || "discussing",
          proposer: getVal("id-f-proposer").trim() || defaultAuthor,
          updated: today,
          tags: tags.length ? tags : ["stage-0"],
          hypothesis: getVal("id-f-hyp").trim() || "待补充研究假设。",
          design_sketch: sketch.length ? sketch : ["待补充设计方案"],
          open_questions: qs.length ? qs : ["待讨论的开放问题？"],
          discussions: [{ author: getVal("id-f-proposer").trim() || defaultAuthor, date: today, note: "初始提案草案。" }],
          _localDraft: true
        };
      }

      function renderIdeaYaml() {
        var obj = buildIdeaObj();
        var yaml = [
          "  - id: " + PH.yamlQuote(obj.id),
          "    title: " + PH.yamlQuote(obj.title),
          "    phase: " + PH.yamlQuote(obj.phase),
          "    track: " + obj.track,
          "    priority: " + obj.priority,
          "    status: " + obj.status,
          "    proposer: " + PH.yamlQuote(obj.proposer),
          "    updated: " + PH.yamlQuote(obj.updated),
          "    tags:",
          PH.yamlListLines(obj.tags, "      "),
          "    hypothesis: " + PH.yamlQuote(obj.hypothesis),
          "    design_sketch:",
          PH.yamlListLines(obj.design_sketch, "      "),
          "    open_questions:",
          PH.yamlListLines(obj.open_questions, "      "),
          "    discussions:",
          "      - author: " + PH.yamlQuote(obj.discussions[0].author),
          "        date: " + PH.yamlQuote(obj.discussions[0].date),
          "        note: " + PH.yamlQuote(obj.discussions[0].note)
        ].join("\n");
        container.querySelector("#idea-yaml-out").textContent = yaml;
        return yaml;
      }

      function renderCommentYaml() {
        var target = getVal("cm-f-target");
        var author = getVal("cm-f-author").trim() || defaultAuthor;
        var date = getVal("cm-f-date").trim() || today;
        var note = getVal("cm-f-note").trim() || "待补充讨论意见。";
        var yaml = [
          "# 追加到 " + target + " 的 discussions 末尾：",
          "      - author: " + PH.yamlQuote(author),
          "        date: " + PH.yamlQuote(date),
          "        note: " + PH.yamlQuote(note)
        ].join("\n");
        container.querySelector("#comment-yaml-out").textContent = yaml;
        return { target: target, author: author, date: date, note: note, yaml: yaml };
      }

      container.querySelectorAll("[data-idea-tab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          modalTab = btn.getAttribute("data-idea-tab");
          container.querySelectorAll("[data-idea-tab]").forEach(function (b) {
            b.classList.toggle("active", b === btn);
          });
          paneNew.hidden = modalTab !== "new";
          paneComment.hidden = modalTab !== "comment";
        });
      });

      paneNew.querySelectorAll("input, select, textarea").forEach(function (el) {
        el.addEventListener("input", renderIdeaYaml);
        el.addEventListener("change", renderIdeaYaml);
      });
      paneComment.querySelectorAll("input, select, textarea").forEach(function (el) {
        el.addEventListener("input", renderCommentYaml);
        el.addEventListener("change", renderCommentYaml);
      });

      container.querySelector("#btn-copy-idea-yaml").addEventListener("click", function () {
        PH.copyText(renderIdeaYaml(), "新想法 YAML");
      });

      container.querySelector("#btn-save-local-idea").addEventListener("click", function () {
        var drafts = loadLocalDrafts();
        drafts.unshift(buildIdeaObj());
        saveLocalDrafts(drafts);
        PH.toast("已暂存到本地预览（未入库，可通过 PR 提交）", "success");
        PH.closeModal();
        onChange();
      });

      container.querySelector("#btn-copy-comment-yaml").addEventListener("click", function () {
        PH.copyText(renderCommentYaml().yaml, "讨论评论 YAML");
      });

      container.querySelector("#btn-save-local-comment").addEventListener("click", function () {
        var res = renderCommentYaml();
        var map = loadLocalComments();
        map[res.target] = map[res.target] || [];
        map[res.target].push({ author: res.author, date: res.date, note: res.note, _localDraft: true });
        saveLocalComments(map);
        PH.toast("已将评论暂存到 " + res.target + " 本地预览", "success");
        PH.closeModal();
        onChange();
      });

      renderIdeaYaml();
      renderCommentYaml();
    });
  }

  function renderIdeaCard(idea, extraComments) {
    var discussions = (idea.discussions || []).concat(extraComments || []);
    var isFrozen = idea.track === "frozen";
    return (
      '<article id="' + PH.esc(idea.id) + '" class="idea-card ' + (idea._localDraft ? "is-draft" : "") + (isFrozen ? " is-frozen-idea" : "") + '">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
      '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;">' +
      '<span class="badge badge-indigo mono">' + PH.esc(idea.id) + "</span>" +
      (idea.track ? PH.trackBadge(idea.track) : "") +
      PH.priorityBadge(idea.priority) +
      '<span class="badge badge-neutral">' + PH.esc(idea.phase) + "</span>" +
      (idea._localDraft ? '<span class="badge badge-cyan">本地草稿 · 未入库</span>' : "") +
      "</div>" +
      '<span class="mono" style="font-size:11px;color:var(--text-dim);">' + PH.esc(idea.updated) + "</span>" +
      "</div>" +
      '<h4 style="margin:0;font-size:14px;font-weight:700;line-height:1.4;">' + PH.mdInline(idea.title) + "</h4>" +
      '<p style="margin:0;font-size:12.5px;color:var(--text-secondary);line-height:1.5;">' + PH.mdInline(idea.hypothesis) + "</p>" +
      '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
      (idea.tags || []).map(function (t) {
        return '<span class="badge badge-neutral mono">#' + PH.esc(t) + "</span>";
      }).join("") +
      "</div>" +
      '<details style="font-size:12.5px;"><summary style="cursor:pointer;font-weight:600;color:var(--accent-indigo);">展开设计草图、开放问题与讨论 (' +
      discussions.length +
      " 条讨论)</summary>" +
      '<div style="display:flex;flex-direction:column;gap:10px;margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);">' +
      '<div style="font-size:11.5px;color:var(--text-muted);">来源 / 提出：' + PH.mdInline(idea.proposer) + "</div>" +
      '<div><div class="adr-field-label">设计草图 Design Sketch</div><ul class="bullet-list" style="font-size:12px;">' +
      (idea.design_sketch || []).map(function (s) { return "<li>" + PH.mdInline(s) + "</li>"; }).join("") +
      "</ul></div>" +
      '<div><div class="adr-field-label">待决问题 Open Questions</div><ul class="bullet-list" style="font-size:12px;">' +
      (idea.open_questions || []).map(function (s) { return "<li>" + PH.mdInline(s) + "</li>"; }).join("") +
      "</ul></div>" +
      '<div><div class="adr-field-label">共识与讨论记录</div>' +
      '<div style="display:flex;flex-direction:column;gap:6px;">' +
      discussions.map(function (d) {
        return (
          '<div class="idea-discussion-item">' +
          '<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:3px;font-weight:600;color:var(--text-primary);">' +
          "<span>" + PH.esc(d.author) + (d._localDraft ? ' <span class="badge badge-cyan">本地草稿</span>' : "") + "</span>" +
          '<span class="mono" style="color:var(--text-dim);">' + PH.esc(d.date) + "</span>" +
          "</div>" +
          '<div style="color:var(--text-secondary);">' + PH.mdInline(d.note) + "</div>" +
          "</div>"
        );
      }).join("") +
      "</div></div></div></details></article>"
    );
  }

  PH.views.ideas = function (data, root, opts) {
    if (opts && opts.targetId) {
      state.track = "all";
      state.phase = "all";
      state.priority = "all";
      state.query = "";
      var targetIdea = (data.ideas || []).filter(function (it) { return it.id === opts.targetId; })[0];
      if (targetIdea && targetIdea.track === "frozen") {
        state.showFrozen = true;
      }
    }
    var columns = [
      { key: "discussing", label: "讨论中 Discussing", badge: "badge-indigo" },
      { key: "ready", label: "待执行 Ready", badge: "badge-emerald" },
      { key: "consensus", label: "已达共识 Consensus", badge: "badge-cyan" },
      { key: "backlog", label: "后续储备 Backlog", badge: "badge-neutral" }
    ];

    function render() {
      var localDrafts = loadLocalDrafts();
      var localComments = loadLocalComments();
      var hasLocalData = localDrafts.length > 0 || Object.keys(localComments).length > 0;
      var combined = localDrafts.concat(data.ideas || []);

      combined.sort(function (a, b) {
        if (Boolean(a._localDraft) !== Boolean(b._localDraft)) {
          return a._localDraft ? -1 : 1;
        }
        var ta = TRACK_ORDER[a.track] !== undefined ? TRACK_ORDER[a.track] : 5;
        var tb = TRACK_ORDER[b.track] !== undefined ? TRACK_ORDER[b.track] : 5;
        if (ta !== tb) {
          return ta - tb;
        }
        return String(a.id || "").localeCompare(String(b.id || ""));
      });

      var tracks = [];
      var seenTrack = {};
      combined.forEach(function (it) {
        if (it.track && !seenTrack[it.track]) {
          seenTrack[it.track] = true;
          tracks.push(it.track);
        }
      });
      tracks.sort(function (a, b) {
        var ra = TRACK_ORDER[a] !== undefined ? TRACK_ORDER[a] : 5;
        var rb = TRACK_ORDER[b] !== undefined ? TRACK_ORDER[b] : 5;
        return ra !== rb ? ra - rb : String(a).localeCompare(String(b));
      });

      var phases = [];
      var seenPhase = {};
      combined.forEach(function (it) {
        if (it.phase && !seenPhase[it.phase]) {
          seenPhase[it.phase] = true;
          phases.push(it.phase);
        }
      });

      var q = state.query.trim().toLowerCase();

      var filtered = combined.filter(function (it) {
        if (state.track !== "all" && it.track !== state.track) {
          return false;
        }
        if (state.phase !== "all" && it.phase !== state.phase) {
          return false;
        }
        if (state.priority !== "all" && it.priority !== state.priority) {
          return false;
        }
        if (q) {
          var hay = [it.id, it.title, it.hypothesis, it.phase, it.track, (it.tags || []).join(" "), (it.open_questions || []).join(" ")]
            .join(" ")
            .toLowerCase();
          if (hay.indexOf(q) === -1) {
            return false;
          }
        }
        return true;
      });

      var html = '<div class="view-stack">';

      html +=
        '<section class="card">' +
        '<div class="section-header">' +
        '<div><h2 class="section-title">研究想法、假设与开放议题池 (' + combined.length + ")</h2>" +
        '<p class="section-desc">活跃假设优先置顶，已冻结条目归档备查。数据源：<code>data/ideas.yaml</code></p></div>' +
        '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">' +
        '<div class="sub-tabs">' +
        '<button type="button" class="sub-tab-btn ' + (state.layout === "kanban" ? "active" : "") + '" data-idea-layout="kanban">状态看板</button>' +
        '<button type="button" class="sub-tab-btn ' + (state.layout === "list" ? "active" : "") + '" data-idea-layout="list">列表视图</button>' +
        "</div>" +
        '<button type="button" class="btn btn-primary" id="btn-open-idea-modal">' + PH.icon("plus") + " 新建想法 / 追加评论 (导出 YAML)</button>" +
        (hasLocalData
          ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-clear-local-drafts">清空本地草稿</button>'
          : "") +
        "</div></div>";

      html +=
        '<div class="filter-bar">' +
        '<button type="button" class="pill-btn ' + (state.track === "all" ? "active" : "") + '" data-idea-track="all">全部轨道 (' + combined.length + ")</button>" +
        tracks
          .map(function (tr) {
            var cnt = combined.filter(function (it) { return it.track === tr; }).length;
            return (
              '<button type="button" class="pill-btn ' + (state.track === tr ? "active" : "") + '" data-idea-track="' + PH.esc(tr) + '">' +
              PH.esc(TRACK_LABELS[tr] || tr) + " (" + cnt + ")</button>"
            );
          })
          .join("") +
        '<span style="width:1px;height:18px;background:var(--border-subtle);margin:0 4px;"></span>' +
        '<button type="button" class="pill-btn ' + (state.priority === "all" ? "active" : "") + '" data-idea-prio="all">全部优先级</button>' +
        ["P0", "P1", "P2"]
          .map(function (pr) {
            return '<button type="button" class="pill-btn ' + (state.priority === pr ? "active" : "") + '" data-idea-prio="' + pr + '">' + pr + "</button>";
          })
          .join("") +
        '<input id="idea-search-input" class="filter-input" type="search" placeholder="搜索 IDEA-001…、假设、标签…" value="' + PH.esc(state.query) + '">' +
        "</div>";

      html +=
        '<div class="filter-bar" style="margin-bottom:0;">' +
        '<button type="button" class="pill-btn ' + (state.phase === "all" ? "active" : "") + '" data-idea-phase="all">全部阶段</button>' +
        phases
          .map(function (ph) {
            var cnt = combined.filter(function (it) { return it.phase === ph; }).length;
            return (
              '<button type="button" class="pill-btn ' + (state.phase === ph ? "active" : "") + '" data-idea-phase="' + PH.esc(ph) + '">' +
              PH.esc(ph) + " (" + cnt + ")</button>"
            );
          })
          .join("") +
        "</div></section>";

      var explicitFrozenFilter = state.track === "frozen" || Boolean(q) || /foundation/i.test(state.phase);
      var activeFiltered = explicitFrozenFilter ? filtered : filtered.filter(function (it) { return it.track !== "frozen"; });
      var frozenItems = explicitFrozenFilter ? [] : filtered.filter(function (it) { return it.track === "frozen"; });

      if (state.layout === "kanban") {
        html += '<section class="kanban-board">';
        columns.forEach(function (col) {
          var colItems = activeFiltered.filter(function (it) { return it.status === col.key; });
          html +=
            '<div class="kanban-col">' +
            '<div class="kanban-col-header">' +
            "<span>" + PH.esc(col.label) + "</span>" +
            '<span class="badge ' + col.badge + ' mono">' + colItems.length + "</span>" +
            "</div>" +
            (colItems.length
              ? colItems.map(function (it) { return renderIdeaCard(it, localComments[it.id]); }).join("")
              : '<div class="empty-state" style="padding:18px 8px;">暂无此状态条目</div>') +
            "</div>";
        });
        html += "</section>";
      } else {
        html += '<section class="grid-2">';
        if (!activeFiltered.length) {
          html += '<div class="card" style="grid-column:1/-1;"><div class="empty-state">没有匹配的想法条目</div></div>';
        } else {
          activeFiltered.forEach(function (it) {
            html += renderIdeaCard(it, localComments[it.id]);
          });
        }
        html += "</section>";
      }

      if (frozenItems.length) {
        html +=
          '<details id="ideas-frozen-details" class="collapsible-panel" ' + (state.showFrozen ? "open" : "") + ">" +
          '<summary class="collapsible-summary">' +
          "<span>已冻结的历史想法与假设储备（" + frozenItems.length + " 条）</span>" +
          '<span class="badge badge-archived">Frozen Track</span>' +
          "</summary>" +
          '<div class="collapsible-body"><div class="grid-2">' +
          frozenItems.map(function (it) { return renderIdeaCard(it, localComments[it.id]); }).join("") +
          "</div></div></details>";
      }

      html += "</div>";
      root.innerHTML = html;

      root.querySelectorAll("[data-idea-layout]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.layout = btn.getAttribute("data-idea-layout") || "kanban";
          render();
        });
      });

      root.querySelectorAll("[data-idea-track]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.track = btn.getAttribute("data-idea-track") || "all";
          render();
        });
      });

      root.querySelectorAll("[data-idea-phase]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.phase = btn.getAttribute("data-idea-phase") || "all";
          render();
        });
      });

      root.querySelectorAll("[data-idea-prio]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.priority = btn.getAttribute("data-idea-prio") || "all";
          render();
        });
      });

      var frozenDetails = document.getElementById("ideas-frozen-details");
      if (frozenDetails) {
        frozenDetails.addEventListener("toggle", function () {
          state.showFrozen = frozenDetails.open;
        });
      }

      var searchEl = document.getElementById("idea-search-input");
      if (searchEl) {
        searchEl.addEventListener("input", function () {
          state.query = searchEl.value;
          var pos = searchEl.selectionStart;
          render();
          var el = document.getElementById("idea-search-input");
          if (el) {
            el.focus();
            try { el.setSelectionRange(pos, pos); } catch (_e) { /* ignore */ }
          }
        });
      }

      var modalBtn = document.getElementById("btn-open-idea-modal");
      if (modalBtn) {
        modalBtn.addEventListener("click", function () {
          openIdeaModal(data, tracks, phases, render);
        });
      }

      var clearBtn = document.getElementById("btn-clear-local-drafts");
      if (clearBtn) {
        clearBtn.addEventListener("click", function () {
          saveLocalDrafts([]);
          saveLocalComments({});
          PH.toast("已清空所有本地草稿", "info");
          render();
        });
      }
    }

    render();
  };
})();
