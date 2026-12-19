import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import GuestLogin, {
  GUEST_LOGIN_SETTINGS_QUERY,
  SET_GUEST_USER_MUTATION,
} from './GuestLogin'

const settings = (guestId: string | null): MockedResponse => ({
  request: { query: GUEST_LOGIN_SETTINGS_QUERY },
  result: {
    data: {
      siteInfo: {
        __typename: 'SiteInfo',
        guestUser: guestId ? { __typename: 'User', id: guestId } : null,
      },
      user: [
        { __typename: 'User', id: '1', username: 'admin', admin: true },
        { __typename: 'User', id: '35', username: 'gast', admin: false },
      ],
    },
  },
})

test('chooses the guest account, never an admin', async () => {
  render(
    <MockedProvider
      mocks={[
        settings(null),
        {
          request: {
            query: SET_GUEST_USER_MUTATION,
            variables: { userId: '35' },
          },
          result: {
            data: { setGuestUser: { __typename: 'User', id: '35' } },
          },
        },
        settings('35'),
      ]}
    >
      <GuestLogin />
    </MockedProvider>
  )

  const select = screen.getByLabelText('Guest account')
  await screen.findByRole('option', { name: 'gast' })
  expect(screen.queryByRole('option', { name: 'admin' })).toBeNull()
  expect(select).toHaveValue('')

  fireEvent.change(select, { target: { value: '35' } })

  await waitFor(() => expect(select).toHaveValue('35'))
})
