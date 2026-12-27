import React, { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../primitives/Modal'
import { Button, TextField } from '../../primitives/form/Input'
import OwnerGroupBadge from '../PeoplePage/OwnerGroupBadge'
import {
  ADD_TO_PERSON_COLLECTION_MUTATION,
  CREATE_PERSON_COLLECTION_MUTATION,
  PERSON_COLLECTIONS_QUERY,
  PERSON_COLLECTION_REFETCH,
} from './personCollectionQueries'
import { personCollectionError } from './personCollectionErrors'
import { personCollections } from './__generated__/personCollections'
import {
  addToPersonCollection,
  addToPersonCollectionVariables,
} from './__generated__/addToPersonCollection'
import {
  createPersonCollection,
  createPersonCollectionVariables,
} from './__generated__/createPersonCollection'

type AddToPersonCollectionModalProps = {
  open: boolean
  onClose(): void
  /** the photos to add */
  mediaIDs?: string[]
  /** the people to add */
  personIDs?: string[]
  /**
   * the owner group of the people, when they are added: a group holds the
   * people of one owner only (undefined: any group)
   */
  ownerGroupName?: string | null
  /** the groups the photos or people are in already, left out of the list */
  excludeIDs?: string[]
  onAdded?(collectionName: string): void
}

/** Add photos or people to a group of people, or to a new one. */
const AddToPersonCollectionModal = ({
  open,
  onClose,
  mediaIDs = [],
  personIDs = [],
  ownerGroupName,
  excludeIDs = [],
  onAdded,
}: AddToPersonCollectionModalProps) => {
  const { t } = useTranslation()
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setNewName('')
    setError(null)
  }, [open])

  const { data } = useQuery<personCollections>(PERSON_COLLECTIONS_QUERY, {
    skip: !open,
    fetchPolicy: 'cache-and-network',
  })

  const options = { refetchQueries: PERSON_COLLECTION_REFETCH }
  const [add] = useMutation<
    addToPersonCollection,
    addToPersonCollectionVariables
  >(ADD_TO_PERSON_COLLECTION_MUTATION, options)
  const [create] = useMutation<
    createPersonCollection,
    createPersonCollectionVariables
  >(CREATE_PERSON_COLLECTION_MUTATION, options)

  const collections = (data?.myPersonCollections ?? []).filter(
    c =>
      !excludeIDs.includes(c.id) &&
      (ownerGroupName === undefined || c.ownerGroupName === ownerGroupName)
  )

  const run = async (action: () => Promise<string>) => {
    setBusy(true)
    setError(null)
    try {
      const name = await action()
      onAdded?.(name)
      onClose()
    } catch (e) {
      setError(personCollectionError(t, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  const addTo = (id: string) =>
    run(async () => {
      const result = await add({
        variables: { id, personIds: personIDs, mediaIds: mediaIDs },
      })
      return result.data?.addToPersonCollection.name ?? ''
    })

  const createNew = () => {
    if (newName.trim() === '' || busy) return
    run(async () => {
      const result = await create({
        variables: {
          name: newName.trim(),
          personIds: personIDs,
          mediaIds: mediaIDs,
        },
      })
      return result.data?.createPersonCollection.name ?? ''
    })
  }

  const rowClasses =
    'w-full text-left flex items-center gap-2 px-3 py-2 hover:bg-gray-50 dark:hover:bg-dark-bg2 disabled:opacity-50'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('person_collection.add.title', 'Add to a group of people')}
      description={
        <span className="block max-w-[480px]">
          {mediaIDs.length > 0
            ? t(
                'person_collection.add.description_media',
                'The group shows this photo as well. The people on it stay as they are.',
                { count: mediaIDs.length }
              )
            : t(
                'person_collection.add.description_person',
                'The group shows all photos of this person, also new ones.'
              )}
        </span>
      }
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
      ]}
    >
      <div className="w-[min(480px,calc(100vw-48px))]">
        {collections.length > 0 && (
          <ul
            className="max-h-[40vh] overflow-y-auto border rounded mb-3 dark:border-dark-border"
            data-testid="person-collection-choices"
          >
            {collections.map(c => (
              <li
                key={c.id}
                className="border-b last:border-b-0 dark:border-dark-border"
              >
                <button
                  type="button"
                  className={rowClasses}
                  disabled={busy}
                  onClick={() => addTo(c.id)}
                >
                  <span className="flex-1 min-w-0 truncate">{c.name}</span>
                  {c.ownerGroupName && (
                    <OwnerGroupBadge name={c.ownerGroupName} />
                  )}
                  <span className="text-sm text-gray-500">
                    {t('person_collection.photo_count', '{{count}} photos', {
                      count: c.mediaCount,
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2 items-end"
          onSubmit={e => {
            e.preventDefault()
            createNew()
          }}
        >
          <TextField
            label={t('person_collection.add.new', 'New group')}
            placeholder={t(
              'person_collection.editor.name_placeholder',
              'e.g. KB 85'
            )}
            value={newName}
            onChange={e => {
              setNewName(e.target.value)
              setError(null)
            }}
            fullWidth
            wrapperClassName="flex-1"
          />
          <Button
            type="submit"
            className="px-3"
            disabled={busy || newName.trim() === ''}
          >
            {t('person_collection.add.create', 'Create')}
          </Button>
        </form>
        {error && (
          <p className="text-sm mt-2 text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default AddToPersonCollectionModal
