/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { PhotoOrder, MediaType } from './../../../__generated__/globalTypes'

// ====================================================
// GraphQL query operation: personView
// ====================================================

export interface personView_personView_includePersons {
  __typename: 'FaceGroup'
  id: string
  label: string | null
}

export interface personView_personView_excludePersons {
  __typename: 'FaceGroup'
  id: string
  label: string | null
}

export interface personView_personView_media_thumbnail {
  __typename: 'MediaURL'
  url: string
  width: number
  height: number
}

export interface personView_personView_media_highRes {
  __typename: 'MediaURL'
  url: string
}

export interface personView_personView_media_videoWeb {
  __typename: 'MediaURL'
  url: string
}

export interface personView_personView_media {
  __typename: 'Media'
  id: string
  type: MediaType
  date: any
  title: string
  blurhash: string | null
  thumbnail: personView_personView_media_thumbnail | null
  highRes: personView_personView_media_highRes | null
  videoWeb: personView_personView_media_videoWeb | null
  favorite: boolean
}

export interface personView_personView {
  __typename: 'PersonView'
  id: string
  name: string
  /**
   * The years the photos were taken, newest first
   */
  years: number[]
  includePersons: personView_personView_includePersons[]
  excludePersons: personView_personView_excludePersons[]
  media: personView_personView_media[]
}

export interface personView {
  /**
   * One of the views of the logged in user
   */
  personView: personView_personView
}

export interface personViewVariables {
  id: string
  limit: number
  offset: number
  order?: PhotoOrder | null
  seed?: number | null
  year?: number | null
}
