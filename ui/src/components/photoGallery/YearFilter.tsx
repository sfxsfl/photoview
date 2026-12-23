import React from 'react'
import { useTranslation } from 'react-i18next'
import Dropdown from '../../primitives/form/Dropdown'

type YearFilterProps = {
  /** the years to choose from, newest first */
  years: number[]
  /** the chosen year, or null for all of them */
  year: number | null
  setYear(year: number | null): void
}

/** Show only the photos taken in one year. */
const YearFilter = ({ years, year, setYear }: YearFilterProps) => {
  const { t } = useTranslation()

  const items = [
    { value: 'all', label: t('year_filter.all', 'All years') },
    ...(year !== null && !years.includes(year) ? [year, ...years] : years).map(
      x => ({ value: `${x}`, label: `${x}` })
    ),
  ]

  return (
    <Dropdown
      aria-label={t('year_filter.label', 'Year')}
      data-testid="year-filter"
      value={year === null ? 'all' : `${year}`}
      setSelected={value => setYear(value == 'all' ? null : parseInt(value))}
      items={items}
    />
  )
}

export default YearFilter
