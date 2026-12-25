import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from '../../../primitives/Modal'
import { ExportFormat, exportSingleFiles, exportZipFile } from './exportMedia'

type RadioProps = {
  name: string
  checked: boolean
  onChange(): void
  label: string
  description?: string
}

export const Radio = ({
  name,
  checked,
  onChange,
  label,
  description,
}: RadioProps) => (
  <label className="flex items-start gap-2 py-1 cursor-pointer">
    <input
      type="radio"
      name={name}
      checked={checked}
      onChange={onChange}
      className="mt-1"
    />
    <span>
      <span className="block">{label}</span>
      {description && (
        <span className="block text-xs text-gray-500 dark:text-gray-400">
          {description}
        </span>
      )}
    </span>
  </label>
)

type ExportDialogProps = {
  mediaIDs: string[]
  open: boolean
  onClose(): void
  /** after the download started */
  onExported(): void
}

/** Asks how to download the marked photos: one ZIP file or single files, as JPG or original */
const ExportDialog = ({
  mediaIDs,
  open,
  onClose,
  onExported,
}: ExportDialogProps) => {
  const { t } = useTranslation()
  const [zip, setZip] = useState(true)
  const [format, setFormat] = useState<ExportFormat>('jpg')
  const many = mediaIDs.length > 1

  const start = () => {
    if (many && zip) exportZipFile(mediaIDs, format)
    else exportSingleFiles(mediaIDs, format)
    onExported()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('selection.export.title', 'Export')}
      description={t(
        'selection.export.description',
        'Download the {{count}} marked photos and videos.',
        { count: mediaIDs.length }
      )}
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
        {
          key: 'export',
          label: t('selection.export.start', 'Download'),
          variant: 'positive',
          onClick: start,
        },
      ]}
    >
      <div className="flex flex-col gap-3 text-sm min-w-[280px] max-w-md">
        {many && (
          <fieldset>
            <legend className="font-semibold mb-1">
              {t('selection.export.how', 'How')}
            </legend>
            <Radio
              name="export-zip"
              checked={zip}
              onChange={() => setZip(true)}
              label={t('selection.export.zip', 'As one ZIP file')}
              description={t(
                'selection.export.zip_description',
                'Recommended for many files'
              )}
            />
            <Radio
              name="export-zip"
              checked={!zip}
              onChange={() => setZip(false)}
              label={t('selection.export.single', 'As single files')}
              description={t(
                'selection.export.single_description',
                'The browser may ask whether to allow several downloads'
              )}
            />
          </fieldset>
        )}
        <fieldset>
          <legend className="font-semibold mb-1">
            {t('selection.export.format', 'Format')}
          </legend>
          <Radio
            name="export-format"
            checked={format === 'jpg'}
            onChange={() => setFormat('jpg')}
            label={t('selection.export.jpg', 'JPG')}
            description={t(
              'selection.export.jpg_description',
              'Opens everywhere: RAW and HEIC photos are converted, videos as MP4'
            )}
          />
          <Radio
            name="export-format"
            checked={format === 'original'}
            onChange={() => setFormat('original')}
            label={t('selection.export.original', 'Original file')}
            description={t(
              'selection.export.original_description',
              'The file exactly as it is stored'
            )}
          />
        </fieldset>
      </div>
    </Modal>
  )
}

export default ExportDialog
