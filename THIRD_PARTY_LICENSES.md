# Third-Party Licenses & Attributions

Q Brief's own source code is licensed under the [MIT License](./LICENSE).
Q Brief also uses open-source third-party packages whose licenses and attribution requirements are documented below.

## Attribution Table

| Package | Usage | License | Copyright / Author |
| --- | --- | --- | --- |
| `@atlaskit/tokens` | Runtime (Design tokens / CSS variables) | Apache-2.0 + Atlassian Design System License | Atlassian Pty Ltd |
| `@fontsource-variable/inter` | Runtime (Bundled variable UI font) | SIL Open Font License 1.1 (OFL-1.1) | Rasmus Andersson / Fontsource Contributors |
| `react` | Runtime (UI library) | MIT | Meta Platforms, Inc. and affiliates |
| `react-dom` | Runtime (DOM renderer) | MIT | Meta Platforms, Inc. and affiliates |
| `zustand` | Runtime (State management) | MIT | Paul Henschel & Poimandres Contributors |
| `lucide-react` | Runtime (UI icons) | ISC | Lucide Contributors |
| `tailwindcss` | Build-time (Utility CSS compiler) | MIT | Tailwind Labs, Inc. |
| `vite` | Build-time (Bundler & dev server) | MIT | Evan You & Vite Contributors |
| `vitest` | Build-time (Unit test runner) | MIT | Anthony Fu & Vitest Contributors |
| `eslint` | Build-time (Linter) | MIT | OpenJS Foundation and other contributors |
| `prettier` | Build-time (Code formatter) | MIT | James Long and contributors |
| `typescript` | Build-time only (Type checker & compiler) | Apache-2.0 | Microsoft Corporation |

## Compliance Notes

### `@atlaskit/tokens` (Apache-2.0 + Atlassian Design System License)
- Direct package used: `@atlaskit/tokens` (Light and Dark CSS custom properties only; UI primitives are implemented locally in Q Brief).
- Used solely to align Q Brief's Light and Dark color/spacing/elevation tokens with Atlassian Cloud products that Q Brief integrates with.
- Q Brief does **not** bundle or redistribute Atlassian logos, product wordmarks, or proprietary Atlassian fonts (such as Charlie Sans or Atlassian Sans).
- All Apache-2.0 copyright, license, and NOTICE attributions are preserved in the distributed license file.

### `@fontsource-variable/inter` (SIL Open Font License 1.1)
- Bundled locally inside the extension so no external font requests are made at runtime (compliant with Manifest V3 CSP and zero-tracking privacy guarantees).
- The Inter font files are distributed unchanged under OFL-1.1, are not sold by themselves, and their copyright and OFL-1.1 license text are preserved in the distribution.

### MIT & ISC Packages
- `react`, `react-dom`, `zustand`, `tailwindcss`, `vite`, `vitest`, `eslint`, `prettier` (MIT) and `lucide-react` (ISC) copyright and permission notices are preserved in the distributed license file for all runtime dependencies.

### `typescript` (Apache 2.0 — Build-Time Only)
- `typescript` is used strictly during development and CI for static type-checking and compilation; no TypeScript compiler code is shipped in the runtime extension bundle.

## Chrome Web Store Bundle Distribution

When building Q Brief for release (`npm run build`), the build pipeline generates/copies a consolidated plain-text notice file at `dist/THIRD_PARTY_LICENSES.txt` containing the applicable copyright and license texts for all runtime dependencies (including Apache 2.0, OFL-1.1, MIT, and ISC notices).

This `dist/THIRD_PARTY_LICENSES.txt` file is packaged directly inside the Chrome Web Store release `.zip` archive so every distributed copy of Q Brief includes full third-party license attributions.
