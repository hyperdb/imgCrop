import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Custom APIs for renderer
const api = {
  getMediaFiles: () => ipcRenderer.invoke('get-media-files'),
  getDirectoryContents: (relativePath: string) =>
    ipcRenderer.invoke('get-directory-contents', relativePath),
  copyFilesToDirectory: (filePaths: string[], relativePath: string) =>
    ipcRenderer.invoke('copy-files-to-directory', filePaths, relativePath),
  copyFilesFromData: (
    fileDataArray: Array<{ name: string; data: ArrayBuffer }>,
    relativePath: string,
    overwriteMode = false
  ) => ipcRenderer.invoke('copy-files-from-data', fileDataArray, relativePath, overwriteMode),
  createDirectory: (relativePath: string, directoryName: string) =>
    ipcRenderer.invoke('create-directory', relativePath, directoryName),
  deleteItem: (relativePath: string, itemName: string) =>
    ipcRenderer.invoke('delete-item', relativePath, itemName),
  getImageThumbnail: (relativePath: string, fileName: string) =>
    ipcRenderer.invoke('get-image-thumbnail', relativePath, fileName),
  selectMediaDirectory: () => ipcRenderer.invoke('select-media-directory'),
  getCurrentMediaDirectory: () => ipcRenderer.invoke('get-current-media-directory')
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
