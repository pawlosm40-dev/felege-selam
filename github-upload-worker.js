// Cloudflare Worker. Settings > Variables:
//   GH_TOKEN (Secret)  fine-grained token, ONLY the video repo, Contents: read and write
//   GH_REPO            e.g. yourname/exam-videos   (must be PRIVATE)
//   ALLOWED_ORIGIN     e.g. https://yourname.github.io
export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, 'Access-Control-Allow-Methods': 'POST' };
    const out = (o, status = 200) => Response.json(o, { status, headers: cors });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST' || req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return out({ error: 'forbidden' }, 403);
    const name = new URL(req.url).searchParams.get('name') || '';
    if (!/^[\w-]{1,120}\.(webm|mp4)$/.test(name)) return out({ error: 'bad name' }, 400);
    if (+req.headers.get('Content-Length') > 3e6) return out({ error: 'too large' }, 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length > 3e6) return out({ error: 'too large' }, 413);

    const api = `https://api.github.com/repos/${env.GH_REPO}`;
    const headers = { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'exam-upload' };
    // never store students' videos in a public repository
    const repo = await fetch(api, { headers });
    if (!repo.ok || !(await repo.json()).private) return out({ error: 'repository must be private' }, 500);

    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const body = JSON.stringify({ message: `exam video ${name}`, content: btoa(bin) });
    // several students may upload at once, so retry on conflicts
    for (let t = 0; t < 4; t++) {
      const r = await fetch(`${api}/contents/exam-videos/${name}`, { method: 'PUT', headers, body });
      if (r.ok) return out({ url: (await r.json()).content.html_url });
      if (r.status !== 409) break;
      await new Promise(s => setTimeout(s, 700 * (t + 1) + Math.random() * 500));
    }
    return out({ error: 'upload failed' }, 502);
  }
};
