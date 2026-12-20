import { gql } from '@apollo/client'

export const UNASSIGN_IMAGE_FACES_MUTATION = gql`
  mutation unassignImageFaces($imageFaceIDs: [ID!]!) {
    unassignImageFaces(imageFaceIDs: $imageFaceIDs)
  }
`
