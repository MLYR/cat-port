import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

type ProcessFilters = {
  name: string;
  pid: number | null;
  port: number | null;
};

type ProcessItem = {
  pid: number;
  name: string;
  commandLine: string;
  executablePath: string;
  parentPid: number;
  ports: number[];
};

type RawProcess = {
  ProcessId?: number;
  Name?: string;
  CommandLine?: string;
  ExecutablePath?: string;
  ParentProcessId?: number;
};

type RawListener = {
  LocalPort?: number;
  OwningProcess?: number;
};

type Snapshot = {
  processes: RawProcess[];
  listeners: RawListener[];
};

const execFileAsync = promisify(execFile);

async function runPowerShell(script: string) {
  const { stdout, stderr } = await execFileAsync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
    { maxBuffer: 20 * 1024 * 1024 }
  );

  const errorText = stderr.trim();
  if (errorText) {
    throw new Error(errorText);
  }

  return stdout.trim();
}

function parseArray<T>(value: unknown) {
  if (!value) {
    return [] as T[];
  }

  return Array.isArray(value) ? value as T[] : [value as T];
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
    return {
      processes: [],
      listeners: []
    } as Snapshot;
  }

  const value = JSON.parse(raw) as { processes?: unknown; listeners?: unknown };
  return {
    processes: parseArray<RawProcess>(value.processes),
    listeners: parseArray<RawListener>(value.listeners)
  } as Snapshot;
}

function buildPortLookup(listeners: RawListener[]) {
  const lookup = new Map<number, Set<number>>();

  listeners.forEach((listener) => {
    if (!listener.OwningProcess || !listener.LocalPort) {
      return;
    }

    const ports = lookup.get(listener.OwningProcess) ?? new Set<number>();
    ports.add(listener.LocalPort);
    lookup.set(listener.OwningProcess, ports);
  });

  return lookup;
}

function normalizeProcess(process: RawProcess, portLookup: Map<number, Set<number>>) {
  if (!process.ProcessId) {
    return null;
  }

  return {
    pid: process.ProcessId,
    name: process.Name ?? "",
    commandLine: process.CommandLine ?? "",
    executablePath: process.ExecutablePath ?? "",
    parentPid: process.ParentProcessId ?? 0,
    ports: [...(portLookup.get(process.ProcessId) ?? new Set<number>())]
  } as ProcessItem;
}

function matchesProcess(process: ProcessItem, filters: ProcessFilters) {
  if (filters.pid !== null && process.pid !== filters.pid) {
    return false;
  }

  if (filters.port !== null && !process.ports.includes(filters.port)) {
    return false;
  }

  if (filters.name.trim()) {
    const needle = filters.name.trim().toLowerCase();
    const haystack = `${process.name} ${process.commandLine} ${process.executablePath}`.toLowerCase();
    return haystack.includes(needle);
  }

  return true;
}

async function queryProcesses(filters: ProcessFilters) {
  const snapshot = await loadProcessSnapshot();
  const portLookup = buildPortLookup(snapshot.listeners);

  return snapshot.processes
    .map((process) => normalizeProcess(process, portLookup))
    .filter((process): process is ProcessItem => !!process)
    .filter((process) => matchesProcess(process, filters))
    .sort((left, right) => {
      return left.name.toLowerCase().localeCompare(right.name.toLowerCase()) || left.pid - right.pid;
    });
}

async function killProcess(pid: number) {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error("pid must be a positive integer");
  }

  try {
    await runPowerShell(`Stop-Process -Id ${pid} -Force -ErrorAction Stop`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to kill process";
    if (message.includes("Cannot find a process with the process identifier")) {
      throw new Error("Process does not exist");
    }
    throw error;
  }

  return { ok: true, pid };
}

function readJsonBody(req: NodeJS.ReadableStream) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const chunks: Buffer[] = [];

    req.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    });
    req.on("end", () => {
      try {
        const body = Buffer.concat(chunks).toString("utf8").trim();
        resolve(body ? JSON.parse(body) as Record<string, unknown> : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body: string): void;
}, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function createDevProcessPlugin(): Plugin {
  return {
    name: "cat-port-dev-process-api",
    configureServer(server) {
      // 让 `npm run dev` 也能通过本机 Vite 服务访问真实进程数据。
      server.middlewares.use("/api/processes", async (req, res, next) => {
        try {
          if (req.method === "GET") {
            const requestUrl = new URL(req.url ?? "", "http://127.0.0.1");
            const pid = requestUrl.searchParams.get("pid");
            const port = requestUrl.searchParams.get("port");
            const items = await queryProcesses({
              name: requestUrl.searchParams.get("name") ?? "",
              pid: pid ? Number(pid) : null,
              port: port ? Number(port) : null
            });
            sendJson(res, 200, items);
            return;
          }

          if (req.method === "POST" && req.url === "/kill") {
            const body = await readJsonBody(req);
            const result = await killProcess(Number(body.pid));
            sendJson(res, 200, result);
            return;
          }

          next();
        } catch (error) {
          const message = error instanceof Error ? error.message : "request failed";
          sendJson(res, 500, { message });
        }
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), createDevProcessPlugin()],
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: "es2020",
    minify: !process.env.TAURI_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_DEBUG
  }
});
