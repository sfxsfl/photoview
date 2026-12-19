import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  draggingFiles,
  filesFromDrop,
  sendToUpload,
  setDragActive,
} from './uploadDrop'

/**
 * Accepts files and folders dragged from the computer (e.g. Windows Explorer) anywhere on the page.
 * An upload area on the page takes them; on other pages the upload page opens with them.
 * Without this, the browser would open a dropped photo itself.
 */
const UploadDropZone = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    // dragenter and dragleave fire for every element passed, so they are counted
    let depth = 0

    const onDragEnter = (event: DragEvent) => {
      if (!draggingFiles(event)) return
      depth++
      setDragging(true)
      setDragActive(true)
    }
    const onDragOver = (event: DragEvent) => {
      if (!draggingFiles(event)) return
      // Allows the drop; Firefox needs the effect set explicitly
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const onDragLeave = (event: DragEvent) => {
      if (!draggingFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) {
        setDragging(false)
        setDragActive(false)
      }
    }
    const onDrop = (event: DragEvent) => {
      depth = 0
      setDragging(false)
      setDragActive(false)
      if (!draggingFiles(event) || !event.dataTransfer) return
      event.preventDefault()

      sendToUpload(filesFromDrop(event.dataTransfer), navigate)
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [navigate])

  if (!dragging) return null

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/40"
      data-testid="upload-drop-zone"
    >
      <div className="m-8 px-10 py-12 rounded-xl border-4 border-dashed border-white text-white text-2xl font-semibold text-center bg-black/30">
        {t('upload_page.drop_here', 'Drop here to upload')}
      </div>
    </div>
  )
}

export default UploadDropZone
