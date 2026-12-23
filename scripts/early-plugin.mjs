/* global document, location */
/**
 * The first page a person opens needs its own code and its language, but the browser learns of them
 * only after the main script has run. This puts a few lines into index.html that ask for them at once,
 * by the address of the page.
 */
const PAGES = { "": "Home", catalog: "Catalog", "catalog/": "Shelf", basket: "Box", order: "Order", account: "Account" };
/** The largest picture of the home page: on a phone and on a wide screen. */
const PICTURES = { "iv_h.webp": "(max-width: 760px)", "iv.webp": "(min-width: 761px)" };

function script(pages, langs, pictures) {
  const [, lang, page = "", more] = location.pathname.split("/");
  if (!langs[lang]) return;
  const add = (attrs) => document.head.append(Object.assign(document.createElement("link"), attrs));
  for (const href of new Set([...langs[lang], ...(pages[more && page === "catalog" ? "catalog/" : page] ?? [])])) add({ rel: "modulepreload", href });
  if (!page) for (const [href, media] of pictures) add({ rel: "preload", as: "image", href, media });
}

export default function earlyPlugin() {
  return {
    name: "medicare-early",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        if (!bundle) return html; // the development server
        const files = Object.values(bundle);
        const main = files.find((f) => f.isEntry);
        const of = (end) => {
          const chunk = files.find((f) => f.type === "chunk" && f.facadeModuleId?.endsWith(end));
          if (!chunk) throw new Error(`early-plugin: ${end} is not in the build`);
          return [chunk.fileName, ...chunk.imports.filter((f) => f !== main.fileName)].map((f) => `/${f}`);
        };
        const pages = Object.fromEntries(Object.entries(PAGES).map(([path, name]) => [path, of(`/src/pages/${name}.tsx`)]));
        const langs = Object.fromEntries(["ru", "uz", "en"].map((l) => [l, of(`/src/locales/${l}.ts`)]));
        const pictures = Object.entries(PICTURES).map(([name, media]) => {
          const asset = files.find((f) => f.type === "asset" && f.names?.includes(name));
          if (!asset) throw new Error(`early-plugin: ${name} is not in the build`);
          return [`/${asset.fileName}`, media];
        });
        const args = [pages, langs, pictures].map((x) => JSON.stringify(x)).join(",");
        return html.replace("</head>", `<script>(${script.toString().replace(/\s*\n\s*/g, " ")})(${args})</script>\n  </head>`);
      },
    },
  };
}
