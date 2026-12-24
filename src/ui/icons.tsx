import type { SVGProps } from "react";

const icon = (paths: string, w = 24, h = 24, width = 2.4) =>
  function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" stroke="currentColor" strokeWidth={width} aria-hidden="true" {...props}>
        <path d={paths} />
      </svg>
    );
  };

export const Arrow = icon("M1 7h19M14 1l6 6-6 6", 22, 14);
export const Back = icon("M21 7H2M8 1 2 7l6 6", 22, 14);
export const Plus = icon("M10 2v16M2 10h16", 20, 20, 2.6);
export const Minus = icon("M2 10h16", 20, 20, 2.6);
export const Check = icon("M4 12.5 9.5 18 20 6.5", 24, 24, 3);
export const Cross = icon("M4 4l16 16M20 4 4 20", 24, 24, 2.6);
export const Burger = icon("M2 6h20M2 12h20M2 18h20", 24, 24, 2.6);
export const Search = icon("M16.2 16.2 22 22M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z", 24, 24, 2.6);
export const Person = icon("M12 12.2a4.6 4.6 0 1 0 0-9.2 4.6 4.6 0 0 0 0 9.2ZM3 22c.6-4.7 4.2-7 9-7s8.4 2.3 9 7", 24, 24, 2.6);
export const Down = icon("M2 2l5 5 5-5", 14, 9, 2.2);
export const Repeat = icon("M4 10a8 8 0 0 1 14-3.5L21 9M21 3v6h-6M20 14a8 8 0 0 1-14 3.5L3 15M3 21v-6h6", 24, 24, 2.4);
export const File = icon("M14 2H5v20h14V7l-5-5ZM14 2v5h5M8.5 13h7M8.5 17h7", 24, 24, 2.2);
export const Eye = icon("M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12ZM12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z", 24, 24, 2.2);
export const EyeOff = icon("M3 3l18 18M9.5 5.3A10 10 0 0 1 12 5c6.5 0 10.5 7 10.5 7a19 19 0 0 1-3 3.8M6 6.7C3.2 8.7 1.5 12 1.5 12S5.5 19 12 19c1.7 0 3.2-.5 4.5-1.1", 24, 24, 2.2);
export const Pencil = icon("M4 20l1-5L16.5 3.5l4 4L9 19l-5 1Z", 24, 24, 2.2);
export const Trash = icon("M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7", 24, 24, 2.2);
