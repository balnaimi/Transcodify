# Security policy

## Supported versions

| Version        | Supported   |
| -------------- | ----------- |
| 1.0.x          | Yes         |
| Older releases | Best effort |

## Reporting a vulnerability

Please report security issues privately using GitHub's
[private vulnerability reporting](https://github.com/balnaimi/Transcodify/security/advisories/new).
Do not open a public issue for a vulnerability.

Include:

- A description of the issue and its impact.
- Steps to reproduce, or a proof of concept if one is available.
- The affected version and platform.
- Any suggested mitigation.

You can expect an initial acknowledgement as soon as practical, followed by an assessment and a
coordination plan for a fix and disclosure. Public disclosure is requested only after a fix is
released.

## Scope

In scope: the Electron application, preload bridge, IPC surface, update downloader, local media
protocol, packaged FFmpeg integration, and the site in `site/`.

Out of scope: vulnerabilities in FFmpeg or other upstream dependencies that have not been adapted
to affect Transcodify; reports about unsupported third-party builds; and social engineering.

## Design notes

- The renderer runs with context isolation, sandboxing, and Node integration disabled.
- Only HTTP(S) links are opened externally.
- Update downloads are compared with the published `.sha256` asset before being reported as ready.
- Transcodify does not collect telemetry and only contacts GitHub Releases for update checks.
