// The Find Dev Jobs mark: a magnifying glass with code brackets in the lens ("find"
// + "dev"). Drawn on currentColor at lucide's 24-unit grid and 2-unit stroke, so it
// sits beside the header's other icons and follows the theme. The filled tile version
// (white, with the mark in black) is public/favicon.svg, also used for the share image.
import { cn } from "cn";

export default function LogoMark({ className, ...props }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
      className={cn("shrink-0", className)} {...props}>
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="m21 21-5.2-5.2" />
      <path d="M9 8 6.75 10.5 9 13M12 8l2.25 2.5L12 13" strokeWidth="1.75" />
    </svg>
  );
}
