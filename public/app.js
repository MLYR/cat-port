const elements = {
  form: document.getElementById("searchForm"),
  nameInput: document.getElementById("nameInput"),
  pidInput: document.getElementById("pidInput"),
  portInput: document.getElementById("portInput"),
  resetBtn: document.getElementById("resetBtn"),
  resultsBody: document.getElementById("resultsBody"),
  resultCount: document.getElementById("resultCount"),
  statusText: document.getElementById("statusText"),
  themeHint: document.getElementById("themeHint"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  pageSizeSelect: document.getElementById("pageSizeSelect"),
  prevPageBtn: document.getElementById("prevPageBtn"),
  nextPageBtn: document.getElementById("nextPageBtn"),
  pageInfo: document.getElementById("pageInfo"),
  killModal: document.getElementById("killModal"),
  killModalText: document.getElementById("killModalText"),
  cancelKillBtn: document.getElementById("cancelKillBtn"),
  confirmKillBtn: document.getElementById("confirmKillBtn")
};

const state = {
  items: [],
  killTarget: null,
  currentPage: 1,
  pageSize: 20,
  expandedGroups: new Set(),
  theme: "night",
  themeSource: "auto"
};

function getAutoThemeByTime() {
  const hour = new Date().getHours();
  return hour >= 6 && hour < 18 ? "day" : "night";
}

function applyTheme(theme, source) {
  state.theme = theme;
  state.themeSource = source;
  document.body.setAttribute("data-theme", theme);
  elements.themeToggleBtn.textContent = theme === "day" ? "切到夜间" : "切到白天";
  elements.themeHint.textContent = source === "auto"
    ? `跟随当前时间：${theme === "day" ? "白天模式" : "夜间模式"}`
    : `手动切换：${theme === "day" ? "白天模式" : "夜间模式"}`;
}

function initTheme() {
  const savedTheme = window.localStorage.getItem("cat-port-theme");
  if (savedTheme === "day" || savedTheme === "night") {
    applyTheme(savedTheme, "manual");
    return;
  }

  applyTheme(getAutoThemeByTime(), "auto");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setStatus(text) {
  elements.statusText.textContent = text;
}

function setLoading(isLoading) {
  elements.form.querySelectorAll("button, select").forEach((button) => {
    button.disabled = isLoading;
  });
  elements.prevPageBtn.disabled = isLoading;
  elements.nextPageBtn.disabled = isLoading;
}

function getPageSize(totalItems) {
  if (state.pageSize === "all") {
    return totalItems || 1;
  }

  return Number(state.pageSize);
}

function getPagedItems(items) {
  const pageSize = getPageSize(items.length);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(state.currentPage, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;

  return {
    currentPage,
    totalPages,
    pageItems: items.slice(startIndex, endIndex)
  };
}

function updatePager(totalItems, currentPage, totalPages) {
  if (!totalItems) {
    elements.pageInfo.textContent = "第 0 / 0 页";
    elements.prevPageBtn.disabled = true;
    elements.nextPageBtn.disabled = true;
    return;
  }

  elements.pageInfo.textContent = `第 ${currentPage} / ${totalPages} 页`;
  elements.prevPageBtn.disabled = currentPage <= 1;
  elements.nextPageBtn.disabled = currentPage >= totalPages;
}

function openKillModal(item) {
  state.killTarget = item;
  elements.killModalText.textContent = `确认结束 ${item.name} (PID ${item.pid}) 吗？这会直接调用本机 Stop-Process。`;
  elements.killModal.classList.remove("hidden");
  elements.killModal.setAttribute("aria-hidden", "false");
}

function closeKillModal() {
  state.killTarget = null;
  elements.killModal.classList.add("hidden");
  elements.killModal.setAttribute("aria-hidden", "true");
}

function renderEmpty(message) {
  elements.resultsBody.innerHTML = `<tr class="empty-row"><td colspan="5">${escapeHtml(message)}</td></tr>`;
}

function getProcessName(item) {
  return item.name || "未知进程";
}

function getGroupKey(item) {
  return getProcessName(item).toLocaleLowerCase();
}

function getPathText(item) {
  return item.executablePath || item.commandLine || "未获取到路径";
}

function renderPorts(ports, extraClass) {
  if (!ports.length) {
    return '<span class="muted">无监听端口</span>';
  }

  const chipClass = extraClass ? `chip ${extraClass}` : "chip";
  return `<div class="chips">${ports.map((port) => `<span class="${chipClass}">${escapeHtml(port)}</span>`).join("")}</div>`;
}

function groupProcesses(items) {
  const groups = [];
  const groupsByKey = new Map();

  items.forEach((item) => {
    const groupKey = getGroupKey(item);
    let group = groupsByKey.get(groupKey);

    // 同名进程合并成一个可展开组，分页时只按组计数。
    if (!group) {
      group = {
        groupKey,
        name: getProcessName(item),
        items: [],
        ports: [],
        portSet: new Set()
      };
      groupsByKey.set(groupKey, group);
      groups.push(group);
    }

    group.items.push(item);
    item.ports.forEach((port) => {
      const portKey = String(port);
      if (!group.portSet.has(portKey)) {
        group.portSet.add(portKey);
        group.ports.push(portKey);
      }
    });
  });

  return groups.map((group) => ({
    groupKey: group.groupKey,
    name: group.name,
    items: group.items,
    count: group.items.length,
    ports: group.ports,
    primaryItem: group.items[0]
  }));
}

function toggleGroup(groupKey) {
  if (state.expandedGroups.has(groupKey)) {
    state.expandedGroups.delete(groupKey);
  } else {
    // 展开状态独立保存，翻页后再回来还能保持当前视图。
    state.expandedGroups.add(groupKey);
  }

  renderResults(state.items);
}

function renderResults(items) {
  const groups = groupProcesses(items);
  elements.resultCount.textContent = String(groups.length);

  if (!groups.length) {
    renderEmpty("没有匹配结果，换个条件试试吧。");
    updatePager(0, 0, 0);
    return;
  }

  const { currentPage, totalPages, pageItems } = getPagedItems(groups);
  state.currentPage = currentPage;
  updatePager(groups.length, currentPage, totalPages);

  elements.resultsBody.innerHTML = pageItems
    .map((group) => {
      const isExpanded = state.expandedGroups.has(group.groupKey);
      const isMulti = group.count > 1;
      const groupLabel = isMulti ? `${group.name} (${group.count})` : group.name;
      const summaryText = isMulti
        ? `共 ${group.count} 个同名进程，展开后查看 PID、端口和路径`
        : `Parent PID: ${escapeHtml(group.primaryItem.parentPid)}`;
      const groupActionHtml = isMulti
        ? '<span class="muted">展开后可结束单个进程</span>'
        : `
          <div class="row-actions">
            <button class="danger tiny" type="button" data-action="kill" data-pid="${group.primaryItem.pid}">结束</button>
          </div>
        `;

      const groupRowHtml = `
        <tr class="group-row${isMulti ? " is-collapsible" : ""}${isExpanded ? " is-expanded" : ""}"${isMulti ? ` data-group-key="${escapeHtml(group.groupKey)}"` : ""}>
          <td>
            <div class="group-title">
              ${isMulti ? `<button class="tree-toggle" type="button" data-action="toggle-group" data-group-key="${escapeHtml(group.groupKey)}" aria-expanded="${isExpanded}">${isExpanded ? "▾" : "▸"}</button>` : '<span class="tree-placeholder" aria-hidden="true"></span>'}
              <div>
                <strong>${escapeHtml(groupLabel)}</strong>
                <div class="muted">${summaryText}</div>
              </div>
            </div>
          </td>
          <td>${isMulti ? '<span class="muted">多个</span>' : escapeHtml(group.primaryItem.pid)}</td>
          <td>${renderPorts(group.ports, isMulti ? "chip-grouped" : "")}</td>
          <td>
            <div class="muted">${isMulti ? `首个路径：${escapeHtml(getPathText(group.primaryItem))}` : escapeHtml(getPathText(group.primaryItem))}</div>
          </td>
          <td>${groupActionHtml}</td>
        </tr>
      `;

      if (!isMulti || !isExpanded) {
        return groupRowHtml;
      }

      const childrenHtml = group.items
        .map((item) => `
          <tr class="child-row">
            <td>
              <div class="child-title">
                <span class="child-marker" aria-hidden="true"></span>
                <div>
                  <strong>${escapeHtml(getProcessName(item))}</strong>
                  <div class="muted">Parent PID: ${escapeHtml(item.parentPid)}</div>
                </div>
              </div>
            </td>
            <td>${escapeHtml(item.pid)}</td>
            <td>${renderPorts(item.ports)}</td>
            <td><div class="muted">${escapeHtml(getPathText(item))}</div></td>
            <td>
              <div class="row-actions">
                <button class="danger tiny" type="button" data-action="kill" data-pid="${item.pid}">结束</button>
              </div>
            </td>
          </tr>
        `)
        .join("");

      return `${groupRowHtml}${childrenHtml}`;
    })
    .join("");
}

async function fetchProcesses() {
  const params = new URLSearchParams();
  const name = elements.nameInput.value.trim();
  const pid = elements.pidInput.value.trim();
  const port = elements.portInput.value.trim();

  if (name) {
    params.set("name", name);
  }

  if (pid) {
    params.set("pid", pid);
  }

  if (port) {
    params.set("port", port);
  }

  setLoading(true);
  setStatus("正在查询本机进程...");

  try {
    const response = await fetch(`/api/processes?${params.toString()}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "查询失败");
    }

    const nextItems = data.items || [];
    const nextGroups = groupProcesses(nextItems);
    state.items = nextItems;
    state.expandedGroups = new Set(
      [...state.expandedGroups].filter((groupKey) => nextGroups.some((group) => group.groupKey === groupKey))
    );
    state.currentPage = 1;
    renderResults(state.items);
    setStatus(`已加载 ${nextGroups.length} 组 / ${state.items.length} 个进程`);
  } catch (error) {
    renderEmpty("查询失败，请稍后再试。");
    setStatus(error.message || "查询失败");
  } finally {
    setLoading(false);
  }
}

async function killProcess(pid) {
  setLoading(true);
  setStatus(`正在结束 PID ${pid}...`);

  try {
    const response = await fetch(`/api/processes/${pid}/kill`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      }
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "结束进程失败");
    }

    setStatus(`PID ${pid} 已结束`);
    await fetchProcesses();
  } catch (error) {
    setStatus(error.message || "结束进程失败");
  } finally {
    setLoading(false);
    closeKillModal();
  }
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  fetchProcesses();
});

elements.resetBtn.addEventListener("click", () => {
  elements.nameInput.value = "";
  elements.pidInput.value = "";
  elements.portInput.value = "";
  state.currentPage = 1;
  fetchProcesses();
});

elements.resultsBody.addEventListener("click", (event) => {
  const toggleButton = event.target.closest("button[data-action='toggle-group']");
  if (toggleButton) {
    toggleGroup(toggleButton.dataset.groupKey);
    return;
  }

  const groupRow = event.target.closest("tr[data-group-key]");
  if (groupRow) {
    toggleGroup(groupRow.dataset.groupKey);
    return;
  }

  const button = event.target.closest("button[data-action='kill']");
  if (!button) {
    return;
  }

  const pid = Number(button.dataset.pid);
  const item = state.items.find((row) => row.pid === pid);
  if (item) {
    openKillModal(item);
  }
});

elements.cancelKillBtn.addEventListener("click", closeKillModal);
elements.killModal.addEventListener("click", (event) => {
  if (event.target === elements.killModal) {
    closeKillModal();
  }
});

elements.confirmKillBtn.addEventListener("click", () => {
  if (!state.killTarget) {
    return;
  }

  killProcess(state.killTarget.pid);
});

elements.pageSizeSelect.addEventListener("change", () => {
  // 切换分页大小后回到第一页，避免落在空页。
  state.pageSize = elements.pageSizeSelect.value === "all"
    ? "all"
    : Number(elements.pageSizeSelect.value);
  state.currentPage = 1;
  renderResults(state.items);
  setStatus(`分页已切换为每页 ${elements.pageSizeSelect.value === "all" ? "全部" : elements.pageSizeSelect.value} 条`);
});

elements.prevPageBtn.addEventListener("click", () => {
  if (state.currentPage <= 1) {
    return;
  }

  state.currentPage -= 1;
  renderResults(state.items);
});

elements.nextPageBtn.addEventListener("click", () => {
  const { totalPages } = getPagedItems(groupProcesses(state.items));
  if (state.currentPage >= totalPages) {
    return;
  }

  state.currentPage += 1;
  renderResults(state.items);
});

elements.themeToggleBtn.addEventListener("click", () => {
  const nextTheme = state.theme === "day" ? "night" : "day";
  window.localStorage.setItem("cat-port-theme", nextTheme);
  applyTheme(nextTheme, "manual");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeKillModal();
  }
});

initTheme();

// 页面初始化时默认展示全部进程，省得用户先点一下搜索。
fetchProcesses();
