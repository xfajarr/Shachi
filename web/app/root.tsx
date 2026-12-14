import "./polyfills";
import { useMemo } from "react";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import type { Route } from "./+types/root";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./app.css";

// browsers talk to public devnet; the server's RPC key (SOLANA_RPC_URL) never reaches the client
const CLIENT_RPC = "https://api.devnet.solana.com";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/icon.png", type: "image/png" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;700;800&display=swap" },
];

export const meta: Route.MetaFunction = () => [
  { title: "Shachi" },
  { name: "description", content: "Bet on which coin climbs the CoinGecko leaderboard. You only risk your stake." },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0a0908" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  // Wallet Standard wallets (Phantom, Solflare, Backpack) register themselves; no adapters to list
  const wallets = useMemo(() => [], []);
  return (
    <ConnectionProvider endpoint={CLIENT_RPC}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <Outlet />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main className="page narrow">
      <h1>{notFound ? "Nothing swims here" : "Something broke"}</h1>
      <p className="muted">{notFound ? "That page doesn't exist." : error instanceof Error ? error.message : "Unexpected error."}</p>
      <a className="btn" href="/races">Back to the races</a>
    </main>
  );
}
