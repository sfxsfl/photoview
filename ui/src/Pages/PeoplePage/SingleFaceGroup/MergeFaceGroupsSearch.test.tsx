import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import MergeFaceGroupsModal, {
  MergeFaceGroupsModalState,
} from './MergeFaceGroupsModal'
import { MY_FACES_QUERY } from '../PeoplePage'

const groups = ['Thorsten', 'Lena U.', 'Margit', 'Lena B.'].map((label, i) => ({
  __typename: 'FaceGroup',
  id: String(i + 1),
  label,
  imageFaceCount: 1,
  coverFace: null,
}))

test('the search filters the people to merge', async () => {
  render(
    <MockedProvider
      mocks={[
        {
          request: {
            query: MY_FACES_QUERY,
            variables: { limit: 200, offset: 0 },
          },
          result: { data: { myFaceGroups: groups } },
        },
        {
          request: {
            query: MY_FACES_QUERY,
            variables: { limit: 200, offset: 0, search: 'Lena' },
          },
          result: {
            data: {
              myFaceGroups: groups.filter(g => g.label.startsWith('Lena')),
            },
          },
        },
      ]}
    >
      <MemoryRouter>
        <MergeFaceGroupsModal
          state={MergeFaceGroupsModalState.SelectSources}
          setState={() => undefined}
          preselectedDestinationFaceGroup={{ __typename: 'FaceGroup', id: '4' }}
          refetchQueries={[]}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  expect(await screen.findByText('Thorsten')).toBeInTheDocument()

  fireEvent.change(screen.getByPlaceholderText('Search faces...'), {
    target: { value: 'Lena' },
  })

  expect(screen.getByText('Lena U.')).toBeInTheDocument()
  expect(screen.queryByText('Thorsten')).not.toBeInTheDocument()
  expect(screen.queryByText('Margit')).not.toBeInTheDocument()

  // the server is searched too, for people beyond the first ones listed
  expect(await screen.findByText('Lena B.')).toBeInTheDocument()
  expect(screen.queryByText('Thorsten')).not.toBeInTheDocument()
})
