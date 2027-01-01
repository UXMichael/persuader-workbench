import { useId, type ComponentProps } from "react";
import { classes } from "../classes.ts";

export interface ForgeSymbolProps extends Omit<ComponentProps<"svg">, "children" | "viewBox"> {
  /** Width and height in pixels. */
  size?: number;
}

/**
 * A hammer with a glowing core that forges hot iron, over and over: the logo of persuader in
 * motion. It moves slower and less for people who prefer reduced motion,
 * but never stops: a still symbol would look as if the program hangs.
 *
 * It is a picture with colors of its own, the same in both themes. The shapes
 * are those of `desktop/app-icon.svg`.
 */
export function ForgeSymbol({ size = 28, className, ...props }: ForgeSymbolProps) {
  // Several symbols on a page must not share the ids of the gradients.
  const night = useId();
  const heat = useId();
  return (
    <svg
      viewBox="16 16 480 480"
      width={size}
      height={size}
      className={classes("g-forge", className)}
      aria-hidden="true"
      {...props}
    >
      <linearGradient id={night} x1="0" y1="16" x2="0" y2="496" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#202c56" />
        <stop offset="1" stopColor="#070a16" />
      </linearGradient>
      <linearGradient id={heat} x1="48" y1="0" x2="464" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#f0371a" />
        <stop offset=".3" stopColor="#ffb13d" />
        <stop offset=".42" stopColor="#fffbe6" />
        <stop offset=".54" stopColor="#ffb13d" />
        <stop offset="1" stopColor="#e02a16" />
      </linearGradient>
      <rect x="16" y="16" width="480" height="480" rx="108" fill={`url(#${night})`} />
      <path d="M116 412H396L356 456H156Z" fill="#4a5a88" />
      <path className="g-forge__iron" d="M84 328H428L464 364L428 400H84L48 364Z" fill={`url(#${heat})`} />
      <g transform="translate(16 0) rotate(-14 206 322)">
        <g className="g-forge__hammer">
          <path d="M250 158H452L472 178V186L452 206H250Z" fill="#8b9bc9" />
          <path d="M150 50H244L278 84V288L244 322H150L116 288V84Z" fill="#f6f8ff" />
          <path d="M116 206H278V288L244 322H150L116 288Z" fill="#b3bfe2" />
          <path d="M197 124L247 153V211L197 240L147 211V153Z" fill="#0b1126" />
          <path d="M197 148L226 165V199L197 216L168 199V165Z" fill="#1fd6ff" />
          <path d="M300 182H420" stroke="#1fd6ff" strokeWidth="16" strokeLinecap="round" />
        </g>
      </g>
      <g
        className="g-forge__sparks"
        fill="none"
        stroke="#ffc038"
        strokeWidth="18"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M88 296L58 266V222" />
        <path d="M346 292L382 256H436" />
      </g>
    </svg>
  );
}
