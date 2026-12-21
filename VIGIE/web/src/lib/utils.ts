import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...entrees: ClassValue[]): string {
  return twMerge(clsx(entrees));
}

export function borner(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Interpolation linéaire de `v` depuis [a, b] vers [c, d], bornée. */
export function projeter(v: number, a: number, b: number, c: number, d: number): number {
  if (a === b) return c;
  return c + borner((v - a) / (b - a), 0, 1) * (d - c);
}
