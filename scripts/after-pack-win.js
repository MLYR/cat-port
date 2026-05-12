const { readdirSync, existsSync, statSync } = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const packageJson = require(path.join(__dirname, "..", "package.json"));
const buildDir = path.join(__dirname, "..", "build");
const iconPath = path.join(buildDir, "icon.ico");
const rceditPath = path.join(
  process.env.LOCALAPPDATA || "",
  "electron-builder",
  "Cache",
  "winCodeSign",
  "281549035",
  "rcedit-x64.exe"
);

function patchExecutable(filePath) {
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

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32" || !context.appOutDir || !existsSync(context.appOutDir)) {
    return;
  }

  const exeFiles = readdirSync(context.appOutDir)
    .map((name) => path.join(context.appOutDir, name))
    .filter((filePath) => statSync(filePath).isFile() && filePath.toLowerCase().endsWith(".exe"));

  for (const exeFile of exeFiles) {
    patchExecutable(exeFile);
  }
};
