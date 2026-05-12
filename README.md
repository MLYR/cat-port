# 猫港进程管家

一个运行在 Windows 本机上的进程查询桌面工具，当前技术栈已迁移为：

- React
- TypeScript
- Vite
- Tauri v2

核心能力：

- 默认展示全部进程
- 按进程名、PID、监听端口搜索
- 同名进程分组折叠显示
- 分页只按顶层分组计数
- 白天 / 夜间主题切换
- 确认后结束单个进程

## 当前技术栈

### 前端

- React 19
- TypeScript
- Vite

### 桌面端

- Tauri v2
- Rust

### 系统能力

- PowerShell
- `Win32_Process`
- `Get-NetTCPConnection -State Listen`
- `Stop-Process -Force`

## 项目结构

```text
cat-port/
├─ build/                     # 图标和打包资源
├─ scripts/                   # 资源辅助脚本
├─ src/                       # React 前端
│  ├─ App.tsx
│  ├─ main.tsx
│  └─ styles.css
├─ src-tauri/                 # Tauri / Rust 桌面端
│  ├─ capabilities/
│  ├─ src/
│  ├─ Cargo.toml
│  └─ tauri.conf.json
├─ index.html
├─ package.json
├─ package-lock.json
├─ tsconfig.json
├─ tsconfig.node.json
├─ vite.config.ts
└─ README.md
```

## 开发环境要求

### 前端

- Node.js 18+
- npm

### Tauri / Rust

- Rust
- Cargo
- Microsoft C++ Build Tools（MSVC）
- WebView2 Runtime

说明：

- 当前仓库代码已经切到 Tauri 结构
- 如果本机没装 Rust / Cargo，则无法在本机完成 Tauri 编译

## 安装依赖

```bash
npm install
```

## 前端开发

```bash
npm run dev
```

默认地址：

```text
http://localhost:1420
```

说明：

- `npm run dev` 现在可以直接读取本机真实进程数据，不再只是纯页面预览
- Vite 开发服务器会在本机 `127.0.0.1` 上提供进程查询和结束进程接口
- 这个模式适合前端联调、快速验证查询和分页、调试同名进程分组展示

## Tauri 桌面开发

```bash
npm run tauri:dev
```

说明：

- 会先启动 Vite dev server
- 再启动 Tauri 桌面窗口
- 这个模式用于联调桌面窗口、Tauri 命令调用链和最终桌面行为

## 生产构建

### 构建前端

```bash
npm run build
```

### 构建桌面程序

```bash
npm run tauri:build
```

## 功能说明

### 进程查询

当前有两条调用链：

- 浏览器 Dev 模式：前端调用 Vite 本地开发接口
- Tauri 桌面模式：前端通过 Tauri `invoke` 调用 Rust 命令

两种模式都支持：

- `list_processes`
- `kill_process`

### 搜索规则

- `name`：匹配进程名、命令行、可执行路径
- `pid`：精确匹配
- `port`：只匹配监听端口
- 多个条件之间是 AND 关系

### 分组规则

- 同名进程会自动合并成一组
- 展开后显示子进程明细
- 子项不计入分页数

## 已知限制

- 当前只支持 Windows
- 结束进程底层使用 `Stop-Process -Force`，请谨慎使用
- 某些系统级进程可能因权限不足无法结束
- 某些进程路径或命令行可能为空，这是系统返回限制
- 如果机器未安装 Rust / Cargo，则本地无法完成 Tauri 编译验证

## 迁移说明

当前项目已经不再使用以下旧技术路线：

- Express 本地 HTTP 服务
- Electron 桌面壳
- `public/` 原生静态页面入口

现在统一切换到：

- React + TypeScript + Vite 前端
- Tauri v2 桌面容器
- Rust 命令层调用 PowerShell 获取系统进程信息

## 常用命令

```bash
npm install
npm run dev
npm run build
npm run tauri
npm run tauri:dev
npm run tauri:build
python scripts/generate-assets.py
```
