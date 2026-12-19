import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import LoginPage, {
  AUTHORIZE_GUEST_MUTATION,
  GUEST_LOGIN_QUERY,
} from './LoginPage'
import * as authentication from '../../helpers/authentication'
import { unstable_HistoryRouter as HistoryRouter } from 'react-router-dom'
import { createMemoryHistory } from 'history'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import * as loginUtilities from './loginUtilities'
import { mockInitialSetupGraphql } from './loginTestHelpers'

vi.mock('../../helpers/authentication.ts')

const authToken = vi.mocked(authentication.authToken)

describe('Login page redirects', () => {
  test('Auth token redirect', async () => {
    authToken.mockImplementation(() => 'some-token')

    const history = createMemoryHistory({
      initialEntries: ['/login'],
    })

    render(
      <MockedProvider mocks={[]}>
        <HistoryRouter history={history}>
          <LoginPage />
        </HistoryRouter>
      </MockedProvider>
    )

    await waitFor(() => {
      expect(history.location.pathname).toBe('/')
    })
  })

  test('Initial setup redirect', async () => {
    authToken.mockImplementation(() => null)

    const history = createMemoryHistory({
      initialEntries: ['/login'],
    })

    render(
      <MockedProvider mocks={[mockInitialSetupGraphql(true)]}>
        <HistoryRouter history={history}>
          <LoginPage />
        </HistoryRouter>
      </MockedProvider>
    )

    await waitFor(() => {
      expect(history.location.pathname).toBe('/initialSetup')
    })
  })
})

describe('Login page', () => {
  test('Render login form', () => {
    authToken.mockImplementation(() => null)

    const history = createMemoryHistory({
      initialEntries: ['/login'],
    })

    render(
      <MockedProvider mocks={[mockInitialSetupGraphql(false)]}>
        <HistoryRouter history={history}>
          <LoginPage />
        </HistoryRouter>
      </MockedProvider>
    )

    expect(screen.getByLabelText('Username')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Sign in')).toBeInTheDocument()
  })

  const guestLogin = (enabled: boolean) => ({
    request: { query: GUEST_LOGIN_QUERY },
    result: {
      data: {
        siteInfo: { __typename: 'SiteInfo', guestLoginEnabled: enabled },
      },
    },
  })

  const renderLogin = (mocks: MockedResponse[]) => {
    authToken.mockImplementation(() => undefined)
    render(
      <MockedProvider mocks={mocks}>
        <HistoryRouter
          history={createMemoryHistory({ initialEntries: ['/login'] })}
        >
          <LoginPage />
        </HistoryRouter>
      </MockedProvider>
    )
  }

  test('has no guest button while guest login is off', async () => {
    renderLogin([mockInitialSetupGraphql(false), guestLogin(false)])

    await new Promise(resolve => setTimeout(resolve, 0))
    expect(screen.queryByRole('button', { name: 'Guest' })).toBeNull()
  })

  test('signs in as guest', async () => {
    const login = vi
      .spyOn(loginUtilities, 'login')
      .mockImplementation(() => undefined)
    renderLogin([
      mockInitialSetupGraphql(false),
      guestLogin(true),
      {
        request: { query: AUTHORIZE_GUEST_MUTATION },
        result: {
          data: {
            authorizeGuest: {
              __typename: 'AuthorizeResult',
              success: true,
              status: 'ok',
              token: 'guest-token',
            },
          },
        },
      },
    ])

    fireEvent.click(await screen.findByRole('button', { name: 'Guest' }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('guest-token'))
    login.mockRestore()
  })
})
