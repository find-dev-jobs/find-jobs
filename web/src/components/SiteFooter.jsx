// The site footer.
//
// <SiteFooter>{page-specific blocks}</SiteFooter>
//   Renders the page's own blocks (each a <section> with an <h3> and text), then what
//   every page shares: the Jobs by investor link, the privacy note, Star on GitHub,
//   Contribute, the like heart, email and LinkedIn.
//
// The blocks are styled from here (the h3s, paragraphs and links inside them), so a
// page writes plain markup. The footer sits at the foot of the window on a short page:
// each page's <main> is a full-height flex column, and the footer takes the slack above
// it (mt-auto), with at least the top padding between it and the content.
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CONTAINER } from "@/lib/layout.js";
import { GitPullRequestIcon, MailIcon } from "lucide-react";
import { CONTACT_EMAIL, CONTRIBUTE_URL, Heart, LINKEDIN_URL, StarOnGitHub, Tip } from "./HeaderExtras.jsx";

/**
 * What is kept where: present and findable on every page, set smaller than anything
 * else, never shouting.
 */
export function PrivacyNote({ className }) {
  return (
    <p className={cn("privacy-note max-w-[78ch] text-xs leading-relaxed text-muted-foreground", className)}>
      Browsing preferences are saved in this browser. Optional Google sign-in saves your
      account, resumes, saved jobs, and analysis results on our server. Resume analysis
      sends extracted resume text and the job description to TypeSafe AI. Removing a resume
      deletes it, with its file and match results, from our server; clearing browser data
      does not delete server records. <a className="font-medium text-foreground underline underline-offset-4" href="about.html">More about your data</a>.
    </p>
  );
}

// lucide has no LinkedIn logo (it dropped brand marks), so the mark is drawn here, on
// currentColor, so it takes the button's colour and the theme with it.
function LinkedIn() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground">
          <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer" aria-label="Find Dev Jobs on LinkedIn">
            <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden="true" focusable="false">
              <path d="M4.98 3.5C4.98 4.88 3.87 6 2.5 6S0 4.88 0 3.5 1.12 1 2.5 1s2.48 1.12 2.48 2.5zM.22 8.02h4.56V24H.22zM8.34 8.02h4.37v2.18h.06c.61-1.15 2.1-2.37 4.32-2.37 4.62 0 5.47 3.04 5.47 6.99V24h-4.56v-7.28c0-1.74-.03-3.98-2.42-3.98-2.42 0-2.79 1.89-2.79 3.85V24H8.34z" />
            </svg>
          </a>
        </Button>
      </TooltipTrigger>
      <TooltipContent>LinkedIn</TooltipContent>
    </Tooltip>
  );
}

// A plain mailto link to the person who runs the site, so every page says how to
// reach a human.
function Email() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground">
          <a href={"mailto:" + CONTACT_EMAIL} aria-label={"Email " + CONTACT_EMAIL} data-contact="footer">
            <MailIcon className="size-3.5" aria-hidden="true" />
          </a>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{CONTACT_EMAIL}</TooltipContent>
    </Tooltip>
  );
}

// An open invitation to people who write code: the beginner issues on GitHub. Words, like
// Star on GitHub beside it, because the ask is the point. Below 380 px the row would run
// past the screen, so the button keeps only its icon there (the word stays its name, and
// becomes its tooltip).
function Contribute() {
  return (
    <Tip label="Contribute" className="hidden max-[379px]:inline-flex">
      <Button asChild variant="ghost" size="sm" className="text-muted-foreground max-[379px]:w-8 max-[379px]:px-0">
        <a href={CONTRIBUTE_URL} target="_blank" rel="noopener noreferrer" data-contribute="footer">
          <GitPullRequestIcon aria-hidden="true" />
          <span className="max-[379px]:sr-only">Contribute</span>
        </a>
      </Button>
    </Tip>
  );
}

// The page's blocks: a heading and a few lines (or a list) each, side by side from md.
const BLOCKS = cn(
  "grid gap-x-12 gap-y-8 md:grid-cols-2",
  "[&_h3]:mb-2 [&_h3]:text-sm [&_h3]:font-medium [&_h3]:text-foreground",
  "[&_p]:max-w-prose [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_p+p]:mt-2",
  "[&_ul]:max-w-prose [&_ul]:text-sm [&_ul]:leading-relaxed [&_ul]:text-muted-foreground",
  "[&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4",
);

/** What every footer ends with: the jobs-by-investor link, the privacy note, then Star on GitHub, Contribute, the like heart, email and LinkedIn. */
export function FooterShared({ className }) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between", className)}>
      <div className="flex flex-col items-start gap-3">
        {/* The investor directory's one link on every page: it is not in the header. */}
        <a href="/firms.html" data-investors="footer"
          className="rounded-sm text-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">Jobs by investor</a>
        <PrivacyNote />
      </div>
      <div className="-my-1 -ml-2 flex shrink-0 items-center gap-1 sm:-mr-2 sm:ml-0">
        <StarOnGitHub place="footer" />
        <Contribute />
        <Heart />
        <Email />
        <LinkedIn />
      </div>
    </div>
  );
}

export default function SiteFooter({ children }) {
  return (
    <footer data-slot="site-footer" className="mt-auto pt-16">
      <div className="border-t">
        <div className={cn(CONTAINER, "py-10")}>
          {children ? <div className={BLOCKS}>{children}</div> : null}
          <FooterShared className={children ? "mt-10 border-t pt-6" : undefined} />
        </div>
      </div>
    </footer>
  );
}
