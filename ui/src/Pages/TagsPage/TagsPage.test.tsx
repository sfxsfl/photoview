import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import TagsPage, { filterTags } from './TagsPage'
import {
  MY_TAGS_QUERY,
  TAG_SHARE_TARGETS_QUERY,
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
const julian = { __typename: 'User', id: '3', username: 'julian' }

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
    sharedWithUsers: typeof julian[]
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
  sharedWithUsers: [],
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

const target = (
  who: { group: typeof family } | { user: typeof julian },
  extra: Partial<{
    shared: boolean
    photos: number
    visiblePhotos: number
    addablePhotos: number
    hiddenPhotos: number
  }> = {}
) => ({
  __typename: 'TagShareTarget',
  group: null,
  user: null,
  ...who,
  shared: false,
  photos: 25,
  visiblePhotos: 3,
  addablePhotos: 22,
  hiddenPhotos: 0,
  ...extra,
})

const shareTargets = (
  tagName: string,
  targets: ReturnType<typeof target>[]
): MockedResponse => ({
  request: { query: TAG_SHARE_TARGETS_QUERY, variables: { tag: tagName } },
  result: { data: { tagShareTargets: targets } },
})

test('sharing a tag with a group shares its photos, without asking', async () => {
  const shared = vi.fn(() => ({
    data: { shareTag: { ...urlaub, sharedWith: [family] } },
  }))
  renderPage([
    recent,
    shareTargets('Urlaub 2018', [
      target({ group: family }),
      target({ user: julian }, { visiblePhotos: 0, addablePhotos: 20 }),
    ]),
    {
      request: {
        query: SHARE_TAG_MUTATION,
        variables: {
          tag: 'Urlaub 2018',
          userGroupId: '7',
          userId: null,
          shared: true,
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
    shareTargets('Urlaub 2018', [
      target(
        { group: family },
        { shared: true, visiblePhotos: 25, hiddenPhotos: 0 }
      ),
      target({ user: julian }, { visiblePhotos: 0, addablePhotos: 20 }),
    ]),
  ])

  await waitFor(() => expect(screen.getAllByTestId('tag-row')).toHaveLength(2))
  const [own, others] = screen.getAllByTestId('tag-row')
  expect(within(others).queryByRole('button', { name: 'Share…' })).toBeNull()

  await userEvent.click(within(own).getByRole('button', { name: 'Share…' }))
  // groups and single users
  expect(
    await screen.findByRole('checkbox', { name: 'Share with Family' })
  ).not.toBeChecked()
  expect(
    screen.getByRole('checkbox', { name: 'Share with julian' })
  ).toBeInTheDocument()
  expect(
    screen.getByText('sees 3 of 25 photos, shared all 25')
  ).toBeInTheDocument()

  await userEvent.click(
    screen.getByRole('checkbox', { name: 'Share with Family' })
  )
  await waitFor(() => expect(shared).toHaveBeenCalled())
  expect(await screen.findByText('sees 25 of 25 photos')).toBeInTheDocument()
  expect(
    screen.getByRole('checkbox', { name: 'Share with Family' })
  ).toBeChecked()
  await waitFor(() =>
    expect(column('tag-shared-with')[0]).toEqual('FamilyShare…')
  )
})

test('the users it is shared with are listed, and photos that stay hidden told', async () => {
  renderPage([
    {
      request: { query: RECENT_TAGS_QUERY, variables: { limit: 10 } },
      result: {
        data: {
          recentTags: [
            { ...urlaub, sharedWith: [family], sharedWithUsers: [julian] },
          ],
        },
      },
    },
    shareTargets('Urlaub 2018', [
      target({ group: family }, { shared: true, hiddenPhotos: 3 }),
    ]),
  ])

  await waitFor(() =>
    expect(column('tag-shared-with')[0]).toEqual('Family, julianShare…')
  )
  await userEvent.click(screen.getByRole('button', { name: 'Share…' }))
  expect(
    await screen.findByText(
      '3 photos lie in folders of other users and stay hidden'
    )
  ).toBeInTheDocument()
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
