export interface StyleOptions {
  tilesUrl: string;
  glyphsUrl: string;
  lang?: string;
}
export function buildStyle(options: StyleOptions): Record<string, unknown>;
export const ATTRIBUTION: string;
