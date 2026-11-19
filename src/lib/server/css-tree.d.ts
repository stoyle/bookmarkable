declare module "css-tree" {
  interface CssNode {
    type: string;
    name?: string;
    value?: string;
    prelude?: CssNode | null;
    children?: CssList;
  }

  interface CssItem {
    data: CssNode;
  }

  interface CssList {
    toArray(): CssNode[];
    remove(item: CssItem): void;
  }

  export function parse(
    source: string,
    options: {
      context: "stylesheet" | "declarationList";
      parseCustomProperty: boolean;
    },
  ): CssNode;
  export function generate(node: CssNode): string;
  export function walk(
    tree: CssNode,
    options: {
      enter(
        this: { atrule?: CssNode; function?: CssNode; skip: symbol },
        node: CssNode,
        item: CssItem | null,
        list: CssList | null,
      ): void | symbol;
    },
  ): void;
}
