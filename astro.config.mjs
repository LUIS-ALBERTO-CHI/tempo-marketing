import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';

export default defineConfig({
  // La página se prerenderiza; solo /api/* se ejecuta como función en Vercel.
  output: 'static',
  adapter: vercel(),
  integrations: [react()],
  devToolbar: { enabled: false },
});
