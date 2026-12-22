// Minimal ambient declarations for the marketplace script test, which runs the
// validators as child processes. The project does not depend on @types/node.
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
}
declare const process: { execPath: string };
