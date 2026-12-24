/// <reference types="vite/client" />

declare module "virtual:catalog" {
  const data: import("@/lib/catalog").CatalogData;
  export default data;
}
declare module "virtual:texts/ru" {
  const data: Record<string, string>;
  export default data;
}
declare module "virtual:texts/uz" {
  const data: Record<string, string>;
  export default data;
}
declare module "virtual:texts/en" {
  const data: Record<string, string>;
  export default data;
}
