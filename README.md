# Built for Chaos

Cinematic off-road site. Vite, React, CSS and Three.js. It is fully static, with no backend.

## Run it

With Docker Desktop running, the dev container serves the site at http://localhost:5173:

```
docker start chaos-dev
docker stop chaos-dev
```

With Node 22 or later instead: `npm install`, then `npm run dev`. If `node_modules` was installed by the Linux container, delete it first.

## Edit it

- `src/config.js`: brand name, contact email, trucks, specs and gallery captions
- `src/styles.css`: colours and layout
- `src/three/`: trucks, explosion and scenes
- `public/gallery/`: stills rendered from the 3D scene. Replace them with real photos under the same names.

The brand, trucks and specs are fictional. The contact email is set in `src/config.js`. The contact form opens the visitor's email app, because there is no server.

## Deploy on Cloudflare Pages

Connect the GitHub repository in Cloudflare Pages and use:

- Build command: `npm run build`
- Output directory: `dist`
- Node version: read from `.node-version`

No environment variables or secrets are needed. After that, each push to the production branch deploys automatically.
