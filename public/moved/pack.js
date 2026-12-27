// Turns what a browser saved into text that fits in an address, and back.
const through = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();

export async function pack(what) {
  const small = new Uint8Array(await through(JSON.stringify(what), new CompressionStream('deflate-raw')));
  let text = '';
  for (let i = 0; i < small.length; i += 8192) text += String.fromCharCode(...small.subarray(i, i + 8192));
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function unpack(text) {
  const small = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(await through(small, new DecompressionStream('deflate-raw'))));
}

/** What came along, and what's already here. Both lists of jobs are kept; otherwise what's already here wins. */
export function together(came, here) {
  if (!here) return came;
  const started = here.me && [here.me.name, here.me.resume, ...(here.me.work ?? [])].some(Boolean);
  return { ...came, ...here, me: started ? here.me : (came.me ?? here.me), jobs: { ...came.jobs, ...here.jobs } };
}
