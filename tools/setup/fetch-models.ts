/**
 * Download every local model a live translation needs, at pinned revisions, each checked against its
 * SHA-256 before it is kept (the same list the Vercel build uses, tools/vercel/build.mjs):
 *
 *   - text detector   ogkalu/comic-text-and-bubble-detector (Apache-2.0)            ~11 MB
 *   - inpainting      andraniksargsyan/migan, MI-GAN (MIT)                            ~28 MB
 *   - crop OCR        genshiai-daichi/baberu-ocr v1.2 (Apache-2.0, Manga109-s data)  ~122 MB
 *
 *   npm run models
 *
 * Weights and vocabularies only: nothing executable is downloaded. Files already present with the right
 * hash are kept. The demo pages open without any of these; they are needed to translate new pages.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ROOT } from "@lt/server";

const OCR_REV = "b9868433dbda3ed9ba1357d008599ff4ada873d5";
/** [path under the project, Hugging Face repo, revision, file in the repo, SHA-256] */
const MODELS: Array<[string, string, string, string, string]> = [
  ["artifacts/comparator-models/detector-v4-s_int8.onnx", "ogkalu/comic-text-and-bubble-detector", "16e8a622f91fabc6b5b65c96d32d1183f8843546", "detector-v4-s_int8.onnx", "5fe9e4f576e49d4e7e8b0e029d6d3cdc252abd4694113e1cae120e62c931ea79"],
  ["models/inpaint/migan_pipeline_v2.onnx", "andraniksargsyan/migan", "406830d0fa60666da0071c342ad2fbc8f30c5c64", "migan_pipeline_v2.onnx", "6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b"],
  ...(
    [
      ["onnx/vision_int4.onnx", "1967ecef502e4c1e1e7c512ea0a2e06396b39ded87a8a9cc77bd7db2e981a361"],
      ["onnx/decoder_prefill_int8.onnx", "187a59cb61d3870f1f97c9eb027eb34ff19d023fba801cda113a13870be0b724"],
      ["onnx/decoder_step_int8.onnx", "46640b0b3db77f0f0eef660bbe5dc9126a5e0fb49eb2786b2edba7b0371d9769"],
      ["tokenizer/vocab.json", "681de4eb83154a397af49e2ddae4705041b12a22e16fe00860b829e889e5f47c"],
      ["LICENSE", "186332043e82fcfdbeb0b8e0e8d77b63d97ffa3dd9d91ccf7cef1377d8ab345b"],
    ] as const
  ).map(([f, h]): [string, string, string, string, string] => [`models/ocr/baberu/${OCR_REV}/${f}`, "genshiai-daichi/baberu-ocr", OCR_REV, f, h]),
];

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

for (const [dest, repo, rev, file, want] of MODELS) {
  const path = join(ROOT, dest);
  const have = await readFile(path).catch(() => undefined);
  if (have && sha(have) === want) {
    console.log(`ok       ${dest}`);
    continue;
  }
  process.stdout.write(`download ${repo}/${file} … `);
  const res = await fetch(`https://huggingface.co/${repo}/resolve/${rev}/${file}`);
  if (!res.ok) throw new Error(`${repo}/${file}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (sha(bytes) !== want) throw new Error(`${repo}/${file}: checksum mismatch, not saved`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
  console.log(`${(bytes.length / 1e6).toFixed(1)} MB, checksum ok`);
}
console.log("Models ready. Restart the server (npm start) so it loads them.");
