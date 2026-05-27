(function () {
    "use strict";

    var state = {
        feedbacks: [],
        tags: [],
        modules: [],
        currentFeedbackId: null,
    };

    var $ = function (sel) {
        return document.querySelector(sel);
    };

    var api = {
        get: function (url) {
            return fetch(url).then(function (r) { return r.json(); });
        },
        post: function (url, data) {
            return fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            }).then(function (r) { return r.json(); });
        },
        put: function (url, data) {
            return fetch(url, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            }).then(function (r) { return r.json(); });
        },
        del: function (url) {
            return fetch(url, { method: "DELETE" }).then(function (r) { return r.json(); });
        },
    };

    function init() {
        bindNav();
        bindForm();
        bindFilters();
        bindModal();
        loadFeedbacks();
        loadFilterOptions();
    }

    function bindNav() {
        var navItems = document.querySelectorAll(".nav-item");
        navItems.forEach(function (item) {
            item.addEventListener("click", function (e) {
                e.preventDefault();
                var page = this.getAttribute("data-page");
                navItems.forEach(function (n) { n.classList.remove("active"); });
                this.classList.add("active");
                document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
                document.getElementById("page-" + page).classList.add("active");
                if (page === "stats") {
                    loadStats();
                }
            });
        });
    }

    function bindForm() {
        var btnToggle = $("#btn-toggle-form");
        var formCard = $("#form-card");
        var form = $("#feedback-form");
        var btnCancel = $("#btn-cancel-form");

        btnToggle.addEventListener("click", function () {
            if (formCard.style.display === "none") {
                formCard.style.display = "block";
                btnToggle.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/></svg> 收起表单';
            } else {
                formCard.style.display = "none";
                btnToggle.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> 新建反馈';
            }
        });

        btnCancel.addEventListener("click", function () {
            formCard.style.display = "none";
            btnToggle.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> 新建反馈';
            form.reset();
        });

        form.addEventListener("submit", function (e) {
            e.preventDefault();
            var data = {
                customer_name: $("#f-customer").value.trim(),
                content: $("#f-content").value.trim(),
                channel: $("#f-channel").value,
                urgency: $("#f-urgency").value,
                module: $("#f-module").value.trim(),
            };
            api.post("/api/feedbacks", data).then(function (res) {
                if (res.error) {
                    alert(res.error);
                    return;
                }
                form.reset();
                formCard.style.display = "none";
                btnToggle.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> 新建反馈';
                loadFeedbacks();
                loadFilterOptions();
            });
        });
    }

    function bindFilters() {
        $("#filter-urgency").addEventListener("change", loadFeedbacks);
        $("#filter-module").addEventListener("change", loadFeedbacks);
        $("#filter-tag").addEventListener("change", loadFeedbacks);
        $("#btn-clear-filter").addEventListener("click", function () {
            $("#filter-urgency").value = "";
            $("#filter-module").value = "";
            $("#filter-tag").value = "";
            loadFeedbacks();
        });
    }

    function bindModal() {
        $("#btn-close-modal").addEventListener("click", closeModal);
        $("#modal-overlay").addEventListener("click", function (e) {
            if (e.target === this) closeModal();
        });
        $("#btn-add-tag").addEventListener("click", addTagFromInput);
        $("#tag-input").addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                addTagFromInput();
            }
        });
    }

    function closeModal() {
        $("#modal-overlay").classList.remove("active");
        state.currentFeedbackId = null;
    }

    function openTagModal(feedbackId) {
        state.currentFeedbackId = feedbackId;
        $("#modal-overlay").classList.add("active");
        $("#tag-input").value = "";
        loadTagSuggestions();
        loadCurrentTags(feedbackId);
    }

    function loadTagSuggestions() {
        api.get("/api/tags").then(function (res) {
            var datalist = $("#tag-suggestions");
            datalist.innerHTML = "";
            (res.data || []).forEach(function (tag) {
                var opt = document.createElement("option");
                opt.value = tag.name;
                datalist.appendChild(opt);
            });
        });
    }

    function loadCurrentTags(feedbackId) {
        var fb = state.feedbacks.find(function (f) { return f.id === feedbackId; });
        if (!fb) return;
        var container = $("#current-tags");
        container.innerHTML = "";
        if (fb.tags.length === 0) {
            container.innerHTML = '<span class="no-tags">暂无标签</span>';
            return;
        }
        fb.tags.forEach(function (tag) {
            var el = document.createElement("span");
            el.className = "current-tag";
            el.innerHTML = tag.name + ' <span class="remove-tag" data-tag-id="' + tag.id + '">&times;</span>';
            el.querySelector(".remove-tag").addEventListener("click", function () {
                removeTag(feedbackId, tag.id);
            });
            container.appendChild(el);
        });
    }

    function addTagFromInput() {
        var input = $("#tag-input");
        var tagName = input.value.trim();
        if (!tagName || !state.currentFeedbackId) return;
        api.post("/api/feedbacks/" + state.currentFeedbackId + "/tags", { tag_name: tagName }).then(function (res) {
            if (res.success) {
                input.value = "";
                loadFeedbacks().then(function () {
                    loadCurrentTags(state.currentFeedbackId);
                });
            }
        });
    }

    function removeTag(feedbackId, tagId) {
        api.del("/api/feedbacks/" + feedbackId + "/tags/" + tagId).then(function () {
            loadFeedbacks().then(function () {
                loadCurrentTags(state.currentFeedbackId);
            });
        });
    }

    function loadFeedbacks() {
        var params = [];
        var urgency = $("#filter-urgency").value;
        var module_ = $("#filter-module").value;
        var tag = $("#filter-tag").value;
        if (urgency) params.push("urgency=" + encodeURIComponent(urgency));
        if (module_) params.push("module=" + encodeURIComponent(module_));
        if (tag) params.push("tag=" + encodeURIComponent(tag));
        var url = "/api/feedbacks" + (params.length ? "?" + params.join("&") : "");
        return api.get(url).then(function (res) {
            state.feedbacks = res.data || [];
            renderFeedbackList();
        });
    }

    function renderFeedbackList() {
        var container = $("#feedback-list");
        if (state.feedbacks.length === 0) {
            container.innerHTML = '<div class="empty-state">暂无反馈数据</div>';
            return;
        }
        container.innerHTML = "";
        state.feedbacks.forEach(function (fb) {
            var item = document.createElement("div");
            item.className = "feedback-item urgency-" + fb.urgency;

            var tagsHtml = "";
            fb.tags.forEach(function (tag) {
                tagsHtml += '<span class="tag-badge">' + escapeHtml(tag.name) + '</span>';
            });

            item.innerHTML =
                '<div class="feedback-header">' +
                    '<div class="feedback-meta">' +
                        '<span class="feedback-customer">' + escapeHtml(fb.customer_name) + '</span>' +
                        '<span class="urgency-badge urgency-' + fb.urgency + '">' + fb.urgency + '</span>' +
                        '<span class="channel-badge">' + escapeHtml(fb.channel) + '</span>' +
                        '<span class="module-badge">' + escapeHtml(fb.module) + '</span>' +
                    '</div>' +
                    '<div style="display:flex;align-items:center;gap:8px;">' +
                        '<span class="feedback-time">' + formatTime(fb.created_at) + '</span>' +
                        '<div class="feedback-actions">' +
                            '<button class="btn-tag" data-id="' + fb.id + '">' +
                                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>' +
                                '标签' +
                            '</button>' +
                            '<button class="btn-delete" data-id="' + fb.id + '">' +
                                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
                                '删除' +
                            '</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
                '<div class="feedback-content">' + escapeHtml(fb.content) + '</div>' +
                '<div class="feedback-tags">' + tagsHtml + '</div>';

            container.appendChild(item);
        });

        container.querySelectorAll(".btn-tag").forEach(function (btn) {
            btn.addEventListener("click", function () {
                openTagModal(parseInt(this.getAttribute("data-id")));
            });
        });

        container.querySelectorAll(".btn-delete").forEach(function (btn) {
            btn.addEventListener("click", function () {
                if (confirm("确认删除此反馈？")) {
                    api.del("/api/feedbacks/" + this.getAttribute("data-id")).then(function () {
                        loadFeedbacks();
                        loadFilterOptions();
                    });
                }
            });
        });
    }

    function loadFilterOptions() {
        api.get("/api/feedbacks").then(function (res) {
            var allFeedbacks = res.data || [];
            var modules = {};
            allFeedbacks.forEach(function (fb) { modules[fb.module] = true; });

            var moduleSelect = $("#filter-module");
            var currentModule = moduleSelect.value;
            moduleSelect.innerHTML = '<option value="">全部</option>';
            Object.keys(modules).sort().forEach(function (m) {
                var opt = document.createElement("option");
                opt.value = m;
                opt.textContent = m;
                if (m === currentModule) opt.selected = true;
                moduleSelect.appendChild(opt);
            });

            var moduleList = $("#module-list");
            moduleList.innerHTML = "";
            Object.keys(modules).sort().forEach(function (m) {
                var opt = document.createElement("option");
                opt.value = m;
                moduleList.appendChild(opt);
            });
        });

        api.get("/api/tags").then(function (res) {
            var tags = res.data || [];
            var tagSelect = $("#filter-tag");
            var currentTag = tagSelect.value;
            tagSelect.innerHTML = '<option value="">全部</option>';
            tags.forEach(function (t) {
                var opt = document.createElement("option");
                opt.value = t.name;
                opt.textContent = t.name;
                if (t.name === currentTag) opt.selected = true;
                tagSelect.appendChild(opt);
            });
        });
    }

    function loadStats() {
        api.get("/api/stats/urgency").then(function (res) {
            renderUrgencyChart(res.data || {});
        });
        api.get("/api/stats/modules").then(function (res) {
            renderModulesChart(res.data || []);
        });
        api.get("/api/stats/weekly").then(function (res) {
            renderWeeklyStats(res.data || {});
        });
        api.get("/api/stats/urgency").then(function (res) {
            var d = res.data || {};
            var total = (d["低"] || 0) + (d["中"] || 0) + (d["高"] || 0) + (d["紧急"] || 0);
            $("#stat-total").textContent = total;
        });
    }

    function renderUrgencyChart(data) {
        var container = $("#chart-urgency");
        var order = ["紧急", "高", "中", "低"];
        var maxVal = 0;
        order.forEach(function (k) { if ((data[k] || 0) > maxVal) maxVal = data[k] || 0; });
        if (maxVal === 0) maxVal = 1;

        var html = '<div class="bar-chart">';
        order.forEach(function (key) {
            var val = data[key] || 0;
            var pct = (val / maxVal * 100).toFixed(1);
            html +=
                '<div class="bar-row">' +
                    '<span class="bar-label">' + key + '</span>' +
                    '<div class="bar-track">' +
                        '<div class="bar-fill urgency-' + key + '" style="width: ' + pct + '%">' +
                            (val > 0 ? '<span class="bar-value">' + val + '</span>' : '') +
                        '</div>' +
                    '</div>' +
                    (val === 0 ? '<span class="bar-value-outside">0</span>' : '') +
                '</div>';
        });
        html += '</div>';
        container.innerHTML = html;
    }

    function renderModulesChart(data) {
        var container = $("#chart-modules");
        if (data.length === 0) {
            container.innerHTML = '<div class="empty-state">暂无数据</div>';
            return;
        }
        var maxVal = 0;
        data.forEach(function (d) { if (d.count > maxVal) maxVal = d.count; });
        if (maxVal === 0) maxVal = 1;

        var html = '<div class="module-chart">';
        data.forEach(function (item) {
            var pct = (item.count / maxVal * 100).toFixed(1);
            html +=
                '<div class="module-bar-row">' +
                    '<span class="module-bar-label" title="' + escapeHtml(item.module) + '">' + escapeHtml(item.module) + '</span>' +
                    '<div class="module-bar-track">' +
                        '<div class="module-bar-fill" style="width: ' + pct + '%">' +
                            '<span class="module-bar-value">' + item.count + '</span>' +
                        '</div>' +
                    '</div>' +
                '</div>';
        });
        html += '</div>';
        container.innerHTML = html;
    }

    function renderWeeklyStats(data) {
        $("#stat-this-week").textContent = data.this_week || 0;
        $("#stat-last-week").textContent = data.last_week || 0;
        var change = data.change || 0;
        var changeEl = $("#stat-change");
        changeEl.textContent = (change > 0 ? "+" : "") + change;
        changeEl.style.color = change > 0 ? "var(--danger)" : change < 0 ? "var(--success)" : "var(--text-muted)";

        var trendEl = $("#stat-trend");
        if (change > 0) {
            trendEl.className = "stat-trend up";
            trendEl.textContent = "↑ 上升";
        } else if (change < 0) {
            trendEl.className = "stat-trend down";
            trendEl.textContent = "↓ 下降";
        } else {
            trendEl.className = "stat-trend neutral";
            trendEl.textContent = "— 持平";
        }
    }

    function formatTime(timeStr) {
        if (!timeStr) return "";
        var parts = timeStr.split(" ");
        return parts[0] ? parts[0] : timeStr.substring(0, 10);
    }

    function escapeHtml(str) {
        if (!str) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    document.addEventListener("DOMContentLoaded", init);
})();
