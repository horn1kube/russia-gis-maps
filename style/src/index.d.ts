export interface StyleOptions {
  tilesUrl: string;
  glyphsUrl: string;
  spriteUrl?: string;
  entrancesUrl?: string;
  lang?: string;
}
export function buildStyle(options: StyleOptions): Record<string, unknown>;
export const ATTRIBUTION: string;
