const path = require("node:path");
const { app, BrowserWindow, dialog } = require("electron");
const { startServer } = require("../server");

let mainWindow = null;
let serverHandle = null;

async function createMainWindow() {
  serverHandle = await startServer({ port: 0, host: "127.0.0.1" });

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#071019",
    autoHideMenuBar: true,
    title: "cat-port",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(serverHandle.url);
}

async function closeServer() {
  if (!serverHandle || !serverHandle.server) {
    return;
  }

  const { server } = serverHandle;
  serverHandle = null;

  await new Promise((resolve) => {
    server.close(() => resolve());
  });
}

app.whenReady().then(async () => {
  try {
    await createMainWindow();
  } catch (error) {
    dialog.showErrorBox("cat-port 启动失败", String(error && error.message ? error.message : error));
    await closeServer();
    app.quit();
  }

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow();
    }
  });
});

app.on("window-all-closed", async () => {
  await closeServer();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", async () => {
  await closeServer();
});
