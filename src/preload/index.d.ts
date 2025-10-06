import { ElectronAPI } from '@electron-toolkit/preload'

interface MediaFile {
  name: string
  type: 'image' | 'directory'
  path: string
  size: number
  modified: Date
  relativePath: string
}

interface DirectoryContents {
  files: MediaFile[]
  currentPath: string
  isRootDirectory: boolean
}

interface CopyResult {
  success: boolean
  fileName: string
  originalPath?: string
  newPath?: string
  error?: string
}

interface CreateDirectoryResult {
  success: boolean
  directoryName: string
  path: string
}

interface DeleteResult {
  success: boolean
  itemName: string
  path: string
  type: 'file' | 'directory'
}

interface ImageThumbnailResult {
  success: boolean
  data?: string
  mimeType?: string
  fileName: string
  error?: string
}

interface SelectDirectoryResult {
  success: boolean
  path?: string
  canceled?: boolean
  error?: string
}

interface CurrentDirectoryResult {
  path: string
}

interface API {
  getMediaFiles: () => Promise<DirectoryContents>
  getDirectoryContents: (relativePath: string) => Promise<DirectoryContents>
  copyFilesToDirectory: (filePaths: string[], relativePath: string) => Promise<CopyResult[]>
  copyFilesFromData: (
    fileDataArray: Array<{ name: string; data: ArrayBuffer }>,
    relativePath: string,
    overwriteMode?: boolean
  ) => Promise<CopyResult[]>
  createDirectory: (relativePath: string, directoryName: string) => Promise<CreateDirectoryResult>
  deleteItem: (relativePath: string, itemName: string) => Promise<DeleteResult>
  getImageThumbnail: (relativePath: string, fileName: string) => Promise<ImageThumbnailResult>
  selectMediaDirectory: () => Promise<SelectDirectoryResult>
  getCurrentMediaDirectory: () => Promise<CurrentDirectoryResult>
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: API
  }
}
