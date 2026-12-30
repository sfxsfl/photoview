import React, { useReducer } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MediaType } from '../../../__generated__/globalTypes'
import { MediaGalleryFields } from '../__generated__/MediaGalleryFields'
import { mediaGalleryReducer } from '../mediaGalleryReducer'
import PresentView from './PresentView'

const makeMedia = (id: string, type = MediaType.Photo): MediaGalleryFields => ({
  __typename: 'Media',
  date: '2024-05-01T10:00:00Z',
  id,
  type,
  highRes: null,
  blurhash: null,
  videoWeb: null,
  favorite: false,
  thumbnail: {
    __typename: 'MediaURL',
    url: `/photo-${id}.jpg`,
    width: 300,
    height: 200,
  },
})

/** A gallery presenting its first photo as a slideshow, and which one shows */
const Harness = ({
  media,
  wraps = true,
  slideshow = true,
}: {
  media: MediaGalleryFields[]
  wraps?: boolean
  slideshow?: boolean
}) => {
  const [state, dispatch] = useReducer(
    (
      s: ReturnType<typeof mediaGalleryReducer>,
      a: Parameters<typeof mediaGalleryReducer>[1]
    ) =>
      // a gallery that does not wrap around stays on its last photo
      !wraps && a.type == 'nextImage' && s.activeIndex == s.media.length - 1
        ? s
        : mediaGalleryReducer(s, a),
    { presenting: true, slideshow, activeIndex: 0, media }
  )
  return (
    <>
      <span data-testid="active">{state.media[state.activeIndex].id}</span>
      <PresentView
        activeMedia={state.media[state.activeIndex]}
        dispatchMedia={dispatch}
        slideshow={state.slideshow}
        disableSaveCloseInHistory
      />
    </>
  )
}

const active = () => screen.getByTestId('active').textContent
const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
})

test('shows each photo for 5 seconds, in order, and starts again at the end', () => {
  render(<Harness media={[makeMedia('1'), makeMedia('2'), makeMedia('3')]} />)

  expect(active()).toBe('1')
  expect(screen.getByTestId('slideshow-seconds')).toHaveTextContent('5 s')
  wait(4900)
  expect(active()).toBe('1')
  wait(100)
  expect(active()).toBe('2')
  wait(5000)
  expect(active()).toBe('3')
  wait(5000)
  expect(active()).toBe('1')
})

test('plus and minus change the time per photo between 1 and 10 seconds', () => {
  render(<Harness media={[makeMedia('1'), makeMedia('2')]} />)

  const longer = screen.getByRole('button', { name: 'Longer (+1 second)' })
  const shorter = screen.getByRole('button', { name: 'Shorter (−1 second)' })
  for (let i = 0; i < 8; i++) fireEvent.click(longer)
  expect(screen.getByTestId('slideshow-seconds')).toHaveTextContent('10 s')
  expect(longer).toBeDisabled()

  for (let i = 0; i < 12; i++) fireEvent.click(shorter)
  expect(screen.getByTestId('slideshow-seconds')).toHaveTextContent('1 s')
  expect(shorter).toBeDisabled()
  wait(1000)
  expect(active()).toBe('2')

  // the keys + and - do the same, without stopping it
  fireEvent.keyDown(document, { key: '+' })
  expect(screen.getByTestId('slideshow-seconds')).toHaveTextContent('2 s')
  wait(2000)
  expect(active()).toBe('1')

  // and the time is kept for the next slideshow
  expect(localStorage.getItem('slideshow-seconds')).toBe('2')
})

test('any other key stops it, space plays on', () => {
  render(<Harness media={[makeMedia('1'), makeMedia('2'), makeMedia('3')]} />)

  fireEvent.keyDown(document, { key: 'a' })
  wait(20000)
  expect(active()).toBe('1')
  expect(
    screen.getByRole('button', { name: 'Play slideshow (G)' })
  ).toBeInTheDocument()

  fireEvent.keyDown(document, { key: ' ' })
  wait(5000)
  expect(active()).toBe('2')
})

test('a tap on the photo stops it, the controls do not', () => {
  render(<Harness media={[makeMedia('1'), makeMedia('2'), makeMedia('3')]} />)

  fireEvent.pointerDown(
    screen.getByRole('button', { name: 'Longer (+1 second)' })
  )
  wait(6000)
  expect(active()).toBe('2')

  fireEvent.pointerDown(screen.getByTestId('present-overlay'))
  wait(20000)
  expect(active()).toBe('2')

  fireEvent.click(screen.getByRole('button', { name: 'Play slideshow (G)' }))
  wait(6000)
  expect(active()).toBe('3')
})

