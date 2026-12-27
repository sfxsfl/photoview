/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: updateFaceServiceSettings
// ====================================================

import { FaceServiceSettingsInput } from './../../../__generated__/globalTypes'

export interface updateFaceServiceSettings_updateFaceServiceSettings_settings {
  __typename: 'FaceServiceSettings'
  model: string
  models: string[]
  detThreshold: number
  minFace: number
  namedSimilarity: number
  unnamedSimilarity: number
  paused: boolean
}

export interface updateFaceServiceSettings_updateFaceServiceSettings_failures {
  __typename: 'FaceServiceFailure'
  mediaID: string
  path: string
  error: string
}

export interface updateFaceServiceSettings_updateFaceServiceSettings {
  __typename: 'FaceServiceStatus'
  external: boolean
  keySet: boolean
  settings: updateFaceServiceSettings_updateFaceServiceSettings_settings
  photos: number
  analyzed: number
  failed: number
  pending: number
  faces: number
  perMinute: number
  lastSeen: any | null
  failures: updateFaceServiceSettings_updateFaceServiceSettings_failures[]
}

export interface updateFaceServiceSettings {
  updateFaceServiceSettings: updateFaceServiceSettings_updateFaceServiceSettings
}

export interface updateFaceServiceSettingsVariables {
  input: FaceServiceSettingsInput
}
