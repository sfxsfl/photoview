import React, { useReducer } from 'react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { MediaType } from '../../__generated__/globalTypes'
import MediaGallery from '../photoGallery/MediaGallery'
import { mediaGalleryReducer } from '../photoGallery/mediaGalleryReducer'
import { MediaSelectionProvider } from '../photoGallery/mediaSelection/MediaSelectionContext'
import SelectionBar from '../photoGallery/mediaSelection/SelectionBar'
import { MEDIA_SELECTION_INFO_QUERY } from '../photoGallery/mediaSelection/selectionQueries'
import MediaSidebarTags from './MediaSidebarTags'
import { useRegisterPageMediaActions } from '../photoGallery/mediaSelection/pageMediaActions'
import {
  ADD_MEDIA_TAGS_MUTATION,
  MEDIA_FOLDER_QUERY,
  MEDIA_TAGS_QUERY,
  REMOVE_MEDIA_TAG_MUTATION,
  TAG_SUGGESTIONS_QUERY,
} from './tagQueries'

vi.mock('../../helpers/authentication', () => ({
  authToken: () => 'token',
}))

beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  } as unknown as typeof IntersectionObserver
})

const MEDIA = ['1', '2'].map(id => ({
  __typename: 'Media' as const,
  id,
  type: MediaType.Photo,
  date: '2024-05-01T10:00:00Z',
  blurhash: null,
  thumbnail: null,
  highRes: null,
  videoWeb: null,
  favorite: false,
}))

// Apollo 3.6 uses a mock once: the field asks again after each change
const suggestions = (text: string): MockedResponse[] =>
  Array.from({ length: 10 }, () => suggestion(text))

const suggestion = (text: string): MockedResponse => ({
  request: { query: TAG_SUGGESTIONS_QUERY, variables: { text, limit: 20 } },
  result: {
    data: {
      tagSuggestions: [
        { __typename: 'TagCount', name: 'Griechenland', count: 7 },
      ],
    },
  },
})

const Gallery = () => {
  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: MEDIA,
  })
  return (
    <MediaGallery
      loading={false}
      mediaState={mediaState}
      dispatchMedia={dispatchMedia}
    />
  )
}

