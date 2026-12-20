import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              priority: 30,
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "vendor-mui",
              priority: 25,
              test: /node_modules[\\/](@mui|@emotion|dayjs)[\\/]/,
            },
            {
              name: "vendor-katex",
              priority: 22,
              test: /node_modules[\\/]katex[\\/]/,
            },
            {
              name: "vendor-highlight",
              priority: 21,
              test: /node_modules[\\/](highlight\.js|lowlight)[\\/]/,
            },
            {
              name: "vendor-markdown",
              priority: 20,
              test: /node_modules[\\/](react-markdown|remark-|rehype-|unified|mdast|hast|micromark|vfile|unist)/,
            },
            {
              name: "vendor-icons",
              priority: 15,
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
});
