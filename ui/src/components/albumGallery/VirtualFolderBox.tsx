import React from 'react'
import { Link } from 'react-router-dom'
import { ProtectedImage } from '../photoGallery/ProtectedMedia'

type VirtualFolderBoxProps = {
  title: string
  link: string
  // A photo to show as cover; without one a folder icon is shown
  coverUrl?: string | null
}

/**
 * A box like an album box, for a folder that only exists in Photoview,
 * such as "Shared with me". It has nothing to load, so no placeholder.
 */
export const VirtualFolderBox = ({
  title,
  link,
  coverUrl,
}: VirtualFolderBoxProps) => (
  <Link
    to={link}
    className="inline-block text-center text-gray-900 dark:text-gray-200 mx-3 my-2 xs:h-60 xs:w-[220px]"
  >
    <div className="xs:w-[220px] xs:h-[220px] relative rounded-lg bg-gray-100 dark:bg-[#191c1f] flex items-center justify-center overflow-hidden">
      {coverUrl ? (
        <ProtectedImage
          className="object-cover object-center w-full h-full rounded-lg"
          src={coverUrl}
        />
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="w-24 h-24 fill-current text-gray-300 dark:text-gray-600"
          aria-hidden="true"
        >
          <path d="M10,4 L12,6 L20,6 C21.1,6 22,6.9 22,8 L22,18 C22,19.1 21.1,20 20,20 L4,20 C2.9,20 2,19.1 2,18 L2,6 C2,4.9 2.9,4 4,4 L10,4 Z M15,9 C13.9,9 13,9.9 13,11 C13,12.1 13.9,13 15,13 C16.1,13 17,12.1 17,11 C17,9.9 16.1,9 15,9 Z M15,14 C13,14 11,15 11,16 L11,17 L19,17 L19,16 C19,15 17,14 15,14 Z" />
        </svg>
      )}
    </div>
    <p className="whitespace-nowrap overflow-hidden overflow-ellipsis">
      {title}
    </p>
  </Link>
)
