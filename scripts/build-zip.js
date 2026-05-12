const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const packageJson = require(path.join(rootDir, "package.json"));
const releaseDir = path.join(rootDir, "release");
const unpackedDir = path.join(releaseDir, "win-unpacked");
const sevenZipPath = path.join(rootDir, "node_modules", "7zip-bin", "win", "x64", "7za.exe");
const outputFile = path.join(releaseDir, `CatPort-${packageJson.version}-win-x64-green.zip`);

function ensureExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label} not found: ${targetPath}`);
  }
}

ensureExists(unpackedDir, "release/win-unpacked");
ensureExists(sevenZipPath, "7za.exe");

if (fs.existsSync(outputFile)) {
  fs.rmSync(outputFile, { force: true });
}

// 绿色版按目录整体分发，避免单文件自解压带来的路径和编码坑。
execFileSync(
  sevenZipPath,
  ["a", "-tzip", outputFile, "win-unpacked\\*"],
  {
    cwd: releaseDir,
    stdio: "inherit"
  }
);
