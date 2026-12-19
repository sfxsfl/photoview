import React from 'react'
import { render, screen } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import HeaderUser, { HEADER_USER_QUERY } from './HeaderUser'

test('shows the username and a link to the settings', async () => {
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: HEADER_USER_QUERY },
          result: {
            data: {
              myUser: { __typename: 'User', id: '2', username: 'julian' },
            },
          },
        },
      ]}
    >
      <MemoryRouter>
        <HeaderUser />
      </MemoryRouter>
    </MockedProvider>
  )

  expect(await screen.findByText('julian')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'href',
    '/settings'
  )
})
