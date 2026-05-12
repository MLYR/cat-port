# 猫港进程管家

一个运行在 Windows 本机上的进程搜索工具，既可以通过浏览器网页使用，也可以作为桌面程序运行。

它的核心能力是：

- 按进程名称搜索
- 按 PID 搜索
- 按监听端口搜索
- 查看进程基础信息
- 在确认后结束指定进程

当前项目已经支持两种使用形态：

- 本地网页版
- Windows 桌面版 `exe`

---

## 功能特性

- 仅监听 `127.0.0.1`，默认不对外暴露
- 支持按进程名、PID、监听端口组合查询
- 页面默认打开即展示全部进程
- 支持分页浏览和每页条数切换
- 支持白天 / 夜间主题切换
- 默认根据当前时间自动切换主题
- 展示监听端口、路径、命令行、父进程 PID
- 支持确认弹窗后结束进程
- 支持 Electron 桌面版运行
- 支持生成绿色单文件版和安装包版 `exe`

---

## 技术栈

- Node.js
- Express
- PowerShell
- Electron
- 原生 HTML / CSS / JavaScript
- Python（仅用于生成打包图标资源）

---

## 运行环境

### 基础环境

- Windows 10 / Windows 11
- Node.js 18+
- PowerShell 5.1+ 或 PowerShell 7+

### 打包环境

- Python 3.11+（用于生成图标和安装资源）
- 已安装 npm 依赖

说明：

- 当前开发环境已验证 `Node.js 22`
- Java 程序相关编译不涉及本项目

---

## 安装依赖

```bash
npm install
```

---

## 本地网页版启动

执行：

```bash
npm start
```

启动后访问：

```text
http://127.0.0.1:3000
```

开发模式与普通启动当前一致：

```bash
npm run dev
```

---

## 桌面版启动

本项目已经接入 Electron，可以作为 Windows 桌面程序运行。

执行：

```bash
npm run desktop
```

说明：

- 会自动启动内嵌本地服务
- 会直接打开桌面窗口
- 不需要手动再开浏览器

---

## 打包说明

### 1. 构建桌面程序目录

执行：

```bash
npm run build:win
```

该命令会生成桌面程序目录：

```text
release/win-unpacked/
```

其中主程序是：

```text
release/win-unpacked/猫港进程管家.exe
```

这是目前最稳定、最完整的桌面版运行文件。

### 2. 生成可分发 exe

执行：

```bash
npm run dist:win
```

该命令会完成：

1. 生成 Electron 桌面程序目录
2. 使用本地封装脚本生成单文件绿色版
3. 使用本地封装脚本生成安装包版
4. 对生成产物执行后处理

当前产物目录：

```text
release/
```

主要产物：

- `release/win-unpacked/猫港进程管家.exe`
- `release/CatPort-Portable-1.0.0.exe`
- `release/CatPort-Setup-1.0.0.exe`

---

## 产物说明

### 1. 桌面主程序

```text
release/win-unpacked/猫港进程管家.exe
```

特点：

- 最稳定
- 资源最完整
- 适合本机直接使用
- 解压目录方式运行

### 2. 绿色单文件版

```text
release/CatPort-Portable-1.0.0.exe
```

特点：

- 单个 `exe`
- 双击后自解压到临时目录运行
- 关闭后不依赖固定安装目录
- 适合 U 盘携带或临时分发

### 3. 安装包版

```text
release/CatPort-Setup-1.0.0.exe
```

特点：

- 单个安装 `exe`
- 安装到 `%LOCALAPPDATA%\Programs\CatPortDesktop`
- 自动创建桌面快捷方式
- 自动创建开始菜单快捷方式

---

## 使用方式

1. 打开网页或桌面程序。
2. 页面默认自动加载全部进程。
3. 输入进程名称、PID、端口中的任意一项或多项。
4. 点击“搜索”查看匹配结果。
5. 通过分页按钮或“每页显示”切换浏览结果。
6. 如需结束某个进程，点击“结束”按钮。
7. 在确认弹窗中再次确认后执行结束操作。

说明：

- 多个搜索条件之间是 `AND` 关系
- 端口搜索仅匹配“监听中的端口”
- 白天 / 夜间主题可以手动切换
- 默认主题会按当前时间自动判断

---

## API 说明

