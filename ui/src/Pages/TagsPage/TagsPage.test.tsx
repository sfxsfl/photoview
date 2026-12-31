import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import TagsPage, { filterTags } from './TagsPage'
import {
  MY_TAGS_QUERY,
  TAG_SHARE_GROUPS_QUERY,
  RECENT_TAGS_QUERY,
  SHARE_TAG_MUTATION,
  DELETE_TAG_MUTATION,
  RENAME_TAG_MUTATION,
} from '../../components/tags/tagQueries'

vi.mock('../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

// the delete dialog watches the viewport
beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {
      return undefined
    }
    unobserve() {
      return undefined
    }
    disconnect() {
      return undefined
    }
  } as unknown as typeof IntersectionObserver
})
afterAll(() => {
  delete (global as { IntersectionObserver?: unknown }).IntersectionObserver
})

const family = { __typename: 'UserGroup', id: '7', name: 'Family' }

const tag = (
  name: string,
  extra: Partial<{
    count: number
    own: boolean
    fromFile: boolean
    canShare: boolean
    canDelete: boolean
    sharedBy: string[]
    sharedWith: typeof family[]
  }> = {}
) => ({
  __typename: 'TagInfo',
  name,
  count: 3,
  own: true,
  fromFile: false,
  canShare: true,
  canDelete: true,
  sharedBy: [],
  sharedWith: [],
  ...extra,
})

const urlaub = tag('Urlaub 2018')
const familienfest = tag('Familienfest', {
  own: false,
  canShare: false,
  canDelete: false,
  sharedBy: ['admin'],
  sharedWith: [family],
})
const griechenland = tag('Griechenland', { sharedWith: [family] })
const eiffelturm = tag('Eiffelturm', {
  own: false,
  canShare: false,
  canDelete: false,
  fromFile: true,
})

const recent: MockedResponse = {
  request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
  result: { data: { recentTags: [urlaub, familienfest] } },
}
const all: MockedResponse = {
  request: { query: MY_TAGS_QUERY },
  result: {
    data: { myTags: [eiffelturm, familienfest, griechenland, urlaub] },
  },
}

const renderPage = (mocks: MockedResponse[]) =>
  render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter>
        <TagsPage />
      </MemoryRouter>
    </MockedProvider>
  )

const rowNames = () =>
  screen
    .getAllByTestId('tag-row')
    .map(row => within(row).getByRole('link').textContent)

/** the cells of a column, by its test id */
const column = (id: string) =>
  screen.getAllByTestId(id).map(cell => cell.textContent)

test('typed letters filter: those starting with them first', () => {
  const tags = [
    { name: 'Eiffelturm' },
    { name: 'Familienfest' },
    { name: 'Urlaub 2018' },
  ]
  expect(filterTags(tags, '').map(t => t.name)).toEqual([
    'Eiffelturm',
    'Familienfest',
    'Urlaub 2018',
  ])
  expect(filterTags(tags, 'f').map(t => t.name)).toEqual([
    'Familienfest',
    'Eiffelturm',
  ])
  expect(filterTags(tags, ' 2018').map(t => t.name)).toEqual(['Urlaub 2018'])
})

test('shows the tags used last, and all A to Z once the search has the focus', async () => {
  renderPage([recent, all])

  expect(await screen.findByText('Recently used')).toBeInTheDocument()
  await waitFor(() =>
    expect(rowNames()).toEqual(['Urlaub 2018', 'Familienfest'])
  )
  expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual([
    'Tag',
    'Photos',
    'From',
    'Shared with',
    'Rename or delete',
  ])
  expect(column('tag-count')).toEqual(['3', '3'])
  expect(column('tag-origin')).toEqual(['Me', 'admin'])
  expect(column('tag-shared-with')).toEqual(['PrivateShare…', 'Family'])
  expect(screen.getAllByRole('link')[0]).toHaveAttribute(
    'href',
    '/tag/Urlaub%202018'
  )

  await userEvent.click(screen.getByTestId('tags-search'))
  expect(screen.getByText('All tags (A–Z)')).toBeInTheDocument()
  await waitFor(() =>
    expect(rowNames()).toEqual([
      'Eiffelturm',
      'Familienfest',
      'Griechenland',
      'Urlaub 2018',
    ])
  )
  expect(column('tag-origin')).toEqual(['File', 'admin', 'Me', 'Me'])
  expect(column('tag-shared-with')).toEqual([
    'Everybody who sees the photo',
    'Family',
    'FamilyShare…',
    'PrivateShare…',
  ])

  await userEvent.type(screen.getByTestId('tags-search'), 'f')
  expect(rowNames()).toEqual(['Familienfest', 'Eiffelturm'])

  await userEvent.type(screen.getByTestId('tags-search'), 'xyz')
  expect(screen.getByRole('status')).toHaveTextContent('No tag matches "fxyz".')

  await userEvent.click(
    screen.getByRole('button', { name: 'Show recently used' })
  )
  expect(screen.getByText('Recently used')).toBeInTheDocument()
  expect(rowNames()).toEqual(['Urlaub 2018', 'Familienfest'])
})

