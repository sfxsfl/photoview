import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import UploadPage, { UPLOAD_FOLDERS_QUERY } from './UploadPage'

vi.mock('../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

const folders = (labels: [string, string][]): MockedResponse => ({
  request: { query: UPLOAD_FOLDERS_QUERY },
  result: {
    data: {
      uploadFolders: labels.map(([id, label]) => ({
        __typename: 'UploadFolder',
        label,
        album: { __typename: 'Album', id },
      })),
    },
  },
})

const renderPage = (mock: MockedResponse) =>
  render(
    <MockedProvider mocks={[mock]}>
      <MemoryRouter>
        <UploadPage />
      </MemoryRouter>
    </MockedProvider>
  )

test('chooses the folder to upload into', async () => {
  renderPage(
    folders([
      ['2', 'Bilder - Julian'],
      ['9', 'Bilder - Julian/Urlaub 2024'],
    ])
  )

  const target = await screen.findByLabelText('Upload into folder')
  expect(target).toHaveValue('2')
  fireEvent.change(target, { target: { value: '9' } })
  expect(target).toHaveValue('9')

  expect(
    screen.getByRole('button', { name: 'Choose photos' })
  ).toBeInTheDocument()
  // the page is the panel, there is nothing to close
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
})

test('explains that a folder of ones own is needed', async () => {
  renderPage(folders([]))

  expect(
    await screen.findByText(/do not have a folder of your own/)
  ).toBeInTheDocument()
})
