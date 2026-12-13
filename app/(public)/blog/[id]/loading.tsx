import { Canvas } from '@/components/layout/canvas'
import { Panes } from '@/components/layout/panes'
import { Skeleton } from '@/components/ui/skeleton'

export default function BlogPostLoading() {
  return (
    <Canvas>
      <Panes
        split="reading"
        hideSideOnMobile
        side={
          <div className="space-y-3" aria-hidden="true">
            <Skeleton className="h-4 w-16 rounded-md" />
            <div className="space-y-2 border-l border-border pl-3">
              <Skeleton className="h-4 w-32 rounded-md" />
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-4 w-36 rounded-md" />
              <Skeleton className="h-4 w-24 rounded-md" />
            </div>
          </div>
        }
      >
        <article aria-busy="true" className="space-y-8">
          <header className="space-y-4">
            <Skeleton className="h-10 w-4/5 rounded-lg" />
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
          </header>

          <div className="space-y-4">
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-11/12 rounded-md" />
            <Skeleton className="h-4 w-4/5 rounded-md" />
            <Skeleton className="h-44 w-full rounded-xl" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-10/12 rounded-md" />
            <Skeleton className="h-4 w-3/4 rounded-md" />
          </div>
        </article>
      </Panes>
    </Canvas>
  )
}
