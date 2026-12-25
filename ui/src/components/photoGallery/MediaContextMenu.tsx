import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { MEDIA_FOLDER_QUERY } from '../tags/tagQueries'
import { usePageMediaActions } from './mediaSelection/pageMediaActions'
import {
  mediaFolder,
  mediaFolderVariables,
} from '../tags/__generated__/mediaFolder'

/** The link to a photo in its folder: the album page scrolls to it */
export const mediaInFolderLink = (albumID: string, mediaID: string) =>
  `/album/${albumID}?photo=${encodeURIComponent(mediaID)}`

type MediaContextMenuProps = {
  mediaID: string
  x: number
  y: number
  onClose(): void
  showInfo(): void
  /** marks the photo, or unmarks it; absent where photos can't be marked */
  toggleCheck?: () => void
  checked?: boolean
}

/** The menu of a right-click on a photo in a gallery */
const MediaContextMenu = ({
  mediaID,
  x,
  y,
  onClose,
  showInfo,
  toggleCheck,
  checked,
}: MediaContextMenuProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const menuEl = useRef<HTMLDivElement>(null)
  const pageActions = usePageMediaActions()
  const [position, setPosition] = useState({ left: x, top: y })

  const { data, loading } = useQuery<mediaFolder, mediaFolderVariables>(
    MEDIA_FOLDER_QUERY,
    { variables: { id: mediaID } }
  )
  const folderID = data?.media.folderAlbumId ?? null

  // keep the menu inside the window
  useLayoutEffect(() => {
    const elem = menuEl.current
    if (!elem) return
    const { width, height } = elem.getBoundingClientRect()
    setPosition({
      left: Math.max(4, Math.min(x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - height - 4)),
    })
  }, [x, y])

  useEffect(() => {
    menuEl.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const close = (event: Event) => {
      if (
        event.target instanceof Node &&
        menuEl.current?.contains(event.target)
      )
        return
      onClose()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', close, true)
    document.addEventListener('contextmenu', close, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('mousedown', close, true)
      document.removeEventListener('contextmenu', close, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  const item = (
    label: string,
    onClick: () => void,
    options: { disabled?: boolean; hint?: string; key?: string } = {}
  ) => (
    <button
      key={options.key}
      type="button"
      role="menuitem"
      disabled={options.disabled}
      title={options.hint}
      className="block w-full text-left px-4 py-2 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none disabled:opacity-50 disabled:hover:bg-transparent dark:hover:bg-dark-bg2 dark:focus:bg-dark-bg2"
      onClick={() => {
        onClose()
        onClick()
      }}
    >
      {label}
      {options.hint && (
        <span className="block text-xs text-gray-500">{options.hint}</span>
      )}
    </button>
  )

  return createPortal(
    <div
      ref={menuEl}
      role="menu"
      aria-label={t('media_menu.label', 'Photo')}
      className="fixed z-50 min-w-[200px] max-w-[280px] py-1 rounded-md border bg-white shadow-lg text-sm dark:bg-dark-bg dark:border-dark-border dark:text-dark-text"
      style={position}
      onClick={e => e.stopPropagation()}
      onContextMenu={e => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {item(
        loading
          ? t('media_menu.open_folder_loading', 'Open folder …')
          : t('media_menu.open_folder', 'Open folder'),
        () => folderID && navigate(mediaInFolderLink(folderID, mediaID)),
        {
          disabled: loading || folderID === null,
          hint:
            !loading && folderID === null
              ? t(
                  'media_menu.folder_hidden',
                  'The folder is not shared with you'
                )
              : undefined,
        }
      )}
      {item(t('media_menu.info', 'Show details'), showInfo)}
      {toggleCheck &&
        item(
          checked
            ? t('media_menu.unmark', 'Unmark')
            : t('media_menu.mark', 'Mark'),
          toggleCheck
        )}
      {pageActions.actions.length > 0 && (
        <div
          role="group"
          aria-label={pageActions.group ?? undefined}
          className="mt-1 pt-1 border-t dark:border-dark-border"
        >
          {pageActions.group && (
            <div className="px-4 pt-1 text-xs uppercase font-semibold text-gray-500">
              {pageActions.group}
            </div>
          )}
          {pageActions.actions.map(action =>
            item(action.label, () => action.run([mediaID], false), {
              key: action.key,
            })
          )}
        </div>
      )}
    </div>,
    document.body
  )
}

export default MediaContextMenu