const Location = () => {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

const renderGallery = (mocks: MockedResponse[]) =>
  render(
    <MockedProvider mocks={mocks} addTypename>
      <MemoryRouter initialEntries={['/timeline']}>
        <MediaSelectionProvider>
          <SelectionBar />
          <Gallery />
        </MediaSelectionProvider>
        <Routes>
          <Route path="*" element={<Location />} />
        </Routes>
      </MemoryRouter>
    </MockedProvider>
  )

/** The tags of a photo as the user sees them, all their own unless told */
const tagInfos = (names: string[], canRemove = true) =>
  names.map(name => ({
    __typename: 'MediaTagInfo',
    name,
    own: canRemove,
    fromFile: false,
    canRemove,
  }))

const info = (
  tags: { name: string; count: number; canRemove?: boolean }[]
): MockedResponse => ({
  request: {
    query: MEDIA_SELECTION_INFO_QUERY,
    variables: { mediaIds: ['1', '2'] },
  },
  result: {
    data: {
      mediaSelectionInfo: {
        __typename: 'MediaSelectionInfo',
        count: 2,
        canMove: false,
        canShare: false,
        canTrash: false,
        canRestore: false,
        canTag: true,
        tags: tags.map(tag => ({
          __typename: 'TagCount',
          canRemove: true,
          ...tag,
        })),
      },
    },
  },
})

describe('tags of marked photos', () => {
  test('adds a tag to all marked photos and removes one from all', async () => {
    const added = vi.fn(() => ({
      data: {
        addMediaTags: MEDIA.map(m => ({
          __typename: 'Media',
          id: m.id,
          tags: ['Griechenland', 'Urlaub 2018'],
          tagInfos: tagInfos(['Griechenland', 'Urlaub 2018']),
        })),
      },
    }))
    const removed = vi.fn(() => ({
      data: {
        removeMediaTag: MEDIA.map(m => ({
          __typename: 'Media',
          id: m.id,
          tags: ['Griechenland'],
          tagInfos: tagInfos(['Griechenland']),
        })),
      },
    }))
    renderGallery([
      info([{ name: 'Urlaub 2018', count: 1 }]),
      ...suggestions(''),
      ...suggestions('Griechenland'),
      {
        request: {
          query: ADD_MEDIA_TAGS_MUTATION,
          variables: { mediaIds: ['1', '2'], tags: ['Griechenland'] },
        },
        result: added,
      },
      info([
        { name: 'Griechenland', count: 2 },
        { name: 'Urlaub 2018', count: 1 },
      ]),
      {
        request: {
          query: REMOVE_MEDIA_TAG_MUTATION,
          variables: { mediaIds: ['1', '2'], tag: 'Urlaub 2018' },
        },
        result: removed,
      },
      info([{ name: 'Griechenland', count: 2 }]),
    ])

    fireEvent.keyDown(document, { key: 'a', ctrlKey: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Tags' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('1 of 2')).toBeInTheDocument()

    fireEvent.change(within(dialog).getByLabelText('New tag'), {
      target: { value: ' Griechenland ' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByText('all')).toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).toBeNull()

    const remove = within(dialog).getByRole('button', {
      name: 'Remove tag Urlaub 2018',
    })
    await waitFor(() => expect(remove).toBeEnabled())
    fireEvent.click(remove)
    await waitFor(() =>
      expect(within(dialog).queryByText('Urlaub 2018')).not.toBeInTheDocument()
    )
  })
})

describe('right-click menu', () => {
  const folder = (folderAlbumId: string | null): MockedResponse => ({
    request: { query: MEDIA_FOLDER_QUERY, variables: { id: '2' } },
    result: {
      data: { media: { __typename: 'Media', id: '2', folderAlbumId } },
    },
  })
  const thumbnail = () =>
    document.querySelector('[data-media-id="2"]') as HTMLElement

  test('opens the folder of the photo, at the photo', async () => {
    renderGallery([folder('42')])
    fireEvent.contextMenu(thumbnail(), { clientX: 10, clientY: 10 })
    const item = await screen.findByRole('menuitem', { name: 'Open folder' })
    await waitFor(() => expect(item).toBeEnabled())
    fireEvent.click(item)
    expect(screen.getByTestId('location').textContent).toBe('/album/42?photo=2')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  test('says so when the folder is not shared', async () => {
    renderGallery([folder(null)])
    fireEvent.contextMenu(thumbnail(), { clientX: 10, clientY: 10 })
    expect(
      await screen.findByText('The folder is not shared with you')
    ).toBeInTheDocument()
    expect(screen.getByText('Open folder').closest('button')).toBeDisabled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  test('marks the photo', async () => {
    renderGallery([folder('42')])
    fireEvent.contextMenu(thumbnail(), { clientX: 10, clientY: 10 })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Mark' }))
    expect(
      screen.getAllByRole('checkbox', { name: 'Select photo' })[1]
    ).toHaveAttribute('aria-checked', 'true')
  })

  test('offers the actions of the page for the photo', async () => {
    const run = vi.fn()
    const FaceActions = () => {
      useRegisterPageMediaActions('Face', [
        { key: 'not', label: 'Not Blondie', run },
      ])
      return null
    }
    render(
      <MockedProvider mocks={[folder('42')]} addTypename>
        <MemoryRouter>
          <MediaSelectionProvider>
            <FaceActions />
            <Gallery />
          </MediaSelectionProvider>
        </MemoryRouter>
      </MockedProvider>
    )
    fireEvent.contextMenu(thumbnail(), { clientX: 10, clientY: 10 })
    const group = await screen.findByRole('group', { name: 'Face' })
    fireEvent.click(
      within(group).getByRole('menuitem', { name: 'Not Blondie' })
    )
    expect(run).toHaveBeenCalledWith(['2'], false)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  test('is no menu after a long press on a phone', () => {
    renderGallery([])
    fireEvent.touchStart(thumbnail())
    fireEvent.touchEnd(thumbnail())
    fireEvent.contextMenu(thumbnail())
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('tags in the sidebar', () => {
  const tagsOf = (
    canEditTags: boolean,
    tags: string[],
    infos = tagInfos(tags, canEditTags)
  ): MockedResponse => ({
    request: { query: MEDIA_TAGS_QUERY, variables: { id: '5' } },
    result: {
      data: {
        media: {
          __typename: 'Media',
          id: '5',
          tags,
          tagInfos: infos,
          canEditTags,
        },
      },
    },
  })
  const renderSidebar = (mocks: MockedResponse[]) =>
    render(
      <MockedProvider mocks={mocks} addTypename>
        <MemoryRouter>
          <MediaSidebarTags mediaID="5" />
        </MemoryRouter>
      </MockedProvider>
    )

  test('shows the tags as links, without editing for others', async () => {
    renderSidebar([tagsOf(false, ['Urlaub 2018'])])
    const link = await screen.findByRole('link', { name: 'Urlaub 2018' })
    expect(link).toHaveAttribute('href', '/tag/Urlaub%202018')
    expect(screen.queryByLabelText('New tag')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove tag/ })).toBeNull()
  })

  test('only the own tags can be taken away', async () => {
    renderSidebar([
      tagsOf(
        true,
        ['Familienfest', 'Urlaub 2018'],
        [...tagInfos(['Familienfest'], false), ...tagInfos(['Urlaub 2018'])]
      ),
    ])
    await screen.findByRole('link', { name: 'Familienfest' })
    const chips = screen.getAllByTestId('tag-chip')
    expect(
      within(chips[0]).queryByRole('button', { name: /Remove tag/ })
    ).toBeNull()
    expect(
      within(chips[1]).getByRole('button', { name: /Remove tag/ })
    ).toBeInTheDocument()
    expect(screen.getByLabelText('New tag')).toBeInTheDocument()
  })

  test('adds a tag for the user', async () => {
    const added = vi.fn(() => ({
      data: {
        addMediaTags: [
          {
            __typename: 'Media',
            id: '5',
            tags: ['Konfirmation'],
            tagInfos: tagInfos(['Konfirmation']),
          },
        ],
      },
    }))
    renderSidebar([
      tagsOf(true, []),
      ...suggestions(''),
      ...suggestions('Konfirmation'),
      {
        request: {
          query: ADD_MEDIA_TAGS_MUTATION,
          variables: { mediaIds: ['5'], tags: ['Konfirmation'] },
        },
        result: added,
      },
    ])
    fireEvent.change(await screen.findByLabelText('New tag'), {
      target: { value: 'Konfirmation' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(
      await screen.findByRole('link', { name: 'Konfirmation' })
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByLabelText('New tag')).toHaveValue('')
    )
  })
})
