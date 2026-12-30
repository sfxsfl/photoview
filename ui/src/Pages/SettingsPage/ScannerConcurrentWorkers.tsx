import React from 'react'
import { gql } from '@apollo/client'
import { InputLabelTitle, InputLabelDescription } from './SettingsPage'
import { useTranslation } from 'react-i18next'
import { TextField } from '../../primitives/form/Input'

export const CONCURRENT_WORKERS_QUERY = gql`
  query concurrentWorkersQuery {
    siteInfo {
      concurrentWorkers
    }
  }
`

export const SET_CONCURRENT_WORKERS_MUTATION = gql`
  mutation setConcurrentWorkers($workers: Int!) {
    setScannerConcurrentWorkers(workers: $workers)
  }
`

export const MIN_CONCURRENT_WORKERS = 1
export const MAX_CONCURRENT_WORKERS = 24

type ScannerConcurrentWorkersProps = {
  value: number
  disabled?: boolean
  onChange(value: number): void
}

/** How many scanner jobs run at once; the scanner section saves it */
export const ScannerConcurrentWorkers = ({
  value,
  disabled,
  onChange,
}: ScannerConcurrentWorkersProps) => {
  const { t } = useTranslation()

  return (
    <div>
      <label htmlFor="scanner_concurrent_workers_field">
        <InputLabelTitle>
          {t('settings.concurrent_workers.title', 'Scanner concurrent workers')}
        </InputLabelTitle>
        <InputLabelDescription>
          {t(
            'settings.concurrent_workers.description',
            'The maximum amount of scanner jobs that is allowed to run at once'
          )}
        </InputLabelDescription>
      </label>
      <TextField
        disabled={disabled}
        type="number"
        min={MIN_CONCURRENT_WORKERS}
        max={MAX_CONCURRENT_WORKERS}
        id="scanner_concurrent_workers_field"
        value={Number.isNaN(value) ? '' : value}
        onChange={event => onChange(parseInt(event.target.value))}
      />
    </div>
  )
}
