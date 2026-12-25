import { DuplicateMatch } from '../../__generated__/globalTypes'
import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import DuplicatesPage, {
  DUPLICATE_MEDIA_QUERY,
  TRASH_DUPLICATES_MUTATION,
  TRASH_MEDIA_MUTATION,
  formatFileSize,
  cameraName,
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

// more sets load while scrolling
beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const media = (id: string, path: string) => ({
  __typename: 'Media',
  id,
  title: path.split('/').pop(),
  path,
  fileSize: 2 * 1024 * 1024,
  checksum: 'aaa' as string | null,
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
  exif: null as null | {
    __typename: 'MediaEXIF'
    id: string
    camera: string | null
    maker: string | null
    dateShot: string | null
  },
})

const duplicatesQuery = (
  sets: { checksum: string; media: ReturnType<typeof media>[] }[]
): MockedResponse => ({
  request: {
    query: DUPLICATE_MEDIA_QUERY,
    variables: { match: DuplicateMatch.CONTENT, limit: 30, offset: 0 },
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

describe('same file name', () => {
  const byName = (sets: ReturnType<typeof media>[][]): MockedResponse => ({
    request: {
      query: DUPLICATE_MEDIA_QUERY,
      variables: { match: DuplicateMatch.FILE_NAME, limit: 30, offset: 0 },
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

  const shot = (id: string) => ({
    __typename: 'MediaEXIF' as const,
    id,
    camera: 'Pixel 7',
    maker: 'Google',
    dateShot: '2024-05-01T10:00:00Z',
  })

  const small = {
    ...media('1', '/photos/whatsapp/IMG_1.jpg'),
    checksum: 'small',
    fileSize: 200000,
    exif: shot('1'),
  }
  const large = {
    ...media('2', '/photos/camera/IMG_1.jpg'),
    checksum: 'large',
    fileSize: 5000000,
    exif: shot('2'),
  }

  test('proposes the largest version of the same shot and trashes the others', async () => {
    isAdmin.mockReturnValue(true)
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(
      <MockedProvider
        mocks={[
          duplicatesQuery([]),
          byName([[small, large]]),
          {
            request: {
              query: TRASH_MEDIA_MUTATION,
              variables: { mediaIds: ['1'] },
            },
            result: {
              data: {
                trashMedia: [
                  {
                    __typename: 'Media',
                    id: '1',
                    trashed: true,
                    album: { __typename: 'Album', id: '7' },
                  },
                ],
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
    expect(
      await screen.findByText('/photos/camera/IMG_1.jpg')
    ).toBeInTheDocument()
    expect(screen.getByTestId('duplicate-verdict')).toHaveTextContent(
      'Same shot'
    )
    expect(screen.getByText('Keep: largest file')).toBeInTheDocument()
    expect(screen.getByText('Smaller version')).toBeInTheDocument()
    expect(screen.getByLabelText('Keep /photos/camera/IMG_1.jpg')).toBeChecked()

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Keep selected, move 1 others to trash',
      })
    )

    expect(await screen.findByText('No duplicates found')).toBeInTheDocument()
  })

  test('offers no bulk action for probably different photos', async () => {
    isAdmin.mockReturnValue(true)

    const otherCamera = {
      ...small,
      exif: { ...shot('1'), camera: 'EOS 5D', maker: 'Canon' },
    }

    render(
      <MockedProvider
        mocks={[
          duplicatesQuery([]),
          byName([[otherCamera, large]]),
          {
            request: {
              query: SET_MEDIA_TRASHED_MUTATION,
              variables: { mediaId: '1', trashed: true },
            },
            result: {
              data: {
                setMediaTrashed: {
                  __typename: 'Media',
                  id: '1',
                  trashed: true,
                },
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
    expect(await screen.findByTestId('duplicate-verdict')).toHaveTextContent(
      'Probably different photos'
    )
    expect(
      screen.queryByRole('button', { name: /move 1 others to trash/ })
    ).toBeNull()

    // neither file is proposed to keep, each can go on its own
    expect(screen.queryByText(/^Keep/)).toBeNull()
    const trash = screen.getAllByRole('button', { name: 'Move to trash' })
    expect(trash).toHaveLength(2)
    await userEvent.click(trash[0])

    expect(await screen.findByText('No duplicates found')).toBeInTheDocument()
  })
})

describe('marking files', () => {
  const twoSets = duplicatesQuery([
    {
      checksum: 'aaa',
      media: [media('1', '/photos/a.jpg'), media('2', '/photos/copy/a.jpg')],
    },
    {
      checksum: 'bbb',
      media: [media('3', '/photos/b.jpg'), media('4', '/photos/copy/b.jpg')],
    },
  ])

  test('moves the marked files of several sets to the trash at once', async () => {
    isAdmin.mockReturnValue(true)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const trashed = (id: string) => ({
      __typename: 'Media',
      id,
      trashed: true,
      album: { __typename: 'Album', id: '7' },
    })

    render(
      <MockedProvider
        mocks={[
          twoSets,
          {
            request: {
              query: TRASH_MEDIA_MUTATION,
              variables: { mediaIds: ['2', '4'] },
            },
            result: { data: { trashMedia: [trashed('2'), trashed('4')] } },
          },
        ]}
      >
        <DuplicatesPage />
      </MockedProvider>
    )

    await userEvent.click(
      await screen.findByLabelText('Mark /photos/copy/a.jpg for the trash')
    )
    await userEvent.click(
      screen.getByLabelText('Mark /photos/copy/b.jpg for the trash')
    )
    expect(screen.getByTestId('duplicate-selection-bar')).toHaveTextContent(
      '2 marked'
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Move to trash (2)' })
    )
    expect(confirm).toHaveBeenCalledWith(
      'Move the 2 marked files to the trash? The files stay on disk.'
    )

    // the sets have one file left each: they are no duplicates any more, and
    // go without loading the list again
    expect(await screen.findByText('No duplicates found')).toBeInTheDocument()
    expect(screen.queryByTestId('duplicate-selection-bar')).toBeNull()

    confirm.mockRestore()
  })

  test('warns when all files of a set are marked', async () => {
    isAdmin.mockReturnValue(true)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)

    render(
      <MockedProvider mocks={[twoSets]}>
        <DuplicatesPage />
      </MockedProvider>
    )

    await userEvent.click(
      await screen.findByLabelText('Mark /photos/a.jpg for the trash')
    )
    await userEvent.click(
      screen.getByLabelText('Mark /photos/copy/a.jpg for the trash')
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Move to trash (2)' })
    )
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining('of 1 sets all files are marked')
    )

    // cleared again
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear selection' })
    )
    expect(screen.queryByTestId('duplicate-selection-bar')).toBeNull()

    confirm.mockRestore()
  })

  test('regular users cannot mark files', async () => {
    isAdmin.mockReturnValue(false)

    render(
      <MockedProvider mocks={[twoSets]}>
        <DuplicatesPage />
      </MockedProvider>
    )

    await screen.findByText('/photos/copy/a.jpg')
    expect(screen.queryByTestId('duplicate-select')).toBeNull()
  })
})

describe('marking sets', () => {
  const threeSets = duplicatesQuery([
    {
      checksum: 'aaa',
      media: [media('1', '/photos/a.jpg'), media('2', '/photos/copy/a.jpg')],
    },
    {
      checksum: 'bbb',
      media: [media('3', '/photos/b.jpg'), media('4', '/photos/copy/b.jpg')],
    },
    {
      checksum: 'ccc',
      media: [media('5', '/photos/c.jpg'), media('6', '/photos/copy/c.jpg')],
    },
  ])
  const trashed = (id: string) => ({
    __typename: 'Media',
    id,
    trashed: true,
    album: { __typename: 'Album', id: '7' },
  })

  beforeEach(() => isAdmin.mockReturnValue(true))

  test('carries out the choice of each marked set at once', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    let trashCalled = false
    render(
      <MockedProvider
        mocks={[
          threeSets,
          {
            request: {
              query: TRASH_MEDIA_MUTATION,
              variables: { mediaIds: ['1', '4'] },
            },
            result: () => {
              trashCalled = true
              return { data: { trashMedia: [trashed('1'), trashed('4')] } }
            },
          },
        ]}
      >
        <DuplicatesPage />
      </MockedProvider>
    )

    const marks = await screen.findAllByTestId('duplicate-bulk-mark')
    expect(marks).toHaveLength(3)

    // first set: keep the copy instead, marked before and after the choice
    await userEvent.click(marks[0])
    await userEvent.click(screen.getByLabelText('Keep /photos/copy/a.jpg'))
    // second set: keep the first file, as chosen by default
    await userEvent.click(marks[1])
    expect(screen.getByTestId('duplicate-marked-sets')).toHaveTextContent(
      '2 sets marked'
    )

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Keep the choices, move 2 others to trash',
      })
    )
    expect(confirm).toHaveBeenCalledWith(
      'Carry out the choice of the 2 marked sets? Each keeps its chosen file; 2 files go to the trash. The files stay on disk.'
    )
    expect(await screen.findAllByTestId('duplicate-set')).toHaveLength(1)
    expect(trashCalled).toBe(true)
    expect(screen.queryByTestId('duplicate-marked-sets')).toBeNull()
    confirm.mockRestore()
  })

  test('marks all sets, and unmarks them again', async () => {
    render(
      <MockedProvider mocks={[threeSets]}>
        <DuplicatesPage />
      </MockedProvider>
    )
    await screen.findAllByTestId('duplicate-bulk-mark')

    await userEvent.click(screen.getByRole('button', { name: 'Mark all sets' }))
    expect(screen.getByTestId('duplicate-marked-sets')).toHaveTextContent(
      '3 sets marked'
    )
    screen
      .getAllByTestId('duplicate-bulk-mark')
      .forEach(mark => expect(mark).toBeChecked())
    expect(
      screen.getByRole('button', {
        name: 'Keep the choices, move 3 others to trash',
      })
    ).toBeEnabled()

    await userEvent.click(screen.getByRole('button', { name: 'Unmark sets' }))
    expect(screen.queryByTestId('duplicate-marked-sets')).toBeNull()
    screen
      .getAllByTestId('duplicate-bulk-mark')
      .forEach(mark => expect(mark).not.toBeChecked())
  })

  test('regular users cannot mark sets', async () => {
    isAdmin.mockReturnValue(false)
    render(
      <MockedProvider mocks={[threeSets]}>
        <DuplicatesPage />
      </MockedProvider>
    )
    expect(await screen.findAllByTestId('duplicate-set')).toHaveLength(3)
    expect(screen.queryByTestId('duplicate-bulk-mark')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mark all sets' })).toBeNull()
  })
})

test('names the camera without repeating the maker', () => {
  expect(cameraName({ maker: 'Canon', camera: 'Canon EOS 400D' })).toBe(
    'Canon EOS 400D'
  )
  expect(cameraName({ maker: 'Google', camera: 'Pixel 7' })).toBe(
    'Google Pixel 7'
  )
  expect(cameraName({ maker: 'Apple', camera: null })).toBe('Apple')
  expect(cameraName(null)).toBe('')
})
