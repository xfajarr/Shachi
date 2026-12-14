// Solana's JS libraries expect Node's Buffer in the browser.
import { Buffer } from "buffer";

if (typeof window !== "undefined") (globalThis as { Buffer?: typeof Buffer }).Buffer ??= Buffer;
