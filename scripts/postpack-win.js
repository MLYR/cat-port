const { readdirSync, existsSync, statSync } = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const packageJson = require(path.join(rootDir, "package.json"));
const buildDir = path.join(rootDir, "build");
const outputDir = path.join(rootDir, "release");
const iconPath = path.join(buildDir, "icon.ico");
const rceditPath = path.join(
  process.env.LOCALAPPDATA || "",
  "electron-builder",
  "Cache",
  "winCodeSign",
  "281549035",
  "rcedit-x64.exe"
);

function editExecutable(filePath) {
  if (!existsSync(filePath) || !existsSync(iconPath) || !existsSync(rceditPath)) {
    return;
  }

  execFileSync(
    rceditPath,
    [
      filePath,
      "--set-icon",
      iconPath,
      "--set-file-version",
      packageJson.version,
      "--set-product-version",
      packageJson.version,
      "--set-version-string",
      "ProductName",
      packageJson.productName,
      "--set-version-string",
      "FileDescription",
      packageJson.productName,
      "--set-version-string",
      "CompanyName",
      packageJson.author,
      "--set-version-string",
      "OriginalFilename",
      path.basename(filePath),
      "--set-version-string",
      "InternalName",
      "cat-port"
    ],
    { stdio: "inherit" }
  );
}

function listTopLevelExeFiles(dirPath) {
  if (!existsSync(dirPath)) {
    return [];
  }

  return readdirSync(dirPath)
    .map((name) => path.join(dirPath, name))
    .filter((filePath) => statSync(filePath).isFile() && filePath.toLowerCase().endsWith(".exe"));
}

function listUnpackedExe(dirPath) {
  if (!existsSync(dirPath)) {
    return [];
  }

  return readdirSync(dirPath)
    .map((name) => path.join(dirPath, name))
    .filter((filePath) => statSync(filePath).isFile() && filePath.toLowerCase().endsWith(".exe"));
}

const targets = [
  ...listTopLevelExeFiles(outputDir),
  ...listUnpackedExe(path.join(outputDir, "win-unpacked"))
];

for (const target of targets) {
  editExecutable(target);
}