test('skips videos', () => {
  render(
    <Harness
      media={[makeMedia('1'), makeMedia('2', MediaType.Video), makeMedia('3')]}
    />
  )

  wait(5000)
  expect(active()).toBe('3')
})

test('stops at the end of a gallery that does not start again', () => {
  render(<Harness media={[makeMedia('1'), makeMedia('2')]} wraps={false} />)

  wait(5000)
  expect(active()).toBe('2')
  wait(5000)
  expect(active()).toBe('2')
  expect(
    screen.getByRole('button', { name: 'Play slideshow (G)' })
  ).toBeInTheDocument()
})

test('a photo opened by a click starts the slideshow with G or its play button', () => {
  const requestFullscreen = vi.fn(() => Promise.resolve())
  document.documentElement.requestFullscreen = requestFullscreen
  render(
    <Harness
      media={[makeMedia('1'), makeMedia('2'), makeMedia('3')]}
      slideshow={false}
    />
  )

  // not playing, and its controls hide like the viewer's other ones
  expect(screen.getByTestId('slideshow-controls')).not.toHaveClass('opacity-0')
  wait(3000)
  expect(screen.getByTestId('slideshow-controls')).toHaveClass('opacity-0')
  wait(10000)
  expect(active()).toBe('1')

  fireEvent.keyDown(document, { key: 'g' })
  expect(requestFullscreen).toHaveBeenCalledTimes(1)
  wait(5000)
  expect(active()).toBe('2')

  // G pauses it again, and goes on
  fireEvent.keyDown(document, { key: 'G' })
  wait(20000)
  expect(active()).toBe('2')
  fireEvent.keyDown(document, { key: 'g' })
  wait(5000)
  expect(active()).toBe('3')
})

test('the play button of a photo opened by a click starts it too', () => {
  document.documentElement.requestFullscreen = vi.fn(() => Promise.resolve())
  render(<Harness media={[makeMedia('1'), makeMedia('2')]} slideshow={false} />)

  fireEvent.mouseMove(screen.getByTestId('present-overlay'))
  fireEvent.click(screen.getByRole('button', { name: 'Play slideshow (G)' }))
  expect(document.documentElement.requestFullscreen).toHaveBeenCalled()
  wait(5000)
  expect(active()).toBe('2')
})

test('closing the viewer brings the last photo shown into view', () => {
  const thumbnail = document.createElement('div')
  thumbnail.dataset.mediaId = '2'
  thumbnail.getBoundingClientRect = () =>
    ({ top: 5000, bottom: 5200 } as DOMRect)
  thumbnail.scrollIntoView = vi.fn()
  document.body.appendChild(thumbnail)

  const { unmount } = render(
    <Harness media={[makeMedia('1'), makeMedia('2')]} />
  )
  wait(5000)
  expect(active()).toBe('2')
  unmount()
  wait(1000)
  expect(thumbnail.scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  thumbnail.remove()
})

test('leaving fullscreen, e.g. with Escape, ends the slideshow', () => {
  let fullscreen: Element | null = null
  const original = Object.getOwnPropertyDescriptor(
    Document.prototype,
    'fullscreenElement'
  )
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => fullscreen,
  })
  const dispatch = vi.fn()

  render(
    <PresentView
      activeMedia={makeMedia('1')}
      dispatchMedia={dispatch}
      slideshow
      disableSaveCloseInHistory
    />
  )

  fullscreen = document.documentElement
  act(() => {
    document.dispatchEvent(new Event('fullscreenchange'))
  })
  expect(dispatch).not.toHaveBeenCalled()

  fullscreen = null
  act(() => {
    document.dispatchEvent(new Event('fullscreenchange'))
  })
  expect(dispatch).toHaveBeenCalledWith({ type: 'closePresentMode' })

  delete (document as { fullscreenElement?: unknown }).fullscreenElement
  if (original)
    Object.defineProperty(Document.prototype, 'fullscreenElement', original)
})

test('shows the year each photo was taken, only during a slideshow', () => {
  const older = { ...makeMedia('2'), date: '1998-07-14T12:00:00Z' }
  const { unmount } = render(<Harness media={[makeMedia('1'), older]} />)

  expect(screen.getByTestId('slideshow-year')).toHaveTextContent('2024')
  wait(5000)
  expect(screen.getByTestId('slideshow-year')).toHaveTextContent('1998')
  unmount()

  render(<Harness media={[makeMedia('1')]} slideshow={false} />)
  expect(screen.queryByTestId('slideshow-year')).not.toBeInTheDocument()
})
