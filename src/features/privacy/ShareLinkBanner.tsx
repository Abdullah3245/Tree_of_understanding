// src/features/privacy/ShareLinkBanner.tsx — explains a `?share=` link honestly (plan 50 §6, PLAN D13).
// On the map route (and Home for a map that is not here). Renders nothing without a share parameter. The X removes
// `share=` from the address with a replace.
import { Info, Unlink } from 'lucide-react'
import { useParams, useSearchParams } from 'react-router'
import { Banner } from '@/components/ui/banner'
import type { Id } from '@/lib/model/types'
import { readShareLink } from '@/lib/privacy/share'
import { selectView, useAppStore } from '@/lib/store'
import { SHARE_COPY } from '@/features/privacy/copy'

export interface ShareLinkBannerProps {
  /** Defaults to the route's `:mapId`. */
  mapId?: Id
  className?: string
}

export function ShareLinkBanner({ mapId, className }: ShareLinkBannerProps) {
  const params = useParams()
  const [search, setSearch] = useSearchParams()
  const id = mapId ?? params.mapId
  const token = search.get('share')
  const state = useAppStore((s) => readShareLink(selectView(s).mapById, id, token))
  if (state === 'none') return null
  const dismiss = () =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('share')
        return next
      },
      { replace: true },
    )
  const text =
    state === 'ok'
      ? SHARE_COPY.banner.ok
      : state === 'off'
        ? SHARE_COPY.banner.off
        : state === 'stale'
          ? SHARE_COPY.banner.stale
          : SHARE_COPY.banner.notHere
  return (
    <Banner
      data-share-state={state}
      tone={state === 'ok' || state === 'not-here' ? 'info' : 'warning'}
      icon={state === 'ok' || state === 'not-here' ? Info : Unlink}
      onDismiss={dismiss}
      dismissLabel={SHARE_COPY.banner.dismiss}
      className={className}
    >
      {text}
    </Banner>
  )
}
