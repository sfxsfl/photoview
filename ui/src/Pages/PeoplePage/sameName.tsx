import React, { useState } from 'react'
import { gql, useApolloClient, useMutation } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../primitives/Modal'
import {
  sameNameFaceGroup,
  sameNameFaceGroupVariables,
  sameNameFaceGroup_sameNameFaceGroup,
} from './__generated__/sameNameFaceGroup'
import {
  saveFaceGroupLabel,
  saveFaceGroupLabelVariables,
} from './__generated__/saveFaceGroupLabel'
import { mergeSameNameFaceGroups } from './__generated__/mergeSameNameFaceGroups'
import {
  combineFaces,
  combineFacesVariables,
} from './SingleFaceGroup/__generated__/combineFaces'

export const SAME_NAME_FACE_GROUP_QUERY = gql`
  query sameNameFaceGroup($faceGroupID: ID!, $label: String!) {
    sameNameFaceGroup(faceGroupID: $faceGroupID, label: $label) {
      id
      label
      imageFaceCount
    }
  }
`

export const SAVE_FACE_GROUP_LABEL_MUTATION = gql`
  mutation saveFaceGroupLabel($groupID: ID!, $label: String) {
    setFaceGroupLabel(faceGroupID: $groupID, label: $label) {
      id
      label
    }
  }
`

export const MERGE_SAME_NAME_MUTATION = gql`
  mutation mergeSameNameFaceGroups {
    mergeSameNameFaceGroups
  }
`

const COMBINE_INTO_SAME_NAME_MUTATION = gql`
  mutation combineFaces($destID: ID!, $srcIDs: [ID!]!) {
    combineFaceGroups(
      destinationFaceGroupID: $destID
      sourceFaceGroupIDs: $srcIDs
    ) {
      id
    }
  }
`

type Pending = {
  groupID: string
  label: string
  existing: sameNameFaceGroup_sameNameFaceGroup
}

/**
 * Names a person. When the owner of the person already has a person of that
 * name, it first asks whether to put the two together.
 * onMerged gets the person the faces went to.
 */
export const useSaveFaceGroupLabel = (
  onMerged?: (personID: string) => void
) => {
  const { t } = useTranslation()
  const client = useApolloClient()
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [setLabel] = useMutation<
    saveFaceGroupLabel,
    saveFaceGroupLabelVariables
  >(SAVE_FACE_GROUP_LABEL_MUTATION)
  const [combine] = useMutation<combineFaces, combineFacesVariables>(
    COMBINE_INTO_SAME_NAME_MUTATION,
    { refetchQueries: ['myFaces', 'pinnedFaces'] }
  )

  const rename = async (groupID: string, label: string | null) => {
    await setLabel({ variables: { groupID, label } })
  }

  const saveLabel = async (groupID: string, input: string) => {
    const label = input.trim()
    if (label == '') {
      await rename(groupID, null)
      return
    }
    setBusy(true)
    try {
      const { data } = await client.query<
        sameNameFaceGroup,
        sameNameFaceGroupVariables
      >({
        query: SAME_NAME_FACE_GROUP_QUERY,
        variables: { faceGroupID: groupID, label },
        fetchPolicy: 'network-only',
      })
      if (data.sameNameFaceGroup) {
        setPending({ groupID, label, existing: data.sameNameFaceGroup })
      } else {
        await rename(groupID, label)
      }
    } finally {
      setBusy(false)
    }
  }

  const close = () => setPending(null)

  const modal = (
    <Modal
      open={pending !== null}
      onClose={close}
      title={t('people_page.same_name.title', 'Same person?')}
      description={
        <span className="block max-w-[460px]">
          {t(
            'people_page.same_name.description',
            'There is already a person called {{name}} with {{count}} photos. Put the two together?',
            {
              name: pending?.existing.label ?? '',
              count: pending?.existing.imageFaceCount ?? 0,
            }
          )}
        </span>
      }
      actions={[
        {
          key: 'rename',
          label: t('people_page.same_name.only_name', 'Only name it'),
          onClick: async () => {
            if (!pending) return
            close()
            await rename(pending.groupID, pending.label)
          },
        },
        {
          key: 'merge',
          label: t('people_page.same_name.merge', 'Put together'),
          variant: 'positive',
          onClick: async () => {
            if (!pending) return
            close()
            await combine({
              variables: {
                destID: pending.existing.id,
                srcIDs: [pending.groupID],
              },
            })
            onMerged?.(pending.existing.id)
          },
        },
      ]}
    />
  )

  return { saveLabel, modal, busy }
}

/** Puts all people of exactly the same name together, owner by owner. */
export const useMergeSameNamePeople = () => {
  const [merge, { loading }] = useMutation<mergeSameNameFaceGroups>(
    MERGE_SAME_NAME_MUTATION,
    { refetchQueries: ['myFaces', 'pinnedFaces'] }
  )
  return { merge, loading }
}
