/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: personViews
// ====================================================

export interface personViews_myPersonViews {
  __typename: 'PersonView'
  id: string
  name: string
}

export interface personViews {
  /**
   * The views of the logged in user, oldest first
   */
  myPersonViews: personViews_myPersonViews[]
}
