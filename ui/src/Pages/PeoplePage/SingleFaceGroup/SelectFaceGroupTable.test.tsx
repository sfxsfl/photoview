import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import SelectFaceGroupTable from './SelectFaceGroupTable'

const group = (id: string, label: string | null) => ({
  __typename: 'FaceGroup' as const,
  id,
  label,
  ownerGroupName: null,
  imageFaceCount: 1,
  hidden: false,
  canEdit: true,
  coverFace: null,
})

test('the search keeps only matching people', () => {
  render(
    <SelectFaceGroupTable
      title="Select"
      frozen={false}
      faceGroups={[
        group('1', 'Thorsten'),
        group('2', 'Lena U.'),
        group('3', 'Margit'),
      ]}
      selectedFaceGroups={new Set()}
      toggleSelectedFaceGroup={() => undefined}
    />
  )

  fireEvent.change(screen.getByPlaceholderText('Search faces...'), {
    target: { value: 'Lena' },
  })

  expect(screen.getByText('Lena U.')).toBeInTheDocument()
  expect(screen.queryByText('Thorsten')).not.toBeInTheDocument()
  expect(screen.queryByText('Margit')).not.toBeInTheDocument()
})
