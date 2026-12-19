import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import UserPreferences, {
  CHANGE_USER_PREFERENCES,
  MY_USER_PREFERENCES,
} from './UserPreferences'
import { changeTheme, getTheme } from '../../theme'

vi.mock('../../theme', () => ({
  getTheme: vi.fn(() => 'auto'),
  changeTheme: vi.fn(),
}))

const prefsQuery: MockedResponse = {
  request: { query: MY_USER_PREFERENCES },
  result: {
    data: {
      myUserPreferences: {
        __typename: 'UserPreferences',
        id: '1',
        language: 'English',
      },
    },
  },
}

// Like the real theme module, remember the theme that was last applied
beforeEach(() => {
  let currentTheme = 'auto'
  vi.mocked(getTheme).mockImplementation(() => currentTheme)
  vi.mocked(changeTheme)
    .mockClear()
    .mockImplementation(theme => {
      currentTheme = theme
    })
})

test('saves changes only when the save button is clicked', async () => {
  let saved = false
  const saveMock: MockedResponse = {
    request: {
      query: CHANGE_USER_PREFERENCES,
      variables: { language: 'German' },
    },
    result: () => {
      saved = true
      return {
        data: {
          changeUserPreferences: {
            __typename: 'UserPreferences',
            id: '1',
            language: 'German',
          },
        },
      }
    },
  }

  render(
    <MockedProvider mocks={[prefsQuery, saveMock]}>
      <UserPreferences />
    </MockedProvider>
  )

  const saveButton = screen.getByRole('button', { name: 'Save' })
  expect(saveButton).toBeDisabled()

  const language = screen.getByLabelText(/Website language/)
  await screen.findByDisplayValue('English')
  fireEvent.change(language, { target: { value: 'German' } })
  fireEvent.change(screen.getByLabelText(/Theme preferences/), {
    target: { value: 'dark' },
  })

  // nothing is applied yet
  expect(saved).toBe(false)
  expect(changeTheme).not.toHaveBeenCalled()

  expect(saveButton).toBeEnabled()
  fireEvent.click(saveButton)

  expect(await screen.findByRole('status')).toHaveTextContent('Saved')
  expect(saved).toBe(true)
  expect(changeTheme).toHaveBeenCalledWith('dark')
})
