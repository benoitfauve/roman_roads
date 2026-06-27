declare module "shapefile" {
  interface Source {
    read(): Promise<{ done: boolean; value: { properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } } }>;
  }
  export function open(shp: string, dbf?: string): Promise<Source>;
}
