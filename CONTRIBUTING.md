# Contributing

Thanks for your interest in improving the SEO·GEO Platform! This guide covers local
setup, the checks every change must pass, and the project's hard rules.

> The source of truth for architecture and conventions is **[CLAUDE.md](CLAUDE.md)**.
> Read it before making non‑trivial changes.

## Local setup

```bash
git clone <your-fork-url>
cd SEO-GEO
cp .env.example .env.local      # then fill in values
npm install
npm run dev                     # http://localhost:3000
```

The app runs **without a database** — data is stored as JSON under `.data/`
(gitignored). AI and CMS credentials are entered in the UI and stored encrypted, so you
need a real `ENCRYPTION_KEY` in `.env.local` (`openssl rand -base64 32`).

To exercise scheduled publishing locally, also set `CRON_SECRET` and run the worker:

```bash
npm run worker
```

## Quality gates (must pass before a PR)

Run these checks before opening a PR:

```bash
npm run typecheck     # tsc --noEmit (strict; no `any` without justification)
npm run lint          # ESLint
npm test              # Vitest unit tests
npm run build         # Next.js production build
```

A change is not "done" until all four are green.

## Internationalization rule (strict)

The UI currently ships in Vietnamese (`vi`).

- **Never hardcode UI strings.** All user‑facing text goes through `t('key')`; the
  strings live in `src/messages/{locale}.json`.
- Keep UI strings in `src/messages/vi.json` and preserve ICU placeholders such as
  `{n}` and `{date}`.

## Code conventions

- **TypeScript strict.** Avoid `any` (annotate the reason if unavoidable).
- File names `kebab-case`, components `PascalCase`, functions `camelCase`.
- Keep side effects (AI calls, CMS calls, DB/file writes) **out of render components** —
  put them in `src/lib/**` or API routes.
- Validate every API input at the boundary with **Zod**; never trust the client.
- Force AI output through a **Zod schema** and parse it; do not trust free‑form output.
- UI: use **Shopify Polaris** components; icons are **SVG** (Polaris Icons / Lucide),
  never emoji or Unicode glyphs.

## Project layout

| Path | Purpose |
|------|---------|
| `src/app/[locale]/` | Polaris UI pages (per‑locale routing) |
| `src/app/api/` | REST API routes |
| `src/lib/ai/` | AI providers, prompts, schema‑validated parsing |
| `src/lib/seo` · `aeo` · `geo` | Scoring engines |
| `src/lib/cms/` | WordPress / Wix / Shopify adapters (one interface) |
| `src/lib/publish/` | Publish core + scheduled‑job runner |
| `src/lib/store/` · `data/` | File‑based storage (`.data/`) + repo abstraction |
| `src/messages/` | Vietnamese UI messages |
| `tests/` | Vitest unit tests |

## Pull requests

- Keep PRs focused; describe the change and how you tested it.
- Add/adjust tests for scoring, parsers, and CMS adapters (mock HTTP).
- If your change touches UI strings, update `src/messages/vi.json` in the same PR.
- Never commit secrets, `.env.local`, or anything under `.data/`.

## Security

Found a vulnerability? Please follow **[SECURITY.md](SECURITY.md)** — report privately,
do not open a public issue.

By contributing, you agree your contributions are licensed under the project's
[MIT License](LICENSE).
