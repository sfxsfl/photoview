import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FaceClustersPage, {
  CLUSTER_FETCH,
  FACE_CLUSTERS_QUERY,
} from './FaceClustersPage'
import { COMBINE_FACES_MUTATION } from '../SingleFaceGroup/MergeFaceGroupsModal'
import { CONFIRM_IMAGE_FACES_MUTATION } from '../SingleFaceGroup/faceActions'
import { MY_FACES_QUERY, SET_GROUP_LABEL_MUTATION } from '../PeoplePage'

vi.mock('../../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

const person = (id: string, faces: number) => ({
  __typename: 'FaceGroup',
  id,
  imageFaceCount: faces,
  coverFace: {
    __typename: 'ImageFace',
    id: `f${id}`,
    rectangle: {
      __typename: 'FaceRectangle',
      minX: 0,
      maxX: 1,
      minY: 0,
      maxY: 1,
    },
    media: {
      __typename: 'Media',
      id: `m${id}`,
      title: `${id}.jpg`,
      thumbnail: null,
    },
  },
})

const clustersResult = {
  data: {
    faceClusters: {
      __typename: 'FaceClusterList',
      computing: false,
      computedAt: '2026-12-27T10:00:00Z',
      total: 2,
      clusters: [
        {
          __typename: 'FaceCluster',
          faceCount: 9,
          suggestion: { __typename: 'FaceGroup', id: '7', label: 'Alicia' },
          faceGroups: [person('1', 5), person('2', 3), person('3', 1)],
        },
        {
          __typename: 'FaceCluster',
          faceCount: 4,
          suggestion: null,
          faceGroups: [person('4', 2), person('5', 2)],
        },
      ],
    },
  },
}

const clustersQuery = {
  request: {
    query: FACE_CLUSTERS_QUERY,
    variables: { limit: CLUSTER_FETCH, offset: 0 },
  },
  result: clustersResult,
}

test('the faces join the suggested person, without the one left out', async () => {
  const combined = vi.fn()
  const confirmed = vi.fn()
  render(
    <MemoryRouter>
      <MockedProvider
        mocks={[
          clustersQuery,
          {
            request: {
              query: COMBINE_FACES_MUTATION,
              variables: { destID: '7', srcIDs: ['1', '2'] },
            },
            result: () => {
              combined()
              return {
                data: {
                  combineFaceGroups: { __typename: 'FaceGroup', id: '7' },
                },
              }
            },
          },
          {
            request: {
              query: CONFIRM_IMAGE_FACES_MUTATION,
              variables: { imageFaceIDs: ['f1', 'f2'] },
            },
            result: () => {
              confirmed()
              return { data: { confirmImageFaces: 2 } }
            },
          },
        ]}
      >
        <FaceClustersPage />
      </MockedProvider>
    </MemoryRouter>
  )

  const cards = await screen.findAllByTestId('face-cluster')
  expect(cards).toHaveLength(2)
  const people = screen.getAllByTestId('cluster-person')
  await userEvent.click(people[2])
  expect(people[2]).toHaveAttribute('aria-pressed', 'true')

  await userEvent.click(screen.getByTestId('cluster-suggestion'))
  await waitFor(() => expect(confirmed).toHaveBeenCalled())
  expect(combined).toHaveBeenCalled()
  await waitFor(() =>
    expect(screen.getAllByTestId('face-cluster')).toHaveLength(1)
  )
})

test('a new name goes to the largest person, merged with the others', async () => {
  const labeled = vi.fn()
  render(
    <MemoryRouter>
      <MockedProvider
        mocks={[
          clustersQuery,
          {
            request: {
              query: MY_FACES_QUERY,
              variables: {
                limit: 20,
                offset: 0,
                onlyNamed: true,
                search: 'Paula',
              },
            },
            result: { data: { myFaceGroups: [] } },
          },
          {
            request: {
              query: COMBINE_FACES_MUTATION,
              variables: { destID: '4', srcIDs: ['5'] },
            },
            result: {
              data: {
                combineFaceGroups: { __typename: 'FaceGroup', id: '4' },
              },
            },
          },
          {
            request: {
              query: SET_GROUP_LABEL_MUTATION,
              variables: { groupID: '4', label: 'Paula' },
            },
            result: () => {
              labeled()
              return {
                data: {
                  setFaceGroupLabel: {
                    __typename: 'FaceGroup',
                    id: '4',
                    label: 'Paula',
                  },
                },
              }
            },
          },
          {
            request: {
              query: CONFIRM_IMAGE_FACES_MUTATION,
              variables: { imageFaceIDs: ['f4', 'f5'] },
            },
            result: { data: { confirmImageFaces: 2 } },
          },
        ]}
      >
        <FaceClustersPage />
      </MockedProvider>
    </MemoryRouter>
  )

  await screen.findAllByTestId('face-cluster')
  const names = screen.getAllByTestId('cluster-name')
  await userEvent.type(names[1], 'Paula')
  await userEvent.click(screen.getAllByTestId('cluster-name-submit')[1])
  await waitFor(() => expect(labeled).toHaveBeenCalled())
  await waitFor(() =>
    expect(screen.getAllByTestId('face-cluster')).toHaveLength(1)
  )
})
