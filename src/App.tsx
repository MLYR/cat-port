import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type ProcessItem = {
  pid: number;
  name: string;
  commandLine: string;
  executablePath: string;
  parentPid: number;
  ports: number[];
};

type ProcessGroup = {
  groupKey: string;
  name: string;
  items: ProcessItem[];
  count: number;
  ports: string[];
  primaryItem: ProcessItem;
};

type SearchFilters = {
  name: string;
  pid: string;
  port: string;
};

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

function getAutoThemeByTime() {
  const hour = new Date().getHours();
  return hour >= 6 && hour < 18 ? "day" : "night";
}

function getProcessName(item: ProcessItem) {
  return item.name || "未知进程";
}

function getGroupKey(item: ProcessItem) {
  return getProcessName(item).toLocaleLowerCase();
}

function getPathText(item: ProcessItem) {
  return item.executablePath || item.commandLine || "未获取到路径";
}

function groupProcesses(items: ProcessItem[]) {
  const groups: ProcessGroup[] = [];
  const groupsByKey = new Map<string, { name: string; items: ProcessItem[]; ports: string[]; portSet: Set<string> }>();

  items.forEach((item) => {
    const groupKey = getGroupKey(item);
    let group = groupsByKey.get(groupKey);

    // 同名进程合并成一个可展开组，分页时只按组计数。
    if (!group) {
      group = {
        name: getProcessName(item),
        items: [],
        ports: [],
        portSet: new Set()
      };
      groupsByKey.set(groupKey, group);
      groups.push({
        groupKey,
        name: group.name,
        items: group.items,
        count: 0,
        ports: group.ports,
        primaryItem: item
      });
    }

    group.items.push(item);
    item.ports.forEach((port) => {
      const portKey = String(port);
      if (!group?.portSet.has(portKey)) {
        group?.portSet.add(portKey);
        group?.ports.push(portKey);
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

function getPageSize(pageSize: number | "all", totalItems: number) {
  if (pageSize === "all") {
    return totalItems || 1;
  }

  return pageSize;
}

function getPagedItems<T>(items: T[], pageSize: number | "all", currentPage: number) {
  const resolvedPageSize = getPageSize(pageSize, items.length);
  const totalPages = Math.max(1, Math.ceil(items.length / resolvedPageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * resolvedPageSize;
  const endIndex = startIndex + resolvedPageSize;

  return {
    currentPage: safePage,
    totalPages,
    pageItems: items.slice(startIndex, endIndex)
  };
}

async function queryProcesses(filters: SearchFilters) {
  const pid = filters.pid.trim();
  const port = filters.port.trim();

  if (!isTauriRuntime()) {
    const params = new URLSearchParams();
    const name = filters.name.trim();

    if (name) {
      params.set("name", name);
    }
    if (pid) {
      params.set("pid", pid);
    }
    if (port) {
      params.set("port", port);
    }

    const response = await fetch(`/api/processes?${params.toString()}`);
    if (!response.ok) {
      const payload = await response.json().catch(() => ({ message: "查询失败" }));
      throw new Error(typeof payload.message === "string" ? payload.message : "查询失败");
    }

    return response.json() as Promise<ProcessItem[]>;
  }

  return invoke<ProcessItem[]>("list_processes", {
    filters: {
      name: filters.name.trim(),
      pid: pid ? Number(pid) : null,
      port: port ? Number(port) : null
    }
  });
}

async function killProcess(pid: number) {
  if (!isTauriRuntime()) {
    const response = await fetch("/api/processes/kill", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ pid })
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({ message: "结束进程失败" }));
      throw new Error(typeof payload.message === "string" ? payload.message : "结束进程失败");
    }

    return response.json() as Promise<{ ok: boolean; pid: number }>;
  }

  return invoke<{ ok: boolean; pid: number }>("kill_process", { pid });
}

function isTauriRuntime() {
  return typeof window !== "undefined" && !!window.__TAURI_INTERNALS__;
}

function App() {
  const [items, setItems] = useState<ProcessItem[]>([]);
  const [filters, setFilters] = useState<SearchFilters>({ name: "", pid: "", port: "" });
  const [statusText, setStatusText] = useState("准备就绪");
  const [theme, setTheme] = useState<"day" | "night">("night");
  const [themeSource, setThemeSource] = useState<"auto" | "manual">("auto");
  const [pageSize, setPageSize] = useState<number | "all">(20);
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [killTarget, setKillTarget] = useState<ProcessItem | null>(null);
  const [isDesktopRuntime, setIsDesktopRuntime] = useState(false);

  const groups = useMemo(() => groupProcesses(items), [items]);
  const paged = useMemo(() => getPagedItems(groups, pageSize, currentPage), [groups, pageSize, currentPage]);

  useEffect(() => {
    setIsDesktopRuntime(isTauriRuntime());
  }, []);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("cat-port-theme");
    if (savedTheme === "day" || savedTheme === "night") {
      setTheme(savedTheme);
      setThemeSource("manual");
      return;
    }

    setTheme(getAutoThemeByTime());
    setThemeSource("auto");
  }, []);

  useEffect(() => {
    document.body.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setKillTarget(null);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  async function loadProcesses(nextFilters = filters) {
    setLoading(true);
    setStatusText(isTauriRuntime() ? "正在查询本机进程..." : "正在通过本地 Dev API 查询进程...");

    try {
      const nextItems = await queryProcesses(nextFilters);
      const nextGroups = groupProcesses(nextItems);

      setItems(nextItems);
      setExpandedGroups((previous) => {
        const validGroupKeys = new Set(nextGroups.map((group) => group.groupKey));
        return new Set([...previous].filter((groupKey) => validGroupKeys.has(groupKey)));
      });
      setCurrentPage(1);
      setStatusText(`已加载 ${nextGroups.length} 组 / ${nextItems.length} 个进程`);
    } catch (error) {
      setItems([]);
      setStatusText(error instanceof Error ? error.message : "查询失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProcesses().catch(() => {
      // 初始化失败时提示已由 loadProcesses 写入，这里不重复处理。
    });
    // 页面初始化时默认展示全部进程，省得用户先点一下搜索。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const themeHint = themeSource === "auto"
    ? `跟随当前时间：${theme === "day" ? "白天模式" : "夜间模式"}`
    : `手动切换：${theme === "day" ? "白天模式" : "夜间模式"}`;

  const pageInfo = groups.length ? `第 ${paged.currentPage} / ${paged.totalPages} 页` : "第 0 / 0 页";

  function toggleGroup(groupKey: string) {
    setExpandedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        // 展开状态独立保存，翻页后再回来还能保持当前视图。
        next.add(groupKey);
      }
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadProcesses();
  }

  async function handleReset() {
    const nextFilters = { name: "", pid: "", port: "" };
    setFilters(nextFilters);
    await loadProcesses(nextFilters);
  }

  async function handleKillConfirm() {
    if (!killTarget) {
      return;
    }

    setLoading(true);
    setStatusText(`正在结束 PID ${killTarget.pid}...`);

    try {
      await killProcess(killTarget.pid);
      setStatusText(`PID ${killTarget.pid} 已结束`);
      setKillTarget(null);
      await loadProcesses();
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "结束进程失败");
      setKillTarget(null);
      setLoading(false);
    }
  }

  return (
    <>
      <div className="backdrop"></div>
      <main className="shell">
        <div className="topbar">
          <div className="theme-hint">{themeHint}</div>
          <button
            className="ghost theme-toggle"
            type="button"
            onClick={() => {
              const nextTheme = theme === "day" ? "night" : "day";
              window.localStorage.setItem("cat-port-theme", nextTheme);
              setTheme(nextTheme);
              setThemeSource("manual");
            }}
          >
            {theme === "day" ? "切到夜间" : "切到白天"}
          </button>
        </div>

        <section className="hero card">
          <div className="hero-copy">
            <p className="eyebrow">LOCAL PROCESS CONSOLE</p>
            <h1>系统进程搜索</h1>
            <p className="lede">
              按进程名、PID、监听端口快速定位本机进程，支持安全确认后结束进程。
            </p>
          </div>
          <div className="hero-stats">
            <div className="stat">
              <span className="stat-label">运行环境</span>
              <strong>Windows + Tauri</strong>
            </div>
            <div className="stat">
              <span className="stat-label">端口匹配</span>
              <strong>Listening only</strong>
            </div>
          </div>
        </section>

        <section className="card panel">
          <form className="filters" onSubmit={handleSubmit}>
            <label>
              <span>进程名</span>
              <input
                type="text"
                placeholder="例如: chrome"
                autoComplete="off"
                value={filters.name}
                onChange={(event) => setFilters((previous) => ({ ...previous, name: event.target.value }))}
              />
            </label>
            <label>
              <span>PID</span>
              <input
                type="number"
                min="1"
                step="1"
                placeholder="例如: 1234"
                value={filters.pid}
                onChange={(event) => setFilters((previous) => ({ ...previous, pid: event.target.value }))}
              />
            </label>
            <label>
              <span>端口</span>
              <input
                type="number"
                min="1"
                step="1"
                placeholder="例如: 3000"
                value={filters.port}
                onChange={(event) => setFilters((previous) => ({ ...previous, port: event.target.value }))}
              />
            </label>
            <div className="actions">
              <button className="primary" type="submit" disabled={loading}>搜索</button>
              <button className="ghost" type="button" disabled={loading} onClick={() => void handleReset()}>重置</button>
            </div>
          </form>

          <div className="statusbar">
            <div>
              <span className="status-label">结果</span>
              <strong>{groups.length}</strong>
            </div>
            <div className="pager-config">
              <label className="pager-label" htmlFor="pageSizeSelect">每页显示</label>
              <select
                id="pageSizeSelect"
                value={String(pageSize)}
                disabled={loading}
                onChange={(event) => {
                  const nextValue = event.target.value === "all" ? "all" : Number(event.target.value);
                  setPageSize(nextValue);
                  setCurrentPage(1);
                  setStatusText(`分页已切换为每页 ${event.target.value === "all" ? "全部" : event.target.value} 条`);
                }}
              >
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
                <option value="100">100</option>
                <option value="all">全部</option>
              </select>
            </div>
            <div className="status-text">{statusText}</div>
          </div>
          {!isDesktopRuntime ? (
            <div className="status-inline muted">
              当前页面运行在普通浏览器 Dev 模式，已自动通过 Vite 本地 API 读取进程数据。
              如果要联调 Tauri 桌面壳，再用 `npm run tauri:dev` 启动桌面版。
            </div>
          ) : null}
        </section>

        <section className="card table-card">
          <div className="table-head">
            <h2>匹配结果</h2>
            <p>支持按名称、PID 和监听端口同时筛选，条件之间是 AND 关系。</p>
          </div>

          <div className="pager-bar">
            <button
              className="ghost tiny"
              type="button"
              disabled={loading || paged.currentPage <= 1 || groups.length === 0}
              onClick={() => setCurrentPage((previous) => Math.max(1, previous - 1))}
            >
              上一页
            </button>
            <div className="page-info">{pageInfo}</div>
            <button
              className="ghost tiny"
              type="button"
              disabled={loading || paged.currentPage >= paged.totalPages || groups.length === 0}
              onClick={() => setCurrentPage((previous) => Math.min(paged.totalPages, previous + 1))}
            >
              下一页
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>进程</th>
                  <th>PID</th>
                  <th>监听端口</th>
                  <th>路径 / 命令行</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {groups.length === 0 ? (
                  <tr className="empty-row">
                    <td colSpan={5}>没有匹配结果，换个条件试试吧。</td>
                  </tr>
                ) : (
                  paged.pageItems.map((group) => {
                    const isExpanded = expandedGroups.has(group.groupKey);
                    const isMulti = group.count > 1;

                    return (
                      <React.Fragment key={group.groupKey}>
                        <tr
                          className={`group-row${isMulti ? " is-collapsible" : ""}${isExpanded ? " is-expanded" : ""}`}
                          onClick={() => {
                            if (isMulti) {
                              toggleGroup(group.groupKey);
                            }
                          }}
                        >
                          <td>
                            <div className="group-title">
                              {isMulti ? (
                                <button
                                  className="tree-toggle"
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    toggleGroup(group.groupKey);
                                  }}
                                >
                                  {isExpanded ? "▾" : "▸"}
                                </button>
                              ) : (
                                <span className="tree-placeholder" aria-hidden="true"></span>
                              )}
                              <div>
                                <strong>{isMulti ? `${group.name} (${group.count})` : group.name}</strong>
                                <div className="muted">
                                  {isMulti
                                    ? `共 ${group.count} 个同名进程，展开后查看 PID、端口和路径`
                                    : `Parent PID: ${group.primaryItem.parentPid}`}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>{isMulti ? <span className="muted">多个</span> : group.primaryItem.pid}</td>
                          <td>
                            {group.ports.length ? (
                              <div className="chips">
                                {group.ports.map((port) => (
                                  <span className={`chip${isMulti ? " chip-grouped" : ""}`} key={`${group.groupKey}-${port}`}>
                                    {port}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="muted">无监听端口</span>
                            )}
                          </td>
                          <td>
                            <div className="muted">
                              {isMulti ? `首个路径：${getPathText(group.primaryItem)}` : getPathText(group.primaryItem)}
                            </div>
                          </td>
                          <td>
                            {isMulti ? (
                              <span className="muted">展开后可结束单个进程</span>
                            ) : (
                              <div className="row-actions">
                                <button
                                  className="danger tiny"
                                  type="button"
                                  disabled={loading}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setKillTarget(group.primaryItem);
                                  }}
                                >
                                  结束
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        {isMulti && isExpanded ? group.items.map((item) => (
                          <tr className="child-row" key={`${group.groupKey}-${item.pid}`}>
                            <td>
                              <div className="child-title">
                                <span className="child-marker" aria-hidden="true"></span>
                                <div>
                                  <strong>{getProcessName(item)}</strong>
                                  <div className="muted">Parent PID: {item.parentPid}</div>
                                </div>
                              </div>
                            </td>
                            <td>{item.pid}</td>
                            <td>
                              {item.ports.length ? (
                                <div className="chips">
                                  {item.ports.map((port) => (
                                    <span className="chip" key={`${item.pid}-${port}`}>{port}</span>
                                  ))}
                                </div>
                              ) : (
                                <span className="muted">无监听端口</span>
                              )}
                            </td>
                            <td><div className="muted">{getPathText(item)}</div></td>
                            <td>
                              <div className="row-actions">
                                <button
                                  className="danger tiny"
                                  type="button"
                                  disabled={loading}
                                  onClick={() => setKillTarget(item)}
                                >
                                  结束
                                </button>
                              </div>
                            </td>
                          </tr>
                        )) : null}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <div
        className={`modal${killTarget ? "" : " hidden"}`}
        aria-hidden={killTarget ? "false" : "true"}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setKillTarget(null);
          }
        }}
      >
        <div className="modal-card">
          <p className="modal-title">确认结束进程</p>
          <p className="modal-body">
            {killTarget
              ? `确认结束 ${getProcessName(killTarget)} (PID ${killTarget.pid}) 吗？这会直接调用本机 Stop-Process。`
              : ""}
          </p>
          <div className="modal-actions">
            <button className="ghost" type="button" onClick={() => setKillTarget(null)}>取消</button>
            <button className="danger" type="button" disabled={loading} onClick={() => void handleKillConfirm()}>
              确定结束
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export default App;
