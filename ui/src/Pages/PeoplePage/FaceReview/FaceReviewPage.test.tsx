import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import FaceReviewPage, {
  FACE_REVIEW_QUERY,
  REVIEW_BATCH,
} from './FaceReviewPage'
import {
  CONFIRM_IMAGE_FACES_MUTATION,
  UNASSIGN_IMAGE_FACES_MUTATION,
} from '../SingleFaceGroup/faceActions'

vi.mock('../../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

const face = (id: string) => ({
  __typename: 'ReviewFace',
  doubt: 0.5,
  imageFace: {
    __typename: 'ImageFace',
    id,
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

const reviewResult = (ids: string[], confirmed: number) => ({
  data: {
    faceGroup: {
      __typename: 'FaceGroup',
      id: '7',
      label: 'Alicia',
      learnedModel: null,
      review: {
        __typename: 'FaceReview',
        confirmed,
        unconfirmed: ids.length,
        faces: ids.map(face),
      },
    },
  },
})

test('marked faces are taken away, the others confirmed', async () => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  const unassigned = vi.fn()
  const confirmed = vi.fn()
  const request = {
    query: FACE_REVIEW_QUERY,
    variables: { id: '7', limit: REVIEW_BATCH },
  }
  render(
    <MockedProvider
      addTypename={false}
      mocks={[
        { request, result: reviewResult(['1', '2', '3'], 0) },
        {
          request: {
            query: UNASSIGN_IMAGE_FACES_MUTATION,
            variables: { imageFaceIDs: ['2'] },
          },
          result: () => {
            unassigned()
            return { data: { unassignImageFaces: 1 } }
          },
        },
        {
          request: {
            query: CONFIRM_IMAGE_FACES_MUTATION,
            variables: { imageFaceIDs: ['1', '3'] },
          },
          result: () => {
            confirmed()
            return { data: { confirmImageFaces: 2 } }
          },
        },
        { request, result: reviewResult([], 2) },
      ]}
    >
      <MemoryRouter initialEntries={['/people/7/review']}>
        <Routes>
          <Route path="/people/:person/review" element={<FaceReviewPage />} />
        </Routes>
      </MemoryRouter>
    </MockedProvider>
  )

  const faces = await screen.findAllByTestId('review-face')
  expect(faces).toHaveLength(3)
  expect(screen.getByTestId('review-submit')).toHaveTextContent(
    'All 3 are Alicia'
  )

  await userEvent.click(faces[1])
  expect(faces[1]).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTestId('review-submit')).toHaveTextContent(
    '1 are not Alicia, confirm the other 2'
  )

  await userEvent.click(screen.getByTestId('review-submit'))
  await waitFor(() => expect(confirmed).toHaveBeenCalled())
  expect(unassigned).toHaveBeenCalled()
  expect(await screen.findByTestId('review-empty')).toBeInTheDocument()
})
