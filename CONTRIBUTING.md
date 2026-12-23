# Contributing to Transcodify

Thanks for taking the time to improve Transcodify. Contributions are welcome through GitHub issues
and pull requests.

## Ground rules

- Write code, comments, commit messages, documentation, and tests in English.
- Keep the interface available in English and Arabic. New user-facing copy belongs in both locale
  resources (`src/renderer/src/locales/en.json` and `ar.json`); Arabic must not be hardcoded in a
  component.
- Do not add telemetry, cloud processing, or network calls unrelated to the documented update
  check.
- Never commit tokens, signing keys, private media, or downloaded FFmpeg binaries.

## Local setup

Requirements: Node.js 22 or later, npm, and (for a bundled engine) network access while fetching
FFmpeg.

```bash
npm ci
npm run fetch:ffmpeg
npm run dev
```

The app falls back to a system FFmpeg when the bundled engine has not been staged.

## Checks before a pull request

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:coverage
```

Engine and visual checks are optional but useful for changes that touch encoding or layout:

```bash
npm run test:engine
npm run test:visual
```

`npm run test:visual:update` refreshes the committed references only when an intentional visual
change has been reviewed.

## Pull requests

- Keep each pull request focused. Describe the user-visible change and mention any follow-up work.
- Add tests for behavior changes and update `CHANGELOG.md` under `[Unreleased]`.
- Use conventional commit subjects such as `feat(player): ...` or `fix(output): ...`.
- Make sure the English and Arabic locale files still share the same keys.
- Do not include generated build output (`out/`, `release/`, coverage, or downloaded FFmpeg files).

## Reporting bugs and ideas

Use the issue templates. For security reports, follow [`SECURITY.md`](SECURITY.md) instead of
opening a public issue.

By contributing, you agree that your contribution is licensed under the project license
(GPL-3.0-or-later).
