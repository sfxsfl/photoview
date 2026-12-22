import { DuplicateMatch } from '../../__generated__/globalTypes'
import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import DuplicatesPage, {
  DUPLICATE_MEDIA_QUERY,
  TRASH_DUPLICATES_MUTATION,
  formatFileSize,
} from './DuplicatesPage'
import { useIsAdmin } from '../../components/routes/AuthorizedRoute'
import { SET_MEDIA_TRASHED_MUTATION } from '../../components/sidebar/MediaSidebar/MediaSidebarTrash'

vi.mock('../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))
vi.mock('../../components/routes/AuthorizedRoute', () => ({
  useIsAdmin: vi.fn(),
}))

const isAdmin = vi.mocked(useIsAdmin)

const media = (id: string, path: string) => ({
  __typename: 'Media',
  id,
  title: path.split('/').pop(),
  path,
  fileSize: 2 * 1024 * 1024,
  date: '2024-05-01T10:00:00Z',
  blurhash: null,
  thumbnail: { __typename: 'MediaURL', url: `/api/photo/thumb_${id}.jpg` },
  highRes: {
    __typename: 'MediaURL',
    url: `/api/photo/high_${id}.jpg`,
    width: 4000,
    height: 3000,
  },
  album: { __typename: 'Album', id: '7', title: 'family' },
})

const duplicatesQuery = (
  sets: { checksum: string; media: ReturnType<typeof media>[] }[]
): MockedResponse => ({
  request: {
    query: DUPLICATE_MEDIA_QUERY,
    variables: { match: DuplicateMatch.CONTENT },
  },
  result: {
    data: {
      myDuplicateMedia: sets.map(set => ({
        __typename: 'DuplicateMediaSet',
        key: set.checksum,
        ...set,
      })),
    },
  },
})

const oneSet = duplicatesQuery([
  {
    checksum: 'aaa',
    media: [media('1', '/photos/a.jpg'), media('2', '/photos/copy/a.jpg')],
  },
])

test('formats file sizes', () => {
  expect(formatFileSize(null)).toBeNull()
  expect(formatFileSize(500)).toBe('500 B')
  expect(formatFileSize(2048)).toBe('2.0 KB')
  expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB')
})

test('lists sets of identical files without trash actions for regular users', async () => {
  isAdmin.mockReturnValue(false)

  render(
    <MockedProvider mocks={[oneSet]}>
      <DuplicatesPage />
    </MockedProvider>
  )

  expect(await screen.findByText('/photos/copy/a.jpg')).toBeInTheDocument()
  expect(screen.getByText('/photos/a.jpg')).toBeInTheDocument()
  expect(screen.getByText('2 identical files')).toBeInTheDocument()
  expect(screen.getByText(/2\.0 MB/)).toBeInTheDocument()

  expect(screen.queryByRole('radio')).toBeNull()
  expect(screen.queryByRole('button', { name: /trash/i })).toBeNull()
  expect(
    screen.getByText(/Only administrators can move copies to the trash/)
  ).toBeInTheDocument()
})

test('shows a message when there are no duplicates', async () => {
  isAdmin.mockReturnValue(true)

  render(
    <MockedProvider mocks={[duplicatesQuery([])]}>
      <DuplicatesPage />
    </MockedProvider>
  )

  expect(await screen.findByText('No duplicates found')).toBeInTheDocument()
})

describe('keeping one copy', () => {
  let trashCalled = false
  const trashMock: MockedResponse = {
    request: {
      query: TRASH_DUPLICATES_MUTATION,
      variables: { keepMediaId: '2' },
    },
    result: () => {
      trashCalled = true
      return {
        data: {
          trashDuplicates: [
            {
              __typename: 'Media',
              id: '1',
              trashed: true,
              album: { __typename: 'Album', id: '7' },
            },
          ],
        },
      }
    },
  }

  beforeEach(() => {
    trashCalled = false
    isAdmin.mockReturnValue(true)
  })

  test('trashes the other copies after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(
      <MockedProvider mocks={[oneSet, trashMock, duplicatesQuery([])]}>
        <DuplicatesPage />
      </MockedProvider>
    )

    // The first copy is selected by default; keep the second one instead
    const keepFirst = await screen.findByLabelText('Keep /photos/a.jpg')
    expect(keepFirst).toBeChecked()
    await userEvent.click(screen.getByLabelText('Keep /photos/copy/a.jpg'))

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Keep selected, move 1 others to trash',
      })
    )

    expect(confirm).toHaveBeenCalledWith(
      'Keep "/photos/copy/a.jpg" and move the 1 other copies to the trash? The files stay on disk.'
    )
    expect(await screen.findByText('No duplicates found')).toBeInTheDocument()
    expect(trashCalled).toBe(true)

    confirm.mockRestore()
  })

  test('does nothing when the confirmation is cancelled', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)

    render(
      <MockedProvider mocks={[oneSet, trashMock]}>
        <DuplicatesPage />
      </MockedProvider>
    )

    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Keep selected, move 1 others to trash',
      })
    )

    expect(confirm).toHaveBeenCalled()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(trashCalled).toBe(false)
    expect(screen.getByText('/photos/copy/a.jpg')).toBeInTheDocument()

    confirm.mockRestore()
  })
})

test('lists files with the same name and trashes a single one', async () => {
  isAdmin.mockReturnValue(true)

  const byName = (sets: ReturnType<typeof media>[][]): MockedResponse => ({
    request: {
      query: DUPLICATE_MEDIA_QUERY,
      variables: { match: DuplicateMatch.FILE_NAME },
    },
    result: {
      data: {
        myDuplicateMedia: sets.map(media => ({
          __typename: 'DuplicateMediaSet',
          key: 'img_1.jpg',
          checksum: null,
          media,
        })),
      },
    },
  })

  const small = media('1', '/photos/IMG_1.jpg')
  const large = { ...media('2', '/photos/old/IMG_1.jpg'), fileSize: 5000000 }

  render(
    <MockedProvider
      mocks={[
        duplicatesQuery([]),
        byName([[small, large]]),
        {
          request: {
            query: SET_MEDIA_TRASHED_MUTATION,
            variables: { mediaId: '1', trashed: true },
          },
          result: {
            data: {
              setMediaTrashed: { __typename: 'Media', id: '1', trashed: true },
            },
          },
        },
        byName([]),
      ]}
    >
      <DuplicatesPage />
    </MockedProvider>
  )

  await userEvent.click(await screen.findByText('Same file name'))
  expect(await screen.findByText('/photos/old/IMG_1.jpg')).toBeInTheDocument()
  expect(
    screen.getByText('Largest file, probably the best quality')
  ).toBeInTheDocument()

  const trash = screen.getAllByRole('button', { name: 'Move to trash' })
  expect(trash).toHaveLength(2)
  await userEvent.click(trash[0])

  expect(await screen.findByText('No duplicates found')).toBeInTheDocument()
})
