import React, { useState, useCallback } from 'react'
import Cropper from 'react-easy-crop'
import { Point, Area } from 'react-easy-crop'

interface ImageCropDialogProps {
  isOpen: boolean
  onClose: () => void

  relativePath: string // Current directory path for loading the image
  fileName: string
  onSave?: (croppedImageBlob: Blob, fileName: string, isOverwrite: boolean) => void
}

const ImageCropDialog: React.FC<ImageCropDialogProps> = ({
  isOpen,
  onClose,

  relativePath,
  fileName,
  onSave
}) => {
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [imageDataUrl, setImageDataUrl] = useState<string>('')
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [overwriteOriginal, setOverwriteOriginal] = useState(false)

  const onCropComplete = useCallback((_croppedArea: Area, croppedAreaPixels: Area) => {
    setCroppedAreaPixels(croppedAreaPixels)
  }, [])

  // Load image data when the dialog opens
  React.useEffect(() => {
    if (isOpen && fileName) {
      const loadImage = async (): Promise<void> => {
        console.log('Loading image:', { relativePath, fileName })
        setIsLoading(true)
        setLoadError(null)
        setImageDataUrl('')

        try {
          const result = await window.api.getImageThumbnail(relativePath, fileName)
          console.log('Image load result:', result)

          if (result.success && result.data) {
            setImageDataUrl(result.data)
            console.log('Image data URL set successfully')
          } else {
            const errorMsg = `Failed to load image: ${result.error || 'Unknown error'}`
            console.error(errorMsg)
            setLoadError(errorMsg)
          }
        } catch (error) {
          const errorMsg = `Failed to load image: ${error instanceof Error ? error.message : 'Unknown error'}`
          console.error(errorMsg, error)
          setLoadError(errorMsg)
        } finally {
          setIsLoading(false)
        }
      }
      loadImage()
    }
  }, [isOpen, relativePath, fileName])

  const createImage = (url: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const image = new Image()
      image.addEventListener('load', () => resolve(image))
      image.addEventListener('error', (error) => reject(error))
      image.setAttribute('crossOrigin', 'anonymous')
      image.src = url
    })

  const getCroppedImg = async (imageSrc: string, pixelCrop: Area): Promise<Blob> => {
    const image = await createImage(imageSrc)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')

    if (!ctx) {
      throw new Error('Could not get canvas context')
    }

    // Set output size to 640x640px
    const outputSize = 640
    canvas.width = outputSize
    canvas.height = outputSize

    // Draw the cropped image scaled to 640x640px
    ctx.drawImage(
      image,
      pixelCrop.x,
      pixelCrop.y,
      pixelCrop.width,
      pixelCrop.height,
      0,
      0,
      outputSize,
      outputSize
    )

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob)
          } else {
            reject(new Error('Failed to create blob from canvas'))
          }
        },
        'image/jpeg',
        0.9
      )
    })
  }

  const handleSave = async (): Promise<void> => {
    if (!croppedAreaPixels || !onSave || !imageDataUrl) return

    // Show confirmation dialog if overwriting original file
    if (overwriteOriginal) {
      const confirmed = confirm(
        `元のファイル "${fileName}" を上書きしますか？\n\n※この操作は元に戻せません。`
      )
      if (!confirmed) {
        return
      }
    }

    try {
      setIsSaving(true)
      const croppedImageBlob = await getCroppedImg(imageDataUrl, croppedAreaPixels)

      // Generate filename based on overwrite option
      let newFileName: string
      if (overwriteOriginal) {
        newFileName = fileName
      } else {
        const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
        const extension = fileName.match(/\.[^/.]+$/)?.[0] || '.jpg'
        newFileName = `${nameWithoutExt}_cropped${extension}`
      }

      onSave(croppedImageBlob, newFileName, overwriteOriginal)
      onClose()
    } catch (error) {
      console.error('Error cropping image:', error)
      alert('画像のクロップ中にエラーが発生しました')
    } finally {
      setIsSaving(false)
    }
  }

  const handleClose = (): void => {
    if (!isSaving) {
      onClose()
    }
  }

  if (!isOpen) return null

  return (
    <div className="crop-modal-overlay">
      <div className="crop-modal">
        <div className="crop-header">
          <h3>画像をクロップ</h3>
          <span className="file-name">{fileName}</span>
          <div className="crop-info">出力サイズ: 640×640px（正方形）</div>
        </div>

        <div className="crop-container">
          {isLoading && (
            <div className="loading-message">
              <div>画像を読み込み中...</div>
            </div>
          )}
          {loadError && (
            <div className="error-message">
              <div>画像の読み込みに失敗しました</div>
              <div className="error-details">{loadError}</div>
              <div className="debug-info">
                <div>ファイル名: {fileName}</div>
                <div>相対パス: {relativePath}</div>
              </div>
            </div>
          )}
          {!isLoading && !loadError && imageDataUrl && (
            <Cropper
              image={imageDataUrl}
              crop={crop}
              zoom={zoom}
              aspect={1}
              onCropChange={setCrop}
              onCropComplete={onCropComplete}
              onZoomChange={setZoom}
            />
          )}
          {!isLoading && !loadError && !imageDataUrl && (
            <div className="no-image-message">
              <div>画像データが見つかりません</div>
            </div>
          )}
        </div>

        <div className="crop-controls">
          <div className="zoom-control">
            <label>ズーム:</label>
            <input
              type="range"
              value={zoom}
              min={1}
              max={3}
              step={0.1}
              aria-labelledby="Zoom"
              onChange={(e) => setZoom(parseFloat(e.target.value))}
            />
            <span>{Math.round(zoom * 100)}%</span>
          </div>

          <div className="overwrite-control">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={overwriteOriginal}
                onChange={(e) => setOverwriteOriginal(e.target.checked)}
              />
              <span className="checkbox-text">元のファイルを上書き</span>
            </label>
            <div className="overwrite-warning">
              {overwriteOriginal && (
                <span className="warning-text">⚠️ 元のファイルが上書きされます</span>
              )}
            </div>
          </div>
        </div>

        <div className="crop-actions">
          <button className="cancel-btn" onClick={handleClose} disabled={isSaving}>
            キャンセル
          </button>
          <button
            className="save-btn"
            onClick={handleSave}
            disabled={!croppedAreaPixels || isSaving || !imageDataUrl}
          >
            {isSaving
              ? '保存中...'
              : overwriteOriginal
                ? 'クロップして上書き保存'
                : 'クロップして保存'}
          </button>
        </div>
      </div>

      <style>{`
        .crop-modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.8);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 2000;
        }

        .crop-modal {
          background: white;
          border-radius: 8px;
          width: 90vw;
          max-width: 800px;
          height: 90vh;
          max-height: 700px;
          display: flex;
          flex-direction: column;
          box-shadow: 0 10px 50px rgba(0, 0, 0, 0.3);
        }

        .crop-header {
          padding: 1rem;
          border-bottom: 1px solid #eee;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }

        .crop-header h3 {
          margin: 0;
          color: #333;
        }

        .file-name {
          font-size: 0.9rem;
          color: #666;
          font-family: monospace;
          word-break: break-all;
        }

        .crop-info {
          font-size: 0.85rem;
          color: #007acc;
          background: rgba(0, 122, 204, 0.1);
          padding: 0.25rem 0.5rem;
          border-radius: 4px;
          font-weight: 500;
        }

        .crop-container {
          flex: 1;
          position: relative;
          background: #f5f5f5;
        }

        .loading-message,
        .error-message,
        .no-image-message {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          text-align: center;
          padding: 2rem;
          color: #666;
        }

        .error-message {
          color: #dc3545;
        }

        .error-details {
          font-size: 0.9rem;
          margin-top: 0.5rem;
          font-family: monospace;
          background: rgba(220, 53, 69, 0.1);
          padding: 0.5rem;
          border-radius: 4px;
        }

        .debug-info {
          margin-top: 1rem;
          font-size: 0.8rem;
          color: #666;
        }

        .debug-info > div {
          margin-bottom: 0.25rem;
        }

        .crop-controls {
          padding: 1rem;
          border-bottom: 1px solid #eee;
          background: #fafafa;
        }

        .zoom-control {
          display: flex;
          align-items: center;
          gap: 1rem;
        }

        .zoom-control label {
          font-weight: 500;
          color: #333;
        }

        .overwrite-control {
          margin-top: 1rem;
          padding-top: 1rem;
          border-top: 1px solid #eee;
        }

        .checkbox-label {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          cursor: pointer;
          font-size: 0.9rem;
          color: #333;
        }

        .checkbox-label input[type="checkbox"] {
          margin: 0;
          transform: scale(1.1);
        }

        .checkbox-text {
          font-weight: 500;
        }

        .overwrite-warning {
          margin-top: 0.5rem;
          min-height: 1.2rem;
        }

        .warning-text {
          font-size: 0.8rem;
          color: #dc3545;
          font-weight: 500;
        }

        .zoom-control input[type="range"] {
          flex: 1;
          margin: 0;
        }

        .zoom-control span {
          font-size: 0.9rem;
          color: #666;
          min-width: 50px;
        }

        .crop-actions {
          padding: 1rem;
          display: flex;
          justify-content: flex-end;
          gap: 1rem;
          background: white;
        }

        .cancel-btn,
        .save-btn {
          padding: 0.75rem 1.5rem;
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

        .cancel-btn:hover:not(:disabled) {
          background: #f5f5f5;
        }

        .save-btn {
          background: #007acc;
          color: white;
          border-color: #007acc;
        }

        .save-btn:hover:not(:disabled) {
          background: #005a9e;
          border-color: #005a9e;
        }

        .save-btn:disabled,
        .cancel-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        @media (max-width: 600px) {
          .crop-modal {
            width: 95vw;
            height: 95vh;
          }

          .zoom-control {
            flex-direction: column;
            align-items: stretch;
            gap: 0.5rem;
          }

          .crop-actions {
            flex-direction: column;
          }
        }
      `}</style>
    </div>
  )
}

export default ImageCropDialog
