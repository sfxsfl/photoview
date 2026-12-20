import { gql, InMemoryCache } from '@apollo/client'
import client from './apolloClient'

const FACES = gql`
  query faces($id: ID!, $limit: Int!, $offset: Int!) {
    faceGroup(id: $id) {
      id
      imageFaces(paginate: { limit: $limit, offset: $offset }) {
        id
      }
    }
  }
`

const faces = (ids: string[]) => ({
  faceGroup: {
    __typename: 'FaceGroup',
    id: '1',
    imageFaces: ids.map(id => ({ __typename: 'ImageFace', id })),
  },
})

const read = (cache: InMemoryCache, limit: number) =>
  cache
    .readQuery<ReturnType<typeof faces>>({
      query: FACES,
      variables: { id: '1', limit, offset: 0 },
    })
    ?.faceGroup.imageFaces.map(f => f.id)

describe('paginated lists in the cache', () => {
  const cache = client.cache as InMemoryCache
  beforeEach(() => cache.reset())

  test('appends further pages, and a reloaded first page drops stale entries', () => {
    const write = (ids: string[], offset: number) =>
      cache.writeQuery({
        query: FACES,
        variables: { id: '1', limit: 2, offset },
        data: faces(ids),
      })

    write(['a', 'b'], 0)
    write(['c', 'd'], 2)
    expect(read(cache, 2)).toEqual(['a', 'b', 'c', 'd'])

    // two photos were removed from the person: the list is loaded again
    write(['a', 'c'], 0)
    expect(read(cache, 2)).toEqual(['a', 'c'])
  })

  test('a one-face preview does not replace the full list', () => {
    cache.writeQuery({
      query: FACES,
      variables: { id: '1', limit: 200, offset: 0 },
      data: faces(['a', 'b', 'c']),
    })
    cache.writeQuery({
      query: FACES,
      variables: { id: '1', limit: 1, offset: 0 },
      data: faces(['a']),
    })

    expect(read(cache, 200)).toEqual(['a', 'b', 'c'])
    expect(read(cache, 1)).toEqual(['a'])
  })
})
