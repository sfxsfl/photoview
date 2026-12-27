import React, { useContext } from 'react'

import { ReactComponent as CloseIcon } from './icons/closeSidebarIcon.svg'
import { ReactComponent as PinIconOutline } from './icons/pinSidebarIconOutline.svg'
import { ReactComponent as PinIconFilled } from './icons/pinSidebarIconFilled.svg'
import { SidebarContext } from './Sidebar'

type SidebarHeaderProps = {
  title: string
  /** Extra buttons shown on the right side of the header, before the pin button */
  actions?: React.ReactNode
}

const SidebarHeader = ({ title, actions }: SidebarHeaderProps) => {
  const { updateSidebar, setPinned, pinned } = useContext(SidebarContext)

  const PinIcon = pinned ? PinIconFilled : PinIconOutline

  return (
    // stays at the top while the panel scrolls, so it can always be closed
    <div className="sticky top-0 z-10 p-2 flex items-center bg-white dark:bg-dark-bg2">
      <button
        className={`${pinned ? 'lg:hidden' : ''}`}
        title="Close sidebar"
        onClick={() => updateSidebar(null)}
      >
        <CloseIcon className="m-2 text-[#1F2021] dark:text-[#abadaf]" />
      </button>
      <span className="flex-grow -mt-1 ml-2">{title}</span>
      {actions}
      <button
        className="hidden lg:block"
        title="Pin sidebar"
        onClick={() => setPinned(!pinned)}
      >
        <PinIcon className="m-2 text-[#1F2021] dark:text-[#abadaf]" />
      </button>
    </div>
  )
}

export default SidebarHeader
