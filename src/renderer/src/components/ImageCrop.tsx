import { useState } from 'react'
import Cropper from 'react-easy-crop'

const ImageCrop = (): React.JSX.Element => {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const imagePath = ''

  interface CroppedArea {
    x: number
    y: number
    width: number
    height: number
  }

  interface CroppedAreaPixels {
    x: number
    y: number
    width: number
    height: number
  }

  const onCropComplete = (croppedArea: CroppedArea, croppedAreaPixels: CroppedAreaPixels): void => {
    console.log(croppedArea, croppedAreaPixels)
  }

  return (
    <Cropper
      image={imagePath}
      crop={crop}
      zoom={zoom}
      aspect={1 / 1}
      onCropChange={setCrop}
      onCropComplete={onCropComplete}
      onZoomChange={setZoom}
    />
  )
}
export default ImageCrop
