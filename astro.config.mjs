import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // La dirección pública: las vistas previas al compartir el enlace necesitan la URL completa de la imagen.
  site: 'https://tempo-kappa-six.vercel.app',
  // La página se prerenderiza; solo /api/* se ejecuta como función en Vercel.
  output: 'static',
  adapter: vercel(),
  integrations: [react()],
  // Tailwind solo da estilo a los componentes de shadcn/ui (src/components/ui); el resto usa tempo.css.
  vite: { plugins: [tailwindcss()] },
  devToolbar: { enabled: false },
});
