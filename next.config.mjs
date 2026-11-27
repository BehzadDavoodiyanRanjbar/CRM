/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-hosted app: no telemetry, no external image/font hosts.
  poweredByHeader: false,
  serverExternalPackages: ['better-sqlite3', 'bcryptjs', 'exceljs', 'nodemailer', 'mssql', 'tedious'],
  async headers() {
    return [{ source: '/(.*)', headers: [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'same-origin' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000' }, // ignored over plain http
    ] }];
  },
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
};
export default nextConfig;
