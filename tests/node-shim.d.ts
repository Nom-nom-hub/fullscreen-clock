// Minimal ambient declarations for tests that run the marketplace validator
// scripts as child processes and read repository files. The project does not
// depend on @types/node.
declare module 'node:child_process' {
  export function execFileSync(
    file: string,
    args?: readonly string[],
    options?: { cwd?: string; encoding?: string; timeout?: number },
  ): string;
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
declare module 'node:path' {
  export function dirname(p: string): string;
  export function resolve(...parts: string[]): string;
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
}
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: string): string;
  export function readdirSync(path: string, options?: { withFileTypes?: boolean }): Array<string & { name: string; isDirectory(): boolean; isFile(): boolean }>;
  export function statSync(path: string): { isDirectory(): boolean; isFile(): boolean };
  export function existsSync(path: string): boolean;
}
declare const process: { execPath: string };
