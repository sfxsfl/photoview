import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import AlbumFilter from './AlbumFilter'
import { OrderDirection } from '../../__generated__/globalTypes'

test('albums can be shown in a random order and shuffled again', () => {
  const setOrdering = vi.fn()
  const { rerender } = render(
    <AlbumFilter
      onlyFavorites={false}
      ordering={{ orderBy: 'date_shot', orderDirection: OrderDirection.DESC }}
      setOrdering={setOrdering}
    />
  )
  expect(screen.getByRole('option', { name: 'Random' })).toBeInTheDocument()
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'random' },
  })
  expect(setOrdering).toHaveBeenCalledWith({ orderBy: 'random' })

  rerender(
    <AlbumFilter
      onlyFavorites={false}
      ordering={{ orderBy: 'random', orderDirection: OrderDirection.ASC }}
      setOrdering={setOrdering}
    />
  )
  // the direction makes no sense for a random order
  expect(screen.queryByRole('button', { name: 'Sort direction' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Shuffle again/ }))
  expect(setOrdering).toHaveBeenLastCalledWith({ orderBy: 'random' })
})
