# Changelog

All notable changes to **Workflow Studio for GitHub** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2026-12-20

### Changed
- Renamed display title to **Workflow Studio for GitHub** and added an explicit independent-project trademark disclaimer for full brand-policy compliance.
- Upgraded CI release workflow to Trusted Publishing OIDC (`@vscode/vsce@^4.1.1` with `--oidc`).

## [0.1.0] - 2026-12-20

### Added
- **Guided Setup Wizards**: Step-by-step interactive wizards for beginners and teams:
  - **CI Pipeline Wizard**: Auto-detects project type and scaffolds CI workflows across 8 languages/runtimes (Node.js, Python, Go, Java Maven, Java Gradle, .NET, Rust, Docker-only) with configurable steps, matrix versions, triggers, and caching.
  - **CD Pipeline Wizard**: Generates deployment workflows for 8 targets (GitHub Pages, GitHub Container Registry / GHCR, Docker Hub, AWS S3, Azure Web App, Vercel, Netlify, SSH) with staging/production environments and approval gates.
  - **Agentic Workflow (`gh-aw`) Wizard**: Guided setup for AI-assisted repository workflows supporting Copilot, Claude, Codex, and Gemini engines with fine-grained permission presets.
  - **Branch Protection Wizard**: One-click ruleset presets (**Solo**, **Team**, **Strict**) with plain-language explanations.
  - **Secrets Setup Wizard**: Guided walkthrough for creating repository or environment secrets with direct documentation links.
- **Beginner-Friendly Settings & Presets**: Plain-language setting cards, helpful tooltips, Solo / Team / Strict branch protection ruleset presets, and one-click **Missing Secrets** lint fixes directly from workflow references.
- **English & Turkish Localization (i18n / NLS)**: Full bilingual support across commands, sidebar views, extension manifest (`package.nls.json` / `package.nls.tr.json`), and webview UIs.
- **Visual Actions & `gh-aw` Editors**: Visual editors for `.github/workflows/*.yml` / `.yaml` Actions workflows and `.github/workflows/*.md` agentic workflows with `.lock.yml` compilation and audit support.
- **Runs & Live Logs**: Browse workflow runs in the sidebar, dispatch workflows manually, inspect step logs, rerun jobs, and cancel active runs.
- **Missing Secrets Lint**: Automatically detects `${{ secrets.NAME }}` references in workflows that are not configured in the repository or target environment.
- **Integrated Dashboard**: Unified overview showing `gh` / `gh-aw` installation and auth status, detected repository slug, workflow counts, quick wizard launchers, and the latest workflow runs.
- **Publishing & Release Assets**: Added 128x128 PNG extension icon (`resources/icon.png`), MIT `LICENSE`, GitHub Actions release workflow (`.github/workflows/release.yml`), and bilingual publishing guide (`docs/PUBLISHING.md`).

## [0.0.1] - 2026-12-19

### Added
- Initial prototype with foundational sidebar tree views, `gh` CLI wrapper, basic Actions/Agentic workflow inspection, and prototype Dashboard/Settings panels.
