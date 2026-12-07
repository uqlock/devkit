// Logic that uses globals the plugin host lacks, next to the same names in places
// where they are no global: a local, a parameter, a property, a method, an object key
// and a string. Only setTimeout, console and fetch (behind typeof) are globals here.

import { logic, net } from "@uqlock/widgets";

// For the type check only, which knows no globals of the web or Node either: TypeScript
// erases these, so the bundle still refers to the globals.
declare function setTimeout(callback: () => void, ms: number): number;
declare const console: { log(...values: unknown[]): void };
declare const fetch: unknown;

const URL = "https://example.org/";

function parse(TextDecoder: string): string {
  return TextDecoder.trim();
}

const client = {
  crypto: 1,
  fetch(path: string) {
    return net.fetch(URL + path);
  },
};

export function later(): void {
  setTimeout(() => console.log(parse(" done "), client.crypto, "TextEncoder"), 10);
  if (typeof fetch === "function") {
    client.fetch("x");
  }
}

export const { start, handle } = logic([]);
