import Image from "next/image";

/** CoinGecko attribution: official symbol + "Data by CoinGecko", linked to the API page. */
export function CoinGeckoBadge({ className = "" }: { className?: string }) {
  return (
    <a className={`cg-badge ${className}`} href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
      <Image src="/coingecko.svg" alt="" width={16} height={16} unoptimized />
      Data by CoinGecko
    </a>
  );
}
