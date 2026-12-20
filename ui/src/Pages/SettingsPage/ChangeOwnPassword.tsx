import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Button, TextField } from '../../primitives/form/Input'
import { SectionTitle } from './SettingsPage'
import { myAccount } from './__generated__/myAccount'
import {
  changeMyPassword,
  changeMyPasswordVariables,
} from './__generated__/changeMyPassword'

export const MY_ACCOUNT_QUERY = gql`
  query myAccount {
    myUser {
      id
      isGuestAccount
    }
  }
`

export const CHANGE_MY_PASSWORD_MUTATION = gql`
  mutation changeMyPassword($currentPassword: String!, $newPassword: String!) {
    changeMyPassword(
      currentPassword: $currentPassword
      newPassword: $newPassword
    )
  }
`

const MIN_LENGTH = 6

/** Lets users change their own password; not offered to the guest account */
const ChangeOwnPassword = () => {
  const { t } = useTranslation()
  const { data } = useQuery<myAccount>(MY_ACCOUNT_QUERY)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [message, setMessage] = useState<{
    text: string
    error: boolean
  } | null>(null)

  const [changePassword, { loading }] = useMutation<
    changeMyPassword,
    changeMyPasswordVariables
  >(CHANGE_MY_PASSWORD_MUTATION, {
    onCompleted: () => {
      setCurrent('')
      setNext('')
      setRepeat('')
      setMessage({
        text: t('settings.change_password.done', 'Your password was changed'),
        error: false,
      })
    },
    onError: err => setMessage({ text: err.message, error: true }),
  })

  if (!data || data.myUser.isGuestAccount) return null

  const tooShort = next.length > 0 && next.length < MIN_LENGTH
  const mismatch = repeat.length > 0 && next !== repeat
  const ready =
    current.length > 0 && next.length >= MIN_LENGTH && next === repeat

  return (
    <form
      className="max-w-md"
      onSubmit={event => {
        event.preventDefault()
        if (!ready) return
        setMessage(null)
        changePassword({
          variables: { currentPassword: current, newPassword: next },
        })
      }}
    >
      <SectionTitle>
        {t('settings.change_password.title', 'Change password')}
      </SectionTitle>
      <TextField
        wrapperClassName="mb-3"
        className="w-full"
        type="password"
        autoComplete="current-password"
        label={t('settings.change_password.current', 'Current password')}
        value={current}
        onChange={event => setCurrent(event.target.value)}
      />
      <TextField
        wrapperClassName="mb-3"
        className="w-full"
        type="password"
        autoComplete="new-password"
        label={t('settings.change_password.new', 'New password')}
        value={next}
        error={
          tooShort
            ? t(
                'settings.change_password.too_short',
                'At least {{min}} characters',
                { min: MIN_LENGTH }
              )
            : undefined
        }
        onChange={event => setNext(event.target.value)}
      />
      <TextField
        wrapperClassName="mb-3"
        className="w-full"
        type="password"
        autoComplete="new-password"
        label={t('settings.change_password.repeat', 'Repeat new password')}
        value={repeat}
        error={
          mismatch
            ? t(
                'settings.change_password.mismatch',
                'The passwords do not match'
              )
            : undefined
        }
        onChange={event => setRepeat(event.target.value)}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="positive" disabled={!ready || loading}>
          {t('settings.change_password.submit', 'Change password')}
        </Button>
        {message && (
          <span
            role={message.error ? 'alert' : 'status'}
            className={`text-sm ${
              message.error ? 'text-red-600' : 'text-green-600'
            }`}
          >
            {message.text}
          </span>
        )}
      </div>
    </form>
  )
}

export default ChangeOwnPassword
