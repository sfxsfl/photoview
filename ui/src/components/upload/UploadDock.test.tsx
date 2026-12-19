import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import UploadDock, { UPLOAD_DOCK_QUERY } from './UploadDock'
import { setDragActive, takePendingDrop } from './uploadDrop'

const renderDock = (folders: string[]) =>
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: UPLOAD_DOCK_QUERY },
          result: {
            data: {
              uploadFolders: folders.map(id => ({
                __typename: 'UploadFolder',
                album: { __typename: 'Album', id },
              })),
            },
          },
        },
      ]}
    >
      <MemoryRouter initialEntries={['/timeline']}>
        <UploadDock />
        <Routes>
          <Route path="/upload" element={<p>upload page</p>} />
          <Route path="*" element={<p>other page</p>} />
        </Routes>
      </MemoryRouter>
    </MockedProvider>
  )

test('lights up while files are dragged and opens the upload page with chosen files', async () => {
  renderDock(['2'])

  const dock = (await screen.findByText('Drop photos here')).closest(
    'button'
  ) as HTMLElement
  act(() => setDragActive(true))
  expect(dock.className).toContain('border-solid')
  act(() => setDragActive(false))
  expect(dock.className).toContain('border-dashed')

  const rose = new File(['x'], 'rose.jpg')
  fireEvent.change(screen.getByLabelText('Choose photos to upload'), {
    target: { files: [rose] },
  })

  expect(await screen.findByText('upload page')).toBeInTheDocument()
  expect(await takePendingDrop()).toEqual([{ file: rose, dir: '' }])
})

test('is hidden without a folder of ones own', async () => {
  renderDock([])

  await new Promise(resolve => setTimeout(resolve, 0))
  expect(screen.queryByText('Drop photos here')).toBeNull()
})
