declare module 'next/server' {
  export class NextResponse<T = any> extends Response {
    static json<T = any>(body: T, init?: ResponseInit): NextResponse<T>;
    static redirect(url: string | URL, init?: ResponseInit): NextResponse;
    static next(init?: ResponseInit | { request?: { headers?: Headers | Record<string, string> } }): NextResponse;
    cookies: any;
  }
  export class NextRequest extends Request {
    nextUrl: URL;
    cookies: any;
    ip?: string;
  }
}

declare module 'next' {
  export interface Metadata {
    title?: string | { default: string; template: string };
    description?: string;
    [key: string]: any;
  }
  export interface NextConfig {
    [key: string]: any;
  }
  export type ResolvingMetadata = Promise<Metadata>;
  export type ResolvingViewport = Promise<any>;
}

declare module 'next/server.js' {
  export * from 'next/server';
}

declare module 'next/types.js' {
  export * from 'next';
  export type ResolvingMetadata = Promise<any>;
  export type ResolvingViewport = Promise<any>;
}

