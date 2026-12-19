import React, { useEffect, useRef, useState } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  filesFromInput,
  isDragActive,
  sendToUpload,
  subscribeDragActive,
} from './uploadDrop'
import { uploadDockFolders } from './__generated__/uploadDockFolders'

export const UPLOAD_DOCK_QUERY = gql`
  query uploadDockFolders {
    uploadFolders {
      album {
        id
      }
    }
  }
`

/**
 * Permanent drop area at the bottom of the side menu (large screens): files and folders dragged
 * from the computer can be dropped on it, or anywhere on the page; clicking it chooses files.
 * Shown to users with a folder of their own to upload into.
 */
const UploadDock = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data } = useQuery<uploadDockFolders>(UPLOAD_DOCK_QUERY)
  const [active, setActive] = useState(isDragActive)
  const picker = useRef<HTMLInputElement>(null)

  useEffect(() => subscribeDragActive(setActive), [])

  if (!data || data.uploadFolders.length === 0) return null

  return (
    <div className="hidden lg:block fixed bottom-6 left-0 ml-8 w-[240px] z-30">
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept="image/*,video/*,.heic,.heif,.dng,.cr2,.cr3,.nef,.arw,.orf,.rw2,.raf,.pef,.srw,.mts,.m2ts"
        aria-label={t('upload_dock.choose', 'Choose photos to upload')}
        onChange={event => {
          sendToUpload(
            Promise.resolve(filesFromInput(event.target.files ?? [])),
            navigate
          )
          event.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => picker.current?.click()}
        title={t(
          'upload_dock.tooltip',
          'Drop photos, videos or folders anywhere on the page, or click to choose files'
        )}
        className={`w-full flex flex-col items-center gap-1 px-4 py-5 rounded-xl border-2 text-center transition-all outline-none focus:ring-2 focus:ring-[#f0a77a] ${
          active
            ? 'border-solid border-[#FF8246] bg-[#fff4ee] dark:bg-[#3a2a22] scale-105 shadow-lg'
            : 'border-dashed border-gray-300 dark:border-dark-border hover:bg-gray-50 dark:hover:bg-dark-bg2'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="w-10 h-10 text-[#FF8246]"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 18a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5" />
          <path d="M12 12v8M9 15l3-3 3 3" />
        </svg>
        <span className="font-semibold">
          {t('upload_dock.title', 'Drop photos here')}
        </span>
        <span className="text-xs text-gray-600 dark:text-gray-400">
          {t(
            'upload_dock.hint',
            'or click to choose · photos, videos and folders'
          )}
        </span>
      </button>
    </div>
  )
}

export default UploadDock
