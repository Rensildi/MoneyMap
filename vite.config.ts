import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const portable = mode === "portable";
  return {
    plugins: [
      react(),
      tailwindcss(),
      !portable &&
        VitePWA({
          registerType: "autoUpdate",
          includeAssets: ["icons/apple-touch-icon.png"],
          manifest: {
            name: "MoneyMap",
            short_name: "MoneyMap",
            description: "Track balances, spending and credit card limits.",
            theme_color: "#075949",
            background_color: "#f5f7f7",
            display: "standalone",
            scope: "/",
            start_url: "/",
            icons: [
              {
                src: "/icons/pwa-192x192.png",
                sizes: "192x192",
                type: "image/png",
              },
              {
                src: "/icons/pwa-512x512.png",
                sizes: "512x512",
                type: "image/png",
              },
              {
                src: "/icons/maskable-512x512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
              },
            ],
            shortcuts: [
              { name: "Transactions", url: "/#/transactions" },
              { name: "Accounts", url: "/#/accounts" },
            ],
          },
          workbox: {
            navigateFallback: "/index.html",
            globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
          },
        }),
    ],
    build: portable
      ? {
          outDir: "portable",
          copyPublicDir: false,
          assetsInlineLimit: 100000,
          cssCodeSplit: false,
          rolldownOptions: { output: { codeSplitting: false } },
        }
      : {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: "charts",
                    test: /node_modules\/(recharts|d3-|victory-|@reduxjs|redux|react-redux|immer|reselect|es-toolkit)/,
                  },
                  { name: "database", test: /node_modules\/@supabase/ },
                ],
              },
            },
          },
        },
  };
});
