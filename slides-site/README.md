# Slides site

A standalone, static website with the project's slide decks: the platform deck (17 slides), the CodeOrigin research deck (25 slides) and the CodeOrigin scrolling story. No backend; every number is a recorded result.

Live: https://changeguard-codeorigin-slides.vercel.app (`/platform`, `/codeorigin`, `/story`)

## Update it
The decks are copies of the ones in `services/frontend`. Edit them there, then:

```bash
cd slides-site
python scripts/sync.py        # copies decks, data and images in; removes links into the app; swaps live calls for recorded data
npm run build                 # check it builds
npx vercel deploy --prod --yes
```

`scripts/sync.py` is the single place that makes the copy static: links to the app's pages are removed, "exit" goes to this site's front page, and the two slides that asked the running stack (results, system check) read `src/codeorigin/api.js`, which holds the recorded values and says so on the slide.

## Run locally
```bash
npm install
npm run dev     # http://localhost:5190
```

## Notes
- `.vercel/` and `.env.local` (created by `vercel link`) are git-ignored and excluded from uploads by `.vercelignore`. Do not commit or share them.
- Vercel project: `iatespaghetti/changeguard-codeorigin-slides`. The unique per-deployment URLs are behind Vercel's deployment protection; use the main address above.
