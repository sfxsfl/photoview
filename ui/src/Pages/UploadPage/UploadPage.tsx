import React, { useState } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import Dropdown from '../../primitives/form/Dropdown'
import Loader from '../../primitives/Loader'
import { UploadPanel } from '../AlbumPage/AlbumUpload'
import { uploadFolders } from './__generated__/uploadFolders'

export const UPLOAD_FOLDERS_QUERY = gql`
  query uploadFolders {
    uploadFolders {
      label
      album {
        id
      }
    }
  }
`

/** Upload photos and folders into one of the user's own folders */
const UploadPage = () => {
  const { t } = useTranslation()
  const { data, loading, error } = useQuery<uploadFolders>(
    UPLOAD_FOLDERS_QUERY,
    { fetchPolicy: 'cache-and-network' }
  )
  const [chosen, setChosen] = useState<string | null>(null)
  const [uploaded, setUploaded] = useState(false)

  const folders = data?.uploadFolders ?? []
  const albumId = chosen ?? folders[0]?.album.id ?? null

  return (
    <Layout title={t('upload_page.title', 'Upload')}>
      <h1 className="text-2xl mb-4">{t('upload_page.title', 'Upload')}</h1>
      {error && <div>{error.message}</div>}
      <Loader active={loading && !data} />
      {data && folders.length === 0 && (
        <p className="text-gray-600 dark:text-gray-400 max-w-2xl">
          {t(
            'upload_page.no_folders',
            'You do not have a folder of your own to upload into yet. An admin can add one for your account under Settings → Users.'
          )}
        </p>
      )}
      {albumId && (
        <>
          <label className="block mb-4 max-w-2xl">
            <span className="block text-sm font-semibold mb-1">
              {t('upload_page.target', 'Upload into folder')}
            </span>
            <Dropdown
              className="w-full py-2 sm:py-0.5"
              selected={albumId}
              items={folders.map(folder => ({
                value: folder.album.id,
                label: folder.label,
              }))}
              setSelected={value => {
                setChosen(value)
                setUploaded(false)
              }}
            />
          </label>
          <UploadPanel albumId={albumId} onUploaded={() => setUploaded(true)} />
          {uploaded && (
            <Link to={`/album/${albumId}`} className="text-sm hover:underline">
              {t('upload_page.open_folder', 'Open the folder →')}
            </Link>
          )}
        </>
      )}
    </Layout>
  )
}

export default UploadPage
