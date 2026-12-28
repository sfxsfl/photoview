import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import PublishPersonPage from './PublishPersonPage'
import {
  PUBLISH_PERSON_MEDIA_MUTATION,
  PUBLISH_PLAN_QUERY,
} from '../personPublishQueries'

vi.mock('../../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

// the dialog and lazy images watch the viewport
beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const media = (id: string) => ({
  __typename: 'Media',
  id,
  title: `p${id}.jpg`,
  thumbnail: {
    __typename: 'MediaURL',
    url: `/t/${id}.jpg`,
    width: 1,
    height: 1,
  },
})

const planResult = (ids: string[]) => ({
  data: {
    personPublishPlan: {
      __typename: 'PublishPlan',
      groupName: 'Family',
      folder: 'Family/Public',
      media: ids.map(media),
    },
    source: { __typename: 'FaceGroup', id: '1', label: 'Stefan' },
    target: {
      __typename: 'FaceGroup',
      id: '2',
      label: 'Stefan',
      ownerGroupName: 'Family',
    },
  },
})

test('all photos are marked; the unmarked ones stay private', async () => {
  const publish = vi.fn(() => ({
    data: {
      publishPersonMedia: {
        __typename: 'PublishResult',
        moved: 2,
        failed: [],
        faceGroup: { __typename: 'FaceGroup', id: '2' },
      },
    },
  }))
  const mocks = [
    {
      request: {
        query: PUBLISH_PLAN_QUERY,
        variables: { person: '1', target: '2' },
      },
      result: planResult(['10', '11', '12']),
    },
    {
      request: {
        query: PUBLISH_PERSON_MEDIA_MUTATION,
        variables: { person: '1', target: '2', mediaIds: ['10', '12'] },
      },
      result: publish,
    },
    {
      request: {
        query: PUBLISH_PLAN_QUERY,
        variables: { person: '1', target: '2' },
      },
      result: planResult(['11']),
    },
  ]
  render(
    <MemoryRouter initialEntries={['/people/1/publish/2']}>
      <MockedProvider mocks={mocks} addTypename={false}>
        <Routes>
          <Route
            path="/people/:person/publish/:target"
            element={<PublishPersonPage />}
          />
        </Routes>
      </MockedProvider>
    </MemoryRouter>
  )

  await waitFor(() =>
    expect(screen.getByTestId('publish-count')).toHaveTextContent('3 of 3')
  )
  const p11 = screen.getByRole('checkbox', { name: 'p11.jpg' })
  expect(p11).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(p11)
  expect(p11).toHaveAttribute('aria-checked', 'false')
  expect(screen.getByTestId('publish-count')).toHaveTextContent('2 of 3')

  fireEvent.click(screen.getByTestId('publish-submit'))
  // asked once more before anything moves
  expect(publish).not.toHaveBeenCalled()
  fireEvent.click(screen.getAllByText('Share 2 photos').slice(-1)[0])

  await waitFor(() => expect(publish).toHaveBeenCalled())
  await waitFor(() =>
    expect(screen.getByTestId('publish-result')).toHaveTextContent(
      'Family/Public'
    )
  )
})
