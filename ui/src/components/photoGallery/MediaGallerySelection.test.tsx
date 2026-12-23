import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent } from '@testing-library/react'
import { MediaThumbnail } from './MediaThumbnail'
import { MediaType } from '../../__generated__/globalTypes'

const media = {
  __typename: 'Media' as const,
  date: '2024-05-01T10:00:00Z',
  id: '1',
  type: MediaType.Photo,
  blurhash: null,
  thumbnail: null,
  highRes: null,
  videoWeb: null,
  favorite: false,
}

const renderThumbnail = (checked: boolean, checking: boolean) => {
  const toggle = vi.fn()
  const clickPresent = vi.fn()
  render(
    <MockedProvider>
      <MediaThumbnail
        media={media}
        active={false}
        selectImage={vi.fn()}
        clickPresent={clickPresent}
        clickFavorite={vi.fn()}
        check={{ checked, checking, label: 'Select photo', toggle }}
      />
    </MockedProvider>
  )
  return { toggle, clickPresent }
}

test('the check marks a photo instead of opening it', () => {
  const { toggle, clickPresent } = renderThumbnail(false, false)

  const check = screen.getByRole('checkbox', { name: 'Select photo' })
  expect(check).toHaveAttribute('aria-checked', 'false')
  fireEvent.click(check)

  expect(toggle).toHaveBeenCalled()
  expect(clickPresent).not.toHaveBeenCalled()
})

test('while photos are marked, a click on a photo marks it too', () => {
  const { toggle, clickPresent } = renderThumbnail(true, true)

  expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(screen.getByRole('checkbox').parentElement!)

  expect(toggle).toHaveBeenCalled()
  expect(clickPresent).not.toHaveBeenCalled()
})
