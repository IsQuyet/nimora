import { Canvas } from '@/components/layout/canvas'
import { Skeleton } from '@/components/ui/skeleton'

export default function GalleryLoading() {
  return (
    <Canvas>
      <main aria-busy="true" className="space-y-10">
        <Skeleton className="h-9 w-32 rounded-lg" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="overflow-hidden rounded-2xl border border-border bg-card"
            >
              <Skeleton className="aspect-[4/3] w-full rounded-none" />
              <div className="space-y-2 border-t border-border/60 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-4 w-28 rounded-md" />
                  <Skeleton className="h-3.5 w-20 rounded-md" />
                </div>
                <Skeleton className="h-3.5 w-4/5 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </Canvas>
  )
}
