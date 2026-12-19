import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import AlbumUpload, { ALBUM_CAN_UPLOAD_QUERY } from './AlbumUpload'

const canUpload = (allowed: boolean): MockedResponse => ({
  request: { query: ALBUM_CAN_UPLOAD_QUERY, variables: { id: '7' } },
  result: {
    data: { album: { __typename: 'Album', id: '7', canUpload: allowed } },
  },
})

type FakeRequest = {
  method: string
  url: string
  body: FormData
  status: number
  responseText: string
  upload: { onprogress?: (e: unknown) => void }
  onload?: () => void
  withCredentials: boolean
}

let requests: FakeRequest[] = []
const RealXMLHttpRequest = globalThis.XMLHttpRequest
const RealFormData = globalThis.FormData

// jsdom's FormData refuses the File objects of the test environment
class FakeFormData {
  entries: [string, unknown][] = []
  append(name: string, value: unknown) {
    this.entries.push([name, value])
  }
  getAll(name: string) {
    return this.entries.filter(([key]) => key === name).map(([, v]) => v)
  }
}

beforeEach(() => {
  requests = []
  globalThis.FormData = FakeFormData as unknown as typeof FormData
  globalThis.XMLHttpRequest = class {
    upload = {}
    withCredentials = false
    status = 0
    responseText = ''
    onload?: () => void
    method = ''
    url = ''
    open(method: string, url: string) {
      this.method = method
      this.url = url
    }
    send(body: FormData) {
      requests.push(Object.assign(this, { body }) as unknown as FakeRequest)
    }
  } as unknown as typeof XMLHttpRequest
})

afterEach(() => {
  globalThis.XMLHttpRequest = RealXMLHttpRequest
  globalThis.FormData = RealFormData
})

test('is hidden in folders the user may not upload into', async () => {
  render(
    <MockedProvider mocks={[canUpload(false)]}>
      <AlbumUpload albumId="7" onUploaded={vi.fn()} />
    </MockedProvider>
  )

  await new Promise(resolve => setTimeout(resolve, 0))
  expect(screen.queryByRole('button', { name: 'Upload photos' })).toBeNull()
})

test('uploads the chosen files into a new subfolder', async () => {
  const onUploaded = vi.fn()
  render(
    <MockedProvider mocks={[canUpload(true)]}>
      <AlbumUpload albumId="7" onUploaded={onUploaded} />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Upload photos' }))
  const rose = new File(['x'], 'rose.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Choose photos'), {
    target: { files: [rose] },
  })
  fireEvent.change(screen.getByLabelText(/Into a new subfolder/), {
    target: { value: 'Urlaub 2024' },
  })
  const startButton = screen.getByRole('button', { name: 'Upload (1)' })
  fireEvent.click(startButton)

  await waitFor(() => expect(requests).toHaveLength(1))
  const request = requests[0]
  expect(request.method).toBe('POST')
  expect(request.url).toMatch(/\/upload\/album\/7\?folder=Urlaub%202024$/)
  expect(request.body.getAll('files')).toHaveLength(1)

  request.status = 200
  request.responseText = JSON.stringify({
    uploaded: ['rose.jpg'],
    skipped: [{ name: 'notes.txt', reason: 'not a photo or video' }],
  })
  request.onload?.()

  expect(await screen.findByRole('status')).toHaveTextContent('Uploaded: 1.')
  expect(
    screen.getByText('notes.txt: not a photo or video')
  ).toBeInTheDocument()
  expect(onUploaded).toHaveBeenCalled()
})

test('shows the server error, e.g. a read-only folder', async () => {
  render(
    <MockedProvider mocks={[canUpload(true)]}>
      <AlbumUpload albumId="7" onUploaded={vi.fn()} />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Upload photos' }))
  fireEvent.change(screen.getByLabelText('Choose photos'), {
    target: { files: [new File(['x'], 'a.jpg')] },
  })
  const startButton = screen.getByRole('button', { name: 'Upload (1)' })
  fireEvent.click(startButton)

  await waitFor(() => expect(requests).toHaveLength(1))
  requests[0].status = 500
  requests[0].responseText = 'the folder is not writable\n'
  requests[0].onload?.()

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'the folder is not writable'
  )
})

const inFolder = (name: string, relativePath: string) => {
  const file = new File(['xx'], name)
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath })
  return file
}

test('uploads a whole folder, one file per request, keeping its subfolders', async () => {
  render(
    <MockedProvider mocks={[canUpload(true)]}>
      <AlbumUpload albumId="7" onUploaded={vi.fn()} />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Upload photos' }))
  fireEvent.change(screen.getByLabelText('Choose folder'), {
    target: {
      files: [
        inFolder('a.jpg', 'Urlaub/a.jpg'),
        inFolder('b.mov', 'Urlaub/Tag 1/b.mov'),
        inFolder('.DS_Store', 'Urlaub/.DS_Store'),
        inFolder('notes.txt', 'Urlaub/notes.txt'),
      ],
    },
  })

  expect(screen.getByTestId('upload-selection')).toHaveTextContent(
    '2 files in 2 folders'
  )
  expect(screen.getByTestId('upload-selection')).toHaveTextContent(
    '2 other files are left out'
  )

  fireEvent.change(screen.getByLabelText(/Into a new subfolder/), {
    target: { value: 'Import' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Upload (2)' }))

  await waitFor(() => expect(requests).toHaveLength(2))
  expect(
    requests.map(r => decodeURIComponent(r.url.split('folder=')[1]))
  ).toEqual(['Import/Urlaub', 'Import/Urlaub/Tag 1'])
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()

  requests.forEach((request, i) => {
    request.status = 200
    request.responseText = JSON.stringify({
      uploaded: [['a.jpg', 'b.mov'][i]],
      skipped: [],
    })
    request.onload?.()
  })

  expect(await screen.findByRole('status')).toHaveTextContent('Uploaded: 2.')
})
