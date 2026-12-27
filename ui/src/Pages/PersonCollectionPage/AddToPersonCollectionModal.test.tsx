import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { GraphQLError } from 'graphql'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AddToPersonCollectionModal from './AddToPersonCollectionModal'
import {
  ADD_TO_PERSON_COLLECTION_MUTATION,
  CREATE_PERSON_COLLECTION_MUTATION,
  PERSON_COLLECTIONS_QUERY,
} from './personCollectionQueries'

beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const collection = (
  id: string,
  name: string,
  ownerGroupName: string | null
) => ({
  __typename: 'PersonCollection',
  id,
  name,
  ownerGroupName,
  mediaCount: 3,
  coverMedia: null,
})

const listMock = {
  request: { query: PERSON_COLLECTIONS_QUERY },
  result: {
    data: {
      myPersonCollections: [
        collection('1', 'KB 85', 'Family'),
        collection('2', 'Privat', null),
      ],
    },
  },
}

const changed = (op: string, id: string, name: string) => ({
  data: {
    [op]: {
      __typename: 'PersonCollection',
      id,
      name,
      persons: [],
      addedMediaIds: ['5'],
    },
  },
})

test('adds a photo to a group the user chooses', async () => {
  const added = vi.fn(() => changed('addToPersonCollection', '1', 'KB 85'))
  const onAdded = vi.fn()
  render(
    <MockedProvider
      mocks={[
        listMock,
        {
          request: {
            query: ADD_TO_PERSON_COLLECTION_MUTATION,
            variables: { id: '1', personIds: [], mediaIds: ['5'] },
          },
          result: added,
        },
      ]}
    >
      <AddToPersonCollectionModal
        open
        onClose={vi.fn()}
        mediaIDs={['5']}
        onAdded={onAdded}
      />
    </MockedProvider>
  )

  await userEvent.click(await screen.findByRole('button', { name: /KB 85/ }))
  await waitFor(() => expect(onAdded).toHaveBeenCalledWith('KB 85'))
  expect(added).toHaveBeenCalled()
})

test('offers only the groups of the same owner for a person', async () => {
  render(
    <MockedProvider mocks={[listMock]}>
      <AddToPersonCollectionModal
        open
        onClose={vi.fn()}
        personIDs={['7']}
        ownerGroupName="Family"
      />
    </MockedProvider>
  )
  expect(await screen.findByRole('button', { name: /KB 85/ })).toBeVisible()
  expect(screen.queryByRole('button', { name: /Privat/ })).toBeNull()
})

test('creates a new group and explains why it failed', async () => {
  render(
    <MockedProvider
      mocks={[
        listMock,
        {
          request: {
            query: CREATE_PERSON_COLLECTION_MUTATION,
            variables: { name: 'Kerb', personIds: ['7'], mediaIds: [] },
          },
          result: {
            errors: [
              new GraphQLError(
                "these persons belong to different owners: a group holds the persons of one owner's photos"
              ),
            ],
          },
        },
      ]}
    >
      <AddToPersonCollectionModal open onClose={vi.fn()} personIDs={['7']} />
    </MockedProvider>
  )

  await userEvent.type(screen.getByPlaceholderText('e.g. KB 85'), 'Kerb')
  await userEvent.click(screen.getByRole('button', { name: 'Create' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'a group holds the people of one owner only'
  )
})
