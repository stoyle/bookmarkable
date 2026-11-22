export const importMaxBytes = 5 * 1024 * 1024;
export const importMaxEntries = 25_000;
export const importSizeError = "Choose a file no larger than 5 MB.";

export const bookmarkFileAccept = ".json,.xml,.html,.htm,.txt";
export const bookmarkFileTypeError =
  "Choose a bookmark file ending in .json, .xml, .html, .htm, or .txt.";

export const opmlFileAccept = ".opml,.xml";
const opmlMaxBytes = 512 * 1024;

export function acceptsImportFile(name: string, accept: string) {
  const extension = /\.[^.]+$/.exec(name.toLowerCase())?.[0];
  return extension !== undefined && accept.split(",").includes(extension);
}

export function opmlFileError(file: Pick<File, "name" | "size">) {
  if (!acceptsImportFile(file.name, opmlFileAccept)) {
    return {
      status: 400,
      message: "Choose an OPML file ending in .opml or .xml.",
    } as const;
  }
  if (file.size > opmlMaxBytes) {
    return {
      status: 413,
      message: "Choose an OPML file no larger than 512 KiB.",
    } as const;
  }
  if (!file.size) {
    return { status: 400, message: "The OPML file is empty." } as const;
  }
}
