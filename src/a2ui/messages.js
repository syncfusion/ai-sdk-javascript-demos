export const VERSION = '1.0';
/** The id of the catalog the samples register (see surface.js). */
export const CATALOG_ID = 'https://syncfusion.com/ai-sdk-samples/catalog.json';
/** A surface of one root component. */
export const singleSurface = (surfaceId, root) => [
  { version: VERSION, createSurface: { surfaceId, catalogId: CATALOG_ID } },
  { version: VERSION, updateComponents: { surfaceId, components: [{ id: 'root', ...root }] } }
];
