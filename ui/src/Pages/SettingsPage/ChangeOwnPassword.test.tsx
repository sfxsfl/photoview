import React from 'react'
import { GraphQLError } from 'graphql'
import { fireEvent, render, screen } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import ChangeOwnPassword, {
  CHANGE_MY_PASSWORD_MUTATION,
  MY_ACCOUNT_QUERY,
} from './ChangeOwnPassword'

const account = (isGuestAccount: boolean): MockedResponse => ({
  request: { query: MY_ACCOUNT_QUERY },
  result: {
    data: { myUser: { __typename: 'User', id: '2', isGuestAccount } },
  },
})

const change = (result: MockedResponse['result']): MockedResponse => ({
  request: {
    query: CHANGE_MY_PASSWORD_MUTATION,
    variables: { currentPassword: 'old-pass', newPassword: 'new-secret' },
  },
  result,
})

const fill = async () => {
  fireEvent.change(await screen.findByLabelText(/^Current password/), {
    target: { value: 'old-pass' },
  })
  fireEvent.change(screen.getByLabelText(/^New password/), {
    target: { value: 'new-secret' },
  })
  fireEvent.change(screen.getByLabelText(/^Repeat new password/), {
    target: { value: 'new-secret' },
  })
}

test('changes the password after both new entries match', async () => {
  render(
    <MockedProvider
      mocks={[account(false), change({ data: { changeMyPassword: true } })]}
    >
      <ChangeOwnPassword />
    </MockedProvider>
  )

  fireEvent.change(await screen.findByLabelText(/^Current password/), {
    target: { value: 'old-pass' },
  })
  fireEvent.change(screen.getByLabelText(/^New password/), {
    target: { value: 'abc' },
  })
  expect(screen.getByText('At least 6 characters')).toBeInTheDocument()

  await fill()
  fireEvent.change(screen.getByLabelText(/^Repeat new password/), {
    target: { value: 'new-secreT' },
  })
  expect(screen.getByText('The passwords do not match')).toBeInTheDocument()
  const submit = screen.getByRole('button', { name: 'Change password' })
  expect(submit).toBeDisabled()

  fireEvent.change(screen.getByLabelText(/^Repeat new password/), {
    target: { value: 'new-secret' },
  })
  fireEvent.click(submit)

  expect(await screen.findByRole('status')).toHaveTextContent(
    'Your password was changed'
  )
  expect(screen.getByLabelText(/^Current password/)).toHaveValue('')
})

test('shows a wrong current password', async () => {
  render(
    <MockedProvider
      mocks={[
        account(false),
        change({
          errors: [new GraphQLError('the current password is wrong')],
        }),
      ]}
    >
      <ChangeOwnPassword />
    </MockedProvider>
  )

  await fill()
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'the current password is wrong'
  )
})

test('is not offered to the guest account', async () => {
  render(
    <MockedProvider mocks={[account(true)]}>
      <ChangeOwnPassword />
    </MockedProvider>
  )

  await new Promise(resolve => setTimeout(resolve, 0))
  expect(screen.queryByText('Change password')).toBeNull()
})
