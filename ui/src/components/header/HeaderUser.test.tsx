import React from 'react'
import { render, screen } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import HeaderUser, { HEADER_USER_QUERY } from './HeaderUser'

const renderHeader = (uploadFolders: string[]) =>
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: HEADER_USER_QUERY },
          result: {
            data: {
              myUser: { __typename: 'User', id: '2', username: 'julian' },
              uploadFolders: uploadFolders.map(id => ({
                __typename: 'UploadFolder',
                album: { __typename: 'Album', id },
              })),
            },
          },
        },
      ]}
    >
      <MemoryRouter>
        <HeaderUser />
      </MemoryRouter>
    </MockedProvider>
  )

test('shows the username, an upload button and a link to the settings', async () => {
  renderHeader(['2'])

  expect(await screen.findByText('julian')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'href',
    '/settings'
  )
  expect(screen.getByRole('link', { name: 'Upload' })).toHaveAttribute(
    'href',
    '/upload'
  )
})

test('has no upload button without a folder of ones own', async () => {
  renderHeader([])

  expect(await screen.findByText('julian')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Upload' })).toBeNull()
})
