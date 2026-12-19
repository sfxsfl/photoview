import React from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import UploadDropZone from './UploadDropZone'
import { QueuedFile, registerDropHandler, takePendingDrop } from './uploadDrop'

// Like a drag from Windows Explorer: no folder entries, only files
const dragEvent = (type: string, files: File[] = []) => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', {
    value: { types: ['Files'], items: [], files, dropEffect: 'none' },
  })
  return event
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <UploadDropZone />
      <Routes>
        <Route path="/upload" element={<p>upload page</p>} />
        <Route path="*" element={<p>other page</p>} />
      </Routes>
    </MemoryRouter>
  )

test('shows where to drop and allows copying the files', () => {
  renderAt('/')

  act(() => {
    window.dispatchEvent(dragEvent('dragenter'))
  })
  expect(screen.getByTestId('upload-drop-zone')).toHaveTextContent(
    'Drop here to upload'
  )

  const over = dragEvent('dragover')
  window.dispatchEvent(over)
  expect(over.defaultPrevented).toBe(true)
  expect((over as unknown as DragEvent).dataTransfer?.dropEffect).toBe('copy')

  act(() => {
    window.dispatchEvent(dragEvent('dragleave'))
  })
  expect(screen.queryByTestId('upload-drop-zone')).toBeNull()
})

test('opens the upload page with files dropped on another page', async () => {
  renderAt('/timeline')
  const rose = new File(['x'], 'rose.jpg')

  const drop = dragEvent('drop', [rose])
  act(() => {
    window.dispatchEvent(drop)
  })

  expect(drop.defaultPrevented).toBe(true)
  expect(await screen.findByText('upload page')).toBeInTheDocument()
  const pending = takePendingDrop()
  expect(await pending).toEqual([{ file: rose, dir: '' }])
})

test('gives the files to an upload area on the page', async () => {
  renderAt('/album/2')
  let received: Promise<QueuedFile[]> | null = null
  const unregister = registerDropHandler(files => (received = files))

  act(() => {
    window.dispatchEvent(dragEvent('drop', [new File(['x'], 'a.jpg')]))
  })

  await waitFor(() => expect(received).not.toBeNull())
  expect(screen.getByText('other page')).toBeInTheDocument()
  expect(takePendingDrop()).toBeNull()
  unregister()
})

test('ignores drags of text or links', () => {
  renderAt('/')
  const event = new Event('dragover', { cancelable: true })
  Object.defineProperty(event, 'dataTransfer', {
    value: { types: ['text/plain'] },
  })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
})
