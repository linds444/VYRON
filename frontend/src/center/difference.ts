/** Coarse luminance samples are kept only for one user-initiated operation. */
export function sample(video: HTMLVideoElement) {
  if (!video.videoWidth || !video.videoHeight)
    throw Error("Waiting for a screen frame");
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(video, 0, 0, 96, 54);
  const rgba = ctx.getImageData(0, 0, 96, 54).data;
  const gray = new Uint8Array(96 * 54);
  for (let i = 0; i < gray.length; i++)
    gray[i] = (rgba[i * 4] + rgba[i * 4 + 1] * 2 + rgba[i * 4 + 2]) / 4;
  return gray;
}
export function difference(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length || !a.length) throw Error("Invalid comparison");
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) >= 20) changed++;
  return changed / a.length;
}
