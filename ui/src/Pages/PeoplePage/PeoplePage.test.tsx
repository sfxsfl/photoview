import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  PeoplePage,
  FaceDetails,
  FaceGroup,
  MY_FACES_QUERY,
} from './PeoplePage'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router'
import { myFaces_myFaceGroups } from './__generated__/myFaces'
import {
  FACE_GROUP_OWNERS_QUERY,
  SET_FACE_GROUPS_HIDDEN_MUTATION,
} from './peopleQueries'

import SearchBar from '../../components/header/Searchbar'
import {
  SAME_NAME_FACE_GROUP_QUERY,
  SAVE_FACE_GROUP_LABEL_MUTATION,
} from './sameName'
import { COMBINE_FACES_MUTATION } from './SingleFaceGroup/MergeFaceGroupsModal'

vi.mock('../../hooks/useScrollPagination')

// the dialog asking about people of the same name watches the viewport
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

describe('PeoplePage component', () => {
  const graphqlMocks = [
    {
      request: {
        query: MY_FACES_QUERY,
        variables: {
          limit: 50,
          offset: 0,
          filter: { hidden: false },
          order: 'COUNT',
        },
      },
      result: {
        data: {
          myFaceGroups: [
            {
              __typename: 'FaceGroup',
              id: '3',
              label: 'Person A',
              ownerGroupName: null,
              imageFaceCount: 2,
              hidden: false,
              canEdit: true,
              coverFace: {
                __typename: 'ImageFace',
                id: '3',
                rectangle: {
                  __typename: 'FaceRectangle',
                  minX: 0.2705079913139343,
                  maxX: 0.3408200144767761,
                  minY: 0.7691109776496887,
                  maxY: 0.881434977054596,
                },
                media: {
                  __typename: 'Media',
                  id: '63',
                  title: 'image.jpg',
                  thumbnail: {
                    __typename: 'MediaURL',
                    url: '/photo/thumbnail_image_jpg_p9x8dLWr.jpg',
                    width: 1024,
                    height: 641,
                  },
                },
              },
            },
            {
              __typename: 'FaceGroup',
              id: '1',
              label: 'Person B',
              ownerGroupName: null,
              imageFaceCount: 1,
              hidden: false,
              canEdit: true,
              coverFace: null,
            },
          ],
        },
      },
    },
  ]

  test('people page', async () => {
    render(
      <MemoryRouter initialEntries={['/people']}>
        <MockedProvider mocks={graphqlMocks} addTypename={false}>
          <PeoplePage />
        </MockedProvider>
      </MemoryRouter>
    )

    expect(screen.getByTestId('Layout')).toBeInTheDocument()
    expect(screen.getByText('Recognize unlabeled faces')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Person A')).toBeInTheDocument()
      expect(screen.getByText('Person B')).toBeInTheDocument()
    })

    expect(
      screen
        .getAllByRole('link')
        .some(x => x.getAttribute('href') == '/people/1')
    ).toBeTruthy()

    expect(
      screen
        .getAllByRole('link')
        .some(x => x.getAttribute('href') == '/people/3')
    ).toBeTruthy()
  })

  test('the search field in the header only filters the people', async () => {
    const all = graphqlMocks[0]
    const searched = {
      request: {
        query: MY_FACES_QUERY,
        variables: { ...all.request.variables, search: 'Person B' },
      },
      result: {
        data: {
          myFaceGroups: all.result.data.myFaceGroups.filter(
            p => p.label === 'Person B'
          ),
        },
      },
    }
    render(
      <MemoryRouter initialEntries={['/people']}>
        <MockedProvider mocks={[all, searched]} addTypename={false}>
          <>
            <SearchBar />
            <PeoplePage />
          </>
        </MockedProvider>
      </MemoryRouter>
    )

    await screen.findByText('Person A')
    const input = screen.getByTestId('header-search')
    expect(input).toHaveAttribute('placeholder', 'Search people')
    fireEvent.change(input, { target: { value: 'Person B' } })

    await waitFor(() => {
      expect(screen.queryByText('Person A')).not.toBeInTheDocument()
      expect(screen.getByText('Person B')).toBeInTheDocument()
    })
    expect(input).toHaveValue('Person B')
    // no dropdown with albums and photos
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  const ownersMock = {
    request: { query: FACE_GROUP_OWNERS_QUERY },
    result: {
      data: {
        myFaceGroupOwners: [
          { __typename: 'UserGroup', id: '5', name: 'Family' },
        ],
      },
    },
  }

  test('marks people with Ctrl and Shift, and unmarks them', async () => {
    render(
      <MemoryRouter initialEntries={['/people']}>
        <MockedProvider
          mocks={[...graphqlMocks, ownersMock]}
          addTypename={false}
        >
          <PeoplePage />
        </MockedProvider>
      </MemoryRouter>
    )
    await waitFor(() =>
      expect(screen.getByText('Person A')).toBeInTheDocument()
    )
    expect(screen.queryByTestId('people-selection-bar')).not.toBeInTheDocument()

    const links = screen
      .getAllByRole('link')
      .filter(x => x.getAttribute('href')?.startsWith('/people/'))
    fireEvent.click(links[0], { ctrlKey: true })
    expect(screen.getByTestId('people-selection-bar')).toHaveTextContent(
      '1 people marked'
    )
    fireEvent.click(links[1], { shiftKey: true })
    expect(screen.getByTestId('people-selection-bar')).toHaveTextContent(
      '2 people marked'
    )
    expect(screen.getByTestId('people-action-merge')).not.toBeDisabled()

    // a mark is undone by a click while marking
    fireEvent.click(links[0])
    expect(screen.getByTestId('people-selection-bar')).toHaveTextContent(
      '1 people marked'
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('people-selection-bar')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByTestId('people-filter-owner')).toBeInTheDocument()
    )
  })

  test('hides a person by right-click', async () => {
    const hideMock = {
      request: {
        query: SET_FACE_GROUPS_HIDDEN_MUTATION,
        variables: { ids: ['3'], hidden: true },
      },
      result: vi.fn(() => ({ data: { setFaceGroupsHidden: 1 } })),
    }
    render(
      <MemoryRouter initialEntries={['/people']}>
        <MockedProvider
          mocks={[...graphqlMocks, ownersMock, hideMock]}
          addTypename={false}
        >
          <PeoplePage />
        </MockedProvider>
      </MemoryRouter>
    )
    await waitFor(() =>
      expect(screen.getByText('Person A')).toBeInTheDocument()
    )

    fireEvent.contextMenu(screen.getAllByTestId('face-group')[0])
    expect(screen.getByTestId('people-context-menu')).toBeInTheDocument()
    expect(screen.getByTestId('people-menu-merge')).toBeDisabled()
    fireEvent.click(screen.getByTestId('people-menu-hide'))

    await waitFor(() => expect(hideMock.result).toHaveBeenCalled())
    await waitFor(() =>
      expect(screen.getByTestId('people-notice')).toHaveTextContent(
        '1 people hidden'
      )
    )
    expect(screen.getByText('Undo')).toBeInTheDocument()
  })

  test('opens a person in a new tab by right-click, also with others marked', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(
      <MemoryRouter initialEntries={['/people']}>
        <MockedProvider
          mocks={[...graphqlMocks, ownersMock]}
          addTypename={false}
        >
          <PeoplePage />
        </MockedProvider>
      </MemoryRouter>
    )
    await screen.findByText('Person A')

    const cards = screen.getAllByTestId('face-group')
    fireEvent.contextMenu(cards[0])
    fireEvent.click(screen.getByTestId('people-menu-open'))
    expect(open).toHaveBeenCalledWith('/people/3', '_blank', 'noopener')

    // with two marked, the right-clicked one opens
    fireEvent.click(screen.getAllByTestId('face-group-check')[1], {
      ctrlKey: true,
    })
    fireEvent.contextMenu(cards[1])
    expect(screen.getByTestId('people-menu-open')).toHaveTextContent(
      'Open in new tab'
    )
    fireEvent.click(screen.getByTestId('people-menu-open'))
    expect(open).toHaveBeenLastCalledWith('/people/1', '_blank', 'noopener')
    open.mockRestore()
  })
})

