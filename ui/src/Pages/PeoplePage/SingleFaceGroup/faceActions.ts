import { gql } from '@apollo/client'

export const UNASSIGN_IMAGE_FACES_MUTATION = gql`
  mutation unassignImageFaces($imageFaceIDs: [ID!]!) {
    unassignImageFaces(imageFaceIDs: $imageFaceIDs)
  }
`

/** Faces that are no faces, e.g. a glass: not found there again */
export const DISMISS_IMAGE_FACES_MUTATION = gql`
  mutation dismissImageFaces($imageFaceIDs: [ID!]!) {
    dismissImageFaces(imageFaceIDs: $imageFaceIDs)
  }
`

/** Face recognition gave the faces the right person */
export const CONFIRM_IMAGE_FACES_MUTATION = gql`
  mutation confirmImageFaces($imageFaceIDs: [ID!]!) {
    confirmImageFaces(imageFaceIDs: $imageFaceIDs)
  }
`

/** A person on a photo face detection did not find, by the name only */
export const ADD_PERSON_TO_MEDIA_MUTATION = gql`
  mutation addPersonToMedia($mediaID: ID!, $faceGroupID: ID, $label: String) {
    addPersonToMedia(
      mediaID: $mediaID
      faceGroupID: $faceGroupID
      label: $label
    ) {
      id
      label
    }
  }
`

/** The face that shows the person, e.g. on the people page */
export const SET_FACE_GROUP_COVER_MUTATION = gql`
  mutation setFaceGroupCover($faceGroupID: ID!, $imageFaceID: ID!) {
    setFaceGroupCover(faceGroupID: $faceGroupID, imageFaceID: $imageFaceID) {
      id
    }
  }
`
