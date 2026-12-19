import React, { useEffect, useRef, useState } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import urlJoin from 'url-join'
import { API_ENDPOINT } from '../../apolloClient'
import { Button, TextField } from '../../primitives/form/Input'
import {
  QueuedFile,
  filesFromInput,
  registerDropHandler,
  setPendingDrop,
  takePendingDrop,
} from '../../components/upload/uploadDrop'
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

/** Sends files to the upload route, reporting the bytes sent so far */
export const uploadFiles = (
  albumId: string,
  files: File[],
  folder: string,
  onProgress: (bytesSent: number) => void
) =>
  new Promise<UploadResult>((resolve, reject) => {
    const form = new FormData()
    files.forEach(file => form.append('files', file, file.name))

    let url = urlJoin(API_ENDPOINT, 'upload/album', albumId)
    if (folder) url += `?folder=${encodeURIComponent(folder)}`

    const request = new XMLHttpRequest()
    request.open('POST', url)
    request.withCredentials = true
    request.upload.onprogress = event => onProgress(event.loaded)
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

const MEDIA_EXTENSIONS = new Set(
  (
    'jpg jpeg png gif webp bmp tif tiff heic heif avif jxl dng cr2 cr3 crw nef nrw arw srf sr2 ' +
    'orf rw2 raf pef srw x3f 3fr erf kdc mrw raw mp4 m4v mov avi mkv webm 3gp mts m2ts mpg mpeg wmv'
  ).split(' ')
)

/** Whether a file looks like a photo or video; others (and hidden files like .DS_Store) are left out */
export const isMediaFile = (name: string) =>
  !name.startsWith('.') &&
  MEDIA_EXTENSIONS.has(name.split('.').pop()?.toLowerCase() ?? '')

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

/** Phones can pick many photos, but browsers there cannot pick folders */
const canPickFolders = () =>
  !isMobile() && 'webkitdirectory' in document.createElement('input')

const formatSize = (bytes: number) =>
  bytes >= 1 << 30
    ? `${(bytes / (1 << 30)).toFixed(1)} GB`
    : `${Math.max(1, Math.round(bytes / (1 << 20)))} MB`

const PARALLEL_UPLOADS = 3

type Progress = {
  done: number
  total: number
  bytes: number
  totalBytes: number
}

type UploadPanelProps = {
  albumId: string
  /** Called once files are saved; the scanner adds them shortly after */
  onUploaded(): void
  /** Shows a close button */
  onClose?(): void
}

/** Choose photos, videos or whole folders (or drop them anywhere on the page) and upload them into the album's folder */
export const UploadPanel = ({
  albumId,
  onUploaded,
  onClose,
}: UploadPanelProps) => {
  const { t } = useTranslation()
  const [queue, setQueue] = useState<QueuedFile[]>([])
  const [ignored, setIgnored] = useState(0)
  const [folder, setFolder] = useState('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelled = useRef(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)

  const uploading = progress !== null

  useEffect(() => {
    // React does not know the attribute, so it is set on the element itself
    folderInput.current?.setAttribute('webkitdirectory', '')
  }, [])

  // Files dropped anywhere on the page, or before this panel opened, come here
  const receive = (files: Promise<QueuedFile[]>) => {
    if (uploading) return
    files.then(choose).catch((err: Error) => setError(err.message))
  }
  const receiveRef = useRef(receive)
  receiveRef.current = receive
  useEffect(() => {
    const pending = takePendingDrop()
    if (pending) receiveRef.current(pending)
    return registerDropHandler(files => receiveRef.current(files))
  }, [])

  const choose = (files: QueuedFile[]) => {
    const media = files.filter(({ file }) => isMediaFile(file.name))
    setQueue(media)
    setIgnored(files.length - media.length)
    setResult(null)
    setError(null)
  }

  const start = async () => {
    const files = queue
    const totalBytes = files.reduce((sum, { file }) => sum + file.size, 0)
    const sent = new Array<number>(files.length).fill(0)
    const combined: UploadResult = { uploaded: [], skipped: [] }
    let done = 0
    let next = 0
    let firstError: string | null = null

    cancelled.current = false
    setError(null)
    setResult(null)
    setProgress({ done: 0, total: files.length, bytes: 0, totalBytes })

    const report = () =>
      setProgress({
        done,
        total: files.length,
        bytes: sent.reduce((a, b) => a + b, 0),
        totalBytes,
      })

    // A few uploads at a time, one file each: a broken connection costs one file, not all
    const worker = async () => {
      while (!cancelled.current && next < files.length) {
        const index = next++
        const { file, dir } = files[index]
        const target = [folder.trim(), dir].filter(Boolean).join('/')
        try {
          const res = await uploadFiles(albumId, [file], target, bytes => {
            sent[index] = Math.min(bytes, file.size)
            report()
          })
          combined.uploaded.push(...res.uploaded)
          combined.skipped.push(...res.skipped)
        } catch (err) {
          const message = (err as Error).message
          firstError = firstError ?? message
          combined.skipped.push({ name: file.name, reason: message })
        }
        sent[index] = file.size
        done++
        report()
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL_UPLOADS, files.length) }, worker)
    )

    setProgress(null)
    setResult(combined)
    if (combined.uploaded.length === 0 && firstError) setError(firstError)
    setQueue(queue => queue.slice(done))
    if (photoInput.current) photoInput.current.value = ''
    if (folderInput.current) folderInput.current.value = ''
    if (combined.uploaded.length > 0) onUploaded()
  }

  const queuedBytes = queue.reduce((sum, { file }) => sum + file.size, 0)
  const folders = new Set(queue.map(({ dir }) => dir).filter(Boolean)).size
  const bigButton = 'w-full sm:w-auto py-3 sm:py-1'

  return (
    <section
      className="mb-6 p-4 max-w-2xl rounded-lg border-2 border-dashed border-gray-200 dark:border-dark-border"
      aria-label={t('album_upload.title', 'Upload photos')}
    >
      <h2 className="font-semibold mb-1">
        {t('album_upload.title', 'Upload photos')}
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
        {isMobile()
          ? t(
              'album_upload.hint_mobile',
              'Choose photos from your gallery or take new ones with the camera.'
            )
          : t(
              'album_upload.hint',
              'Choose photos or a whole folder with its subfolders, or drop them here.'
            )}
      </p>

      <input
        ref={photoInput}
        className="hidden"
        type="file"
        multiple
        accept="image/*,video/*,.heic,.heif,.dng,.cr2,.cr3,.nef,.arw,.orf,.rw2,.raf,.pef,.srw,.mts,.m2ts"
        aria-label={t('album_upload.choose_photos', 'Choose photos')}
        disabled={uploading}
        onChange={event => choose(filesFromInput(event.target.files ?? []))}
      />
      <input
        ref={folderInput}
        className="hidden"
        type="file"
        aria-label={t('album_upload.choose_folder', 'Choose folder')}
        disabled={uploading}
        onChange={event => choose(filesFromInput(event.target.files ?? []))}
      />
      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <Button
          className={bigButton}
          disabled={uploading}
          onClick={() => photoInput.current?.click()}
        >
          {t('album_upload.choose_photos', 'Choose photos')}
        </Button>
        {canPickFolders() && (
          <Button
            className={bigButton}
            disabled={uploading}
            onClick={() => folderInput.current?.click()}
          >
            {t('album_upload.choose_folder', 'Choose folder')}
          </Button>
        )}
      </div>

      {queue.length > 0 && !uploading && (
        <p className="text-sm mb-3" data-testid="upload-selection">
          {folders > 0
            ? t(
                'album_upload.selected_folders',
                '{{files}} files in {{folders}} folders ({{size}})',
                { files: queue.length, folders, size: formatSize(queuedBytes) }
              )
            : t('album_upload.selected', '{{files}} files ({{size}})', {
                files: queue.length,
                size: formatSize(queuedBytes),
              })}
          {ignored > 0 &&
            ' · ' +
              t('album_upload.ignored', '{{files}} other files are left out', {
                files: ignored,
              })}
        </p>
      )}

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

      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <Button
          className={bigButton}
          variant="positive"
          disabled={uploading || queue.length === 0}
          onClick={() => {
            start().catch((err: Error) => setError(err.message))
          }}
        >
          {t('album_upload.start', 'Upload ({{files}})', {
            files: queue.length,
          })}
        </Button>
        {uploading ? (
          <Button
            className={bigButton}
            variant="negative"
            onClick={() => (cancelled.current = true)}
          >
            {t('general.action.cancel', 'Cancel')}
          </Button>
        ) : (
          onClose && (
            <Button className={bigButton} onClick={onClose}>
              {t('general.action.close', 'Close')}
            </Button>
          )
        )}
      </div>

      {progress && (
        <div className="mt-3">
          <progress
            className="w-full"
            max={progress.totalBytes || 1}
            value={progress.bytes}
            aria-label={t('album_upload.progress', 'Upload progress')}
          />
          <p className="text-sm">
            {t(
              'album_upload.progress_text',
              '{{done}} of {{total}} files ({{percent}} %)',
              {
                done: progress.done,
                total: progress.total,
                percent: Math.round(
                  (100 * progress.bytes) / (progress.totalBytes || 1)
                ),
              }
            )}
          </p>
        </div>
      )}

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
            <ul className="mt-1 text-red-600 max-h-40 overflow-y-auto">
              {result.skipped.map((skipped, i) => (
                <li key={`${skipped.name}-${i}`}>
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

type AlbumUploadProps = {
  albumId: string
  onUploaded(): void
}

/** On an album page: a button for the folder's owner (and admins) that opens the upload panel; dropping files onto the page opens it too */
const AlbumUpload = ({ albumId, onUploaded }: AlbumUploadProps) => {
  const { t } = useTranslation()
  const { data } = useQuery<albumCanUpload, albumCanUploadVariables>(
    ALBUM_CAN_UPLOAD_QUERY,
    { variables: { id: albumId } }
  )
  const [open, setOpen] = useState(false)
  const canUpload = !!data?.album.canUpload

  // Files dropped on the page open the panel, which then takes them
  useEffect(() => {
    if (!canUpload || open) return
    return registerDropHandler(files => {
      setPendingDrop(files)
      setOpen(true)
    })
  }, [canUpload, open])

  if (!canUpload) return null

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
    <UploadPanel
      albumId={albumId}
      onUploaded={onUploaded}
      onClose={() => setOpen(false)}
    />
  )
}

export default AlbumUpload
