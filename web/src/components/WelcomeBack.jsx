// Shown once to someone who used Find Jobs at its old address (jobs.ypatodkar.com),
// on their first visit to find-dev-jobs.org. Who that is, and what they brought with
// them, comes from lib/moved.js; a first-time visitor never sees it.
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { carriedThings, dismissWelcome, useMoved, welcomeShowing } from "@/lib/moved.js";

const list = (items) => new Intl.ListFormat("en", { type: "conjunction" }).format(items);
const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export default function WelcomeBack() {
  const moved = useMoved();
  if (!welcomeShowing(moved)) return null;
  const things = carriedThings(moved.keys);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) dismissWelcome(); }}>
      <DialogContent id="welcome-back" className="gap-5 sm:max-w-[440px]">
        <DialogHeader className="gap-2">
          <DialogTitle className="text-lg font-semibold">Welcome back. We've moved.</DialogTitle>
          <DialogDescription>
            Find Jobs now lives at <span className="font-medium text-foreground">find-dev-jobs.org</span>.
            Same roles, still updated twice a day.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid list-disc gap-2 pl-5 text-sm text-muted-foreground">
          <li>
            {things.length
              ? `${sentence(list(things))} came with you.`
              : "Your settings came with you."}
          </li>
          <li>Signed in before? You'll need to sign in once more. Your account hasn't changed.</li>
          <li>Update your bookmark to the new address.</li>
        </ul>
        <DialogFooter>
          <Button onClick={dismissWelcome} autoFocus>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
