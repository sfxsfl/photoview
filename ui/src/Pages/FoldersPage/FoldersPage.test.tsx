import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { MemoryRouter } from 'react-router-dom'
import { FolderMode } from '../../__generated__/globalTypes'
import FoldersPage from './FoldersPage'
import {
  FOLDER_CHILDREN_QUERY,
  FOLDER_ROOTS_QUERY,
  SET_FOLDER_MODE_MUTATION,
} from './folderQueries'

vi.mock('../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))

beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
})

const folder = (
  path: string,
  overrides: Partial<{
    mode: FolderMode | null
    effectiveMode: FolderMode
    hasSubfolders: boolean
    protected: boolean
    albumId: string | null
  }> = {}
) => ({
  __typename: 'Folder',
  path,
  name: path.split('/').pop(),
  mode: null,
  effectiveMode: FolderMode.NORMAL,
  hasSubfolders: false,
  fileCount: 3,
  albumId: '1',
  canEdit: true,
  protected: false,
  ...overrides,
})

const roots = (stefan = folder('/Bilder/Stefan')): MockedResponse => ({
  request: { query: FOLDER_ROOTS_QUERY },
  result: {
    data: {
      folderRoots: [{ ...stefan, hasSubfolders: true, protected: true }],
    },
  },
})

const children = (whatsapp = folder('/Bilder/Stefan/WhatsApp')) => ({
  request: {
    query: FOLDER_CHILDREN_QUERY,
    variables: { path: '/Bilder/Stefan' },
  },
  result: {
    data: {
      folderChildren: [folder('/Bilder/Stefan/Urlaub'), whatsapp],
    },
  },
})

const setMode = (
  path: string,
  mode: FolderMode | null,
  result: ReturnType<typeof folder>
): MockedResponse => ({
  request: { query: SET_FOLDER_MODE_MUTATION, variables: { path, mode } },
  result: {
    data: {
      setFolderMode: {
        __typename: 'FolderModeResult',
        folder: result,
        scanStarted: false,
        facesToDetect: 0,
      },
    },
  },
})

const renderPage = (mocks: MockedResponse[]) =>
  render(
    <MemoryRouter>
      <MockedProvider mocks={mocks}>
        <FoldersPage />
      </MockedProvider>
    </MemoryRouter>
  )

test('excluding a folder asks first, and shows it excluded', async () => {
  const excluded = folder('/Bilder/Stefan/WhatsApp', {
    mode: FolderMode.EXCLUDE,
    effectiveMode: FolderMode.EXCLUDE,
    albumId: null,
  })
  renderPage([
    roots(),
    children(),
    setMode('/Bilder/Stefan/WhatsApp', FolderMode.EXCLUDE, excluded),
    roots(),
    children(excluded),
  ])

  await userEvent.click(
    await screen.findByRole('button', { name: 'Expand Stefan' })
  )
  const select = await screen.findByRole('combobox', {
    name: 'Setting for WhatsApp',
  })

  await userEvent.selectOptions(select, FolderMode.EXCLUDE)
  expect(
    screen.getByText(
      /Leave "\/Bilder\/Stefan\/WhatsApp" and all its subfolders/
    )
  ).toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('button', { name: 'Exclude from Photoview' })
  )

  expect(await screen.findByTestId('folders-message')).toHaveTextContent(
    'Saved.'
  )
  const row = (
    await screen.findByRole('combobox', { name: 'Setting for WhatsApp' })
  ).closest('[data-testid=folder-row]') as HTMLElement
  expect(await within(row).findByTestId('folder-mode-badge')).toHaveTextContent(
    'excluded'
  )
})

test('cancelling keeps the folder as it was', async () => {
  renderPage([roots(), children()])

  await userEvent.click(
    await screen.findByRole('button', { name: 'Expand Stefan' })
  )
  const select = await screen.findByRole('combobox', {
    name: 'Setting for Urlaub',
  })
  await userEvent.selectOptions(select, FolderMode.NO_FACES)
  expect(screen.getByText(/Turn off face recognition for/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(select).toHaveValue('INHERIT')
})

test("a user's own folder can't be excluded", async () => {
  renderPage([roots()])

  const select = await screen.findByRole('combobox', {
    name: 'Setting for Stefan',
  })
  const exclude = within(select).getByRole('option', {
    name: /Exclude from Photoview/,
  }) as HTMLOptionElement
  expect(exclude.disabled).toBe(true)
})

test('subfolders of an excluded folder are locked', async () => {
  renderPage([
    roots(
      folder('/Bilder/Stefan', {
        mode: FolderMode.EXCLUDE,
        effectiveMode: FolderMode.EXCLUDE,
      })
    ),
    children(
      folder('/Bilder/Stefan/WhatsApp', {
        effectiveMode: FolderMode.EXCLUDE,
      })
    ),
  ])

  await userEvent.click(
    await screen.findByRole('button', { name: 'Expand Stefan' })
  )
  expect(
    await screen.findByRole('combobox', { name: 'Setting for WhatsApp' })
  ).toBeDisabled()
})
