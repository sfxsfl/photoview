/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: tagSuggestions
// ====================================================

export interface tagSuggestions_tagSuggestions {
  __typename: 'TagCount'
  name: string
  count: number
}

export interface tagSuggestions {
  /**
   * Tags of the photos the user can see that start with or contain the text, the most used first
   */
  tagSuggestions: tagSuggestions_tagSuggestions[]
}

export interface tagSuggestionsVariables {
  text?: string | null
  limit?: number | null
}
