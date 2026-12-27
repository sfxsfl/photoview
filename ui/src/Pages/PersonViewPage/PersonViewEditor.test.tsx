import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import PersonViewEditor from './PersonViewEditor'
import { MY_FACES_QUERY } from '../PeoplePage/PeoplePage'
import {
  PERSON_VIEWS_QUERY,
  SAVE_PERSON_VIEW_MUTATION,
} from './personViewQueries'

vi.mock('../PeoplePage/FaceCircleImage', () => ({ default: () => null }))

// the dialog watches its size
beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const person = (id: string, label: string | null, ownerGroupName = null) => ({
  __typename: 'FaceGroup',
  id,
  label,
  ownerGroupName,
  imageFaceCount: 1,
  coverFace: null,
})

const facesMock = {
  request: {
    query: MY_FACES_QUERY,
    variables: { limit: 1000, offset: 0, onlyNamed: true },
  },
  result: {
    data: {
      myFaceGroups: [
        person('1', 'Patrick'),
        person('2', 'Alicia'),
        person('3', null),
      ],
    },
  },
}

const saved = {
  __typename: 'PersonView',
  id: '9',
  name: 'Alicia ohne Patrick',
  includePersons: [{ __typename: 'FaceGroup', id: '2', label: 'Alicia' }],
  excludePersons: [{ __typename: 'FaceGroup', id: '1', label: 'Patrick' }],
}

test('saves the people marked with and without', async () => {
  const saveMock = {
    request: {
      query: SAVE_PERSON_VIEW_MUTATION,
      variables: {
        id: null,
        name: 'Alicia ohne Patrick',
        includePersonIds: ['2'],
        excludePersonIds: ['1'],
      },
    },
    result: vi.fn(() => ({ data: { savePersonView: saved } })),
  }
  const onSaved = vi.fn()
  const onClose = vi.fn()

  render(
    <MockedProvider
      mocks={[
        facesMock,
        saveMock,
        {
          request: { query: PERSON_VIEWS_QUERY },
          result: { data: { myPersonViews: [] } },
        },
      ]}
    >
      <PersonViewEditor open onClose={onClose} onSaved={onSaved} />
    </MockedProvider>
  )

  // named people first, in order of their names
  await screen.findByText('Alicia')
  const rows = screen.getByTestId('person-view-persons').querySelectorAll('li')
  expect([...rows].map(r => r.textContent)).toEqual([
    'AliciaWithWithout',
    'PatrickWithWithout',
    'UnlabeledWithWithout',
  ])

  expect(screen.getByTestId('person-view-summary')).toHaveTextContent(
    'Mark at least one person'
  )

  fireEvent.click(screen.getByTestId('person-view-include-2'))
  fireEvent.click(screen.getByTestId('person-view-exclude-1'))
  expect(screen.getByTestId('person-view-include-2')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(screen.getByTestId('person-view-summary')).toHaveTextContent(
    'Photos with Alicia, without Patrick'
  )

  // without a name nothing is saved
  fireEvent.click(screen.getByText('Save'))
  expect(saveMock.result).not.toHaveBeenCalled()

  fireEvent.change(screen.getByPlaceholderText('e.g. Alicia without Patrick'), {
    target: { value: ' Alicia ohne Patrick ' },
  })
  fireEvent.click(screen.getByText('Save'))

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('9'))
  expect(onClose).toHaveBeenCalled()
})

test('marking a person again unmarks it, and with and without exclude each other', async () => {
  render(
    <MockedProvider mocks={[facesMock]}>
      <PersonViewEditor open onClose={vi.fn()} />
    </MockedProvider>
  )

  await screen.findByText('Alicia')
  fireEvent.click(screen.getByTestId('person-view-include-2'))
  fireEvent.click(screen.getByTestId('person-view-exclude-2'))
  expect(screen.getByTestId('person-view-include-2')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  expect(screen.getByTestId('person-view-exclude-2')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  fireEvent.click(screen.getByTestId('person-view-exclude-2'))
  expect(screen.getByTestId('person-view-exclude-2')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
})

test('starts with the choices of the view it changes, and filters by search', async () => {
  render(
    <MockedProvider mocks={[facesMock]}>
      <PersonViewEditor open onClose={vi.fn()} view={saved} />
    </MockedProvider>
  )

  await screen.findByText('Alicia')
  expect(screen.getByText('Change view')).toBeInTheDocument()
  expect(screen.getByDisplayValue('Alicia ohne Patrick')).toBeInTheDocument()
  expect(screen.getByTestId('person-view-exclude-1')).toHaveAttribute(
    'aria-pressed',
    'true'
  )

  fireEvent.change(screen.getByPlaceholderText('Search people'), {
    target: { value: 'pat' },
  })
  const rows = screen.getByTestId('person-view-persons').querySelectorAll('li')
  expect(rows).toHaveLength(1)
  expect(rows[0]).toHaveTextContent('Patrick')
})
