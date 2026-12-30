import React from 'react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import ScannerSection from './ScannerSection'
import { SCAN_INTERVAL_MUTATION, SCAN_INTERVAL_QUERY } from './PeriodicScanner'
import {
  CONCURRENT_WORKERS_QUERY,
  SET_CONCURRENT_WORKERS_MUTATION,
} from './ScannerConcurrentWorkers'

const intervalQuery = (seconds: number): MockedResponse => ({
  request: { query: SCAN_INTERVAL_QUERY },
  result: {
    data: {
      siteInfo: { __typename: 'SiteInfo', periodicScanInterval: seconds },
    },
  },
})
const workersQuery = (workers: number): MockedResponse => ({
  request: { query: CONCURRENT_WORKERS_QUERY },
  result: {
    data: { siteInfo: { __typename: 'SiteInfo', concurrentWorkers: workers } },
  },
})

const renderSection = (mocks: MockedResponse[]) =>
  render(
    <MockedProvider mocks={mocks}>
      <ScannerSection />
    </MockedProvider>
  )

test('changes are only saved with the save button', async () => {
  const intervalSaved = vi.fn(() => ({
    data: { setPeriodicScanInterval: 600 },
  }))
  const workersSaved = vi.fn(() => ({
    data: { setScannerConcurrentWorkers: 3 },
  }))
  renderSection([
    intervalQuery(0),
    workersQuery(5),
    {
      request: { query: SCAN_INTERVAL_MUTATION, variables: { interval: 600 } },
      result: intervalSaved,
    },
    {
      request: {
        query: SET_CONCURRENT_WORKERS_MUTATION,
        variables: { workers: 3 },
      },
      result: workersSaved,
    },
    intervalQuery(600),
    workersQuery(3),
  ])

  const checkbox = await screen.findByLabelText('Enable periodic scanner')
  await waitFor(() => expect(checkbox).toBeEnabled())
  const save = screen.getByTestId('scanner-save')
  expect(save).toBeDisabled()
  expect(screen.getByLabelText('Interval value')).toBeDisabled()

  // switched on, it starts at one hour
  fireEvent.click(checkbox)
  expect(screen.getByLabelText('Interval value')).toHaveValue(1)
  expect(screen.getByLabelText('Interval unit')).toHaveValue('hour')

  fireEvent.change(screen.getByLabelText('Interval value'), {
    target: { value: '10' },
  })
  fireEvent.change(screen.getByLabelText('Interval unit'), {
    target: { value: 'minute' },
  })
  fireEvent.change(screen.getByLabelText(/Scanner concurrent workers/), {
    target: { value: '3' },
  })
  expect(screen.getByText('Not saved yet')).toBeInTheDocument()
  expect(intervalSaved).not.toHaveBeenCalled()
  expect(workersSaved).not.toHaveBeenCalled()

  fireEvent.click(save)
  expect(await screen.findByRole('status')).toHaveTextContent('Saved')
  expect(intervalSaved).toHaveBeenCalled()
  expect(workersSaved).toHaveBeenCalled()
})

test('an interval under a minute cannot be saved', async () => {
  renderSection([intervalQuery(3600), workersQuery(5)])

  await waitFor(() =>
    expect(screen.getByLabelText('Interval value')).toHaveValue(1)
  )
  fireEvent.change(screen.getByLabelText('Interval unit'), {
    target: { value: 'second' },
  })
  fireEvent.change(screen.getByLabelText('Interval value'), {
    target: { value: '30' },
  })

  expect(screen.getByRole('alert')).toHaveTextContent(
    'The interval must be at least 1 minute.'
  )
  expect(screen.getByTestId('scanner-save')).toBeDisabled()
})

test('switching the scanner off saves an interval of 0', async () => {
  const saved = vi.fn(() => ({ data: { setPeriodicScanInterval: 0 } }))
  renderSection([
    intervalQuery(7200),
    workersQuery(5),
    {
      request: { query: SCAN_INTERVAL_MUTATION, variables: { interval: 0 } },
      result: saved,
    },
    intervalQuery(0),
  ])

  const checkbox = await screen.findByLabelText('Enable periodic scanner')
  await waitFor(() => {
    expect(checkbox).toBeChecked()
    expect(checkbox).toBeEnabled()
  })
  fireEvent.click(checkbox)
  fireEvent.click(screen.getByTestId('scanner-save'))
  await waitFor(() => expect(saved).toHaveBeenCalled())
})
