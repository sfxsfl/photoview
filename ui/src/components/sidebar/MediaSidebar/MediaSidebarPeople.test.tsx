import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { MediaType } from '../../../__generated__/globalTypes'
import MediaSidebarPeople from './MediaSidebarPeople'
import { DISMISS_IMAGE_FACES_MUTATION } from '../../../Pages/PeoplePage/SingleFaceGroup/faceActions'
import { MediaSidebarMedia } from './MediaSidebar'
import { sidebarMediaQuery_media_faces } from './__generated__/sidebarMediaQuery'

beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const face = (
  id: string,
  label: string | null,
  manual = false,
  confirmed = true
): sidebarMediaQuery_media_faces => ({
  __typename: 'ImageFace',
  id,
  manual,
  confirmed,
  rectangle: {
    __typename: 'FaceRectangle',
    minX: 0,
    maxX: 1,
    minY: 0,
    maxY: 1,
  },
  faceGroup: {
    __typename: 'FaceGroup',
    id: `g${id}`,
    label,
    ownerGroupName: null,
    imageFaceCount: 2,
  },
  media: {
    __typename: 'Media',
    id: '1',
    title: 'photo.jpg',
    thumbnail: null,
  },
})

const media = (
  faces: sidebarMediaQuery_media_faces[],
  canEditFaces = true
): MediaSidebarMedia => ({
  __typename: 'Media',
  id: '1',
  title: 'photo.jpg',
  type: MediaType.Photo,
  faces,
  canEditFaces,
  faceOwnerGroupName: null,
})

const renderPeople = (m: MediaSidebarMedia) =>
  render(
    <MockedProvider mocks={[]} addTypename={false}>
      <MemoryRouter>
        <MediaSidebarPeople media={m} />
      </MemoryRouter>
    </MockedProvider>
  )

const menuItems = async (person: HTMLElement) => {
  await userEvent.click(
    within(person).getByRole('button', { name: 'Face actions' })
  )
  return screen.getAllByRole('menuitem').map(item => item.textContent)
}

test('the name links to the person and cannot be renamed here', async () => {
  renderPeople(media([face('1', 'Stefan')]))

  const person = screen.getByTestId('sidebar-person')
  const links = within(person).getAllByRole('link')
  expect(links.every(link => link.getAttribute('href') === '/people/g1')).toBe(
    true
  )
  expect(await menuItems(person)).toEqual([
    'Not Stefan',
    'Someone else…',
    'Not a face',
  ])
  expect(screen.queryByText(/Change name|Same person as/)).toBeNull()
})

test('an unnamed face asks who it is', async () => {
  renderPeople(media([face('1', null)]))

  expect(await menuItems(screen.getByTestId('sidebar-person'))).toEqual([
    'Who is it?…',
    'Not a face',
  ])
})

test('a person added by hand can be removed from the photo', async () => {
  renderPeople(media([face('1', 'Jens', true)]))

  expect(await menuItems(screen.getByTestId('sidebar-person'))).toEqual([
    'Someone else…',
    'Remove from photo',
  ])
})

test('a person can be added, also to a photo without faces', async () => {
  renderPeople(media([]))

  await userEvent.click(screen.getByRole('button', { name: '+ Add person' }))
  expect(await screen.findByText('Add a person')).toBeInTheDocument()
})

test('viewers who may not change persons see no actions', () => {
  const { container } = renderPeople(media([], false))
  expect(container).toBeEmptyDOMElement()

  renderPeople(media([face('1', 'Stefan')], false))
  expect(screen.queryByRole('button', { name: 'Face actions' })).toBeNull()
  expect(screen.queryByRole('button', { name: '+ Add person' })).toBeNull()
})

test('a person face recognition gave can be confirmed', async () => {
  renderPeople(media([face('1', 'Dagmar', false, false)]))
  const person = screen.getByTestId('sidebar-person')
  expect(within(person).getByTestId('face-unconfirmed')).toBeInTheDocument()
  expect(await menuItems(person)).toEqual([
    'Yes, this is Dagmar',
    'Not Dagmar',
    'Someone else…',
    'Not a face',
  ])
})

test('a confirmed person is not marked', () => {
  renderPeople(media([face('1', 'Dagmar')]))
  expect(screen.queryByTestId('face-unconfirmed')).toBeNull()
})

test('who does not own the photo is told who may change its persons', () => {
  renderPeople(media([face('1', 'Alicia')], false))
  expect(screen.getByTestId('faces-other-group')).toHaveTextContent(
    'Only an admin and the owner of this photo'
  )
  expect(screen.queryByRole('button', { name: 'Face actions' })).toBeNull()
})

describe('faces without a name on a group photo', () => {
  test('are removed together, people with a name stay', async () => {
    const dismissed = vi.fn(() => ({ data: { dismissImageFaces: 2 } }))
    render(
      <MockedProvider
        mocks={[
          {
            request: {
              query: DISMISS_IMAGE_FACES_MUTATION,
              variables: { imageFaceIDs: ['2', '3'] },
            },
            result: dismissed,
          },
        ]}
        addTypename={false}
      >
        <MemoryRouter>
          <MediaSidebarPeople
            media={media([
              face('1', 'Dagmar'),
              face('2', null),
              face('3', null),
              face('4', null, true),
            ])}
          />
        </MemoryRouter>
      </MockedProvider>
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove faces without a name (2)' })
    )
    expect(
      screen.getByText(/The 1 people with a name stay/)
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(dismissed).toHaveBeenCalled())
  })

  test('nothing to remove when all faces have a name', () => {
    renderPeople(media([face('1', 'Dagmar'), face('2', null, true)]))
    expect(
      screen.queryByRole('button', { name: /Remove faces without a name/ })
    ).toBeNull()
  })

  test('not offered to who may not change the people', () => {
    renderPeople(media([face('1', null)], false))
    expect(
      screen.queryByRole('button', { name: /Remove faces without a name/ })
    ).toBeNull()
  })
})

test('lists the groups of people the photo was added to', () => {
  renderPeople({
    ...media([]),
    personCollections: [
      { __typename: 'PersonCollection', id: '9', name: 'KB 85' },
    ],
  })
  const groups = screen.getByTestId('sidebar-person-collections')
  expect(within(groups).getByRole('link', { name: 'KB 85' })).toHaveAttribute(
    'href',
    '/person-collections/9'
  )
  expect(
    within(groups).getByRole('button', {
      name: 'Remove the photo from "KB 85"',
    })
  ).toBeInTheDocument()
})

test('pointing at a person marks their face on the photo beside the panel', async () => {
  const { setHighlightedFace } = await import(
    '../../facesOverlay/faceHighlight'
  )
  renderPeople(media([face('1', 'Stefan'), face('2', 'Dagmar')]))
  const [stefan, dagmar] = screen.getAllByTestId('sidebar-person')

  await userEvent.hover(stefan)
  expect(stefan).toHaveAttribute('data-marked', 'true')
  expect(dagmar).not.toHaveAttribute('data-marked')
  await userEvent.unhover(stefan)
  expect(stefan).not.toHaveAttribute('data-marked')

  // pointed at on the photo
  act(() => setHighlightedFace('2'))
  expect(dagmar).toHaveAttribute('data-marked', 'true')
  act(() => setHighlightedFace(null))
})
