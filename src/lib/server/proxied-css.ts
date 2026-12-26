/// <reference path="./css-tree.d.ts" />
import {
  type CssItem,
  type CssList,
  type CssNode,
  generate,
  parse,
  walk,
} from "css-tree";

type Asset = "image" | "font";
export type DirectAsset = Asset | "style";

export function filterDirectCss(
  source: string,
  filter: (url: string, kind: DirectAsset) => string | null,
  inline = false,
) {
  try {
    const tree = parse(source, {
      context: inline ? "declarationList" : "stylesheet",
      parseCustomProperty: true,
    });
    walk(tree, {
      enter(node, item, list) {
        if (node.type === "Atrule" && node.name?.toLowerCase() === "import") {
          const url = node.prelude?.children?.toArray()[0];
          const allowed = url?.value && filter(url.value, "style");
          if (allowed && url) url.value = allowed;
          else if (item && list) list.remove(item);
          return this.skip;
        }
        if (this.atrule?.name?.toLowerCase() === "namespace") return;
        if (
          node.type === "Url" ||
          (node.type === "String" &&
            /^(?:-webkit-)?image-set$/i.test(this.function?.name ?? ""))
        ) {
          if (!node.value || node.value.startsWith("#")) return;
          const kind =
            this.atrule?.name?.toLowerCase() === "font-face" ? "font" : "image";
          node.value = filter(node.value, kind) ?? "data:,";
        }
      },
    });
    return generate(tree).replaceAll("<", "\\3c ");
  } catch {
    return "";
  }
}
export interface CssAssets {
  embed(value: string, base: string, kind: Asset): Promise<string | null>;
  stylesheet(
    value: string,
    base: string,
  ): Promise<{ css: string; url: string } | null>;
}

export async function proxyCss(
  source: string,
  base: string,
  assets: CssAssets,
  inline = false,
  ancestry = new Set<string>(),
): Promise<string> {
  const imports: { item: CssItem; list: CssList; rules: CssNode[] }[] = [];
  const urls: { node: CssNode; kind: Asset }[] = [];
  let tree: CssNode;
  try {
    tree = parse(source, {
      context: inline ? "declarationList" : "stylesheet",
      parseCustomProperty: true,
    });
    walk(tree, {
      enter(node, item, list) {
        if (
          node.type === "Atrule" &&
          node.name?.toLowerCase() === "import" &&
          item &&
          list
        ) {
          imports.push({
            item,
            list,
            rules: node.prelude?.children?.toArray() ?? [],
          });
          return this.skip;
        }
        if (this.atrule?.name?.toLowerCase() === "namespace") return;
        if (
          node.type === "Url" ||
          (node.type === "String" &&
            /^(?:-webkit-)?image-set$/i.test(this.function?.name ?? ""))
        ) {
          urls.push({
            node,
            kind:
              this.atrule?.name?.toLowerCase() === "font-face"
                ? "font"
                : "image",
          });
        }
      },
    });
  } catch {
    return "";
  }

  const importWork = imports.map(
    async ({ item, list, rules: [url, ...conditions] }) => {
      const supported = conditions.every(
        ({ type, name }) =>
          type === "MediaQueryList" ||
          (type === "Identifier" && name === "layer") ||
          (type === "Function" && (name === "layer" || name === "supports")),
      );
      const sheet =
        supported && ancestry.size < 4 && url?.value
          ? await assets.stylesheet(url.value, base)
          : null;
      if (!sheet || ancestry.has(sheet.url)) {
        list.remove(item);
        return;
      }
      let css = await proxyCss(
        sheet.css,
        sheet.url,
        assets,
        false,
        new Set([...ancestry, sheet.url]),
      );
      for (const condition of conditions.toReversed()) {
        const contents =
          condition.children?.toArray().map(generate).join("") ?? "";
        if (condition.type === "MediaQueryList") {
          css = `@media ${generate(condition)}{${css}}`;
        } else if (condition.name === "layer") {
          css = `@layer ${contents}{${css}}`;
        } else css = `@supports (${contents}){${css}}`;
      }
      item.data = { type: "Raw", value: css };
    },
  );
  const assetWork = urls.map(async ({ node, kind }) => {
    if (!node.value || node.value.startsWith("#")) return;
    node.value = (await assets.embed(node.value, base, kind)) ?? "data:,";
  });
  await Promise.all([...importWork, ...assetWork]);
  return generate(tree).replaceAll("<", "\\3c ");
}
