import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import TagsPage, { filterTags } from './TagsPage'
import {
  MY_TAGS_QUERY,
  MY_USER_GROUPS_QUERY,
  RECENT_TAGS_QUERY,
  SHARE_TAG_MUTATION,
} from '../../components/tags/tagQueries'

vi.mock('../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

const family = { __typename: 'UserGroup', id: '7', name: 'Family' }

const tag = (
  name: string,
  extra: Partial<{
    count: number
    own: boolean
    fromFile: boolean
    canShare: boolean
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
  sharedBy: [],
  sharedWith: [],
  ...extra,
})

const urlaub = tag('Urlaub 2018')
const familienfest = tag('Familienfest', {
  own: false,
  canShare: false,
  sharedBy: ['admin'],
})
const griechenland = tag('Griechenland', { sharedWith: [family] })
const eiffelturm = tag('Eiffelturm', {
  own: false,
  canShare: false,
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
    expect(rowNames()).toEqual(['Urlaub 20183', 'Familienfest3'])
  )
  expect(
    screen.getAllByTestId('tag-visibility').map(v => v.textContent)
  ).toEqual(['Private', 'From admin'])
  expect(screen.getAllByRole('link')[0]).toHaveAttribute(
    'href',
    '/tag/Urlaub%202018'
  )

  await userEvent.click(screen.getByTestId('tags-search'))
  expect(screen.getByText('All tags (A–Z)')).toBeInTheDocument()
  await waitFor(() =>
    expect(rowNames()).toEqual([
      'Eiffelturm3',
      'Familienfest3',
      'Griechenland3',
      'Urlaub 20183',
    ])
  )
  expect(
    screen.getAllByTestId('tag-visibility').map(v => v.textContent)
  ).toEqual(['From the files', 'From admin', 'Shared with Family', 'Private'])

  await userEvent.type(screen.getByTestId('tags-search'), 'f')
  expect(rowNames()).toEqual(['Familienfest3', 'Eiffelturm3'])

  await userEvent.type(screen.getByTestId('tags-search'), 'xyz')
  expect(screen.getByRole('status')).toHaveTextContent('No tag matches "fxyz".')

  await userEvent.click(
    screen.getByRole('button', { name: 'Show recently used' })
  )
  expect(screen.getByText('Recently used')).toBeInTheDocument()
  expect(rowNames()).toEqual(['Urlaub 20183', 'Familienfest3'])
})

test('the own tags are shared with a group, those of others not', async () => {
  const shared = vi.fn(() => ({
    data: { shareTag: { ...urlaub, sharedWith: [family] } },
  }))
  renderPage([
    recent,
    {
      request: { query: MY_USER_GROUPS_QUERY },
      result: { data: { myUserGroups: [family] } },
    },
    {
      request: {
        query: SHARE_TAG_MUTATION,
        variables: { tag: 'Urlaub 2018', userGroupId: '7', shared: true },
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
  ])

  await waitFor(() => expect(screen.getAllByTestId('tag-row')).toHaveLength(2))
  const [own, others] = screen.getAllByTestId('tag-row')
  expect(within(others).queryByRole('button', { name: 'Share…' })).toBeNull()

  await userEvent.click(within(own).getByRole('button', { name: 'Share…' }))
  await userEvent.click(
    await within(own).findByRole('checkbox', { name: 'Share with Family' })
  )
  await waitFor(() => expect(shared).toHaveBeenCalled())
  expect(await within(own).findByText('Shared with Family')).toBeInTheDocument()
})
