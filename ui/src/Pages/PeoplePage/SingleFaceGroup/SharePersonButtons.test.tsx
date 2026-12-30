import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import SharePersonButtons, {
  PERSON_SHARE_GROUPS_QUERY,
} from './SharePersonButtons'

test('a button per group opens the page to share the own photos', async () => {
  render(
    <MemoryRouter initialEntries={['/people/7']}>
      <MockedProvider
        mocks={[
          {
            request: {
              query: PERSON_SHARE_GROUPS_QUERY,
              variables: { id: '7' },
            },
            result: {
              data: {
                faceGroup: {
                  __typename: 'FaceGroup',
                  id: '7',
                  shareGroups: [
                    { __typename: 'UserGroup', id: '3', name: 'Family' },
                  ],
                },
              },
            },
          },
        ]}
      >
        <Routes>
          <Route
            path="/people/7"
            element={
              <ul>
                <SharePersonButtons faceGroupID="7" />
              </ul>
            }
          />
          <Route path="/people/7/publish/3" element={<p>publish page</p>} />
        </Routes>
      </MockedProvider>
    </MemoryRouter>
  )

  fireEvent.click(await screen.findByText('Share my photos with Family'))
  expect(screen.getByText('publish page')).toBeInTheDocument()
})
