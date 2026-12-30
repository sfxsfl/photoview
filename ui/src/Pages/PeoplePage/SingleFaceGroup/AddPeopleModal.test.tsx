import React from 'react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AddPeopleModal from './AddPeopleModal'
import { MY_FACES_QUERY } from '../PeoplePage'
import { ADD_PERSON_TO_MEDIA_MUTATION } from './faceActions'

// the dialog watches the viewport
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

const person = (id: string, label: string) => ({
  __typename: 'FaceGroup',
  id,
  label,
  ownerGroupName: null,
  imageFaceCount: 3,
  hidden: false,
  canEdit: true,
  coverFace: null,
})

const peopleQuery: MockedResponse = {
  request: { query: MY_FACES_QUERY, variables: { onlyNamed: true } },
  result: {
    data: {
      myFaceGroups: [
        person('1', 'Dagmar'),
        person('2', 'Julian'),
        person('3', 'Samuel'),
      ],
    },
  },
}

const added = (variables: Record<string, string>, label: string) => {
  const result = vi.fn(() => ({
    data: {
      addPersonToMedia: { __typename: 'FaceGroup', id: '9', label },
    },
  }))
  return {
    mock: {
      request: {
        query: ADD_PERSON_TO_MEDIA_MUTATION,
        variables: { mediaID: '7', ...variables },
      },
      result,
    } as MockedResponse,
    result,
  }
}

test('several persons, known and new, are added at once', async () => {
  const julian = added({ faceGroupID: '2' }, 'Julian')
  const samuel = added({ faceGroupID: '3' }, 'Samuel')
  const oma = added({ label: 'Oma Erna' }, 'Oma Erna')
  const onAdded = vi.fn()
  render(
    <MockedProvider mocks={[peopleQuery, julian.mock, samuel.mock, oma.mock]}>
      <AddPeopleModal
        open
        onClose={() => undefined}
        mediaID="7"
        excludeFaceGroupIDs={['1']}
        onAdded={onAdded}
      />
    </MockedProvider>
  )

  // Dagmar is on the photo already
  await screen.findByText('Julian')
  expect(screen.queryByText('Dagmar')).toBeNull()

  const addButton = screen.getByRole('button', { name: 'Add (0)' })
  expect(addButton).toBeDisabled()

  await userEvent.click(screen.getByRole('checkbox', { name: 'Julian' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Samuel' }))
  await userEvent.type(
    screen.getByPlaceholderText('Name of the person'),
    'Oma Erna{Enter}'
  )

  const chosen = screen.getByTestId('chosen-people')
  expect(
    within(chosen)
      .getAllByRole('button')
      .map(b => b.textContent)
  ).toEqual(['Julian ×', 'Samuel ×', 'Oma Erna ×'])
  expect(julian.result).not.toHaveBeenCalled()

  await userEvent.click(screen.getByRole('button', { name: 'Add (3)' }))
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith(3))
  expect(julian.result).toHaveBeenCalled()
  expect(samuel.result).toHaveBeenCalled()
  expect(oma.result).toHaveBeenCalled()
})

test('a chosen person can be taken off the list again', async () => {
  render(
    <MockedProvider mocks={[peopleQuery]}>
      <AddPeopleModal
        open
        onClose={() => undefined}
        mediaID="7"
        onAdded={() => undefined}
      />
    </MockedProvider>
  )

  await userEvent.click(await screen.findByRole('checkbox', { name: 'Julian' }))
  await userEvent.click(screen.getByRole('button', { name: 'Remove Julian' }))
  expect(screen.getByRole('checkbox', { name: 'Julian' })).not.toBeChecked()
  expect(screen.getByRole('button', { name: 'Add (0)' })).toBeDisabled()
})
