/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: savePersonView
// ====================================================

export interface savePersonView_savePersonView_includePersons {
  __typename: 'FaceGroup'
  id: string
  label: string | null
}

export interface savePersonView_savePersonView_excludePersons {
  __typename: 'FaceGroup'
  id: string
  label: string | null
}

export interface savePersonView_savePersonView {
  __typename: 'PersonView'
  id: string
  name: string
  includePersons: savePersonView_savePersonView_includePersons[]
  excludePersons: savePersonView_savePersonView_excludePersons[]
}

export interface savePersonView {
  /**
   * Create a view, or change the view with the given id
   */
  savePersonView: savePersonView_savePersonView
}

export interface savePersonViewVariables {
  id?: string | null
  name: string
  includePersonIds: string[]
  excludePersonIds: string[]
}
