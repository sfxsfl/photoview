import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { gql } from '@apollo/client'
import { SidebarPhotoCover } from './AlbumCovers'
import * as authentication from '../../helpers/authentication'

vi.mock('../../helpers/authentication.ts')
const authToken = vi.mocked(authentication.authToken)

const SET_ALBUM_COVER = gql`
  mutation setAlbumCover($coverID: ID!, $albumID: ID) {
    setAlbumCover(coverID: $coverID, albumID: $albumID) {
      id
      thumbnail {
        id
        thumbnail {
          url
        }
      }
    }
  }
`

test('a photo of a sub-folder becomes the cover of the year folder', async () => {
  authToken.mockImplementation(() => 'token')
  const set = vi.fn(() => ({
    data: {
      setAlbumCover: {
        __typename: 'Album',
        id: '20',
        thumbnail: {
          __typename: 'Media',
          id: '5',
          thumbnail: { __typename: 'MediaURL', url: '/t.jpg' },
        },
      },
    },
  }))
  render(
    <MockedProvider
      mocks={[
        {
          request: {
            query: SET_ALBUM_COVER,
            variables: { coverID: '5', albumID: '20' },
          },
          result: set,
        },
      ]}
    >
      <SidebarPhotoCover
        cover_id="5"
        albums={[
          { id: '21', title: '2005-Family' },
          { id: '20', title: '2005' },
        ]}
      />
    </MockedProvider>
  )

  expect(screen.getByRole('combobox', { name: 'Cover of' })).toHaveValue('21')
  await userEvent.selectOptions(
    screen.getByRole('combobox', { name: 'Cover of' }),
    '20'
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Set as album cover photo' })
  )
  expect(await screen.findByRole('status')).toHaveTextContent(
    'This photo is now the cover of "2005".'
  )
  expect(set).toHaveBeenCalled()
})

test('no choice for a photo of a folder without folders above', () => {
  authToken.mockImplementation(() => 'token')
  render(
    <MockedProvider mocks={[]}>
      <SidebarPhotoCover cover_id="5" albums={[{ id: '21', title: 'Fotos' }]} />
    </MockedProvider>
  )
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(
    screen.getByRole('button', { name: 'Set as album cover photo' })
  ).toBeInTheDocument()
})
