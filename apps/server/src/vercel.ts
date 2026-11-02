/**
 * Vercel Function entry (bundled by tools/vercel/build.mjs into .vercel/output/functions/api.func).
 * The bundle sits next to the models it needs; share mode is always on, state goes to the store
 * (Upstash Redis when linked, else /tmp of this instance) and images stay in memory.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
process.env.LT_ROOT ??= here;
process.env.PRIVATE_DIR ??= "/tmp/lt-private";
process.env.DEMO_PACK_DIR ??= join(here, "demo-pack");
process.env.SHARE_MODE = "1";
// One shared CPU, no GPU: MI-GAN only (LaMa is ~5 s a hole on a CPU), no second detector.
process.env.INPAINT_ENGINE ??= "migan";
process.env.DETECT_CTD ??= "0";
process.env.OCR_WORKERS ??= "1";

const { getRequestListener } = await import("@hono/node-server");
const { app } = await import("./app");
const { loadDetector } = await import("./detector");
const { loadOcr } = await import("./ocr");
const { warmInpainters } = await import("./inpaint");

// Load the models while the first request is on its way (a cold start), not on the first page.
void loadDetector().catch((e) => console.error("detector:", (e as Error).message));
void loadOcr().catch((e) => console.warn("OCR not loaded, pages are read from the image:", (e as Error).message));
void warmInpainters().catch((e) => console.error("inpainter:", (e as Error).message));

export default getRequestListener(app.fetch);
