import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import FaceServiceSettings, {
  FACE_SERVICE_STATUS_QUERY,
  UPDATE_FACE_SERVICE_SETTINGS_MUTATION,
} from './FaceServiceSettings'

const status = (overrides: object = {}, settings: object = {}) => ({
  __typename: 'FaceServiceStatus',
  external: true,
  keySet: true,
  settings: {
    __typename: 'FaceServiceSettings',
    model: 'buffalo_l',
    models: ['buffalo_l', 'buffalo_s'],
    detThreshold: 0.5,
    minFace: 24,
    namedSimilarity: 0.48,
    unnamedSimilarity: 0.55,
    paused: false,
    ...settings,
  },
  photos: 200,
  analyzed: 50,
  failed: 1,
  pending: 150,
  faces: 80,
  perMinute: 30,
  lastSeen: new Date().toISOString(),
  failures: [
    {
      __typename: 'FaceServiceFailure',
      mediaID: '7',
      path: '/photos/raw.cr2',
      error: 'cannot identify image file',
    },
  ],
  ...overrides,
})

const statusMock = (data: object) => ({
  request: { query: FACE_SERVICE_STATUS_QUERY },
  result: { data: { faceServiceStatus: data } },
})

test('shows the progress, the state and the failures', async () => {
  render(
    <MockedProvider mocks={[statusMock(status())]}>
      <FaceServiceSettings />
    </MockedProvider>
  )

  expect(
    await screen.findByText(/50 of 200 photos analyzed \(25 %\)/)
  ).toBeInTheDocument()
  expect(
    screen.getByText(/30 photos per minute, about 0.1 h left/)
  ).toBeInTheDocument()
  expect(screen.getByTestId('face-service-state')).toHaveTextContent(
    'Face service is running'
  )
  expect(screen.getByText('/photos/raw.cr2')).toBeInTheDocument()
  expect(screen.getByText('Try 1 unreadable photos again')).toBeInTheDocument()
})

test('explains how to turn it on when not external', async () => {
  render(
    <MockedProvider mocks={[statusMock(status({ external: false }))]}>
      <FaceServiceSettings />
    </MockedProvider>
  )
  expect(
    await screen.findByText(/PHOTOVIEW_FACE_ENGINE=external/)
  ).toBeInTheDocument()
  expect(screen.queryByTestId('face-service-save')).not.toBeInTheDocument()
})

test('saves the changed settings', async () => {
  const saved = vi.fn(() => ({
    data: {
      updateFaceServiceSettings: status({}, { namedSimilarity: 0.4 }),
    },
  }))
  render(
    <MockedProvider
      mocks={[
        statusMock(status()),
        {
          request: {
            query: UPDATE_FACE_SERVICE_SETTINGS_MUTATION,
            variables: {
              input: {
                model: 'buffalo_l',
                detThreshold: 0.5,
                minFace: 24,
                namedSimilarity: 0.4,
                unnamedSimilarity: 0.55,
              },
            },
          },
          result: saved,
        },
      ]}
    >
      <FaceServiceSettings />
    </MockedProvider>
  )

  const field = await screen.findByLabelText(/Similarity for named persons/)
  fireEvent.change(field, { target: { value: '0.4' } })
  fireEvent.click(screen.getByTestId('face-service-save'))

  await waitFor(() => expect(saved).toHaveBeenCalled())
  expect(await screen.findByText('Saved')).toBeInTheDocument()
})

test('pauses the face service', async () => {
  const paused = vi.fn(() => ({
    data: { updateFaceServiceSettings: status({}, { paused: true }) },
  }))
  render(
    <MockedProvider
      mocks={[
        statusMock(status()),
        {
          request: {
            query: UPDATE_FACE_SERVICE_SETTINGS_MUTATION,
            variables: { input: { paused: true } },
          },
          result: paused,
        },
      ]}
    >
      <FaceServiceSettings />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByTestId('face-service-pause'))
  await waitFor(() => expect(paused).toHaveBeenCalled())
  expect(await screen.findByText('Resume')).toBeInTheDocument()
  expect(screen.getByTestId('face-service-state')).toHaveTextContent('Paused')
})
