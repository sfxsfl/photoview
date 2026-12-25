import React, { useId, useState } from 'react'
import { useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { TAG_SUGGESTIONS_QUERY } from './tagQueries'
import {
  tagSuggestions,
  tagSuggestionsVariables,
} from './__generated__/tagSuggestions'

type TagInputProps = {
  /** adds the tag; the field empties when it resolves */
  onAdd(tag: string): Promise<unknown> | void
  disabled?: boolean
  /** tags not to suggest, e.g. those the photo has */
  exclude?: string[]
}

/** The page of the photos with the tag */
export const tagLink = (name: string) => `/tag/${encodeURIComponent(name)}`

/** A field to type a tag into, suggesting the tags already used */
const TagInput = ({ onAdd, disabled, exclude = [] }: TagInputProps) => {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const listID = useId()
  const { data } = useQuery<tagSuggestions, tagSuggestionsVariables>(
    TAG_SUGGESTIONS_QUERY,
    { variables: { text: text.trim(), limit: 20 } }
  )
  const excluded = new Set(exclude.map(tag => tag.toLowerCase()))
  const suggestions = (data?.tagSuggestions ?? []).filter(
    tag => !excluded.has(tag.name.toLowerCase())
  )

  const submit = async () => {
    const tag = text.trim()
    if (!tag || disabled) return
    await onAdd(tag)
    setText('')
  }

  return (
    <form
      className="flex gap-2"
      onSubmit={e => {
        e.preventDefault()
        submit()
      }}
    >
      <input
        type="text"
        list={listID}
        value={text}
        maxLength={60}
        disabled={disabled}
        onChange={e => setText(e.target.value)}
        placeholder={t('tags.input.placeholder', 'e.g. Greece, Holiday 2018')}
        aria-label={t('tags.input.label', 'New tag')}
        className="flex-1 min-w-0 px-2 py-1 rounded border border-gray-200 focus:outline-none focus:border-blue-300 dark:bg-dark-input-bg dark:border-dark-input-border dark:text-dark-input-text"
      />
      <datalist id={listID} data-testid="tag-suggestions">
        {suggestions.map(tag => (
          <option key={tag.name} value={tag.name}>
            {tag.name} ({tag.count})
          </option>
        ))}
      </datalist>
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        className="px-3 py-1 rounded border border-gray-200 hover:bg-gray-100 disabled:opacity-40 dark:border-dark-input-border dark:hover:bg-dark-bg2"
      >
        {t('tags.input.add', 'Add')}
      </button>
    </form>
  )
}

export default TagInput

type TagChipProps = {
  name: string
  /** e.g. "3 of 12" */
  detail?: string
  link?: string
  onRemove?(): void
  disabled?: boolean
}

/** A tag, a link to its photos, and a button to remove it */
export const TagChip = ({
  name,
  detail,
  link,
  onRemove,
  disabled,
}: TagChipProps) => {
  const { t } = useTranslation()
  const label = (
    <>
      {name}
      {detail && <span className="ml-1 text-xs opacity-70">{detail}</span>}
    </>
  )
  return (
    <li
      data-testid="tag-chip"
      className="flex items-center gap-1 rounded-full bg-blue-50 text-blue-900 dark:bg-[#1f2a37] dark:text-blue-100 pl-3 pr-1 py-0.5 text-sm"
    >
      {link ? (
        <Link to={link} className="hover:underline">
          {label}
        </Link>
      ) : (
        <span>{label}</span>
      )}
      {onRemove ? (
        <button
          type="button"
          className="rounded-full w-6 h-6 opacity-60 hover:opacity-100 hover:bg-red-100 hover:text-red-700 disabled:opacity-30"
          disabled={disabled}
          aria-label={t('tags.remove', 'Remove tag {{name}}', { name })}
          title={t('tags.remove', 'Remove tag {{name}}', { name })}
          onClick={onRemove}
        >
          ×
        </button>
      ) : (
        <span className="w-2" />
      )}
    </li>
  )
}
