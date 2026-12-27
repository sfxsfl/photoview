import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import MediaSidebarTrashButton, {
  SET_MEDIA_TRASHED_MUTATION,
} from './MediaSidebarTrash'
import { ADMIN_QUERY } from '../../layout/Layout'
import { SidebarContext } from '../Sidebar'

import * as authentication from '../../../helpers/authentication'

vi.mock('../../../helpers/authentication.ts')

const authToken = vi.mocked(authentication.authToken)

const adminMock = (admin: boolean): MockedResponse => ({
  request: { query: ADMIN_QUERY },
  result: { data: { myUser: { admin, __typename: 'User' } } },
})

const renderButton = (
  mocks: MockedResponse[],
  media: {
    id: string
    trashed?: boolean
    canTrash?: boolean
    album?: { id: string }
  },
  updateSidebar = vi.fn()
) =>
  render(
    <MockedProvider mocks={mocks}>
      <SidebarContext.Provider
        value={{
          updateSidebar,
          content: null,
          pinned: false,
          setPinned: vi.fn(),
        }}
      >
        <MediaSidebarTrashButton media={media} />
      </SidebarContext.Provider>
    </MockedProvider>
  )

describe('MediaSidebarTrashButton', () => {
  beforeEach(() => {
    authToken.mockImplementation(() => 'token-here')
  })

  test('is hidden for users that may not trash the media', async () => {
    renderButton([adminMock(false)], {
      id: '1',
      trashed: false,
      canTrash: false,
    })

    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.queryByRole('button')).toBeNull()
  })

  test('moves the media to the trash and closes the sidebar', async () => {
    let mutationCalled = false
    const trashMock: MockedResponse = {
      request: {
        query: SET_MEDIA_TRASHED_MUTATION,
        variables: { mediaId: '1', trashed: true },
      },
      result: () => {
        mutationCalled = true
        return {
          data: {
            setMediaTrashed: { id: '1', trashed: true, __typename: 'Media' },
          },
        }
      },
    }
    const updateSidebar = vi.fn()

    renderButton(
      [adminMock(true), trashMock],
      { id: '1', trashed: false, canTrash: true, album: { id: '2' } },
      updateSidebar
    )

    const button = await screen.findByRole('button', { name: 'Move to trash' })
    await userEvent.click(button)

    await waitFor(() => expect(updateSidebar).toHaveBeenCalledWith(null))
    expect(mutationCalled).toBe(true)
  })

  test('shows a restore button for media in the trash', async () => {
    renderButton([adminMock(true)], { id: '1', trashed: true, canTrash: true })

    expect(
      await screen.findByRole('button', { name: 'Restore from trash' })
    ).toBeInTheDocument()
  })
})
