import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://autoquote.digitalworldau.com',
  base: '/',
  output: 'static',
  outDir: './dist',
  integrations: [svelte()],
});
