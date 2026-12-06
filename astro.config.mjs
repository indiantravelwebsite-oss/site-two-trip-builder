// @ts-check
import { defineConfig, envField } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  compressHTML: true,
  devToolbar: { enabled: false },
  // Temporary: Cloudflare Quick Tunnel hostnames for design review of the local preview. Remove when review ends.
  server: { allowedHosts: ['.trycloudflare.com'] },
  vite: { preview: { allowedHosts: ['.trycloudflare.com'] }, server: { allowedHosts: ['.trycloudflare.com'] } },
  env: {
    schema: {
      // Neon connection string. Catalogue reads + trip-request inserts. Server only, never shipped to the client.
      // When absent: the catalogue comes from src/data/*.snapshot.json and the intake answers 503 honestly.
      DATABASE_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      // "test" marks a non-production intake (isolated database); responses carry it so the UI can label test runs.
      INTAKE_ENV: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
});
