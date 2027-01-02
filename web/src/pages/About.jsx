// The about page (about.html): why the list exists, set as an article at a measure
// narrow enough to read comfortably, which the rest of the site has no need for because
// it is all lists and controls. Under the lead, the live count of job clicks (it stays
// absent until there are enough to mean something; see Counter). Further down: who
// runs it and how to reach them, and what comes next.
import SiteHeader from "../components/SiteHeader.jsx";
import SiteFooter from "../components/SiteFooter.jsx";
import { CONTACT_EMAIL, CONTRIBUTE_URL, Counter, REPO_URL } from "../components/HeaderExtras.jsx";
import { CONTAINER } from "../lib/layout.js";

// Prose: headings, paragraphs, lists and links styled from the article down, so the
// text below stays plain markup.
const PROSE = [
  "[&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight",
  "[&_p]:leading-7 [&_p:not(:first-child)]:mt-4",
  "[&_strong]:font-semibold",
  "[&_ul]:my-4 [&_ul]:ml-6 [&_ul]:list-disc [&_li]:mt-2 [&_li]:leading-7",
  "[&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-muted-foreground",
].join(" ");

const FOOT_H = "mb-2 text-sm font-medium text-foreground";
const LINK = "rounded-sm underline decoration-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring";

export default function About() {
  return (
    <>
      <SiteHeader active="about" country={null} account={false} />
      <div className={CONTAINER}>
        <article className={`mx-auto max-w-2xl pt-10 pb-4 md:pt-14 ${PROSE}`}>
          <header>
            <h1 id="content" tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">About</h1>
            <p className="mt-3 text-lg text-muted-foreground">Why this list exists, who it is for, and what it does not claim to do.</p>
            <div className="mt-4 text-sm text-muted-foreground empty:hidden"><Counter /></div>
          </header>

          <section>
            <h2>Why I built it</h2>
            <p>
              I applied for jobs every day for about six months. I did not get a single online
              assessment or recruiter call in that time. The problem was not effort — it was that
              every role I could find had already been found by everyone else. The listings that
              reach you first are the ones reaching several hundred other people at the same time.
            </p>
            <p>
              So I stopped applying through the places that surface the same jobs to everyone, and
              started going directly to the job boards of companies backed by venture firms —
              companies doing serious engineering that most people have never heard of. Within five
              days I had one online assessment and one recruiter call.
            </p>
            <p>
              I am one person and five days is not evidence. But the mechanism is not mysterious:
              when I cross-checked roles from this list against the same postings on LinkedIn, the
              ones here were typically showing around a hundred applicants, against eight hundred
              or more for the roles that had been recommended to me. The jobs are not better. There
              are simply fewer people applying, because nobody has heard of the company.
            </p>
            <p>
              I built this so I would not have to check sixteen hundred career pages by hand. It is
              now public because the problem was never specific to me.
            </p>
          </section>

          <section>
            <h2>What it is</h2>
            <p>
              Around <strong>13,000 engineering roles</strong> at nearly{" "}
              <strong>2,500 US companies</strong>, across <strong>22 US metros</strong> plus remote,
              and a separate India list of about <strong>1,900 roles</strong> at{" "}
              <strong>540 companies</strong>. Both are drawn from the portfolios of more than{" "}
              <strong>120 venture firms</strong>.
            </p>
            <p>
              Where a company publishes to its own applicant tracking system, that listing is read
              directly and preferred over the investor's board, which tends to lag. Everything is
              re-checked twice a day. You can filter by city, seniority, company, company size,
              role, industry, funding stage, salary and investor, and save any combination of those
              to come back to.
            </p>
          </section>

          <section>
            <h2>Who runs it</h2>
            <p>
              Find Dev Jobs is built and run by <strong>Yash Patodkar</strong>, its founder. I
              write the scraper, the site and the list of investors, and I read the feedback that
              comes in.
            </p>
            <p>
              To reach me about a broken listing, a company that is missing, a partnership or
              anything else, email{" "}
              <a href={"mailto:" + CONTACT_EMAIL} id="about-email">{CONTACT_EMAIL}</a>, or use the
              Feedback button on any page.
            </p>
          </section>

          <section>
            <h2>Who it is for</h2>
            <p>
              Software engineers who are tired of applying into listings with eight hundred
              applicants — particularly new graduates and early-career engineers, for whom that
              ratio is the whole problem.
            </p>
          </section>

          <section>
            <h2>What it does not do</h2>
            <p>
              It is not faster than the big job boards. Most of what is listed here has been open
              for weeks; only a small fraction was posted in the last few days. If you are looking
              for a feed of everything posted in the last hour, this is the wrong tool. The
              advantage here is reach into companies you would not otherwise find, not speed.
            </p>
            <p>
              It does not cover every company, or every city, or non-engineering roles. It cannot
              tell you whether a company is any good. And a listing occasionally outlives the job —
              boards are not always tidied up after a role is filled.
            </p>
          </section>

          <section>
            <h2>What comes next</h2>
            <p>The list started with startups. It is growing in three directions:</p>
            <ul>
              <li>
                <strong>Public companies.</strong> Software roles at{" "}
                <a href={REPO_URL + "/issues/113"} target="_blank" rel="noopener noreferrer">S&amp;P&nbsp;500</a>{" "}
                and <a href={REPO_URL + "/issues/123"} target="_blank" rel="noopener noreferrer">Nasdaq-100</a>{" "}
                companies, in the US and India, as their own list beside the startup one.
              </li>
              <li>
                <strong>A list that stays fast and fresh.</strong> Keeping the page quick as it
                grows past 15,000 roles, and catching career boards that stop answering before you
                notice.
              </li>
              <li>
                <strong>Searches that come to you.</strong> Email alerts for saved searches, and
                suggested searches based on your resume. These are still being worked out.
              </li>
            </ul>
            <p>
              Everything planned is tracked in the open, in the{" "}
              <a href={REPO_URL + "/issues"} target="_blank" rel="noopener noreferrer" id="about-roadmap">project's issues on GitHub</a>.
            </p>
          </section>

          <section>
            <h2>What it costs, and what it knows about you</h2>
            <p>
              Browsing is free. The site saves a random browser ID and your preferences locally.
              Optional Google sign-in stores your Google account ID, email, name, saved jobs,
              and saved filters on our server so they can follow you between devices. Google
              handles your password; this site does not receive it.
            </p>
            <p>
              Uploaded resumes are read in your browser, and their extracted text is stored on
              our server. When you request an analysis, that text and the job description are
              sent to TypeSafe AI. We store the result and any analysis feedback you submit.
              Removing a resume deletes it from our server: its text, its original file, its
              match results, and your reviews of them. Clearing browser data removes local
              preferences, but does not delete server records.
              General feedback and daily-limit feedback are stored separately.
            </p>
            <p>
              Company suggestions are private to the portal team. We store what you send,
              the submission time, page and list view, browser ID and saved browser name,
              browser software, language, time zone, and approximate country when available.
              If you’re signed in, the suggestion is linked to your account.
            </p>
          </section>

          <section>
            <h2>The code is open</h2>
            <p>
              Everything behind this list — the scraper, the list of investors and this site — is
              open source under the MIT license, on{" "}
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" id="about-github">GitHub</a>.
              If the list has helped you, a star there is the easiest way to help other people
              find it.
            </p>
            <p>
              If you write code, you can help build it. The{" "}
              <a href={CONTRIBUTE_URL} target="_blank" rel="noopener noreferrer" id="about-contribute">good first issues</a>{" "}
              are small, clearly described tasks for a first pull request, and the{" "}
              <a href={REPO_URL + "/blob/main/CONTRIBUTING.md"} target="_blank" rel="noopener noreferrer">contributing guide</a>{" "}
              shows how to run the site on your computer. Fixing a broken job board or adding an
              investor are good places to start too.
            </p>
          </section>
        </article>
      </div>

      <SiteFooter>
        <section>
          <h3 className={FOOT_H}>Something missing?</h3>
          <p className="leading-6">Use “Suggest a company” beside the Companies tab on either job list. For missing investors or incorrect listings, use the Feedback button.</p>
        </section>
        <section>
          <h3 className={FOOT_H}>Start looking</h3>
          <p className="leading-6">Go to <a className={LINK} href="index.html">the full list</a>, or browse <a className={LINK} href="firms.html">by investor</a> if you would rather start from a portfolio you already follow.</p>
        </section>
      </SiteFooter>
    </>
  );
}
