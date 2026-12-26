/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: faceServiceStatus
// ====================================================

export interface faceServiceStatus_faceServiceStatus_settings {
  __typename: 'FaceServiceSettings'
  model: string
  models: string[]
  detThreshold: number
  minFace: number
  namedSimilarity: number
  unnamedSimilarity: number
  paused: boolean
}

export interface faceServiceStatus_faceServiceStatus_failures {
  __typename: 'FaceServiceFailure'
  mediaID: string
  path: string
  error: string
}

export interface faceServiceStatus_faceServiceStatus {
  __typename: 'FaceServiceStatus'
  external: boolean
  keySet: boolean
  settings: faceServiceStatus_faceServiceStatus_settings
  photos: number
  analyzed: number
  failed: number
  pending: number
  faces: number
  perMinute: number
  lastSeen: any | null
  failures: faceServiceStatus_faceServiceStatus_failures[]
}

export interface faceServiceStatus {
  faceServiceStatus: faceServiceStatus_faceServiceStatus
}
