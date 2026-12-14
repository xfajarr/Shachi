import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [reactRouter()],
  resolve: { tsconfigPaths: true, dedupe: ["@solana/wallet-adapter-react", "react", "react-dom"] },
  // one copy of the wallet context for the app and the wallet button
  optimizeDeps: { include: ["@solana/wallet-adapter-react", "@solana/wallet-adapter-react-ui", "@solana/web3.js", "@coral-xyz/anchor", "buffer"] },
});
