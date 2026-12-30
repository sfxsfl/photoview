import React, { useState } from 'react'
import { useMutation, useQuery, gql } from '@apollo/client'
import PeriodicScanner, {
  MIN_SCAN_INTERVAL_SECONDS,
  SCAN_INTERVAL_MUTATION,
  SCAN_INTERVAL_QUERY,
  TimeValue,
  convertToSeconds,
  scanIntervalFromSeconds,
} from './PeriodicScanner'
import {
  CONCURRENT_WORKERS_QUERY,
  MAX_CONCURRENT_WORKERS,
  MIN_CONCURRENT_WORKERS,
  SET_CONCURRENT_WORKERS_MUTATION,
  ScannerConcurrentWorkers,
} from './ScannerConcurrentWorkers'
import { SectionTitle, InputLabelDescription } from './SettingsPage'
import { useTranslation } from 'react-i18next'
import { scanAllMutation } from './__generated__/scanAllMutation'
import { scanIntervalQuery } from './__generated__/scanIntervalQuery'
import {
  changeScanIntervalMutation,
  changeScanIntervalMutationVariables,
} from './__generated__/changeScanIntervalMutation'
import { concurrentWorkersQuery } from './__generated__/concurrentWorkersQuery'
import {
  setConcurrentWorkers,
  setConcurrentWorkersVariables,
} from './__generated__/setConcurrentWorkers'
import { Button } from '../../primitives/form/Input'

const SCAN_MUTATION = gql`
  mutation scanAllMutation {
    scanAll {
      success
      message
    }
  }
`

/**
 * The scanner: scan all users now, and its settings. Changes to the settings
 * are only applied with the save button.
 */
const ScannerSection = () => {
  const { t } = useTranslation()
  const [startScanner, { called }] = useMutation<scanAllMutation>(SCAN_MUTATION)

  const intervalQuery = useQuery<scanIntervalQuery>(SCAN_INTERVAL_QUERY)
  const workersQuery = useQuery<concurrentWorkersQuery>(
    CONCURRENT_WORKERS_QUERY
  )
  const savedSeconds = intervalQuery.data?.siteInfo.periodicScanInterval
  const savedWorkers = workersQuery.data?.siteInfo.concurrentWorkers

  // The user's changes, until they are saved; before, the server's values
  type Draft = { enabled: boolean; interval: TimeValue; workers: number }
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saved, setSaved] = useState(false)

  const enabled = draft ? draft.enabled : (savedSeconds ?? 0) > 0
  const interval = draft
    ? draft.interval
    : scanIntervalFromSeconds(savedSeconds ?? 0)
  const workers = draft ? draft.workers : savedWorkers ?? 1

  const edit = (change: Partial<Draft>) => {
    setDraft({ enabled, interval, workers, ...change })
    setSaved(false)
  }

  const [saveInterval, intervalState] = useMutation<
    changeScanIntervalMutation,
    changeScanIntervalMutationVariables
  >(SCAN_INTERVAL_MUTATION, { refetchQueries: [SCAN_INTERVAL_QUERY] })
  const [saveWorkers, workersState] = useMutation<
    setConcurrentWorkers,
    setConcurrentWorkersVariables
  >(SET_CONCURRENT_WORKERS_MUTATION, {
    refetchQueries: [CONCURRENT_WORKERS_QUERY],
  })

  const seconds = enabled ? convertToSeconds(interval) : 0
  const intervalChanged = savedSeconds !== undefined && seconds !== savedSeconds
  const workersChanged = savedWorkers !== undefined && workers !== savedWorkers
  const changed = intervalChanged || workersChanged

  let invalid: string | null = null
  if (enabled && !(seconds >= MIN_SCAN_INTERVAL_SECONDS)) {
    invalid = t(
      'settings.scanner.interval_too_short',
      'The interval must be at least 1 minute.'
    )
  } else if (
    !(workers >= MIN_CONCURRENT_WORKERS && workers <= MAX_CONCURRENT_WORKERS)
  ) {
    invalid = t(
      'settings.scanner.workers_out_of_range',
      'The number of workers must be between {{min}} and {{max}}.',
      { min: MIN_CONCURRENT_WORKERS, max: MAX_CONCURRENT_WORKERS }
    )
  }

  const loading =
    intervalQuery.loading ||
    workersQuery.loading ||
    intervalState.loading ||
    workersState.loading
  const error = intervalState.error ?? workersState.error

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!changed || invalid) return
    setSaved(false)
    try {
      if (intervalChanged)
        await saveInterval({ variables: { interval: seconds } })
      if (workersChanged) await saveWorkers({ variables: { workers } })
      setDraft(null)
      setSaved(true)
    } catch {
      // shown from the mutation's error below
    }
  }

  return (
    <div>
      <SectionTitle nospace>
        {t('settings.scanner.title', 'Scanner')}
      </SectionTitle>
      <InputLabelDescription>
        {t(
          'settings.scanner.description',
          'Will scan all users for new or updated media'
        )}
      </InputLabelDescription>
      <Button
        onClick={() => {
          startScanner()
        }}
        disabled={called}
      >
        {t('settings.scanner.scan_all_users', 'Scan all users')}
      </Button>
      <form onSubmit={save} data-testid="scanner-settings">
        <PeriodicScanner
          enabled={enabled}
          interval={interval}
          disabled={loading}
          onChange={(enabled, interval) => edit({ enabled, interval })}
        />
        <ScannerConcurrentWorkers
          value={workers}
          disabled={loading}
          onChange={value => edit({ workers: value })}
        />
        <div className="flex items-center gap-3 mt-4">
          <Button
            type="submit"
            variant="positive"
            disabled={!changed || invalid != null || loading}
            data-testid="scanner-save"
          >
            {t('settings.scanner.save', 'Save settings')}
          </Button>
          {saved && !changed && !error && (
            <span className="text-sm" role="status">
              {t('settings.scanner.saved', 'Saved')}
            </span>
          )}
          {changed && !invalid && (
            <span className="text-sm">
              {t('settings.scanner.unsaved', 'Not saved yet')}
            </span>
          )}
        </div>
        {invalid && changed && (
          <p role="alert" className="mt-2 text-red-700 dark:text-red-400">
            {invalid}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-red-700 dark:text-red-400">
            {error.message}
          </p>
        )}
      </form>
    </div>
  )
}

export default ScannerSection
