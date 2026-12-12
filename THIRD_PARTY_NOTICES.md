# Third-party notices

The [MIT license](LICENSE) covers Bookmarkable's own code and documentation.
Third-party components retain their own licenses.

- **Bundled JavaScript** notices are generated from the modules Vite includes in
  each production build. Keep both `build/client/third-party-licenses.md` and
  `build/server/third-party-licenses.md` with their bundles. Browser notices are
  served at `/third-party-licenses.md`. External server packages retain their
  notices in `node_modules`.
- **Instrument Sans and Instrument Serif** are distributed under the SIL Open
  Font License 1.1. The [Sans notice](static/fonts/Instrument-Sans-OFL.txt) and
  [Serif notice](static/fonts/Instrument-Serif-OFL.txt) ship alongside the
  fonts. Container builds include them in `/app/build/client/fonts/`.
- **HaGeZi Multi Light and TIF Mini domain lists** are distributed under
  [GPL-3.0](https://github.com/hagezi/dns-blocklists/blob/main/LICENSE).
  Container builds bundle the unmodified upstream text files and their license
  in `/app/build/domain-lists/`.
- **unpdf** includes Mozilla's [PDF.js](https://github.com/mozilla/pdf.js),
  distributed under the Apache License 2.0. See
  `node_modules/unpdf/dist/licenses/` for PDF.js and its bundled components.

JavaScript dependencies and the tools and base components included in container
images are distributed under their respective licenses. See the dependency
lockfile and the upstream notices for each component.

## SVG sources

The interface icons are inline paths in [Icon.svelte](src/lib/Icon.svelte),
introduced in `bcaadf0` and extended over time. The
[brand component](src/lib/BrandMark.svelte) and favicon use the same
[book and ribbon paths](src/lib/brand-mark.ts) introduced in `25152ea`. The
repository history identifies no upstream icon pack for these paths. Document
the source and license here when adding or adapting third-party artwork.
