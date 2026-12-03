# Portfolio

A personal portfolio built with Next.js, TypeScript, Tailwind CSS, and MDX. Includes work history, projects, writing, photo albums, and light/dark themes.

## Run locally

Requires Node.js 20+ and npm. No environment variables are required for the public
portfolio. The Motion dashboard reads publicly through server-only database configuration; see
[Motion setup](docs/motion.md).

```bash
git clone https://github.com/zubairatha/portfolio.git
cd portfolio
npm ci
npm run dev
```

Open http://localhost:3000.

The Motion dashboard is available at `/motion/` without login, including its
normalized activity data. Use `npm run dev` (or `npm run motion:dev`) and open
http://localhost:3000/motion/. Existing restricted database credentials stay in
ignored `.env.local`; the cache-invalidation token remains administrative only.
See [Motion](docs/motion.md) for data semantics and hosting acceptance.

## Customize

Replace the personal information and assets before publishing your copy:

- Introduction: `src/app/page.tsx`
- Experience and education: `src/data/experience.ts`
- Projects: `src/data/projects.ts` and `src/data/projectHighlights.ts`
- Navigation and branding: `src/components/SiteHeader.tsx`
- Social links: `src/components/SiteFooter.tsx`
- Page title, description, and icons: `src/app/layout.tsx` and `public/icon.jpeg`
- Colors and layout: `src/app/globals.css`
- Résumé: `public/documents/zubair-atha-resume.pdf`
- Photo albums: `src/data/albums.ts` and `public/photos/`
- Additional personal content: `src/app/about/page.tsx` and `content/posts/`

Album filenames are numbered in display order. Each photo has a `.jpg` original, a `.webp` display image, and a `-thumb.webp` thumbnail. Update their paths, dimensions, and alt text in `albums.ts`; `cover` is a zero-based index into the album's photos.

## Write a post

Create `content/posts/your-post.mdx`. The filename determines its URL: `/blog/your-post/`.

```mdx
---
title: "Post title"
date: "2026-01-01"
categories: ["Notes"]
excerpt: "A short description."
---

Your Markdown or MDX content goes here.
```

## Build and deploy

```bash
npm run lint
npm run build
```

Deploy with a supported Next.js Node runtime. Existing public pages are
prerendered where possible; the public Motion API uses server-only restricted readers.
Production deploys through OpenNext to the `zubairatha` Cloudflare Worker with
Hyperdrive and independent private source caches. Use Node 24 and
`npm run ci:cloudflare` for the complete validation/build pipeline; see
[production deployment](docs/deployment.md) for Git-connected build settings.
Static-only `out/` deployment cannot serve Motion. The existing `vercel.json` is a
legacy static configuration, not the deployment plan for this branch. No hosting
deployment is performed by a local build.

To preview the production build locally:

```bash
npm start
```

Open http://localhost:3000.

## License

[MIT](LICENSE).
