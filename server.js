const express = require("express");
const { execFile } = require("node:child_process");
const path = require("node:path");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const DEFAULT_PORT = Number(process.env.PORT || 3000);
const DEFAULT_HOST = "127.0.0.1";

async function runPowerShell(script) {
  const { stdout, stderr } = await execFileAsync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
    {
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024
    }
  );

  if (stderr && stderr.trim()) {
    throw new Error(stderr.trim());
  }

  return stdout.trim();
}

async function loadProcessSnapshot() {
  const script = [
    "$processes = @(Get-CimInstance Win32_Process | Select-Object ProcessId, Name, CommandLine, ExecutablePath, ParentProcessId)",
    "$listeners = @()",
    "try {",
    "  $listeners = @(Get-NetTCPConnection -State Listen | Select-Object LocalPort, OwningProcess)",
    "} catch {",
    "  $listeners = @()",
    "}",
    "[PSCustomObject]@{ processes = $processes; listeners = $listeners } | ConvertTo-Json -Depth 4 -Compress"
  ].join("\n");

  const raw = await runPowerShell(script);
  if (!raw) {
    return { processes: [], listeners: [] };
  }

  const data = JSON.parse(raw);
  return {
    processes: Array.isArray(data.processes) ? data.processes : (data.processes ? [data.processes] : []),
    listeners: Array.isArray(data.listeners) ? data.listeners : (data.listeners ? [data.listeners] : [])
  };
}

function normalizeProcess(processItem, portLookup) {
  const pid = Number(processItem.ProcessId);
  const ports = Array.from(portLookup.get(pid) || []).sort((a, b) => a - b);

  return {
    pid,
    name: processItem.Name || "",
    commandLine: processItem.CommandLine || "",
    executablePath: processItem.ExecutablePath || "",
    parentPid: Number(processItem.ParentProcessId || 0),
    ports
  };
}

function buildPortLookup(listeners) {
  const lookup = new Map();

  for (const item of listeners) {
    const pid = Number(item.OwningProcess);
    const port = Number(item.LocalPort);

    if (!Number.isFinite(pid) || !Number.isFinite(port)) {
      continue;
    }

    if (!lookup.has(pid)) {
      lookup.set(pid, new Set());
    }

    lookup.get(pid).add(port);
  }

  return lookup;
}

function matchesProcess(processItem, filters) {
  if (filters.pid != null && processItem.pid !== filters.pid) {
    return false;
  }

  if (filters.port != null && !processItem.ports.includes(filters.port)) {
    return false;
  }

  if (filters.name) {
    const needle = filters.name.toLowerCase();
    const haystack = [
      processItem.name,
      processItem.commandLine,
      processItem.executablePath
    ].join(" ").toLowerCase();

    if (!haystack.includes(needle)) {
      return false;
    }
  }

  return true;
}

function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, "public")));

  app.get("/api/processes", async (req, res) => {
    try {
      const name = String(req.query.name || "").trim();
      const pid = String(req.query.pid || "").trim();
      const port = String(req.query.port || "").trim();

      const filters = {
        name,
        pid: pid ? Number(pid) : null,
        port: port ? Number(port) : null
      };

      if (pid && !Number.isInteger(filters.pid)) {
        return res.status(400).json({ error: "pid must be an integer" });
      }

      if (port && !Number.isInteger(filters.port)) {
        return res.status(400).json({ error: "port must be an integer" });
      }

      const snapshot = await loadProcessSnapshot();
      const portLookup = buildPortLookup(snapshot.listeners);
      const processes = snapshot.processes.map((item) => normalizeProcess(item, portLookup));
      const items = processes
        .filter((item) => matchesProcess(item, filters))
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN") || a.pid - b.pid);

      return res.json({
        count: items.length,
        items
      });
    } catch (error) {
      return res.status(500).json({
        error: error.message || "Failed to query processes"
      });
    }
  });

  app.post("/api/processes/:pid/kill", async (req, res) => {
    try {
      const pid = Number(req.params.pid);
      if (!Number.isInteger(pid) || pid <= 0) {
        return res.status(400).json({ error: "pid must be a positive integer" });
      }

      const script = `Stop-Process -Id ${pid} -Force -ErrorAction Stop`;
      await runPowerShell(script);

      return res.json({
        ok: true,
        pid
      });
    } catch (error) {
      const message = String(error.message || error);

      if (message.includes("Cannot find a process with the process identifier")) {
        return res.status(404).json({ error: "Process does not exist" });
      }

      return res.status(500).json({
        error: message || "Failed to kill process"
      });
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  return app;
}

function startServer(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const port = options.port != null ? Number(options.port) : DEFAULT_PORT;
  const app = createApp();

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === "object" && address ? address.port : port;

      resolve({
        app,
        server,
        host,
        port: actualPort,
        url: `http://${host}:${actualPort}`
      });
    });

    server.on("error", reject);
  });
}

if (require.main === module) {
  startServer()
    .then(({ url }) => {
      console.log(`cat-port running at ${url}`);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = {
  createApp,
  startServer
};
