import { app, shell, BrowserWindow, Menu, nativeTheme } from 'electron'
import path from 'path'
import { initBackend, warmEngine } from './ipc'
import { cleanupOrphanedEncoders, shutdownJobs } from './ffmpeg/jobs'
import { initMediaProtocol, registerMediaScheme } from './media/protocol'
import { prunePreviewClips } from './media/sources'
import { setDataDir } from './paths'

// Keep the app identity explicit in development and production so the settings
// folder and window metadata never depend on how Electron was launched.
app.setName('Transcodify')
app.setAppUserModelId('io.github.balnaimi.transcodify')

// Only the visual regression harness needs to override the OS theme. Normal runs
// follow the user's theme preference in the renderer.
const visualTheme = process.env['TRANSCODIFY_VISUAL_THEME']
if (visualTheme === 'light' || visualTheme === 'dark') {
  nativeTheme.themeSource = visualTheme
}

// Must run before the app is ready so the renderer may stream media from it.
registerMediaScheme()

// A second launch must not start a competing instance sharing the same settings, engine
// cache and queue file: focus the running window instead.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
}

const WIDTH = 1200
const HEIGHT = 780
const MIN_WIDTH = 1120
const MIN_HEIGHT = 700

function createWindow(): void {
  const icon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '../../build/icon.png')

  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    autoHideMenuBar: true,
    title: 'Transcodify',
    icon,
    show: false,
    backgroundColor: '#f4f7f8',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // A second instance quits above; it must not touch the data directory.
  if (!app.hasSingleInstanceLock()) return
  Menu.setApplicationMenu(null)
  setDataDir(app.getPath('userData'))
  initMediaProtocol()
  prunePreviewClips()
  // Encoders left running by a previous crash must not keep burning CPU.
  cleanupOrphanedEncoders()
  initBackend()
  createWindow()

  // Capability detection is fast; hardware probes run right after and the renderer
  // is notified when they finish.
  void warmEngine().catch(() => undefined)

  // Visual regression harness (inert unless the check script asks for it).
  if (process.env['TRANSCODIFY_VISUAL'] === '1') {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      win.webContents.once('did-finish-load', () => {
        void import('./devtools/visual').then((module) => module.runVisualCheck(win))
      })
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  shutdownJobs()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
