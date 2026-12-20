import React from 'react'
import { AlbumBox, AlbumBoxAlbum } from './AlbumBox'
import AlbumListRow from './AlbumListRow'
import AlbumViewToggle from './AlbumViewToggle'
import { useAlbumViewMode } from './albumViewMode'

type AlbumBoxesProps = {
  error?: Error
  albums?: AlbumBoxAlbum[]
  getCustomLink?(albumID: string): string
}

const AlbumBoxes = ({ error, albums, getCustomLink }: AlbumBoxesProps) => {
  const [mode] = useAlbumViewMode()

  if (error) return <div>Error {error.message}</div>

  const Item = mode === 'list' ? AlbumListRow : AlbumBox

  let albumElements = []

  if (albums !== undefined) {
    albumElements = albums.map(album => (
      <Item
        key={album.id}
        album={album}
        customLink={getCustomLink ? getCustomLink(album.id) : undefined}
      />
    ))
  } else {
    for (let i = 0; i < 4; i++) {
      albumElements.push(<Item key={i} />)
    }
  }

  return (
    <div className="my-6">
      <div className="flex justify-end mb-2">
        <AlbumViewToggle />
      </div>
      {mode === 'list' ? (
        <div className="flex flex-col gap-3 max-w-4xl">{albumElements}</div>
      ) : (
        <div className="-mx-3">{albumElements}</div>
      )}
    </div>
  )
}

export default AlbumBoxes
