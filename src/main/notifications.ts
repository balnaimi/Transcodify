import { BrowserWindow, Notification } from 'electron'
import { finishedNotification } from './notification-copy'
import { loadSettings } from './store'

/**
 * Tell the user that the batch drained while they were working elsewhere. The
 * renderer shows the same state when it is focused, so a background window keeps
 * the desktop notification from duplicating what is already on screen.
 */
export async function notifyQueueFinished(done: number, failed: number): Promise<void> {
  if (done + failed === 0) return
  try {
    const settings = await loadSettings()
    if (!settings.notifyOnFinish || !Notification.isSupported()) return
    const windows = BrowserWindow.getAllWindows()
    if (windows.length === 0 || windows.some((window) => window.isFocused())) return
    const copy = finishedNotification(settings.language, done, failed)
    const notification = new Notification({ title: copy.title, body: copy.body })
    notification.on('click', () => {
      const window = windows[0]
      if (window.isMinimized()) window.restore()
      window.show()
      window.focus()
    })
    notification.show()
  } catch {
    // A missing notification daemon must never affect the conversion queue.
  }
}
