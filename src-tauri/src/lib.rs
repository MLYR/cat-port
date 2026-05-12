use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeSet, HashMap};
use std::process::Command;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProcessFilters {
  name: String,
  pid: Option<u32>,
  port: Option<u32>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProcessItem {
  pid: u32,
  name: String,
  command_line: String,
  executable_path: String,
  parent_pid: u32,
  ports: Vec<u32>,
}

#[derive(Debug, Deserialize)]
struct Snapshot {
  processes: Vec<RawProcess>,
  listeners: Vec<RawListener>,
}

#[derive(Debug, Deserialize)]
struct RawProcess {
  #[serde(rename = "ProcessId")]
  process_id: Option<u32>,
  #[serde(rename = "Name")]
  name: Option<String>,
  #[serde(rename = "CommandLine")]
  command_line: Option<String>,
  #[serde(rename = "ExecutablePath")]
  executable_path: Option<String>,
  #[serde(rename = "ParentProcessId")]
  parent_process_id: Option<u32>,
}

#[derive(Debug, Deserialize)]
struct RawListener {
  #[serde(rename = "LocalPort")]
  local_port: Option<u32>,
  #[serde(rename = "OwningProcess")]
  owning_process: Option<u32>,
}

fn run_powershell(script: &str) -> Result<String, String> {
  let output = Command::new("powershell.exe")
    .args([
      "-NoLogo",
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      script
    ])
    .output()
    .map_err(|error| format!("failed to start powershell: {error}"))?;

  if !output.status.success() {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    return Err(if stderr.is_empty() {
      "powershell execution failed".to_string()
    } else {
      stderr
    });
  }

  let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
  if !stderr.is_empty() {
    return Err(stderr);
  }

  Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn load_process_snapshot() -> Result<Snapshot, String> {
  let script = [
    "$processes = @(Get-CimInstance Win32_Process | Select-Object ProcessId, Name, CommandLine, ExecutablePath, ParentProcessId)",
    "$listeners = @()",
    "try {",
    "  $listeners = @(Get-NetTCPConnection -State Listen | Select-Object LocalPort, OwningProcess)",
    "} catch {",
    "  $listeners = @()",
    "}",
    "[PSCustomObject]@{ processes = $processes; listeners = $listeners } | ConvertTo-Json -Depth 4 -Compress"
  ]
  .join("\n");

  let raw = run_powershell(&script)?;
  if raw.is_empty() {
    return Ok(Snapshot {
      processes: Vec::new(),
      listeners: Vec::new()
    });
  }

  let value: Value = serde_json::from_str(&raw).map_err(|error| format!("invalid process snapshot json: {error}"))?;
  let processes = parse_array::<RawProcess>(value.get("processes"))?;
  let listeners = parse_array::<RawListener>(value.get("listeners"))?;

  Ok(Snapshot { processes, listeners })
}

fn parse_array<T>(value: Option<&Value>) -> Result<Vec<T>, String>
where
  T: for<'de> Deserialize<'de>
{
  match value {
    None | Some(Value::Null) => Ok(Vec::new()),
    Some(Value::Array(_)) => serde_json::from_value(value.cloned().unwrap())
      .map_err(|error| format!("failed to parse array value: {error}")),
    Some(other) => serde_json::from_value(Value::Array(vec![other.clone()]))
      .map_err(|error| format!("failed to parse singleton value: {error}"))
  }
}

fn build_port_lookup(listeners: &[RawListener]) -> HashMap<u32, Vec<u32>> {
  let mut lookup = HashMap::<u32, BTreeSet<u32>>::new();

  for listener in listeners {
    let Some(pid) = listener.owning_process else {
      continue;
    };
    let Some(port) = listener.local_port else {
      continue;
    };

    lookup.entry(pid).or_default().insert(port);
  }

  lookup
    .into_iter()
    .map(|(pid, ports)| (pid, ports.into_iter().collect()))
    .collect()
}

fn normalize_process(process: &RawProcess, port_lookup: &HashMap<u32, Vec<u32>>) -> Option<ProcessItem> {
  let pid = process.process_id?;

  Some(ProcessItem {
    pid,
    name: process.name.clone().unwrap_or_default(),
    command_line: process.command_line.clone().unwrap_or_default(),
    executable_path: process.executable_path.clone().unwrap_or_default(),
    parent_pid: process.parent_process_id.unwrap_or(0),
    ports: port_lookup.get(&pid).cloned().unwrap_or_default()
  })
}

fn matches_process(process: &ProcessItem, filters: &ProcessFilters) -> bool {
  if let Some(pid) = filters.pid {
    if process.pid != pid {
      return false;
    }
  }

  if let Some(port) = filters.port {
    if !process.ports.contains(&port) {
      return false;
    }
  }

  if !filters.name.trim().is_empty() {
    let needle = filters.name.to_lowercase();
    let haystack = format!(
      "{} {} {}",
      process.name,
      process.command_line,
      process.executable_path
    )
    .to_lowercase();

    if !haystack.contains(&needle) {
      return false;
    }
  }

  true
}

#[tauri::command]
fn list_processes(filters: ProcessFilters) -> Result<Vec<ProcessItem>, String> {
  let snapshot = load_process_snapshot()?;
  let port_lookup = build_port_lookup(&snapshot.listeners);

  let mut items = snapshot
    .processes
    .iter()
    .filter_map(|process| normalize_process(process, &port_lookup))
    .filter(|process| matches_process(process, &filters))
    .collect::<Vec<_>>();

  items.sort_by(|left, right| {
    left
      .name
      .to_lowercase()
      .cmp(&right.name.to_lowercase())
      .then(left.pid.cmp(&right.pid))
  });

  Ok(items)
}

#[tauri::command]
fn kill_process(pid: u32) -> Result<KillResponse, String> {
  if pid == 0 {
    return Err("pid must be a positive integer".to_string());
  }

  let script = format!("Stop-Process -Id {pid} -Force -ErrorAction Stop");
  match run_powershell(&script) {
    Ok(_) => Ok(KillResponse { ok: true, pid }),
    Err(message) => {
      if message.contains("Cannot find a process with the process identifier") {
        Err("Process does not exist".to_string())
      } else {
        Err(message)
      }
    }
  }
}

#[derive(Debug, Serialize)]
struct KillResponse {
  ok: bool,
  pid: u32,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![list_processes, kill_process])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
