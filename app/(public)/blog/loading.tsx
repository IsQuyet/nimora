import { Canvas } from '@/components/layout/canvas'
import { Skeleton } from '@/components/ui/skeleton'

export default function BlogLoading() {
  return (
    <Canvas>
      <main aria-busy="true" className="space-y-10">
        <div className="space-y-3">
          <Skeleton className="h-9 w-36 rounded-lg" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-3 py-6 first:pt-0">
              <div className="flex items-baseline justify-between gap-4">
                <Skeleton className="h-6 w-2/3 max-w-md rounded-md" />
                <Skeleton className="h-4 w-24 shrink-0 rounded-md" />
              </div>
              <Skeleton className="h-4 w-full max-w-2xl rounded-md" />
              <div className="flex gap-2">
                <Skeleton className="h-5 w-14 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </Canvas>
  )
}
