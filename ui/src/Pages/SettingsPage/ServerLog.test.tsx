import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ServerLog, { SERVER_LOG_QUERY } from './ServerLog'

test('shows the latest log lines on request, errors marked', async () => {
  render(
    <MockedProvider
      addTypename={false}
      mocks={[
        {
          request: {
            query: SERVER_LOG_QUERY,
            variables: { limit: 500, filter: null },
          },
          result: {
            data: {
              serverLog: [
                {
                  time: '2026-12-27T15:00:00Z',
                  message:
                    'SLOW graphql assignImageFaces took 4.2s (user admin)',
                },
                {
                  time: '2026-12-27T14:59:00Z',
                  message: 'ERROR graphql myFaces (user admin): boom',
                },
              ],
            },
          },
        },
      ]}
    >
      <ServerLog />
    </MockedProvider>
  )
  expect(screen.queryByRole('log')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Show log' }))
  expect(
    await screen.findByText(/assignImageFaces took 4.2s/)
  ).toBeInTheDocument()
  expect(screen.getByText(/boom/).className).toContain('text-red')
})
