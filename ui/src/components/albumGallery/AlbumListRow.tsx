import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ProtectedImage } from '../photoGallery/ProtectedMedia'
import { AlbumBoxAlbum } from './AlbumBox'

const RowImage = ({ src }: { src?: string }) => {
  const [loaded, setLoaded] = useState(false)

  return (
    <div className="relative shrink-0 w-24 h-24 sm:w-28 sm:h-28 rounded-md overflow-hidden">
      {src && (
        <ProtectedImage
          className="object-cover object-center w-full h-full"
          onLoad={() => setLoaded(true)}
          src={src}
        />
      )}
      {!loaded && (
        <div className="bg-gray-100 dark:bg-[#191c1f] animate-pulse w-full h-full absolute top-0" />
      )}
    </div>
  )
}

type AlbumListRowProps = {
  album?: AlbumBoxAlbum
  customLink?: string
}

const AlbumListRow = ({ album, customLink }: AlbumListRowProps) => {
  const { t, i18n } = useTranslation()

  const rowClasses =
    'flex items-center gap-4 p-3 rounded-lg border border-gray-200 dark:border-dark-border bg-white dark:bg-dark-bg2 text-gray-900 dark:text-gray-200'

  if (!album) {
    return (
      <div className={rowClasses}>
        <RowImage />
      </div>
    )
  }

  const details: string[] = []
  if (album.mediaCount !== undefined) {
    details.push(
      album.mediaCount === 1
        ? t('album_view.one_media', '1 photo')
        : t('album_view.media', '{{media}} photos', { media: album.mediaCount })
    )
  }
  if (album.subAlbumCount) {
    details.push(
      album.subAlbumCount === 1
        ? t('album_view.one_folder', '1 folder')
        : t('album_view.folders', '{{folders}} folders', {
            folders: album.subAlbumCount,
          })
    )
  }

  let updated: string | null = null
  if (album.updatedAt) {
    const date = new Date(album.updatedAt)
    if (!isNaN(date.getTime())) {
      updated = date.toLocaleDateString(i18n.language, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    }
  }

  return (
    <Link
      to={customLink || `/album/${album.id}`}
      className={`${rowClasses} hover:border-gray-300 hover:shadow-sm dark:hover:border-gray-500`}
    >
      <RowImage src={album.thumbnail?.thumbnail?.url} />
      <div className="min-w-0">
        <p className="font-semibold text-lg truncate">{album.title}</p>
        {details.length > 0 && (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {details.join(' · ')}
          </p>
        )}
        {updated && (
          <p className="text-sm text-gray-400 dark:text-gray-500">
            {t('album_view.updated', 'Updated {{date}}', { date: updated })}
          </p>
        )}
      </div>
    </Link>
  )
}

export default AlbumListRow
