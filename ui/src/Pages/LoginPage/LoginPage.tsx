import React, { useEffect } from 'react'
import { useQuery, gql, useMutation } from '@apollo/client'
import { useForm } from 'react-hook-form'
import { INITIAL_SETUP_QUERY, login } from './loginUtilities'
import { authToken } from '../../helpers/authentication'

import { useTranslation } from 'react-i18next'
import { Helmet } from 'react-helmet'
import { useNavigate } from 'react-router'
import { TextField } from '../../primitives/form/Input'
import MessageBox from '../../primitives/form/MessageBox'
import { CheckInitialSetup } from './__generated__/CheckInitialSetup'
import { Authorize, AuthorizeVariables } from './__generated__/Authorize'
import { AuthorizeGuest } from './__generated__/AuthorizeGuest'
import { GuestLoginEnabled } from './__generated__/GuestLoginEnabled'

const authorizeMutation = gql`
  mutation Authorize($username: String!, $password: String!) {
    authorizeUser(username: $username, password: $password) {
      success
      status
      token
    }
  }
`

export const GUEST_LOGIN_QUERY = gql`
  query GuestLoginEnabled {
    siteInfo {
      guestLoginEnabled
    }
  }
`

export const AUTHORIZE_GUEST_MUTATION = gql`
  mutation AuthorizeGuest {
    authorizeGuest {
      success
      status
      token
    }
  }
`

const LogoHeader = () => {
  const { t } = useTranslation()

  return (
    <div className="flex justify-center flex-col mb-14 mt-20">
      <img
        className="h-24"
        src={import.meta.env.BASE_URL + 'photoview-logo.svg'}
        alt="photoview logo"
      />
      <h1 className="text-3xl text-center mt-4">
        {t('login_page.welcome', 'Welcome to Photoview')}
      </h1>
    </div>
  )
}

const LoginForm = () => {
  const { t } = useTranslation()
  const {
    register,
    handleSubmit,
    formState: { errors: formErrors },
  } = useForm<LoginInputs>()

  const [authorize, { loading, data }] = useMutation<
    Authorize,
    AuthorizeVariables
  >(authorizeMutation, {
    onCompleted: data => {
      const { success, token } = data.authorizeUser

      if (success && token) {
        login(token)
      }
    },
  })

  const { data: guestData } = useQuery<GuestLoginEnabled>(GUEST_LOGIN_QUERY)
  const [authorizeGuest, { loading: guestLoading, data: guestResult }] =
    useMutation<AuthorizeGuest>(AUTHORIZE_GUEST_MUTATION, {
      onCompleted: data => {
        const { success, token } = data.authorizeGuest
        if (success && token) {
          login(token)
        }
      },
    })

  const onSubmit = (data: LoginInputs) => {
    authorize({
      variables: {
        username: data.username,
        password: data.password,
      },
    })
  }

  const errorMessage =
    data && !data.authorizeUser.success
      ? data.authorizeUser.status
      : guestResult && !guestResult.authorizeGuest.success
      ? guestResult.authorizeGuest.status
      : null

  return (
    <form
      className="mx-auto max-w-[500px] px-4"
      onSubmit={handleSubmit(onSubmit)}
      // loading={loading || (data && data.authorizeUser.success)}
    >
      <TextField
        sizeVariant="big"
        wrapperClassName="my-6"
        className="w-full"
        label={t('login_page.field.username', 'Username')}
        {...register('username', { required: true })}
        error={
          formErrors.username?.type == 'required'
            ? 'Please enter a username'
            : undefined
        }
      />
      <TextField
        sizeVariant="big"
        wrapperClassName="my-6"
        className="w-full"
        type="password"
        label={t('login_page.field.password', 'Password')}
        {...register('password')}
      />
      <div className="flex items-center gap-3 mt-2">
        <input
          type="submit"
          disabled={loading || guestLoading}
          value={t('login_page.field.submit', 'Sign in')}
          className="rounded-md px-8 py-2 focus:outline-none cursor-pointer bg-gradient-to-bl from-[#FF8246] to-[#D6264D] text-white font-semibold focus:ring-2 focus:ring-red-200 disabled:cursor-default disabled:opacity-80"
        />
        {guestData?.siteInfo.guestLoginEnabled && (
          <button
            type="button"
            disabled={loading || guestLoading}
            onClick={() => authorizeGuest()}
            className="rounded-md px-8 py-2 focus:outline-none cursor-pointer border border-gray-300 dark:border-dark-border bg-white dark:bg-dark-input-bg text-gray-800 dark:text-gray-200 font-semibold hover:bg-gray-50 dark:hover:bg-dark-bg2 focus:ring-2 focus:ring-gray-300 disabled:cursor-default disabled:opacity-80"
          >
            {t('login_page.field.guest', 'Guest')}
          </button>
        )}
      </div>
      <MessageBox
        message={errorMessage}
        show={!!errorMessage}
        type="negative"
      />
    </form>
  )
}

type LoginInputs = {
  username: string
  password: string
}

const LoginPage = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const { data: initialSetupData } = useQuery<CheckInitialSetup>(
    INITIAL_SETUP_QUERY,
    { variables: {} }
  )

  useEffect(() => {
    if (authToken()) navigate('/')
  }, [])

  useEffect(() => {
    if (initialSetupData?.siteInfo?.initialSetup) navigate('/initialSetup')
  }, [initialSetupData?.siteInfo?.initialSetup])

  if (authToken() || initialSetupData?.siteInfo?.initialSetup) {
    return null
  }

  return (
    <>
      <Helmet>
        <title>{t('title.login', 'Login')} - Photoview</title>
      </Helmet>
      <div>
        <LogoHeader />
        <LoginForm />
      </div>
    </>
  )
}

export default LoginPage
