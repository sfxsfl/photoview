import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AlbumBoxes from './AlbumBoxes'

const albums = [
  {
    __typename: 'Album' as const,
    id: '1',
    title: 'Family',
    thumbnail: null,
    mediaCount: 12,
    subAlbumCount: 3,
    updatedAt: '2025-07-01T10:00:00Z',
  },
  {
    __typename: 'Album' as const,
    id: '2',
    title: 'Julian',
    thumbnail: null,
    mediaCount: 1,
    subAlbumCount: 0,
    updatedAt: '2025-07-01T10:00:00Z',
  },
]

describe('AlbumBoxes', () => {
  beforeEach(() => localStorage.removeItem('albumViewMode'))

  test('shows tiles by default and a list with details on request', () => {
    render(
      <MemoryRouter>
        <AlbumBoxes albums={albums} />
      </MemoryRouter>
    )

    expect(screen.getByText('Family')).toBeInTheDocument()
    expect(screen.queryByText(/12 photos/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show as list' }))

    expect(screen.getByText('12 photos · 3 folders')).toBeInTheDocument()
    expect(screen.getByText('1 photo')).toBeInTheDocument()
    expect(screen.getByText('Julian').closest('a')).toHaveAttribute(
      'href',
      '/album/2'
    )
    expect(localStorage.getItem('albumViewMode')).toBe('list')
  })

  test('remembers the list view', () => {
    localStorage.setItem('albumViewMode', 'list')
    render(
      <MemoryRouter>
        <AlbumBoxes albums={albums} />
      </MemoryRouter>
    )

    expect(screen.getByText('12 photos · 3 folders')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Show as list' })
    ).toHaveAttribute('aria-pressed', 'true')
  })
})
