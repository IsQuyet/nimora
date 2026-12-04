import { ImageResponse } from 'next/og'

export const size = {
  width: 180,
  height: 180,
}

export const contentType = 'image/png'

const NIMORA_MARK_PATH =
  'M32 5.1A29 29 0 0 1 51.3333 55.7154L38.4444 43.7667V22.2852Q38.4444 19.063 35.2222 20.137L19.1111 25.5074Q16.963 26.5815 16.963 28.7296L16.963 58.8969A29 29 0 0 1 32 5.1Z'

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
