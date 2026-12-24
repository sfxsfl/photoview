import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PersonViewLinks from './PersonViewLinks'
import { PERSON_VIEWS_QUERY } from '../../Pages/PersonViewPage/personViewQueries'

const renderWith = (views: { id: string; name: string }[]) =>
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: PERSON_VIEWS_QUERY },
          result: {
            data: {
              myPersonViews: views.map(v => ({
                __typename: 'PersonView',
                ...v,
              })),
            },
          },
        },
      ]}
    >
      <MemoryRouter>
        <ul>
          <PersonViewLinks separator={<hr data-testid="separator" />} />
        </ul>
      </MemoryRouter>
    </MockedProvider>
  )

test('lists the views as links, after a separator', async () => {
  renderWith([{ id: '3', name: 'Alicia ohne Patrick' }])

  expect(await screen.findByText('Alicia ohne Patrick')).toBeInTheDocument()
  expect(screen.getByText('Alicia ohne Patrick').closest('a')).toHaveAttribute(
    'href',
    '/person-views/3'
  )
  expect(screen.getByTestId('separator')).toBeInTheDocument()
})

test('shows nothing without views', async () => {
  renderWith([])

  await new Promise(resolve => setTimeout(resolve, 0))
  expect(screen.queryByTestId('separator')).not.toBeInTheDocument()
})
