import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import PresentFacesOverlay, { containedRect } from './PresentFacesOverlay'
import { setHighlightedFace } from './faceHighlight'
import { sidebarMediaQuery_media_faces } from '../sidebar/MediaSidebar/__generated__/sidebarMediaQuery'

const face = (
  id: string,
  label: string | null,
  manual = false
): sidebarMediaQuery_media_faces => ({
  __typename: 'ImageFace',
  id,
  manual,
  confirmed: true,
  rectangle: {
    __typename: 'FaceRectangle',
    minX: 0.1,
    maxX: 0.3,
    minY: 0.2,
    maxY: 0.5,
  },
  faceGroup: {
    __typename: 'FaceGroup',
    id: `g${id}`,
    label,
    ownerGroupName: null,
    imageFaceCount: 2,
  },
  media: { __typename: 'Media', id: '1', title: 'photo.jpg', thumbnail: null },
})

// jsdom lays nothing out: every element is 1000 x 500 pixels
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
})
afterEach(() => {
  vi.restoreAllMocks()
  act(() => setHighlightedFace(null))
})

test('the photo is centered in its frame like object-fit: contain', () => {
  // a wide frame: bars left and right
  expect(containedRect(1000, 500, 300, 200)).toEqual({
    left: 125,
    top: 0,
    width: 750,
    height: 500,
  })
  // a tall frame: bars above and below
  expect(containedRect(600, 1000, 300, 200)).toEqual({
    left: 0,
    top: 300,
    width: 600,
    height: 400,
  })
  expect(containedRect(0, 0, 300, 200)).toBeNull()
})

test('shows the faces with their names where they are on the photo', () => {
  render(
    <PresentFacesOverlay
      faces={[face('1', 'Dagmar'), face('2', null), face('3', 'Jens', true)]}
      imageWidth={300}
      imageHeight={200}
    />
  )

  // a person added by hand has no place on the photo
  const boxes = screen.getAllByTestId('present-face')
  expect(boxes.map(box => box.textContent)).toEqual(['Dagmar', 'Unlabeled'])
  // the photo is 750 x 500 at 125 from the left
  expect(boxes[0]).toHaveStyle({
    left: '200px',
    top: '100px',
    width: '150px',
    height: '150px',
  })
})

test('a face pointed at on the photo is marked in the list, and the other way round', () => {
  render(
    <PresentFacesOverlay
      faces={[face('1', 'Dagmar')]}
      imageWidth={300}
      imageHeight={200}
    />
  )
  const box = screen.getByTestId('present-face')
  const name = screen.getByText('Dagmar')
  expect(name).toHaveClass('bg-black/60')

  // pointed at in the list
  act(() => setHighlightedFace('1'))
  expect(name).toHaveClass('bg-[#2683ca]')
  act(() => setHighlightedFace(null))
  expect(name).toHaveClass('bg-black/60')

  // pointed at on the photo
  fireEvent.mouseEnter(box)
  expect(name).toHaveClass('bg-[#2683ca]')
  fireEvent.mouseLeave(box)
  expect(name).toHaveClass('bg-black/60')
})

test('a click on a face brings its entry in the list into view', () => {
  const entry = document.createElement('div')
  entry.dataset.faceId = '1'
  const sidebar = document.createElement('div')
  sidebar.setAttribute('data-sidebar', '')
  sidebar.appendChild(entry)
  document.body.appendChild(sidebar)
  const scrollIntoView = vi.fn()
  entry.scrollIntoView = scrollIntoView

  render(
    <PresentFacesOverlay
      faces={[face('1', 'Dagmar')]}
      imageWidth={300}
      imageHeight={200}
    />
  )
  fireEvent.click(screen.getByTestId('present-face'))
  expect(scrollIntoView).toHaveBeenCalled()
  sidebar.remove()
})
