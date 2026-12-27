import React, { useEffect, useState } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Button, TextField } from '../../primitives/form/Input'
import { InputLabelDescription, SectionTitle } from './SettingsPage'
import { serverLog, serverLogVariables } from './__generated__/serverLog'

export const SERVER_LOG_QUERY = gql`
  query serverLog($limit: Int, $filter: String) {
    serverLog(limit: $limit, filter: $filter) {
      time
      message
    }
  }
`

// quick filters for what admins look for most
const QUICK_FILTERS = ['ERROR', 'SLOW', 'FACES', 'face service']

const lineClass = (message: string) => {
  if (/\bERROR\b|error|panic/i.test(message))
    return 'text-red-600 dark:text-red-400'
  if (/\bSLOW\b|\bWARN\b/.test(message))
    return 'text-amber-700 dark:text-amber-400'
  return ''
}

/** Admin setting: the latest lines of the server log, e.g. slow requests */
const ServerLog = () => {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const [live, setLive] = useState(true)

  const { data, loading, refetch, startPolling, stopPolling } = useQuery<
    serverLog,
    serverLogVariables
  >(SERVER_LOG_QUERY, {
    variables: { limit: 500, filter: filter || null },
    skip: !open,
    fetchPolicy: 'network-only',
  })

  useEffect(() => {
    if (open && live) startPolling(5000)
    else stopPolling()
    return () => stopPolling()
  }, [open, live, filter])

  const lines = data?.serverLog ?? []

  return (
    <div>
      <SectionTitle>
        {t('settings.server_log.title', 'Server log')}
      </SectionTitle>
      <InputLabelDescription>
        {t(
          'settings.server_log.description',
          'The latest messages of the server since it started: errors, requests that took longer than a second, slow database queries and what the face service sent.'
        )}
      </InputLabelDescription>
      {!open ? (
        <Button onClick={() => setOpen(true)}>
          {t('settings.server_log.show', 'Show log')}
        </Button>
      ) : (
        <div data-testid="server-log">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <TextField
              aria-label={t('settings.server_log.filter', 'Filter')}
              placeholder={t('settings.server_log.filter', 'Filter')}
              value={filter}
              onChange={e => setFilter(e.target.value)}
            />
            {QUICK_FILTERS.map(f => (
              <Button
                key={f}
                className={filter == f ? 'font-semibold' : ''}
                onClick={() => setFilter(filter == f ? '' : f)}
              >
                {f}
              </Button>
            ))}
            <label className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                checked={live}
                onChange={e => setLive(e.target.checked)}
              />
              {t('settings.server_log.live', 'Update every 5 seconds')}
            </label>
            <Button onClick={() => refetch()} disabled={loading}>
              {t('settings.server_log.refresh', 'Refresh')}
            </Button>
            <Button onClick={() => setOpen(false)}>
              {t('settings.server_log.hide', 'Hide')}
            </Button>
          </div>
          <div
            className="font-mono text-xs border border-gray-200 dark:border-dark-border rounded p-2 max-h-[480px] overflow-auto bg-gray-50 dark:bg-dark-bg2"
            role="log"
          >
            {lines.length == 0 && !loading && (
              <p className="text-gray-500">
                {t('settings.server_log.empty', 'No messages')}
              </p>
            )}
            {lines.map((line, i) => (
              <div
                key={i}
                className={`whitespace-pre-wrap break-all ${lineClass(
                  line.message
                )}`}
              >
                <span className="text-gray-500 mr-2">
                  {new Date(line.time).toLocaleTimeString(i18n.language)}
                </span>
                {line.message}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default ServerLog
