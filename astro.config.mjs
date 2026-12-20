import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://autoquoteservice.com.au',
  base: '/',
  output: 'static',
  outDir: './dist',
  integrations: [svelte()],
});
