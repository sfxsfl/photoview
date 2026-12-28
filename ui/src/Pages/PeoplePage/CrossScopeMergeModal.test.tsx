import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { CrossScopeMergeModal, Person } from './PeopleSelection'
import { LINK_FACE_GROUPS_MUTATION } from './personPublishQueries'

// the dialog and lazy images watch the viewport
beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const person = (id: string, ownerGroupName: string | null) =>
  ({
    __typename: 'FaceGroup',
    id,
    label: 'Stefan',
    ownerGroupName,
    imageFaceCount: 3,
    hidden: false,
    coverFace: null,
  } as Person)

const own = person('1', null)
const group = person('2', 'Family')

test('sharing opens the page of the photos to share', () => {
  render(
    <MemoryRouter initialEntries={['/people']}>
      <MockedProvider mocks={[]} addTypename={false}>
        <Routes>
          <Route
            path="/people"
            element={
              <CrossScopeMergeModal
                open
                own={own}
                group={group}
                onClose={() => undefined}
                onLinked={() => undefined}
              />
            }
          />
          <Route
            path="/people/:p/publish/:t"
            element={<div>publish page</div>}
          />
        </Routes>
      </MockedProvider>
    </MemoryRouter>
  )
  expect(screen.getByTestId('cross-merge-publish')).toBeChecked()
  fireEvent.click(screen.getByText('Choose photos …'))
  expect(screen.getByText('publish page')).toBeInTheDocument()
})

test('linking shows both as one, for the user only', async () => {
  const link = vi.fn(() => ({
    data: {
      linkFaceGroups: {
        __typename: 'FaceGroup',
        id: '2',
        label: 'Stefan',
        imageFaceCount: 6,
      },
    },
  }))
  const onLinked = vi.fn()
  render(
    <MemoryRouter>
      <MockedProvider
        mocks={[
          {
            request: {
              query: LINK_FACE_GROUPS_MUTATION,
              variables: { primary: '2', ids: ['1'] },
            },
            result: link,
          },
        ]}
        addTypename={false}
      >
        <CrossScopeMergeModal
          open
          own={own}
          group={group}
          onClose={() => undefined}
          onLinked={onLinked}
        />
      </MockedProvider>
    </MemoryRouter>
  )
  fireEvent.click(screen.getByTestId('cross-merge-link'))
  fireEvent.click(screen.getByText('Link for me'))
  await waitFor(() => expect(onLinked).toHaveBeenCalled())
  expect(link).toHaveBeenCalled()
})
