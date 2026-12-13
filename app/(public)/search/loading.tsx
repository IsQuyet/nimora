import { Canvas } from '@/components/layout/canvas'
import { Skeleton } from '@/components/ui/skeleton'

export default function SearchLoading() {
  return (
    <Canvas>
      <main aria-busy="true" className="space-y-8">
        <Skeleton className="h-9 w-28 rounded-lg" />
        <div className="flex gap-2">
          <Skeleton className="h-9 flex-1 rounded-md" />
          <Skeleton className="h-9 w-20 rounded-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-16 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="space-y-2 py-4 first:pt-0">
              <Skeleton className="h-5 w-1/2 rounded-md" />
              <Skeleton className="h-4 w-full max-w-xl rounded-md" />
            </div>
          ))}
        </div>
      </main>
    </Canvas>
  )
}
