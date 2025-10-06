import React, { useEffect, useState } from 'react'
import ImageCropDialog from './ImageCropDialog'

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

const MediaExplorer: React.FC = () => {
  const [directoryContents, setDirectoryContents] = useState<DirectoryContents>({
    files: [],
    currentPath: '',
    isRootDirectory: true
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)
  const [showCreateFolder, setShowCreateFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [thumbnailCache, setThumbnailCache] = useState<Record<string, string>>({})
  const [showCropDialog, setShowCropDialog] = useState(false)
  const [selectedImageFile, setSelectedImageFile] = useState<MediaFile | null>(null)
  const [currentMediaDirectory, setCurrentMediaDirectory] = useState<string>('')

  useEffect(() => {
    const initializeComponent = async (): Promise<void> => {
      // Get current media directory
      try {
        const result = await window.api.getCurrentMediaDirectory()
        setCurrentMediaDirectory(result.path)
      } catch (error) {
        console.error('Failed to get current media directory:', error)
      }

      // Load directory contents
      await loadDirectory('')
    }

    initializeComponent()
  }, [])

  const loadDirectory = async (relativePath: string): Promise<void> => {
    try {
      setLoading(true)
      setError(null)

      let contents: DirectoryContents
      if (relativePath === '') {
        contents = await window.api.getMediaFiles()
      } else {
        contents = await window.api.getDirectoryContents(relativePath)
      }

      setDirectoryContents(contents)

      // Load thumbnails for image files
      const imageFiles = contents.files.filter((file) => file.type === 'image')
      const newThumbnails: Record<string, string> = {}

      for (const file of imageFiles) {
        try {
          const thumbnailKey = `${relativePath}/${file.name}`
          const result = await window.api.getImageThumbnail(relativePath, file.name)

          if (result.success && result.data) {
            newThumbnails[thumbnailKey] = result.data
          }
        } catch (error) {
          console.error('Failed to load thumbnail for', file.name, error)
        }
      }

      setThumbnailCache((prev) => ({ ...prev, ...newThumbnails }))
    } catch (err) {
      console.error('Failed to load directory:', err)
      setError('Failed to load directory')
    } finally {
      setLoading(false)
    }
  }

  const handleDirectoryDoubleClick = (file: MediaFile): void => {
    if (file.type === 'directory') {
      loadDirectory(file.relativePath)
    } else if (file.type === 'image') {
      console.log('Selected image file for cropping:', {
        name: file.name,
        path: file.path,
        relativePath: file.relativePath,
        currentPath: directoryContents.currentPath
      })
      setSelectedImageFile(file)
      setShowCropDialog(true)
    }
  }

  const handleGoUp = (): void => {
    const currentPath = directoryContents.currentPath
    if (currentPath === '') return

    const pathSegments = currentPath.split(/[/\\]/).filter(Boolean)
    pathSegments.pop() // Remove the last segment
    const parentPath = pathSegments.join('/')
    loadDirectory(parentPath)
  }

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return ''
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(1024))
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i]}`
  }

  const formatDate = (date: Date): string => {
    return new Date(date).toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem' }}>
        <div>Loading media files...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem', color: 'red' }}>
        <div>{error}</div>
      </div>
    )
  }

  const handleRefresh = async (): Promise<void> => {
    await loadDirectory(directoryContents.currentPath)
  }

  // Create new folder
  const handleCreateFolder = async (): Promise<void> => {
    if (!newFolderName.trim()) {
      alert('フォルダー名を入力してください')
      return
    }

    try {
      await window.api.createDirectory(directoryContents.currentPath, newFolderName.trim())
      setShowCreateFolder(false)
      setNewFolderName('')
      // Refresh to show the new folder
      await loadDirectory(directoryContents.currentPath)
    } catch (err) {
      console.error('Failed to create folder:', err)
      alert(
        `フォルダーの作成に失敗しました: ${err instanceof Error ? err.message : 'Unknown error'}`
      )
    }
  }

  const handleCancelCreateFolder = (): void => {
    setShowCreateFolder(false)
    setNewFolderName('')
  }

  // Delete item (file or directory)
  const handleDeleteItem = async (
    itemName: string,
    itemType: 'image' | 'directory'
  ): Promise<void> => {
    const typeText = itemType === 'directory' ? 'フォルダー' : 'ファイル'
    const confirmMessage =
      itemType === 'directory'
        ? `フォルダー "${itemName}" を削除しますか？\n※空のフォルダーのみ削除できます。`
        : `ファイル "${itemName}" を削除しますか？`

    if (!confirm(confirmMessage)) {
      return
    }

    try {
      const result = await window.api.deleteItem(directoryContents.currentPath, itemName)

      if (result.success) {
        alert(`${typeText}を削除しました: ${itemName}`)
        // Refresh directory to update the list
        await loadDirectory(directoryContents.currentPath)
      }
    } catch (error) {
      console.error('Delete item error:', error)
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      alert(`${typeText}の削除に失敗しました: ${errorMessage}`)
    }
  }

  // Close crop dialog
  const handleCloseCropDialog = (): void => {
    setShowCropDialog(false)
    setSelectedImageFile(null)
  }

  // Save cropped image
  const handleSaveCroppedImage = async (
    croppedImageBlob: Blob,
    newFileName: string,
    isOverwrite: boolean
  ): Promise<void> => {
    try {
      // Convert blob to ArrayBuffer
      const arrayBuffer = await croppedImageBlob.arrayBuffer()

      // Use the copyFilesFromData API to save the cropped image
      const fileDataArray = [
        {
          name: newFileName,
          data: arrayBuffer
        }
      ]

      const results = await window.api.copyFilesFromData(
        fileDataArray,
        directoryContents.currentPath,
        isOverwrite
      )

      const successCount = results.filter((r) => r.success).length
      if (successCount > 0) {
        alert(`クロップした画像を保存しました: ${newFileName}`)
        // Refresh directory to show the new file
        await loadDirectory(directoryContents.currentPath)
      } else {
        const errorMessages = results
          .filter((r) => !r.success)
          .map((r) => r.error)
          .join(', ')
        alert(`画像の保存に失敗しました: ${errorMessages}`)
      }
    } catch (error) {
      console.error('Error saving cropped image:', error)
      alert('クロップした画像の保存中にエラーが発生しました')
    }
  }

  // Change media directory
  const handleChangeMediaDirectory = async (): Promise<void> => {
    try {
      const result = await window.api.selectMediaDirectory()

      if (result.success && result.path) {
        setCurrentMediaDirectory(result.path)
        // Reset to root of new directory
        await loadDirectory('')
        alert(`メディアディレクトリを変更しました:\n${result.path}`)
      } else if (!result.canceled && result.error) {
        alert(`ディレクトリの変更に失敗しました: ${result.error}`)
      }
    } catch (error) {
      console.error('Error changing media directory:', error)
      alert('ディレクトリの変更中にエラーが発生しました')
    }
  }

  // Check if file is an image
  const isImageFile = (fileName: string): boolean => {
    const ext = fileName.toLowerCase()
    return /\.(jpg|jpeg|png|gif|bmp|webp|svg)$/i.test(ext)
  }

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    if (!isDragging) {
      setIsDragging(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent): void => {
    e.preventDefault()
    e.stopPropagation()

    // Only set isDragging to false if we're leaving the main container
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX
    const y = e.clientY

    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
      setIsDragging(false)
    }
  }

  const handleDrop = async (e: React.DragEvent): Promise<void> => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return

    // Check if all files are images
    const nonImageFiles = files.filter((file) => !isImageFile(file.name))

    if (nonImageFiles.length > 0) {
      alert('画像以外は追加できません。\n対応形式: JPG, JPEG, PNG, GIF, BMP, WebP, SVG')
      return
    }

    try {
      setUploadProgress(`${files.length}個のファイルをアップロード中...`)

      // Alternative approach: Use file reading instead of path-based copy
      console.log('Dropped files:', files)

      const fileDataArray: Array<{ name: string; data: ArrayBuffer }> = []

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const electronFile = file as any

        console.log(`File ${i}:`, {
          name: file.name,
          path: electronFile.path,
          webkitRelativePath: electronFile.webkitRelativePath,
          type: file.type,
          size: file.size
        })

        // Read file content as ArrayBuffer
        const arrayBuffer = await file.arrayBuffer()
        fileDataArray.push({
          name: file.name,
          data: arrayBuffer
        })
      }

      if (fileDataArray.length === 0) {
        alert('ファイルデータを取得できませんでした')
        return
      }

      // Copy files to current directory using file data
      const results = await window.api.copyFilesFromData(
        fileDataArray,
        directoryContents.currentPath,
        false // Drag & drop doesn't overwrite files
      ) // Check results
      const successful = results.filter((r) => r.success)
      const failed = results.filter((r) => !r.success)

      if (failed.length > 0) {
        const failedNames = failed.map((f) => f.fileName).join(', ')
        alert(`一部のファイルの追加に失敗しました: ${failedNames}`)
      }

      if (successful.length > 0) {
        // Refresh directory to show new files
        await loadDirectory(directoryContents.currentPath)
      }
    } catch (err) {
      console.error('Failed to upload files:', err)
      alert('ファイルのアップロードに失敗しました')
    } finally {
      setUploadProgress(null)
    }
  }

  return (
    <div
      className={`media-explorer ${isDragging ? 'dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="media-header">
        <div className="path-section">
          <h3>Media Directory</h3>
          <div className="media-directory-path">
            📂 {currentMediaDirectory}
            <button
              className="change-directory-btn"
              onClick={handleChangeMediaDirectory}
              title="メディアディレクトリを変更"
            >
              📁 変更
            </button>
          </div>
          {!directoryContents.isRootDirectory && (
            <div className="breadcrumb">📁 {directoryContents.currentPath}</div>
          )}
        </div>
        <div className="header-actions">
          {!directoryContents.isRootDirectory && (
            <button className="back-btn" onClick={handleGoUp} disabled={loading}>
              ⬅️ Back
            </button>
          )}
          <button
            className="create-folder-btn"
            onClick={() => setShowCreateFolder(true)}
            disabled={loading}
          >
            📁+ New Folder
          </button>
          <span className="file-count">{directoryContents.files.length} items</span>
          <button className="refresh-btn" onClick={handleRefresh} disabled={loading}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {uploadProgress && <div className="upload-progress">{uploadProgress}</div>}

      {isDragging && (
        <div className="drop-overlay">
          <div className="drop-message">
            <div className="drop-icon">📁</div>
            <div>画像ファイルをここにドロップ</div>
            <div className="drop-hint">JPG, PNG, GIF, SVG など</div>
          </div>
        </div>
      )}

      {directoryContents.files.length === 0 && !uploadProgress ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#666' }}>
          <div>No media files found</div>
          <div style={{ fontSize: '0.9em', marginTop: '0.5rem' }}>
            画像ファイルをドラッグ&ドロップで追加
          </div>
        </div>
      ) : (
        <div className="media-grid">
          {directoryContents.files.map((file, index) => {
            const thumbnailKey = `${directoryContents.currentPath}/${file.name}`
            const thumbnailData = thumbnailCache[thumbnailKey]

            return (
              <div
                key={index}
                className={`media-item ${file.type === 'image' ? 'media-item-image' : ''}`}
                onDoubleClick={() => handleDirectoryDoubleClick(file)}
                style={
                  file.type === 'image' && thumbnailData
                    ? {
                        backgroundImage: `url("${thumbnailData}")`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        backgroundRepeat: 'no-repeat'
                      }
                    : {}
                }
              >
                {file.type === 'image' && <div className="image-overlay" />}
                <div className="media-icon">
                  {file.type === 'directory' ? (
                    <div className="folder-icon">📁</div>
                  ) : (
                    <div className="image-icon" style={{ opacity: 0 }}>
                      🖼️
                    </div>
                  )}
                </div>
                <div className="media-info">
                  <div className="file-name" title={file.name}>
                    {file.name}
                  </div>
                  <div className="file-details">
                    <span className="file-type">
                      {file.type === 'directory' ? 'Folder' : 'Image'}
                    </span>
                    {file.size > 0 && (
                      <span className="file-size">{formatFileSize(file.size)}</span>
                    )}
                  </div>
                  <div className="file-modified">{formatDate(file.modified)}</div>
                </div>
                <button
                  className="delete-btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleDeleteItem(file.name, file.type)
                  }}
                  title={`削除: ${file.name}`}
                >
                  🗑️
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Create Folder Modal */}
      {showCreateFolder && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>新しいフォルダーを作成</h3>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="フォルダー名を入力..."
              className="folder-name-input"
              onKeyPress={(e) => e.key === 'Enter' && handleCreateFolder()}
              autoFocus
            />
            <div className="modal-actions">
              <button className="cancel-btn" onClick={handleCancelCreateFolder}>
                キャンセル
              </button>
              <button
                className="create-btn"
                onClick={handleCreateFolder}
                disabled={!newFolderName.trim()}
              >
                作成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Crop Dialog */}
      {showCropDialog && selectedImageFile && (
        <ImageCropDialog
          isOpen={showCropDialog}
          onClose={handleCloseCropDialog}
          relativePath={directoryContents.currentPath}
          fileName={selectedImageFile.name}
          onSave={handleSaveCroppedImage}
        />
      )}

      <style>{`
        .media-explorer {
          padding: 1rem;
          max-width: 100%;
          overflow: hidden;
          position: relative;
          min-height: 400px;
          transition: background-color 0.2s ease;
        }

        .media-explorer.dragging {
          background-color: rgba(0, 122, 204, 0.05);
        }

        .media-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 1rem;
          padding-bottom: 0.5rem;
          border-bottom: 1px solid #eee;
        }

        .path-section h3 {
          margin: 0;
          color: #333;
        }

        .media-directory-path {
          font-size: 0.75em;
          color: #555;
          margin-top: 0.25rem;
          font-family: monospace;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          background: #f8f9fa;
          padding: 0.25rem 0.5rem;
          border-radius: 4px;
          word-break: break-all;
        }

        .change-directory-btn {
          padding: 0.15rem 0.4rem;
          font-size: 0.7rem;
          border: 1px solid #28a745;
          background: #fff;
          color: #28a745;
          border-radius: 3px;
          cursor: pointer;
          transition: all 0.2s ease;
          white-space: nowrap;
        }

        .change-directory-btn:hover {
          background: #28a745;
          color: #fff;
        }

        .breadcrumb {
          font-size: 0.8em;
          color: #666;
          margin-top: 0.25rem;
          font-family: monospace;
        }

        .header-actions {
          display: flex;
          align-items: center;
          gap: 1rem;
        }

        .file-count {
          font-size: 0.9em;
          color: #666;
        }

        .refresh-btn {
          padding: 0.25rem 0.5rem;
          font-size: 0.8em;
          border: 1px solid #007acc;
          background: #fff;
          color: #007acc;
          border-radius: 4px;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .refresh-btn:hover:not(:disabled) {
          background: #007acc;
          color: #fff;
        }

        .refresh-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .back-btn {
          padding: 0.25rem 0.5rem;
          font-size: 0.8em;
          border: 1px solid #666;
          background: #fff;
          color: #666;
          border-radius: 4px;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .back-btn:hover:not(:disabled) {
          background: #666;
          color: #fff;
        }

        .back-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .upload-progress {
          background: rgba(0, 122, 204, 0.1);
          border: 1px solid rgba(0, 122, 204, 0.3);
          border-radius: 4px;
          padding: 0.5rem;
          margin-bottom: 1rem;
          text-align: center;
          font-size: 0.9em;
          color: #007acc;
        }

        .drop-overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 122, 204, 0.1);
          border: 2px dashed #007acc;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 10;
        }

        .drop-message {
          text-align: center;
          color: #007acc;
        }

        .drop-icon {
          font-size: 3rem;
          margin-bottom: 1rem;
        }

        .drop-message > div:nth-child(2) {
          font-size: 1.2rem;
          font-weight: 500;
          margin-bottom: 0.5rem;
        }

        .drop-hint {
          font-size: 0.9em;
          opacity: 0.8;
        }

        .create-folder-btn {
          padding: 0.25rem 0.5rem;
          font-size: 0.8em;
          border: 1px solid #28a745;
          background: #fff;
          color: #28a745;
          border-radius: 4px;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .create-folder-btn:hover:not(:disabled) {
          background: #28a745;
          color: #fff;
        }

        .create-folder-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.5);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }

        .modal {
          background: white;
          border-radius: 8px;
          padding: 1.5rem;
          min-width: 300px;
          max-width: 400px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
        }

        .modal h3 {
          margin: 0 0 1rem 0;
          color: #333;
        }

        .folder-name-input {
          width: 100%;
          padding: 0.5rem;
          border: 1px solid #ddd;
          border-radius: 4px;
          font-size: 0.9rem;
          margin-bottom: 1rem;
          box-sizing: border-box;
        }

        .folder-name-input:focus {
          outline: none;
          border-color: #007acc;
          box-shadow: 0 0 0 2px rgba(0, 122, 204, 0.2);
        }

        .modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 0.5rem;
        }

        .cancel-btn,
        .create-btn {
          padding: 0.5rem 1rem;
          border: 1px solid #ddd;
          border-radius: 4px;
          cursor: pointer;
          font-size: 0.9rem;
          transition: all 0.2s ease;
        }

        .cancel-btn {
          background: #fff;
          color: #666;
        }

        .cancel-btn:hover {
          background: #f5f5f5;
        }

        .create-btn {
          background: #007acc;
          color: white;
          border-color: #007acc;
        }

        .create-btn:hover:not(:disabled) {
          background: #005a9e;
          border-color: #005a9e;
        }

        .create-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }        .media-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 1rem;
          padding: 0.5rem 0;
        }

        .media-item {
          display: flex;
          align-items: center;
          padding: 0.75rem;
          border: 1px solid #e0e0e0;
          border-radius: 8px;
          background: #fff;
          cursor: pointer;
          transition: all 0.2s ease;
          position: relative;
          overflow: hidden;
        }

        .media-item:hover {
          border-color: #007acc;
          box-shadow: 0 2px 8px rgba(0, 122, 204, 0.1);
        }

        .media-item-image {
          position: relative;
        }

        .image-overlay {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: linear-gradient(
            135deg,
            rgba(0, 0, 0, 0.1) 0%,
            rgba(0, 0, 0, 0.3) 50%,
            rgba(0, 0, 0, 0.5) 100%
          );
          z-index: 1;
        }

        .media-item-image .media-info {
          position: relative;
          z-index: 2;
          color: white;
          text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.7);
        }

        .media-item-image .file-name {
          color: white;
          font-weight: 600;
        }

        .media-item-image .file-details {
          color: rgba(255, 255, 255, 0.9);
        }

        .media-item-image .file-modified {
          color: rgba(255, 255, 255, 0.8);
        }

        .delete-btn {
          position: absolute;
          top: 0.5rem;
          right: 0.5rem;
          background: rgba(220, 53, 69, 0.8);
          color: white;
          border: none;
          border-radius: 4px;
          width: 24px;
          height: 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.75rem;
          cursor: pointer;
          opacity: 0;
          transition: all 0.2s ease;
          z-index: 2;
        }

        .media-item:hover .delete-btn {
          opacity: 1;
        }

        .delete-btn:hover {
          background: rgba(220, 53, 69, 1);
          transform: scale(1.1);
        }

        .media-icon {
          margin-right: 0.75rem;
          font-size: 1.5rem;
          flex-shrink: 0;
        }

        .folder-icon,
        .image-icon {
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.5rem;
        }

        .media-info {
          flex: 1;
          min-width: 0;
        }

        .file-name {
          font-weight: 500;
          font-size: 0.9em;
          color: #333;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          margin-bottom: 0.25rem;
        }

        .file-details {
          display: flex;
          gap: 0.5rem;
          font-size: 0.8em;
          color: #666;
          margin-bottom: 0.25rem;
        }

        .file-type {
          font-weight: 500;
        }

        .file-size {
          color: #888;
        }

        .file-modified {
          font-size: 0.75em;
          color: #999;
        }

        @media (max-width: 600px) {
          .media-grid {
            grid-template-columns: 1fr;
          }

          .media-header {
            flex-direction: column;
            align-items: flex-start;
            gap: 0.5rem;
          }
        }
      `}</style>
    </div>
  )
}

export default MediaExplorer
