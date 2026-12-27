import { TFunction } from 'i18next'

/** The server's message about a group of people, in the user's language. */
export const personCollectionError = (t: TFunction, message: string) => {
  if (message.includes('different owners'))
    return t(
      'person_collection.error.owner',
      "These people belong to different owners' photos: a group holds the people of one owner only."
    )
  if (message.includes('with this name already'))
    return t(
      'person_collection.error.name_taken',
      'There is a group of people with this name already.'
    )
  if (message.includes('give the group a name'))
    return t('person_collection.error.name', 'Give the group a name.')
  if (message.includes('at least one person or photo'))
    return t(
      'person_collection.error.empty',
      'Choose at least one person or photo for the group.'
    )
  if (message.includes('not one of yours'))
    return t(
      'person_collection.error.media',
      'One of the photos is not one of yours.'
    )
  if (message.includes('no longer exists'))
    return t(
      'person_collection.error.gone',
      'The group or one of the people no longer exists; please reload the page.'
    )
  return message
}