const groupShare = (
  extra: Partial<{
    tagShared: boolean
    tagSharedAlways: boolean
    photosShared: boolean
    photos: number
    visiblePhotos: number
    addablePhotos: number
    hiddenPhotos: number
  }> = {}
) => ({
  __typename: 'TagGroupShare',
  group: family,
  tagShared: false,
  tagSharedAlways: false,
  photosShared: false,
  photos: 3,
  visiblePhotos: 3,
  addablePhotos: 0,
  hiddenPhotos: 0,
  ...extra,
})

const shareGroups = (
  tagName: string,
  share: ReturnType<typeof groupShare>
) => ({
  request: { query: TAG_SHARE_GROUPS_QUERY, variables: { tag: tagName } },
  result: { data: { tagShareGroups: [share] } },
})

test('the own tags are shared with a group, those of others not', async () => {
  const shared = vi.fn(() => ({
    data: { shareTag: { ...urlaub, sharedWith: [family] } },
  }))
  renderPage([
    recent,
    shareGroups('Urlaub 2018', groupShare()),
    {
      request: {
        query: SHARE_TAG_MUTATION,
        variables: {
          tag: 'Urlaub 2018',
          userGroupId: '7',
          shared: true,
          photos: false,
        },
      },
      result: shared,
    },
    {
      request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
      result: {
        data: {
          recentTags: [{ ...urlaub, sharedWith: [family] }, familienfest],
        },
      },
    },
    shareGroups('Urlaub 2018', groupShare({ tagShared: true })),
  ])

  await waitFor(() => expect(screen.getAllByTestId('tag-row')).toHaveLength(2))
  const [own, others] = screen.getAllByTestId('tag-row')
  expect(within(others).queryByRole('button', { name: 'Share…' })).toBeNull()

  await userEvent.click(within(own).getByRole('button', { name: 'Share…' }))
  // the group sees all photos already: no question, no photos to show
  expect(
    await screen.findByText('Family sees 3 of 3 photos')
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('checkbox', { name: 'Show the photos to Family' })
  ).toBeNull()
  await userEvent.click(
    // in a row of its own under the tag
    screen.getByRole('checkbox', { name: 'Share with Family' })
  )
  await waitFor(() => expect(shared).toHaveBeenCalled())
  await waitFor(() =>
    expect(column('tag-shared-with')[0]).toEqual('FamilyShare…')
  )
})