describe('FaceDetails component', () => {
  const faceGroup: myFaces_myFaceGroups = {
    id: '3',
    label: null,
    ownerGroupName: null,
    imageFaceCount: 2,
    hidden: false,
    canEdit: true,
    coverFace: {
      id: '3',
      rectangle: {
        minX: 0.2705079913139343,
        maxX: 0.3408200144767761,
        minY: 0.7691109776496887,
        maxY: 0.881434977054596,
        __typename: 'FaceRectangle',
      },
      media: {
        id: '63',
        title: 'image.jpg',
        thumbnail: {
          url: '/photo/thumbnail_image_jpg_p9x8dLWr.jpg',
          width: 1024,
          height: 641,
          __typename: 'MediaURL',
        },
        __typename: 'Media',
      },
      __typename: 'ImageFace',
    },
    __typename: 'FaceGroup',
  }

  test('unlabeled, no images', () => {
    const emptyFaceGroup: myFaces_myFaceGroups = {
      ...faceGroup,
      coverFace: null,
    }

    render(
      <MockedProvider mocks={[]} addTypename={false}>
        <FaceDetails
          editLabel={false}
          setEditLabel={vi.fn()}
          group={emptyFaceGroup}
        />
      </MockedProvider>
    )

    expect(screen.getByText('Unlabeled')).toBeInTheDocument()
  })

  test('labeled, with thumbnail', () => {
    const labeledFaceGroup: myFaces_myFaceGroups = {
      ...faceGroup,
      label: 'Some label',
    }

    render(
      <MockedProvider mocks={[]} addTypename={false}>
        <FaceDetails
          editLabel={false}
          setEditLabel={vi.fn()}
          group={labeledFaceGroup}
        />
      </MockedProvider>
    )

    expect(screen.getByText(labeledFaceGroup.label!)).toBeInTheDocument()
    expect(screen.queryByText('Unlabeled')).not.toBeInTheDocument()
  })

  test('add label to face group', async () => {
    const graphqlMocks = [
      {
        request: {
          query: SAME_NAME_FACE_GROUP_QUERY,
          variables: { faceGroupID: '3', label: 'John Doe' },
        },
        result: { data: { sameNameFaceGroup: null } },
      },
      {
        request: {
          query: SAVE_FACE_GROUP_LABEL_MUTATION,
          variables: {
            groupID: '3',
            label: 'John Doe',
          },
        },
        newData: vi.fn(() => ({
          data: {
            setFaceGroupLabel: {
              __typename: 'FaceGroup',
              id: '3',
              label: 'John Doe',
            },
          },
        })),
      },
    ]
    render(
      <MockedProvider mocks={graphqlMocks} addTypename={false}>
        <MemoryRouter>
          <FaceGroup group={faceGroup} />
        </MemoryRouter>
      </MockedProvider>
    )

    const btn = screen.getByRole('button')
    expect(btn).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    fireEvent.click(btn)

    const input = screen.getByRole('textbox')
    expect(input).toBeInTheDocument()
    expect(input).toHaveValue('')

    fireEvent.change(input, { target: { value: 'John Doe' } })
    fireEvent.keyUp(input, { key: 'Enter', code: 'Enter' })

    await waitFor(() => {
      expect(graphqlMocks[1].newData).toHaveBeenCalled()
    })
  })

  test('naming a person like another one asks to put them together', async () => {
    const combined = vi.fn()
    const graphqlMocks = [
      {
        request: {
          query: SAME_NAME_FACE_GROUP_QUERY,
          variables: { faceGroupID: '3', label: 'Samuel' },
        },
        result: {
          data: {
            sameNameFaceGroup: {
              __typename: 'FaceGroup',
              id: '9',
              label: 'Samuel',
              imageFaceCount: 40,
            },
          },
        },
      },
      {
        request: {
          query: COMBINE_FACES_MUTATION,
          variables: { destID: '9', srcIDs: ['3'] },
        },
        result: () => {
          combined()
          return {
            data: { combineFaceGroups: { __typename: 'FaceGroup', id: '9' } },
          }
        },
      },
    ]
    render(
      <MockedProvider mocks={graphqlMocks} addTypename={false}>
        <MemoryRouter>
          <FaceGroup group={faceGroup} />
        </MemoryRouter>
      </MockedProvider>
    )

    fireEvent.click(screen.getByRole('button'))
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'Samuel ' } })
    fireEvent.keyUp(input, { key: 'Enter', code: 'Enter' })

    expect(
      await screen.findByText(
        'There is already a person called Samuel with 40 photos. Put the two together?'
      )
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Put together' }))
    await waitFor(() => expect(combined).toHaveBeenCalled())
  })

  test('who may not rename the person gets no field to', () => {
    render(
      <MockedProvider mocks={[]} addTypename={false}>
        <MemoryRouter>
          <FaceGroup group={{ ...faceGroup, canEdit: false }} />
        </MemoryRouter>
      </MockedProvider>
    )
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  test('cancel add label to face group', () => {
    render(
      <MockedProvider mocks={[]} addTypename={false}>
        <MemoryRouter>
          <FaceGroup group={faceGroup} />
        </MemoryRouter>
      </MockedProvider>
    )

    const btn = screen.getByRole('button')
    expect(btn).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText('Unlabeled')).toBeInTheDocument()

    fireEvent.click(btn)

    const input = screen.getByRole('textbox')
    expect(input).toBeInTheDocument()
    expect(input).toHaveValue('')

    fireEvent.change(input, { target: { value: 'John Doe' } })
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' })

    expect(screen.queryByText('Unlabeled')).toBeInTheDocument()
  })
})
