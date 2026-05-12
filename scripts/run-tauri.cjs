const { spawn } = require("node:child_process");
const path = require("node:path");

const args = process.argv.slice(2);
const cargoBinDir = path.join(process.env.USERPROFILE || "", ".cargo", "bin");
const env = {
  ...process.env,
  PATH: `${cargoBinDir};${process.env.PATH || ""}`
};

const tauriBin = path.join(__dirname, "..", "node_modules", ".bin", process.platform === "win32" ? "tauri.cmd" : "tauri");
const child = process.platform === "win32"
  ? spawn("cmd.exe", ["/d", "/s", "/c", `"${tauriBin}" ${args.join(" ")}`], {
      stdio: "inherit",
      env,
      windowsVerbatimArguments: true
    })
  : spawn(tauriBin, args, {
      stdio: "inherit",
      env
    });

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});

child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
