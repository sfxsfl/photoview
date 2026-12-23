import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import FaceRecognitionRebuild, {
  FACE_REBUILD_STATUS_QUERY,
  REBUILD_FACE_RECOGNITION_MUTATION,
} from './FaceRecognitionRebuild'

const status = (overrides: object) => ({
  __typename: 'FaceRebuildStatus',
  running: false,
  done: 0,
  total: 0,
  kept: 0,
  assigned: 0,
  newPersons: 0,
  outliers: 0,
  failed: 0,
  error: null,
  startedAt: null,
  finishedAt: null,
  ...overrides,
})

test('starts the rebuild after asking and shows the progress', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const started = vi.fn(() => ({
    data: {
      rebuildFaceRecognition: status({ running: true, total: 200 }),
    },
  }))

  render(
    <MockedProvider
      mocks={[
        {
          request: { query: FACE_REBUILD_STATUS_QUERY },
          result: { data: { faceRebuildStatus: status({}) } },
        },
        {
          request: { query: REBUILD_FACE_RECOGNITION_MUTATION },
          result: started,
        },
        {
          request: { query: FACE_REBUILD_STATUS_QUERY },
          result: {
            data: {
              faceRebuildStatus: status({
                running: true,
                done: 50,
                total: 200,
              }),
            },
          },
        },
      ]}
    >
      <FaceRecognitionRebuild />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByTestId('face-rebuild-start'))
  expect(confirm).toHaveBeenCalled()
  await waitFor(() => expect(started).toHaveBeenCalled())
  expect(
    await screen.findByText('50 of 200 photos searched (25 %)')
  ).toBeInTheDocument()
  expect(screen.getByTestId('face-rebuild-start')).toBeDisabled()
  confirm.mockRestore()
})

test('shows the result of the last rebuild', async () => {
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: FACE_REBUILD_STATUS_QUERY },
          result: {
            data: {
              faceRebuildStatus: status({
                done: 200,
                total: 200,
                kept: 120,
                assigned: 30,
                outliers: 4,
                newPersons: 12,
                failed: 1,
                startedAt: '2026-12-23T20:00:00Z',
                finishedAt: '2026-12-23T22:00:00Z',
              }),
            },
          },
        },
      ]}
    >
      <FaceRecognitionRebuild />
    </MockedProvider>
  )

  expect(await screen.findByTestId('face-rebuild-result')).toHaveTextContent(
    'Done: 200 photos searched. 120 faces stayed with their person, 30 were recognized, 4 were taken from a person, 12 unnamed persons are new. 1 photos could not be searched and kept their faces.'
  )
})
