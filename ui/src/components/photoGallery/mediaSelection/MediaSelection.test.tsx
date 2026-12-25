import React, { useReducer } from 'react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MediaType } from '../../../__generated__/globalTypes'
import MediaGallery from '../MediaGallery'
import { mediaGalleryReducer } from '../mediaGalleryReducer'
import { MediaGalleryFields } from '../__generated__/MediaGalleryFields'
import { LONG_PRESS_MS } from '../MediaThumbnail'
import { MediaSelectionProvider } from './MediaSelectionContext'
import SelectionBar from './SelectionBar'
import SlideshowButton from '../SlideshowButton'
import { InMemoryCache } from '@apollo/client'
import { MEDIA_GALLERY_FRAGMENT } from '../MediaGallery'
import { MEDIA_SELECTION_INFO_QUERY } from './selectionQueries'
import {
  exportSingleFiles,
  exportZipFile,
  SINGLE_DOWNLOAD_DELAY,
} from './exportMedia'

vi.mock('../../../helpers/authentication', () => ({
  authToken: () => 'token',
}))

const photo = (id: string): MediaGalleryFields => ({
  __typename: 'Media',
  id,
  type: MediaType.Photo,
  date: '2024-05-01T10:00:00Z',
  blurhash: null,
  thumbnail: null,
  highRes: null,
  videoWeb: null,
  favorite: false,
})

const MEDIA = ['1', '2', '3', '4'].map(photo)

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

export const infoMock = (
  mediaIds: string[],
  rights: Partial<
    Record<
      'canMove' | 'canShare' | 'canTrash' | 'canRestore' | 'canTag',
      boolean
    >
  >
): MockedResponse => ({
  request: { query: MEDIA_SELECTION_INFO_QUERY, variables: { mediaIds } },
  result: {
    data: {
      mediaSelectionInfo: {
        __typename: 'MediaSelectionInfo',
        count: mediaIds.length,
        canMove: false,
        canShare: false,
        canTrash: false,
        canRestore: false,
        canTag: false,
        tags: [],
        ...rights,
      },
    },
  },
})

const renderPage = (mocks: MockedResponse[] = []) =>
  render(
    <MockedProvider mocks={mocks} addTypename>
      <MediaSelectionProvider>
        <SelectionBar />
        <Gallery />
      </MediaSelectionProvider>
    </MockedProvider>
  )

const checks = () => screen.getAllByRole('checkbox', { name: 'Select photo' })
const count = () => screen.queryByTestId('selection-count')?.textContent

beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

test('every photo has a check, and the bar shows while photos are marked', () => {
  renderPage()
  expect(checks()).toHaveLength(4)
  expect(screen.queryByTestId('selection-bar')).not.toBeInTheDocument()

  fireEvent.click(checks()[0])
  expect(count()).toBe('1 selected')
  expect(checks()[0]).toHaveAttribute('aria-checked', 'true')

  // while marking, a click on a photo marks it instead of opening it
  fireEvent.click(checks()[1].parentElement!.parentElement!)
  expect(count()).toBe('2 selected')

  fireEvent.click(checks()[0])
  expect(count()).toBe('1 selected')
})

test('shift-click marks all photos in between', () => {
  renderPage()
  fireEvent.click(checks()[0])
  fireEvent.click(checks()[2], { shiftKey: true })

  expect(count()).toBe('3 selected')
  expect(checks().map(c => c.getAttribute('aria-checked'))).toEqual([
    'true',
    'true',
    'true',
    'false',
  ])
})

test('select all, Escape clears, Ctrl+A selects all', () => {
  renderPage()
  fireEvent.click(checks()[1])
  fireEvent.click(screen.getByRole('button', { name: 'Select all (4)' }))
  expect(count()).toBe('4 selected')
  expect(
    screen.queryByRole('button', { name: /Select all/ })
  ).not.toBeInTheDocument()

  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByTestId('selection-bar')).not.toBeInTheDocument()

  fireEvent.keyDown(document, { key: 'a', ctrlKey: true })
  expect(count()).toBe('4 selected')

  fireEvent.click(screen.getByRole('button', { name: 'Clear selection (Esc)' }))
  expect(screen.queryByTestId('selection-bar')).not.toBeInTheDocument()
})

test('holding a finger on a photo marks it', () => {
  vi.useFakeTimers()
  try {
    renderPage()
    const container = checks()[3].parentElement!.parentElement!
    fireEvent.touchStart(container)
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS + 10)
    })
    fireEvent.touchEnd(container)
    // the click after the long press doesn't unmark it again
    fireEvent.click(container)
    expect(count()).toBe('1 selected')
    expect(checks()[3]).toHaveAttribute('aria-checked', 'true')
  } finally {
    vi.useRealTimers()
  }
})

