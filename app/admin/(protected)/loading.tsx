import { Canvas } from '@/components/layout/canvas'
import { Skeleton } from '@/components/ui/skeleton'

export default function AdminProtectedLoading() {
  return (
    <Canvas>
      <main aria-busy="true" className="space-y-8">
        <div className="space-y-2.5">
          <Skeleton className="h-8 w-44 rounded-lg" />
          <Skeleton className="h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="space-y-3 rounded-2xl border p-5">
              <Skeleton className="h-4 w-24 rounded-md" />
              <Skeleton className="h-7 w-16 rounded-md" />
              <Skeleton className="h-3.5 w-36 rounded-md" />
            </div>
          ))}
        </div>
        <div className="space-y-4 rounded-2xl border p-5">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-24 w-full rounded-md" />
        </div>
      </main>
    </Canvas>
  )
}
