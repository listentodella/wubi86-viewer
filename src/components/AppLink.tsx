import type { ComponentProps } from 'react'
import { isPlainClick, searchHref } from '../lib/navigation'

type Props = Omit<ComponentProps<'a'>, 'onClick'> & { onNavigate: () => void }

/** Preserve native links (middle/modifier click, copy URL, context menu). */
export function AppLink({ onNavigate, ...props }: Props) {
  return <a {...props} onClick={(event) => {
    if (event.defaultPrevented || !isPlainClick(event) || props.download !== undefined || (props.target && props.target !== '_self')) return
    event.preventDefault()
    onNavigate()
  }} />
}

export function SearchLink({ query, onSearch, ...props }: Omit<Props, 'href' | 'onNavigate'> & { query: string; onSearch: (q: string) => void }) {
  return <AppLink {...props} href={searchHref(query)} onNavigate={() => onSearch(query)} />
}