### 健康检查

`GET /api/health`

返回示例：

```json
{
  "ok": true
}
```

### 查询进程

`GET /api/processes`

查询参数：

- `name`：进程名关键字
- `pid`：进程 PID
- `port`：监听端口

示例：

```text
/api/processes?name=chrome
/api/processes?pid=1234
/api/processes?port=3000
/api/processes?name=node&port=3000
```

返回示例：

```json
{
  "count": 1,
  "items": [
    {
      "pid": 36576,
      "name": "chrome.exe",
      "commandLine": "\"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe\" --restart",
      "executablePath": "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "parentPid": 27432,
      "ports": [9222]
    }
  ]
}
```

### 结束进程

`POST /api/processes/:pid/kill`

示例：

```text
POST /api/processes/1234/kill
```

返回示例：

```json
{
  "ok": true,
  "pid": 1234
}
```

---

## 项目结构

```text
cat-port/
├─ build/                     # 打包图标与安装资源
├─ electron/                  # Electron 主进程
├─ public/                    # 前端静态页面
│  ├─ app.js
│  ├─ index.html
│  └─ styles.css
├─ release/                   # 打包输出目录
├─ scripts/                   # 资源生成 / 打包辅助脚本
├─ package.json
├─ package-lock.json
├─ README.md
└─ server.js
```

---

## 关键脚本说明

### `server.js`

负责：

- 启动 Express 服务
- 查询系统进程
- 查询监听端口
- 提供结束进程接口
- 兼容网页模式与 Electron 模式复用

### `electron/main.js`

负责：

- 启动桌面窗口
- 启动本地内嵌服务
- 加载本地页面

### `scripts/generate-assets.py`

负责：

- 生成应用图标
- 生成安装资源图

### `scripts/build-iexpress.js`

负责：

- 将 `win-unpacked` 桌面程序封装为绿色版 `exe`
- 将 `win-unpacked` 桌面程序封装为安装包版 `exe`

### `scripts/postpack-win.js`

负责：

- 对部分 Windows 产物做后处理
- 尝试补充图标 / 版本信息资源

---

## 实现原理

后端通过 PowerShell 获取：

- `Win32_Process` 进程信息
- `Get-NetTCPConnection -State Listen` 监听端口信息

然后在服务端完成：

- 进程信息归一化
- 端口映射
- 条件过滤
- JSON 返回

前端通过静态页面完成：

- 搜索条件输入
- 默认全量加载
- 分页展示
- 主题切换
- 结束进程确认交互

桌面端通过 Electron 把本地网页包装成桌面窗口。

---

## 当前已知限制

- 项目当前仅支持 Windows
- 进程结束操作底层使用 `Stop-Process -Force`，请谨慎使用
- 某些系统级进程可能因为权限不足无法结束
- 某些进程的路径或命令行可能为空，这是系统返回限制
- 当前标准 `electron-builder` 的在线 NSIS 打包链在该环境下受网络影响较大
- 因此当前安装包和绿色版采用了本地离线封装方案

换句话说：

- 功能是可用的
- 桌面版是可交付的
- 产物已经可以分发
- 只是“标准 Electron Builder 在线安装链”在当前环境里不够稳

---

## 常用命令

```bash
npm install
npm start
npm run dev
npm run desktop
npm run build:win
npm run dist:win
python scripts/generate-assets.py
```

---

## 验证建议

开发完成后建议至少验证以下内容：

1. 本地网页是否可打开
2. 默认是否自动展示全部进程
3. 按进程名 / PID / 端口搜索是否正确
4. 分页与每页数量切换是否正常
5. 白天 / 夜间主题切换是否正常
6. 结束进程确认弹窗是否正常
7. 桌面版是否能正常启动
8. 绿色版 `exe` 是否可运行
9. 安装包 `exe` 是否可安装并创建快捷方式

---

## 后续可扩展方向

- 增加 CPU、内存占用等实时指标
- 增加排序能力
- 增加自动刷新
- 增加管理员权限提示
- 增加进程详情弹窗
- 增加导出进程结果
- 增加局域网访问和认证能力
- 增加标准签名版安装包

---

## License

当前仓库未单独声明许可证。

如果后续需要开源发布，建议补充：

- `LICENSE`
- 作者信息
- 版本发布说明
