/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: rebuildFaceRecognition
// ====================================================

export interface rebuildFaceRecognition_rebuildFaceRecognition {
  __typename: 'FaceRebuildStatus'
  running: boolean
  /**
   * Photos searched for faces
   */
  done: number
  /**
   * Photos to search
   */
  total: number
  /**
   * Faces that stayed with their named person
   */
  kept: number
  /**
   * Faces the recognition gave to a person
   */
  assigned: number
  /**
   * Persons without a name, made for faces that matched no one
   */
  newPersons: number
  /**
   * Faces taken from a named person, as they didn't look like its other faces
   */
  outliers: number
  /**
   * Photos that could not be searched; they keep their faces
   */
  failed: number
  error: string | null
  startedAt: Time | null
  finishedAt: Time | null
}

export interface rebuildFaceRecognition {
  /**
   * Search all photos for faces again and sort them into persons anew, in the background.
   * Persons with a name keep their faces, unless a face doesn't look like the person's others.
   */
  rebuildFaceRecognition: rebuildFaceRecognition_rebuildFaceRecognition
}
