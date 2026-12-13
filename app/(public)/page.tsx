import { Canvas } from '@/components/layout/canvas'
import { getHomepageData } from '@/modules/site/server/home'
import { DatabaseNotConfiguredNotice } from '@/modules/site/ui/database-notice'
import { HomeContent } from '@/modules/site/ui/home-content'

export default async function HomePage() {
  const data = await getHomepageData()

  return (
    <Canvas>
      {data ? <HomeContent data={data} /> : <DatabaseNotConfiguredNotice />}
    </Canvas>
  )
}