test('before the photos of a tag are shown to a group, it asks', async () => {
  const shared = vi.fn(() => ({
    data: { shareTag: { ...urlaub, sharedWith: [family] } },
  }))
  const before = groupShare({
    photos: 25,
    visiblePhotos: 2,
    addablePhotos: 20,
    hiddenPhotos: 3,
  })
  renderPage([
    recent,
    shareGroups('Urlaub 2018', before),
    {
      request: {
        query: SHARE_TAG_MUTATION,
        variables: {
          tag: 'Urlaub 2018',
          userGroupId: '7',
          shared: true,
          photos: true,
        },
      },
      result: shared,
    },
    recent,
    shareGroups(
      'Urlaub 2018',
      groupShare({
        tagShared: true,
        photosShared: true,
        photos: 25,
        visiblePhotos: 22,
        addablePhotos: 20,
        hiddenPhotos: 3,
      })
    ),
  ])

  await waitFor(() => expect(screen.getAllByTestId('tag-row')).toHaveLength(2))
  await userEvent.click(screen.getAllByRole('button', { name: 'Share…' })[0])
  expect(
    await screen.findByText('Family sees 2 of 25 photos')
  ).toBeInTheDocument()

  await userEvent.click(
    screen.getByRole('checkbox', { name: 'Share with Family' })
  )
  expect(
    screen.getByText(/With them shared, Family sees 20 photos more/)
  ).toBeInTheDocument()
  expect(screen.getByText(/the folders stay as they are/)).toBeInTheDocument()
  expect(
    screen.getByText('3 photos lie in folders of other users and stay hidden.')
  ).toBeInTheDocument()
  expect(shared).not.toHaveBeenCalled()

  await userEvent.click(
    screen.getByRole('button', { name: 'Share tag and photos' })
  )
  await waitFor(() => expect(shared).toHaveBeenCalled())
  expect(
    await screen.findByText('Family sees 22 of 25 photos')
  ).toBeInTheDocument()
  expect(
    screen.getByRole('checkbox', { name: 'Show the photos to Family' })
  ).toBeChecked()
})

test('a tag is deleted after asking; the photos stay', async () => {
  const israel = tag('Israel', {
    own: false,
    canShare: false,
    canDelete: true,
    fromFile: true,
  })
  const deleted = vi.fn(() => ({ data: { deleteTag: 3 } }))
  renderPage([
    {
      request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
      result: { data: { recentTags: [israel, familienfest] } },
    },
    {
      request: { query: DELETE_TAG_MUTATION, variables: { tag: 'Israel' } },
      result: deleted,
    },
    {
      request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
      result: { data: { recentTags: [familienfest] } },
    },
  ])

  await waitFor(() => expect(screen.getAllByTestId('tag-row')).toHaveLength(2))
  // the admin's tag cannot be deleted by others
  expect(
    screen.queryByRole('button', { name: 'Delete tag Familienfest' })
  ).toBeNull()

  await userEvent.click(
    screen.getByRole('button', { name: 'Delete tag Israel' })
  )
  expect(screen.getByText(/The photos stay where they are/)).toBeInTheDocument()
  expect(
    screen.getByText(/will not read it again from them/)
  ).toBeInTheDocument()
  expect(deleted).not.toHaveBeenCalled()

  await userEvent.click(screen.getByRole('button', { name: 'Delete tag' }))
  await waitFor(() => expect(deleted).toHaveBeenCalled())
  await waitFor(() => expect(rowNames()).toEqual(['Familienfest']))
})

test('a shared tag is renamed in its row, for the group too', async () => {
  const renamed = vi.fn(() => ({ data: { renameTag: 3 } }))
  renderPage([
    {
      request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
      result: { data: { recentTags: [griechenland, familienfest] } },
    },
    {
      request: {
        query: RENAME_TAG_MUTATION,
        variables: { tag: 'Griechenland', name: 'Griechenland 2019' },
      },
      result: renamed,
    },
    {
      request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
      result: {
        data: {
          recentTags: [
            tag('Griechenland 2019', { sharedWith: [family] }),
            familienfest,
          ],
        },
      },
    },
  ])

  await waitFor(() => expect(screen.getAllByTestId('tag-row')).toHaveLength(2))
  // others' tags cannot be renamed
  expect(
    screen.queryByRole('button', { name: 'Rename tag Familienfest' })
  ).toBeNull()

  // Escape stops without renaming
  await userEvent.click(
    screen.getByRole('button', { name: 'Rename tag Griechenland' })
  )
  await userEvent.keyboard('{Escape}')
  expect(rowNames()).toEqual(['Griechenland', 'Familienfest'])

  await userEvent.click(
    screen.getByRole('button', { name: 'Rename tag Griechenland' })
  )
  const field = screen.getByRole('textbox', {
    name: 'New name of Griechenland',
  })
  expect(
    screen.getByText('Family will see the new name too.')
  ).toBeInTheDocument()
  await userEvent.clear(field)
  await userEvent.type(field, '  Griechenland   2019 {Enter}')

  await waitFor(() => expect(renamed).toHaveBeenCalled())
  await waitFor(() =>
    expect(rowNames()).toEqual(['Griechenland 2019', 'Familienfest'])
  )
})
