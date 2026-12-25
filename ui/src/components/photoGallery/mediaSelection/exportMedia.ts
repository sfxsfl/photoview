import urlJoin from 'url-join'
import { API_ENDPOINT } from '../../../apolloClient'

/**
 * jpg: a file every program can open (the high resolution JPEG of a RAW or
 * HEIC photo, the web version of a video, otherwise the original file).
 * original: the file as it is on disk.
 */
export type ExportFormat = 'jpg' | 'original'

export const singleExportURL = (mediaID: string, format: ExportFormat) =>
  urlJoin(API_ENDPOINT, 'download/media', mediaID, format)

export const zipExportURL = (format: ExportFormat) =>
  urlJoin(API_ENDPOINT, 'download/media', format)

/** Time between the downloads of single files, so browsers take all of them */
export const SINGLE_DOWNLOAD_DELAY = 600

/** Downloads each media as a file of its own */
export const exportSingleFiles = (mediaIDs: string[], format: ExportFormat) => {
  mediaIDs.forEach((id, index) => {
    window.setTimeout(() => {
      const link = document.createElement('a')
      link.href = singleExportURL(id, format)
      link.download = ''
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
    }, index * SINGLE_DOWNLOAD_DELAY)
  })
}

const DOWNLOAD_FRAME = 'photoview-export-frame'

/**
 * Downloads the media in one ZIP file. The ids are posted, as there may be
 * too many of them for an address, into a hidden frame, so the page stays
 * when the server answers with an error instead of the file.
 */
export const exportZipFile = (mediaIDs: string[], format: ExportFormat) => {
  let frame = document.querySelector<HTMLIFrameElement>(
    `iframe[name="${DOWNLOAD_FRAME}"]`
  )
  if (!frame) {
    frame = document.createElement('iframe')
    frame.name = DOWNLOAD_FRAME
    frame.style.display = 'none'
    document.body.appendChild(frame)
  }

  const form = document.createElement('form')
  form.method = 'POST'
  form.action = zipExportURL(format)
  form.target = DOWNLOAD_FRAME
  form.style.display = 'none'

  const ids = document.createElement('input')
  ids.type = 'hidden'
  ids.name = 'ids'
  ids.value = mediaIDs.join(',')
  form.appendChild(ids)

  document.body.appendChild(form)
  form.submit()
  form.remove()
}
