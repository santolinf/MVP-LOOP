declare module "word-extractor" {
  export class Document {
    getBody(): string;
    getHeaders(options?: { includeFooters?: boolean }): string;
    getFooters(): string;
  }
  export default class WordExtractor {
    extract(source: string | Uint8Array): Promise<Document>;
  }
}
