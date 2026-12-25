import { gql } from '@apollo/client'

export const FOLDER_FRAGMENT = gql`
  fragment FolderFields on Folder {
    path
    name
    mode
    effectiveMode
    hasSubfolders
    fileCount
    albumId
    canEdit
    protected
  }
`

export const FOLDER_ROOTS_QUERY = gql`
  ${FOLDER_FRAGMENT}

  query folderRoots {
    folderRoots {
      ...FolderFields
    }
  }
`

export const FOLDER_CHILDREN_QUERY = gql`
  ${FOLDER_FRAGMENT}

  query folderChildren($path: String!) {
    folderChildren(path: $path) {
      ...FolderFields
    }
  }
`

export const SET_FOLDER_MODE_MUTATION = gql`
  ${FOLDER_FRAGMENT}

  mutation setFolderMode($path: String!, $mode: FolderMode) {
    setFolderMode(path: $path, mode: $mode) {
      folder {
        ...FolderFields
      }
      scanStarted
      facesToDetect
    }
  }
`
