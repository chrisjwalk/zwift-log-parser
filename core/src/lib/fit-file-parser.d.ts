declare module 'fit-file-parser' {
  interface FitParserOptions {
    force?: boolean;
    mode?: string;
  }
  export default class FitParser {
    constructor(options?: FitParserOptions);
    parse(
      buffer: ArrayBuffer,
      callback: (error: unknown, data: Record<string, unknown>) => void,
    ): void;
  }
}
