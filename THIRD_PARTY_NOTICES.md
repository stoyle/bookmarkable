# Third-party notices

The [MIT license](LICENSE) covers Bookmarkable's own code and documentation.
Third-party components retain their own licenses.

- **Instrument Sans and Instrument Serif** are distributed under the SIL Open
  Font License 1.1. The [Sans notice](static/fonts/Instrument-Sans-OFL.txt) and
  [Serif notice](static/fonts/Instrument-Serif-OFL.txt) ship alongside the
  fonts. Container builds include them in `/app/build/client/fonts/`.
- **HaGeZi Multi Light and TIF Mini domain lists** are distributed under
  [GPL-3.0](https://github.com/hagezi/dns-blocklists/blob/main/LICENSE).
  Container builds bundle the unmodified upstream text files and their license
  in `/app/build/domain-lists/`.
- **unpdf** includes Mozilla's [PDF.js](https://github.com/mozilla/pdf.js),
  distributed under the Apache License 2.0.

JavaScript dependencies and the tools and base components included in container
images are distributed under their respective licenses. See the dependency
lockfile and the upstream notices for each component.
