const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const packageJson = require(path.join(rootDir, "package.json"));
const releaseDir = path.join(rootDir, "release");
const unpackedDir = path.join(releaseDir, "win-unpacked");
const workDir = path.join(releaseDir, "iexpress-work");
const sevenZipPath = path.join(rootDir, "node_modules", "7zip-bin", "win", "x64", "7za.exe");
const iexpressPath = path.join(process.env.WINDIR || "C:\\Windows", "System32", "iexpress.exe");

function ensureExists(targetPath, label) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${label} not found: ${targetPath}`);
  }
}

function resetDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function createArchive(outputFile) {
  if (fs.existsSync(outputFile)) {
    fs.rmSync(outputFile, { force: true });
  }

  execFileSync(
    sevenZipPath,
    ["a", "-t7z", outputFile, path.join(unpackedDir, "*")],
    {
      cwd: unpackedDir,
      stdio: "inherit"
    }
  );
}

function buildSedFile({
  targetName,
  friendlyName,
  appLaunched,
  sourceDir,
  files
}) {
  const fileVariables = files
    .map((file, index) => `FILE${index}=${file}`)
    .join("\r\n");

  const sourceFiles = files
    .map((_, index) => `%FILE${index}%=`)
    .join("\r\n");

  return [
    "[Version]",
    "Class=IEXPRESS",
    "SEDVersion=3",
    "[Options]",
    "PackagePurpose=InstallApp",
    "ShowInstallProgramWindow=0",
    "HideExtractAnimation=1",
    "UseLongFileName=1",
    "InsideCompressed=0",
    "CAB_FixedSize=0",
    "CAB_ResvCodeSigning=0",
    "RebootMode=I",
    "InstallPrompt=%InstallPrompt%",
    "DisplayLicense=%DisplayLicense%",
    "FinishMessage=%FinishMessage%",
    "TargetName=%TargetName%",
    "FriendlyName=%FriendlyName%",
    "AppLaunched=%AppLaunched%",
    "PostInstallCmd=%PostInstallCmd%",
    "AdminQuietInstCmd=%AdminQuietInstCmd%",
    "UserQuietInstCmd=%UserQuietInstCmd%",
    "SourceFiles=SourceFiles",
    "[Strings]",
    "InstallPrompt=",
    "DisplayLicense=",
    "FinishMessage=",
    `TargetName=${targetName}`,
    `FriendlyName=${friendlyName}`,
    `AppLaunched=${appLaunched}`,
    "PostInstallCmd=<None>",
    "AdminQuietInstCmd=",
    "UserQuietInstCmd=",
    fileVariables,
    "[SourceFiles]",
    `SourceFiles0=${sourceDir}`,
    "[SourceFiles0]",
    sourceFiles
  ].join("\r\n");
}

function runIExpress(sedPath) {
  execFileSync(iexpressPath, ["/N", "/Q", sedPath], {
    cwd: path.dirname(sedPath),
    stdio: "inherit"
  });
}

function createPortablePackage() {
  const portableDir = path.join(workDir, "portable");
  resetDir(portableDir);

  const payloadPath = path.join(portableDir, "payload.7z");
  createArchive(payloadPath);

  const runCmd = [
    "@echo off",
    "setlocal",
    "set \"APPDIR=%TEMP%\\CatPortPortable-%RANDOM%%RANDOM%\"",
    "mkdir \"%APPDIR%\" >nul 2>nul",
    "\"%~dp0tools\\7za.exe\" x \"%~dp0payload.7z\" -o\"%APPDIR%\" -y >nul",
    "set \"APP_EXE=\"",
    "for %%I in (\"%APPDIR%\\*.exe\") do (",
    "  set \"APP_EXE=%%~fI\"",
    "  goto :portable_found",
    ")",
    ":portable_found",
    "if not defined APP_EXE (",
    "  echo portable exe not found",
    "  pause",
    "  exit /b 1",
    ")",
    "start /wait \"\" \"%APP_EXE%\"",
    "rmdir /s /q \"%APPDIR%\"",
    "endlocal"
  ].join("\r\n");

  writeFile(path.join(portableDir, "run-portable.cmd"), runCmd);
  fs.mkdirSync(path.join(portableDir, "tools"), { recursive: true });
  fs.copyFileSync(sevenZipPath, path.join(portableDir, "tools", "7za.exe"));

  const portableTarget = path.join(releaseDir, `CatPort-Portable-${packageJson.version}.exe`);
  const sedContent = buildSedFile({
    targetName: portableTarget,
    friendlyName: "CatPort Portable",
    appLaunched: "run-portable.cmd",
    sourceDir: portableDir,
    files: ["payload.7z", "run-portable.cmd", "tools\\7za.exe"]
  });

  const sedPath = path.join(portableDir, "portable.sed");
  writeFile(sedPath, sedContent);
  runIExpress(sedPath);
}

function createInstallerPackage() {
  const installerDir = path.join(workDir, "installer");
  resetDir(installerDir);

  const payloadPath = path.join(installerDir, "payload.7z");
  createArchive(payloadPath);

  const installCmd = [
    "@echo off",
    "setlocal",
    "set \"INSTALL_DIR=%LOCALAPPDATA%\\Programs\\CatPortDesktop\"",
    "if exist \"%INSTALL_DIR%\" rmdir /s /q \"%INSTALL_DIR%\"",
    "mkdir \"%INSTALL_DIR%\" >nul 2>nul",
    "\"%~dp0tools\\7za.exe\" x \"%~dp0payload.7z\" -o\"%INSTALL_DIR%\" -y >nul",
    "set \"APP_EXE=\"",
    "for %%I in (\"%INSTALL_DIR%\\*.exe\") do (",
    "  set \"APP_EXE=%%~fI\"",
    "  goto :install_found",
    ")",
    ":install_found",
    "if not defined APP_EXE (",
    "  echo installed exe not found",
    "  exit /b 1",
    ")",
    "powershell -NoProfile -ExecutionPolicy Bypass -Command \"$exe=$env:APP_EXE; $installDir=$env:INSTALL_DIR; $shell=New-Object -ComObject WScript.Shell; $desktop=[Environment]::GetFolderPath('Desktop'); $programs=Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'; $desktopLink=$shell.CreateShortcut((Join-Path $desktop '猫港进程管家.lnk')); $desktopLink.TargetPath=$exe; $desktopLink.WorkingDirectory=$installDir; $desktopLink.Save(); $menuLink=$shell.CreateShortcut((Join-Path $programs '猫港进程管家.lnk')); $menuLink.TargetPath=$exe; $menuLink.WorkingDirectory=$installDir; $menuLink.Save(); Start-Process -FilePath $exe -WorkingDirectory $installDir\"",
    "endlocal"
  ].join("\r\n");

  writeFile(path.join(installerDir, "install.cmd"), installCmd);
  fs.mkdirSync(path.join(installerDir, "tools"), { recursive: true });
  fs.copyFileSync(sevenZipPath, path.join(installerDir, "tools", "7za.exe"));

  const installerTarget = path.join(releaseDir, `CatPort-Setup-${packageJson.version}.exe`);
  const sedContent = buildSedFile({
    targetName: installerTarget,
    friendlyName: "CatPort Setup",
    appLaunched: "install.cmd",
    sourceDir: installerDir,
    files: ["payload.7z", "install.cmd", "tools\\7za.exe"]
  });

  const sedPath = path.join(installerDir, "installer.sed");
  writeFile(sedPath, sedContent);
  runIExpress(sedPath);
}

ensureExists(unpackedDir, "release/win-unpacked");
ensureExists(sevenZipPath, "7za.exe");
ensureExists(iexpressPath, "iexpress.exe");

resetDir(workDir);
createPortablePackage();
createInstallerPackage();