test('the bar offers only what the user may do', async () => {
  renderPage([infoMock(['1', '2'], { canMove: true, canShare: true })])
  fireEvent.click(checks()[0])
  fireEvent.click(checks()[1])

  const bar = screen.getByTestId('selection-bar')
  expect(within(bar).getByRole('button', { name: 'Export' })).toBeEnabled()
  expect(within(bar).getByRole('button', { name: 'Slideshow' })).toBeEnabled()
  expect(await within(bar).findByRole('button', { name: 'Move' })).toBeEnabled()
  expect(within(bar).getByRole('button', { name: 'Share' })).toBeEnabled()
  expect(within(bar).queryByRole('button', { name: 'Trash' })).toBeNull()
  expect(within(bar).queryByRole('button', { name: 'Restore' })).toBeNull()
})

test('trashed photos may be restored', async () => {
  renderPage([infoMock(['3'], { canRestore: true })])
  fireEvent.click(checks()[2])

  const bar = screen.getByTestId('selection-bar')
  expect(
    await within(bar).findByRole('button', { name: 'Restore' })
  ).toBeEnabled()
  expect(within(bar).queryByRole('button', { name: 'Move' })).toBeNull()
})

test('export asks how, with ZIP and JPG chosen, and posts the ids in their order', () => {
  const submit = vi
    .spyOn(HTMLFormElement.prototype, 'submit')
    .mockImplementation(function (this: HTMLFormElement) {
      expect(this.method).toBe('post')
      expect(this.action).toMatch(/\/download\/media\/jpg$/)
      expect(
        (this.querySelector('input[name="ids"]') as HTMLInputElement).value
      ).toBe('1,3')
    })
  try {
    renderPage()
    fireEvent.click(checks()[2])
    fireEvent.click(checks()[0])
    fireEvent.click(screen.getByRole('button', { name: 'Export' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText(/As one ZIP file/)).toBeChecked()
    expect(within(dialog).getByLabelText(/^JPG/)).toBeChecked()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }))

    expect(submit).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('selection-bar')).not.toBeInTheDocument()
    expect(screen.getByTestId('selection-message')).toHaveTextContent(
      'The download of 2 files starts.'
    )
  } finally {
    submit.mockRestore()
  }
})

test('a single photo is downloaded without asking ZIP or not', () => {
  renderPage()
  fireEvent.click(checks()[1])
  fireEvent.click(screen.getByRole('button', { name: 'Export' }))

  const dialog = screen.getByRole('dialog')
  expect(within(dialog).queryByLabelText(/As one ZIP file/)).toBeNull()
  expect(within(dialog).getByLabelText(/Original file/)).not.toBeChecked()
})

test('single files are downloaded one after the other', () => {
  vi.useFakeTimers()
  const clicked: string[] = []
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.href)
    })
  try {
    exportSingleFiles(['7', '8'], 'original')
    vi.advanceTimersByTime(0)
    expect(clicked).toHaveLength(1)
    expect(clicked[0]).toMatch(/\/download\/media\/7\/original$/)
    vi.advanceTimersByTime(SINGLE_DOWNLOAD_DELAY)
    expect(clicked).toHaveLength(2)
    expect(clicked[1]).toMatch(/\/download\/media\/8\/original$/)
  } finally {
    click.mockRestore()
    vi.useRealTimers()
  }
})

test('a ZIP download goes into a hidden frame', () => {
  const submit = vi
    .spyOn(HTMLFormElement.prototype, 'submit')
    .mockImplementation(() => undefined)
  try {
    exportZipFile(['1'], 'original')
    const frame = document.querySelector(
      'iframe[name="photoview-export-frame"]'
    )
    expect(frame).toBeInTheDocument()
    expect(submit).toHaveBeenCalled()
  } finally {
    submit.mockRestore()
  }
})

test('the play button plays only the marked photos', () => {
  const cache = new InMemoryCache()
  MEDIA.forEach(media =>
    cache.writeFragment({ fragment: MEDIA_GALLERY_FRAGMENT, data: media })
  )
  const playAll = vi.fn()
  render(
    <MockedProvider cache={cache} addTypename>
      <MediaSelectionProvider>
        <SlideshowButton onClick={playAll} />
        <Gallery />
      </MediaSelectionProvider>
    </MockedProvider>
  )
  expect(screen.getByTestId('slideshow-start')).toHaveAttribute(
    'aria-label',
    'Play slideshow'
  )

  fireEvent.click(checks()[1])
  fireEvent.click(checks()[3])
  const button = screen.getByTestId('slideshow-start')
  expect(button).toHaveAttribute(
    'aria-label',
    'Play slideshow of the 2 marked photos'
  )
  expect(screen.getByTestId('slideshow-marked-count')).toHaveTextContent('2')

  fireEvent.click(button)
  expect(playAll).not.toHaveBeenCalled()
  const view = document.querySelector('[data-present-view]')
  expect(view).toBeInTheDocument()
  // the first marked photo is shown first
  expect(view!.querySelector('img')).toBeTruthy()

  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.querySelector('[data-present-view]')).toBeNull()
  // the photos stay marked
  expect(checks()[1]).toHaveAttribute('aria-checked', 'true')

  fireEvent.click(checks()[1])
  fireEvent.click(checks()[3])
  fireEvent.click(screen.getByTestId('slideshow-start'))
  expect(playAll).toHaveBeenCalledTimes(1)
})
