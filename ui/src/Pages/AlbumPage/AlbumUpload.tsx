import React, { useRef, useState } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import urlJoin from 'url-join'
import { API_ENDPOINT } from '../../apolloClient'
import { Button, TextField } from '../../primitives/form/Input'
import {
  albumCanUpload,
  albumCanUploadVariables,
} from './__generated__/albumCanUpload'

export const ALBUM_CAN_UPLOAD_QUERY = gql`
  query albumCanUpload($id: ID!) {
    album(id: $id) {
      id
      canUpload
    }
  }
`

export type UploadResult = {
  uploaded: string[]
  skipped: { name: string; reason: string }[]
}

/** Sends the files to the upload route, reporting progress from 0 to 1 */
export const uploadFiles = (
  albumId: string,
  files: File[],
  folder: string,
  onProgress: (fraction: number) => void
) =>
  new Promise<UploadResult>((resolve, reject) => {
    const form = new FormData()
    files.forEach(file => form.append('files', file, file.name))

    let url = urlJoin(API_ENDPOINT, 'upload/album', albumId)
    if (folder.trim()) url += `?folder=${encodeURIComponent(folder.trim())}`

    const request = new XMLHttpRequest()
    request.open('POST', url)
    request.withCredentials = true
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    request.onload = () => {
      if (request.status === 200) {
        resolve(JSON.parse(request.responseText) as UploadResult)
      } else {
        reject(new Error(request.responseText.trim() || request.statusText))
      }
    }
    request.onerror = () => reject(new Error('network error'))
    request.send(form)
  })

const ACCEPTED_FILES =
  'image/*,video/*,.heic,.heif,.dng,.cr2,.cr3,.nef,.arw,.orf,.rw2,.raf,.pef,.srw,.mts,.m2ts'

type AlbumUploadProps = {
  albumId: string
  /** Called once the files are saved; the scanner adds them shortly after */
  onUploaded(): void
}

/** Lets the folder's owner (and admins) add photos and videos to the album, optionally in a new subfolder */
const AlbumUpload = ({ albumId, onUploaded }: AlbumUploadProps) => {
  const { t } = useTranslation()
  const { data } = useQuery<albumCanUpload, albumCanUploadVariables>(
    ALBUM_CAN_UPLOAD_QUERY,
    { variables: { id: albumId } }
  )

  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [folder, setFolder] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  if (!data?.album.canUpload) return null

  const start = () => {
    setError(null)
    setResult(null)
    setProgress(0)
    uploadFiles(albumId, files, folder, setProgress)
      .then(result => {
        setResult(result)
        setFiles([])
        if (fileInput.current) fileInput.current.value = ''
        if (result.uploaded.length > 0) onUploaded()
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setProgress(null))
  }

  const uploading = progress !== null

  if (!open) {
    return (
      <div className="mb-4">
        <Button onClick={() => setOpen(true)}>
          {t('album_upload.open', 'Upload photos')}
        </Button>
      </div>
    )
  }

  return (
    <section
      className="mb-6 p-4 max-w-2xl rounded-lg border border-gray-200 dark:border-dark-border"
      aria-label={t('album_upload.title', 'Upload photos')}
    >
      <h2 className="font-semibold mb-3">
        {t('album_upload.title', 'Upload photos')}
      </h2>
      <label className="block mb-3">
        <span className="block text-sm mb-1">
          {t('album_upload.files', 'Photos and videos')}
        </span>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPTED_FILES}
          disabled={uploading}
          onChange={event => setFiles(Array.from(event.target.files ?? []))}
        />
      </label>
      <TextField
        wrapperClassName="mb-3"
        className="w-full"
        label={t(
          'album_upload.folder',
          'Into a new subfolder (optional, leave empty for this folder)'
        )}
        value={folder}
        disabled={uploading}
        onChange={event => setFolder(event.target.value)}
      />
      <div className="flex items-center gap-3">
        <Button
          variant="positive"
          disabled={uploading || files.length === 0}
          onClick={start}
        >
          {t('album_upload.start', 'Upload ({{files}})', {
            files: files.length,
          })}
        </Button>
        <Button disabled={uploading} onClick={() => setOpen(false)}>
          {t('general.action.close', 'Close')}
        </Button>
        {uploading && (
          <progress
            className="flex-grow"
            max={1}
            value={progress}
            aria-label={t('album_upload.progress', 'Upload progress')}
          />
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="mt-3 text-sm">
          <p>
            {t(
              'album_upload.done',
              'Uploaded: {{files}}. They appear here once the scanner has processed them.',
              { files: result.uploaded.length }
            )}
          </p>
          {result.skipped.length > 0 && (
            <ul className="mt-1 text-red-600">
              {result.skipped.map(skipped => (
                <li key={skipped.name}>
                  {skipped.name}: {skipped.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export default AlbumUpload
