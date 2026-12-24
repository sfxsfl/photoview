import React from 'react'
import { useTranslation } from 'react-i18next'

/** Marks a person of a group's photos: all members see and change it */
const OwnerGroupBadge = ({ name }: { name: string }) => {
  const { t } = useTranslation()
  return (
    <span
      data-testid="owner-group-badge"
      title={t(
        'people_page.owner_group.title',
        'A person of the photos of the group {{group}}: all members see and change it',
        { group: name }
      )}
      className="ml-2 align-middle inline-block text-xs font-normal px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 dark:bg-blue-900 dark:text-blue-100"
    >
      {name}
    </span>
  )
}

export default OwnerGroupBadge
