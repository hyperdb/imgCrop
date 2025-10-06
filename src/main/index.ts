import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { promises as fs } from 'fs'
import { existsSync } from 'fs'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 800,
    height: 800,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  // Settings management
  const settingsPath = join(app.getPath('userData'), 'settings.json')

  interface AppSettings {
    mediaDirectory: string
  }

  const loadSettings = async (): Promise<AppSettings> => {
    try {
      const data = await fs.readFile(settingsPath, 'utf-8')
      const settings = JSON.parse(data) as AppSettings

      // Validate that the directory exists
      if (settings.mediaDirectory && existsSync(settings.mediaDirectory)) {
        return settings
      }
    } catch {
      console.log('Settings file not found or invalid, using default')
    }

    // Return default settings
    return {
      mediaDirectory: join(process.cwd(), 'media')
    }
  }

  const saveSettings = async (settings: AppSettings): Promise<void> => {
    try {
      await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2))
      console.log('Settings saved:', settings)
    } catch (error) {
      console.error('Failed to save settings:', error)
      throw error
    }
  }

  // Load settings and initialize media directory
  let currentSettings: AppSettings
  let mediaDir: string

  const initializeApp = async (): Promise<void> => {
    currentSettings = await loadSettings()
    mediaDir = currentSettings.mediaDirectory

    // Create media directory if it doesn't exist
    try {
      await fs.access(mediaDir)
    } catch {
      await fs.mkdir(mediaDir, { recursive: true })
      console.log('Created media directory:', mediaDir)
    }
  }

  // Initialize app on startup
  initializeApp().catch(console.error)

  // Get media directory contents
  ipcMain.handle('get-media-files', async () => {
    return getDirectoryContents(mediaDir)
  })

  // Get contents of a specific directory relative to media directory
  ipcMain.handle('get-directory-contents', async (_, relativePath: string) => {
    const targetDir = join(mediaDir, relativePath)

    // Security check: ensure the target directory is within the media directory
    if (!targetDir.startsWith(mediaDir)) {
      throw new Error('Access denied: Directory is outside media folder')
    }

    return getDirectoryContents(targetDir)
  })

  // Copy files to media directory
  ipcMain.handle(
    'copy-files-to-directory',
    async (_, filePaths: string[], relativePath: string) => {
      try {
        const targetDir = join(mediaDir, relativePath)

        // Security check: ensure the target directory is within the media directory
        if (!targetDir.startsWith(mediaDir)) {
          throw new Error('Access denied: Directory is outside media folder')
        }

        // Ensure target directory exists
        await fs.mkdir(targetDir, { recursive: true })

        const results: Array<{
          success: boolean
          fileName: string
          originalPath?: string
          newPath?: string
          error?: string
        }> = []

        for (const filePath of filePaths) {
          try {
            // Validate filePath
            if (!filePath || typeof filePath !== 'string') {
              results.push({
                success: false,
                fileName: 'unknown',
                error: 'Invalid file path'
              })
              continue
            }

            // Debug log
            console.log('Processing file:', filePath)
            console.log('Target directory:', targetDir)

            // Check if source file exists
            try {
              await fs.access(filePath)
            } catch (err) {
              console.error('Source file not found:', filePath, err)
              results.push({
                success: false,
                fileName: filePath.split(/[/\\]/).pop() || 'unknown',
                error: `Source file not found: ${filePath}`
              })
              continue
            }

            // Check if file is an image
            const fileName = filePath.split(/[/\\]/).pop() || 'unknown'
            const ext = fileName.toLowerCase()
            const isImage = /\.(jpg|jpeg|png|gif|bmp|webp|svg)$/i.test(ext)

            console.log('File name:', fileName, 'Is image:', isImage)

            if (!isImage) {
              results.push({
                success: false,
                fileName,
                error: 'Not an image file'
              })
              continue
            }

            // Generate unique filename if file already exists
            let destFileName = fileName
            let counter = 1
            let destPath = join(targetDir, destFileName)

            while (true) {
              try {
                await fs.access(destPath)
                // File exists, generate new name
                const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
                const fileExt = fileName.match(/\.[^/.]+$/)?.[0] || ''
                destFileName = `${nameWithoutExt}_${counter}${fileExt}`
                destPath = join(targetDir, destFileName)
                counter++
              } catch {
                // File doesn't exist, we can use this name
                break
              }
            }

            // Copy the file
            console.log('Copying file from:', filePath, 'to:', destPath)
            await fs.copyFile(filePath, destPath)
            console.log('File copied successfully')
            results.push({
              success: true,
              fileName: destFileName,
              originalPath: filePath,
              newPath: destPath
            })
          } catch (error) {
            const safeFileName =
              filePath && typeof filePath === 'string'
                ? filePath.split(/[/\\]/).pop() || 'unknown'
                : 'unknown'
            results.push({
              success: false,
              fileName: safeFileName,
              error: error instanceof Error ? error.message : 'Unknown error'
            })
          }
        }

        return results
      } catch (error) {
        throw new Error(
          `Failed to copy files: ${error instanceof Error ? error.message : 'Unknown error'}`
        )
      }
    }
  )

  // Copy files from data buffers (alternative method for drag & drop)
  ipcMain.handle(
    'copy-files-from-data',
    async (
      _,
      fileDataArray: Array<{ name: string; data: ArrayBuffer }>,
      relativePath: string,
      overwriteMode = false
    ) => {
      try {
        const targetDir = join(mediaDir, relativePath)

        // Security check: ensure the target directory is within the media directory
        if (!targetDir.startsWith(mediaDir)) {
          throw new Error('Access denied: Directory is outside media folder')
        }

        // Ensure target directory exists
        await fs.mkdir(targetDir, { recursive: true })

        const results: Array<{
          success: boolean
          fileName: string
          originalPath?: string
          newPath?: string
          error?: string
        }> = []

        for (const fileData of fileDataArray) {
          try {
            console.log('Processing file data:', fileData.name)

            // Validate file name
            if (!fileData.name || !fileData.data) {
              results.push({
                success: false,
                fileName: fileData.name || 'unknown',
                error: 'Invalid file data'
              })
              continue
            }

            // Check if file is an image
            const fileName = fileData.name
            const ext = fileName.toLowerCase()
            const isImage = /\.(jpg|jpeg|png|gif|bmp|webp|svg)$/i.test(ext)

            console.log('File name:', fileName, 'Is image:', isImage)

            if (!isImage) {
              results.push({
                success: false,
                fileName,
                error: 'Not an image file'
              })
              continue
            }

            // Handle file naming based on overwrite mode
            let destFileName = fileName
            let destPath = join(targetDir, destFileName)
            let backupPath: string | null = null

            if (overwriteMode) {
              // Overwrite mode: check if file exists and create backup
              try {
                await fs.access(destPath)
                // File exists, create backup with timestamp
                const timestamp = Date.now()
                const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
                const fileExt = fileName.match(/\.[^/.]+$/)?.[0] || ''
                backupPath = join(targetDir, `${nameWithoutExt}_backup_${timestamp}${fileExt}`)

                console.log('Creating backup of existing file:', backupPath)
                await fs.copyFile(destPath, backupPath)
              } catch {
                // File doesn't exist, no backup needed
              }
            } else {
              // Normal mode: generate unique filename if file already exists
              let counter = 1
              while (true) {
                try {
                  await fs.access(destPath)
                  // File exists, generate new name
                  const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
                  const fileExt = fileName.match(/\.[^/.]+$/)?.[0] || ''
                  destFileName = `${nameWithoutExt}_${counter}${fileExt}`
                  destPath = join(targetDir, destFileName)
                  counter++
                } catch {
                  // File doesn't exist, we can use this name
                  break
                }
              }
            }

            // Write file data
            console.log('Writing file data to:', destPath)
            const buffer = Buffer.from(fileData.data)
            await fs.writeFile(destPath, buffer)
            console.log('File written successfully')

            // Clean up backup if overwrite was successful
            if (backupPath) {
              try {
                await fs.unlink(backupPath)
                console.log('Backup file cleaned up:', backupPath)
              } catch (err) {
                console.warn('Could not clean up backup file:', backupPath, err)
              }
            }

            results.push({
              success: true,
              fileName: destFileName,
              originalPath: fileName,
              newPath: destPath
            })
          } catch (error) {
            console.error('Error processing file data:', fileData.name, error)
            results.push({
              success: false,
              fileName: fileData.name || 'unknown',
              error: error instanceof Error ? error.message : 'Unknown error'
            })
          }
        }

        return results
      } catch (error) {
        throw new Error(
          `Failed to copy files from data: ${error instanceof Error ? error.message : 'Unknown error'}`
        )
      }
    }
  )

  // Create new directory
  ipcMain.handle('create-directory', async (_, relativePath: string, directoryName: string) => {
    try {
      const parentDir = join(mediaDir, relativePath)

      // Security check: ensure the parent directory is within the media directory
      if (!parentDir.startsWith(mediaDir)) {
        throw new Error('Access denied: Directory is outside media folder')
      }

      // Validate directory name
      const sanitizedName = directoryName.trim()
      if (!sanitizedName) {
        throw new Error('Directory name cannot be empty')
      }

      // Check for invalid characters
      if (/[<>:"/\\|?*]/.test(sanitizedName)) {
        throw new Error('Directory name contains invalid characters')
      }

      const newDirPath = join(parentDir, sanitizedName)

      // Check if directory already exists
      try {
        await fs.access(newDirPath)
        throw new Error('Directory already exists')
      } catch (err) {
        // Directory doesn't exist, we can create it
        if (err instanceof Error && err.message === 'Directory already exists') {
          throw err
        }
      }

      // Create the directory
      await fs.mkdir(newDirPath, { recursive: true })

      return {
        success: true,
        directoryName: sanitizedName,
        path: newDirPath
      }
    } catch (error) {
      throw new Error(
        `Failed to create directory: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  })

  // Delete file or directory
  ipcMain.handle('delete-item', async (_, relativePath: string, itemName: string) => {
    try {
      const parentDir = join(mediaDir, relativePath)

      // Security check: ensure the parent directory is within the media directory
      if (!parentDir.startsWith(mediaDir)) {
        throw new Error('Access denied: Directory is outside media folder')
      }

      const itemPath = join(parentDir, itemName)

      // Security check: ensure the item is within the media directory
      if (!itemPath.startsWith(mediaDir)) {
        throw new Error('Access denied: Item is outside media folder')
      }

      // Check if item exists
      const stats = await fs.stat(itemPath)

      if (stats.isDirectory()) {
        // Check if directory is empty
        const files = await fs.readdir(itemPath)
        if (files.length > 0) {
          throw new Error('Directory is not empty. Only empty directories can be deleted.')
        }

        // Delete empty directory
        await fs.rmdir(itemPath)
        console.log('Directory deleted:', itemPath)
      } else {
        // Delete file
        await fs.unlink(itemPath)
        console.log('File deleted:', itemPath)
      }

      return {
        success: true,
        itemName,
        path: itemPath,
        type: stats.isDirectory() ? 'directory' : 'file'
      }
    } catch (error) {
      console.error('Delete item error:', error)
      throw new Error(
        `Failed to delete item: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  })

  // Get image data as base64 for thumbnail display
  ipcMain.handle('get-image-thumbnail', async (_, relativePath: string, fileName: string) => {
    try {
      const filePath = join(mediaDir, relativePath, fileName)

      // Security check: ensure the file is within the media directory
      if (!filePath.startsWith(mediaDir)) {
        throw new Error('Access denied: File is outside media folder')
      }

      // Check if file exists and is an image
      const stats = await fs.stat(filePath)
      if (!stats.isFile()) {
        throw new Error('Not a file')
      }

      // Read file and convert to base64
      const imageBuffer = await fs.readFile(filePath)
      const base64Data = imageBuffer.toString('base64')

      // Get file extension to determine MIME type
      const ext = fileName.toLowerCase().split('.').pop()
      let mimeType = 'image/jpeg' // default

      switch (ext) {
        case 'png':
          mimeType = 'image/png'
          break
        case 'gif':
          mimeType = 'image/gif'
          break
        case 'webp':
          mimeType = 'image/webp'
          break
        case 'svg':
          mimeType = 'image/svg+xml'
          break
        case 'bmp':
          mimeType = 'image/bmp'
          break
        case 'jpg':
        case 'jpeg':
        default:
          mimeType = 'image/jpeg'
          break
      }

      return {
        success: true,
        data: `data:${mimeType};base64,${base64Data}`,
        mimeType,
        fileName
      }
    } catch (error) {
      console.error('Get image thumbnail error:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        fileName
      }
    }
  })

  // Select new media directory
  ipcMain.handle('select-media-directory', async () => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory'],
        title: 'メディアディレクトリを選択',
        defaultPath: mediaDir
      })

      if (result.canceled || !result.filePaths.length) {
        return {
          success: false,
          canceled: true
        }
      }

      const selectedPath = result.filePaths[0]

      // Update settings and save
      currentSettings.mediaDirectory = selectedPath
      await saveSettings(currentSettings)

      // Update current mediaDir variable
      mediaDir = selectedPath

      return {
        success: true,
        path: selectedPath
      }
    } catch (error) {
      console.error('Select directory error:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  })

  // Get current media directory
  ipcMain.handle('get-current-media-directory', () => {
    return {
      path: mediaDir
    }
  })

  // Helper function to get directory contents
  const getDirectoryContents = async (
    dirPath: string
  ): Promise<{
    files: Array<{
      name: string
      type: 'directory' | 'image'
      path: string
      relativePath: string
      size?: number
      modified?: Date
    }>
    currentPath: string
    isRootDirectory?: boolean
  }> => {
    try {
      const files = await fs.readdir(dirPath, { withFileTypes: true })
      const mediaFiles: Array<{
        name: string
        type: 'image' | 'directory'
        path: string
        size: number
        modified: Date
        relativePath: string
      }> = []

      for (const file of files) {
        const filePath = join(dirPath, file.name)
        const stats = await fs.stat(filePath)
        const relativePath = filePath.replace(mediaDir, '').replace(/^[\\/]/, '')

        if (file.isDirectory()) {
          mediaFiles.push({
            name: file.name,
            type: 'directory',
            path: filePath,
            size: 0,
            modified: stats.mtime,
            relativePath
          })
        } else {
          // Check if it's an image file
          const ext = file.name.toLowerCase()
          const isImage = /\.(jpg|jpeg|png|gif|bmp|webp|svg)$/i.test(ext)

          if (isImage) {
            mediaFiles.push({
              name: file.name,
              type: 'image',
              path: filePath,
              size: stats.size,
              modified: stats.mtime,
              relativePath
            })
          }
        }
      }

      return {
        files: mediaFiles,
        currentPath: dirPath.replace(mediaDir, '').replace(/^[\\/]/, '') || '',
        isRootDirectory: dirPath === mediaDir
      }
    } catch (error) {
      console.error('Error reading directory:', error)
      return {
        files: [],
        currentPath: '',
        isRootDirectory: true
      }
    }
  }

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
