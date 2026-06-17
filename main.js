const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const os = require('os');
const checkDiskSpace = require('check-disk-space').default;

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    autoHideMenuBar: true,
    title: 'MemoryScope'
  });

  win.loadFile('index.html');
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handler to provide real system metrics
ipcMain.handle('get-system-metrics', async () => {
  try {
    // RAM
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;

    // Disco Local (C:)
    // Tenta pegar o diretório raiz dependendo do SO (C:\ no Windows, / no Unix)
    const diskPath = os.platform() === 'win32' ? 'C:\\' : '/';
    let diskTotal = 0;
    let diskFree = 0;
    let diskUsed = 0;

    try {
      const space = await checkDiskSpace(diskPath);
      diskTotal = space.size;
      diskFree = space.free;
      diskUsed = diskTotal - diskFree;
    } catch (e) {
      console.error('Error getting disk space:', e);
    }

    return {
      ramTotalBytes: totalMem,
      ramFreeBytes: freeMem,
      ramUsedBytes: usedMem,
      diskTotalBytes: diskTotal,
      diskFreeBytes: diskFree,
      diskUsedBytes: diskUsed,
      cpuCores: os.cpus().length,
      osType: os.type(),
      osRelease: os.release()
    };
  } catch (error) {
    console.error('Metrics error:', error);
    return null;
  }
});
