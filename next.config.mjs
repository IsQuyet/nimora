/** @type {import('next').NextConfig} */
const allowedDevOrigins = process.env.ALLOWED_DEV_ORIGINS
  ?.split(',')
  .map(origin => origin.trim())
  .filter(Boolean)

const nextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  ...(process.env.NEXT_STANDALONE === '1' ? { output: 'standalone' } : {}),
  serverExternalPackages: ['@electric-sql/pglite'],
  ...(allowedDevOrigins?.length ? { allowedDevOrigins } : {}),
  experimental: {
    turbopackGc: true,
    serverActions: {
      bodySizeLimit: 6 * 1024 * 1024,
    },
  },
};

export default nextConfig;
