import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Dropdown from '../../primitives/form/Dropdown'
import { InputLabelDescription, SectionTitle } from './SettingsPage'
import { guestLoginSettings } from './__generated__/guestLoginSettings'
import {
  setGuestUser,
  setGuestUserVariables,
} from './__generated__/setGuestUser'

export const GUEST_LOGIN_SETTINGS_QUERY = gql`
  query guestLoginSettings {
    siteInfo {
      guestUser {
        id
      }
    }
    user {
      id
      username
      admin
    }
  }
`

export const SET_GUEST_USER_MUTATION = gql`
  mutation setGuestUser($userId: ID) {
    setGuestUser(userId: $userId) {
      id
    }
  }
`

/** Admin setting: which account the "Guest" button on the login page signs in as */
const GuestLogin = () => {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)
  const { data, loading } = useQuery<guestLoginSettings>(
    GUEST_LOGIN_SETTINGS_QUERY
  )
  const [setGuest, { loading: saving }] = useMutation<
    setGuestUser,
    setGuestUserVariables
  >(SET_GUEST_USER_MUTATION, {
    refetchQueries: [GUEST_LOGIN_SETTINGS_QUERY],
    awaitRefetchQueries: true,
    onError: err => setError(err.message),
    onCompleted: () => setError(null),
  })

  const accounts = (data?.user ?? []).filter(user => !user.admin)

  return (
    <div>
      <SectionTitle>
        {t('settings.guest_login.title', 'Guest login')}
      </SectionTitle>
      <InputLabelDescription>
        {t(
          'settings.guest_login.description',
          'When an account is chosen, the login page shows a "Guest" button that signs in as this account without a password. Guests see exactly what this account may see. Admin accounts cannot be chosen.'
        )}
      </InputLabelDescription>
      <Dropdown
        aria-label={t('settings.guest_login.account', 'Guest account')}
        disabled={loading || saving}
        selected={data?.siteInfo.guestUser?.id ?? ''}
        items={[
          { value: '', label: t('settings.guest_login.off', 'Off') },
          ...accounts.map(user => ({ value: user.id, label: user.username })),
        ]}
        setSelected={value =>
          setGuest({ variables: { userId: value === '' ? null : value } })
        }
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

export default GuestLogin
