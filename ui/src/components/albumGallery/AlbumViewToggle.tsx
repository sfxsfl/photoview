import React from 'react'
import { useTranslation } from 'react-i18next'
import classNames from 'classnames'
import { AlbumViewMode, useAlbumViewMode } from './albumViewMode'

const GridIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="1" y="1" width="6" height="6" rx="1" fill="currentColor" />
    <rect x="9" y="1" width="6" height="6" rx="1" fill="currentColor" />
    <rect x="1" y="9" width="6" height="6" rx="1" fill="currentColor" />
    <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" />
  </svg>
)

const ListIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="1" y="2" width="4" height="4" rx="1" fill="currentColor" />
    <rect x="7" y="3" width="8" height="2" rx="1" fill="currentColor" />
    <rect x="1" y="10" width="4" height="4" rx="1" fill="currentColor" />
    <rect x="7" y="11" width="8" height="2" rx="1" fill="currentColor" />
  </svg>
)

const AlbumViewToggle = () => {
  const { t } = useTranslation()
  const [mode, setMode] = useAlbumViewMode()

  const button = (value: AlbumViewMode, label: string, icon: JSX.Element) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={mode === value}
      onClick={() => setMode(value)}
      className={classNames(
        'h-[30px] px-2 border border-gray-200 dark:border-dark-input-border first:rounded-l last:rounded-r -ml-px first:ml-0',
        mode === value
          ? 'bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100'
          : 'bg-gray-50 text-[#8b8b8b] hover:bg-gray-100 hover:text-[#777] dark:bg-dark-input-bg dark:text-dark-input-text'
      )}
    >
      {icon}
    </button>
  )

  return (
    <div className="inline-flex" role="group">
      {button('grid', t('album_view.grid', 'Show as tiles'), <GridIcon />)}
      {button('list', t('album_view.list', 'Show as list'), <ListIcon />)}
    </div>
  )
}

export default AlbumViewToggle
