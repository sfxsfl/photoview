/** A file to upload and the folder it goes into, relative to the target folder ("" for the folder itself) */
export type QueuedFile = { file: File; dir: string }

type Entry = {
  isFile: boolean
  isDirectory: boolean
  name: string
  fullPath: string
  file?(success: (file: File) => void, error: (err: unknown) => void): void
  createReader?(): {
    readEntries(
      success: (entries: Entry[]) => void,
      error: (err: unknown) => void
    ): void
  }
}

const parentDir = (relativePath: string) =>
  relativePath.replace(/^\//, '').split('/').slice(0, -1).join('/')

/** Files from a file input; a folder input keeps each file's path within the chosen folder */
export const filesFromInput = (files: FileList | File[]): QueuedFile[] =>
  Array.from(files).map(file => ({
    file,
    dir: parentDir(file.webkitRelativePath || ''),
  }))

/**
 * Files of a drop, walking into dropped folders. The entries are read right away, as the browser
 * empties the drop's data once the event is over. Without folder support only the files are kept.
 */
export const filesFromDrop = (data: DataTransfer): Promise<QueuedFile[]> => {
  const entries = Array.from(data.items ?? [])
    .filter(item => item.kind === 'file')
    .map(item => item.webkitGetAsEntry?.() as Entry | null | undefined)
    .filter((entry): entry is Entry => !!entry)

  if (entries.length === 0) {
    return Promise.resolve(filesFromInput(data.files ?? []))
  }

  const result: QueuedFile[] = []
  const walk = async (entry: Entry): Promise<void> => {
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((resolve, reject) =>
        entry.file?.(resolve, reject)
      )
      result.push({ file, dir: parentDir(entry.fullPath) })
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader()
      // readEntries returns the folder's content in batches until it returns none
      for (;;) {
        const batch = await new Promise<Entry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject)
        )
        if (batch.length === 0) break
        for (const child of batch) await walk(child)
      }
    }
  }
  return (async () => {
    for (const entry of entries) await walk(entry)
    return result
  })()
}

/** Whether a drag carries files, not text or a link from the page */
export const draggingFiles = (event: DragEvent) =>
  !!event.dataTransfer &&
  Array.from(event.dataTransfer.types ?? []).includes('Files')

type DropHandler = (files: Promise<QueuedFile[]>) => void

// Upload areas on the current page take drops; the most recently shown one wins
const handlers: DropHandler[] = []

/** Lets an upload area receive files dropped anywhere on the page, until the returned function is called */
export const registerDropHandler = (handler: DropHandler) => {
  handlers.push(handler)
  return () => {
    const index = handlers.lastIndexOf(handler)
    if (index >= 0) handlers.splice(index, 1)
  }
}

/** Passes dropped files to the page's upload area; false if there is none */
export const deliverDrop = (files: Promise<QueuedFile[]>) => {
  const handler = handlers[handlers.length - 1]
  if (!handler) return false
  handler(files)
  return true
}

// Files dropped on a page without an upload area wait here for the upload page
let pending: Promise<QueuedFile[]> | null = null

export const setPendingDrop = (files: Promise<QueuedFile[]>) => {
  pending = files
}

/** The files dropped before the upload page opened, if any; they are handed out once */
export const takePendingDrop = () => {
  const files = pending
  pending = null
  return files
}

// Whether files are being dragged over the page, for upload areas to light up
let dragActive = false
const dragListeners = new Set<(active: boolean) => void>()

export const setDragActive = (active: boolean) => {
  if (active === dragActive) return
  dragActive = active
  dragListeners.forEach(listener => listener(active))
}

export const subscribeDragActive = (listener: (active: boolean) => void) => {
  dragListeners.add(listener)
  return () => {
    dragListeners.delete(listener)
  }
}

export const isDragActive = () => dragActive

/** Hands files to the page's upload area, or opens the upload page with them */
export const sendToUpload = (
  files: Promise<QueuedFile[]>,
  navigate: (path: string) => void
) => {
  if (!deliverDrop(files)) {
    setPendingDrop(files)
    navigate('/upload')
  }
}
