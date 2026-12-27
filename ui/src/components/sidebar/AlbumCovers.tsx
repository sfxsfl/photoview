import React, { useState, useEffect } from 'react'
import { useMutation, gql } from '@apollo/client'
import { useTranslation } from 'react-i18next'

import { SidebarSection, SidebarSectionTitle } from './SidebarComponents'

import {
  setAlbumCover,
  setAlbumCoverVariables,
} from './__generated__/setAlbumCover'
import {
  resetAlbumCover,
  resetAlbumCoverVariables,
} from './__generated__/resetAlbumCover'
import { authToken } from '../../helpers/authentication'

const RESET_ALBUM_COVER_MUTATION = gql`
  mutation resetAlbumCover($albumID: ID!) {
    resetAlbumCover(albumID: $albumID) {
      id
      thumbnail {
        id
        thumbnail {
          url
        }
      }
    }
  }
`
const SET_ALBUM_COVER_MUTATION = gql`
  mutation setAlbumCover($coverID: ID!, $albumID: ID) {
    setAlbumCover(coverID: $coverID, albumID: $albumID) {
      id
      thumbnail {
        id
        thumbnail {
          url
        }
      }
    }
  }
`

type SidebarPhotoCoverProps = {
  cover_id: string
  /**
   * the albums the photo can be the cover of: its own first, then those
   * above it, the closest first
   */
  albums?: { id: string; title: string }[]
}

/**
 * Makes the photo the cover of its folder, or of a folder above it, e.g. a
 * year folder that holds only sub-folders.
 */
export const SidebarPhotoCover = ({
  cover_id,
  albums = [],
}: SidebarPhotoCoverProps) => {
  const { t } = useTranslation()
  const [albumID, setAlbumID] = useState<string | undefined>(albums[0]?.id)
  const [done, setDone] = useState<string | null>(null)

  const [setAlbumCover, { loading }] = useMutation<
    setAlbumCover,
    setAlbumCoverVariables
  >(SET_ALBUM_COVER_MUTATION)

  const albumKey = albums.map(a => a.id).join(',')
  useEffect(() => {
    setAlbumID(albums[0]?.id)
    setDone(null)
  }, [cover_id, albumKey])

  // hide when not authenticated
  if (!authToken()) {
    return null
  }

  const chosen = albums.find(a => a.id === albumID)

  return (
    <SidebarSection>
      <SidebarSectionTitle>
        {t('sidebar.album.album_cover', 'Album cover')}
      </SidebarSectionTitle>
      <div className="px-4 py-2 border-gray-100 dark:border-dark-border2 border-b border-t flex flex-wrap items-center gap-2">
        {albums.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            {t('sidebar.album.cover_for', 'Cover of')}
            <select
              className="border rounded px-2 py-1 bg-white dark:bg-dark-input-bg dark:border-dark-input-border dark:text-dark-input-text"
              value={albumID}
              onChange={e => {
                setAlbumID(e.target.value)
                setDone(null)
              }}
              aria-label={t('sidebar.album.cover_for', 'Cover of')}
            >
              {albums.map(a => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="disabled:opacity-50 text-green-500 font-bold uppercase text-xs"
          disabled={loading}
          onClick={() => {
            setDone(null)
            setAlbumCover({
              variables: {
                coverID: cover_id,
                albumID: albumID ?? null,
              },
            })
              .then(() =>
                setDone(
                  chosen
                    ? t(
                        'sidebar.album.cover_set_for',
                        'This photo is now the cover of "{{name}}".',
                        { name: chosen.title }
                      )
                    : t(
                        'sidebar.album.cover_set',
                        'This photo is now the album cover.'
                      )
                )
              )
              .catch(() => {
                // the error link shows the error
              })
          }}
        >
          <span>
            {t('sidebar.album.set_cover', 'Set as album cover photo')}
          </span>
        </button>
        {done && (
          <p
            role="status"
            className="w-full text-sm text-green-700 dark:text-green-400"
          >
            {done}
          </p>
        )}
      </div>
    </SidebarSection>
  )
}

type SidebarAlbumCoverProps = {
  id: string
}

export const SidebarAlbumCover = ({ id }: SidebarAlbumCoverProps) => {
  const { t } = useTranslation()

  const [resetAlbumCover] = useMutation<
    resetAlbumCover,
    resetAlbumCoverVariables
  >(RESET_ALBUM_COVER_MUTATION, {
    variables: {
      albumID: id,
    },
  })

  const [buttonDisabled, setButtonDisabled] = useState(false)

  useEffect(() => {
    setButtonDisabled(false)
  }, [id])

  return (
    <SidebarSection>
      <SidebarSectionTitle>
        {t('sidebar.album.album_cover', 'Album cover')}
      </SidebarSectionTitle>
      <div>
        <table className="border-collapse w-full">
          <tfoot>
            <tr className="text-left border-gray-100 dark:border-dark-border2 border-b border-t">
              <td colSpan={2} className="pl-4 py-2">
                <button
                  className="disabled:opacity-50 text-red-500 font-bold uppercase text-xs"
                  disabled={buttonDisabled}
                  onClick={() => {
                    setButtonDisabled(true),
                      resetAlbumCover({
                        variables: {
                          albumID: id,
                        },
                      })
                  }}
                >
                  <span>
                    {t('sidebar.album.reset_cover', 'Reset cover photo')}
                  </span>
                </button>
                {buttonDisabled && (
                  <p role="status" className="text-sm mt-1">
                    {t(
                      'sidebar.album.cover_reset_done',
                      'The newest photo is the cover again.'
                    )}
                  </p>
                )}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400">
          {t(
            'sidebar.album.cover_hint',
            'To choose a cover, open a photo of this folder or of one of its sub-folders and use "Album cover" in its info.'
          )}
        </p>
      </div>
    </SidebarSection>
  )
}
