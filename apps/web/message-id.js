// Filmora adaptation for libav-wasm 0.8.22 worker message IDs on LAN HTTP.
function filmoraMessageId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return Array.from(b, (x,i) => ([4,6,8,10].includes(i) ? '-' : '') + x.toString(16).padStart(2,'0')).join('');
}
