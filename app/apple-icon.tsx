import { ImageResponse } from 'next/og'

export const size = {
  width: 180,
  height: 180,
}

export const contentType = 'image/png'

const NIMORA_MARK_PATH =
  'M32 5A27 27 0 0 1 50 52.1246L38 41V21Q38 18 35 19L20 24Q18 25 18 27L18 55.0868A27 27 0 0 1 32 5Z'

/** 静态生成 180×180 Apple Touch Icon（iOS/macOS 主屏与书签图标），构建期预渲染零运行开销。 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#18181b',
        }}
      >
        <svg width="124" height="124" viewBox="0 0 64 64" fill="none">
          <path d={NIMORA_MARK_PATH} fill="#fafafa" />
        </svg>
      </div>
    ),
    { ...size },
  )
}
