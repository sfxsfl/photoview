import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  FaceAnalysisState,
  MediaType,
} from '../../../__generated__/globalTypes'
import MediaFaceAnalysis, {
  ANALYZE_MEDIA_FACES_MUTATION,
} from './MediaFaceAnalysis'
import { MediaSidebarMedia } from './MediaSidebar'
import { sidebarMediaQuery_media_faceAnalysis } from './__generated__/sidebarMediaQuery'

const analysis = (
  state: FaceAnalysisState,
  extra: Partial<sidebarMediaQuery_media_faceAnalysis> = {}
): sidebarMediaQuery_media_faceAnalysis => ({
  __typename: 'FaceAnalysisInfo',
  state,
  faces: 0,
  error: null,
  analyzedAt: null,
  paused: false,
  serviceOnline: true,
  ...extra,
})

const media = (
  faceAnalysis: sidebarMediaQuery_media_faceAnalysis | null
): MediaSidebarMedia => ({
  __typename: 'Media',
  id: '7',
  title: 'photo.jpg',
  type: MediaType.Photo,
  faceAnalysis,
})

const renderAnalysis = (
  m: MediaSidebarMedia,
  faceCount = 0,
  mocks: React.ComponentProps<typeof MockedProvider>['mocks'] = []
) =>
  render(
    <MockedProvider mocks={mocks} addTypename={false}>
      <MediaFaceAnalysis media={m} faceCount={faceCount} />
    </MockedProvider>
  )

test('an analyzed photo can be analyzed again', async () => {
  let asked = false
  renderAnalysis(
    media(
      analysis(FaceAnalysisState.DONE, {
        faces: 2,
        analyzedAt: '2026-12-27T10:00:00Z',
      })
    ),
    2,
    [
      {
        request: {
          query: ANALYZE_MEDIA_FACES_MUTATION,
          variables: { mediaID: '7' },
        },
        result: () => {
          asked = true
          return {
            data: {
              analyzeMediaFaces: analysis(FaceAnalysisState.PENDING),
            },
          }
        },
      },
    ]
  )
  expect(screen.getByTestId('face-analysis')).toHaveTextContent(
    'Face recognition found 2 faces'
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Detect faces again' })
  )
  await waitFor(() => expect(asked).toBe(true))
})

test('a waiting photo tells why, and offers nothing to click', () => {
  renderAnalysis(media(analysis(FaceAnalysisState.PENDING, { paused: true })))
  expect(screen.getByTestId('face-analysis')).toHaveTextContent(
    'paused in the settings'
  )
  expect(screen.queryByRole('button')).toBeNull()
})

test('a photo that could not be read can be tried again', () => {
  renderAnalysis(
    media(analysis(FaceAnalysisState.FAILED, { error: 'cannot identify' }))
  )
  expect(screen.getByTestId('face-analysis')).toHaveTextContent(
    'cannot identify'
  )
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
})

test('the built-in model offers to search only photos without faces', () => {
  const { container } = renderAnalysis(
    media(analysis(FaceAnalysisState.BUILT_IN)),
    1
  )
  expect(container).toBeEmptyDOMElement()

  renderAnalysis(media(analysis(FaceAnalysisState.BUILT_IN)), 0)
  expect(screen.getByRole('button', { name: 'Detect faces' })).toBeEnabled()
})

test('nothing for who may not change the persons', () => {
  const { container } = renderAnalysis(media(null))
  expect(container).toBeEmptyDOMElement()
})
