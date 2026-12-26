import { Link } from "react-router";
import { COPY } from "../lib/copy";

const LINK = "hover:text-lime";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#293441] py-[35px] text-[13px] text-[#98a7b9]">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-4 px-[26px]">
        <span>{COPY.footer}</span>
        <nav aria-label="Legal and support" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/terms" className={LINK}>
            Terms
          </Link>
          <Link to="/privacy" className={LINK}>
            Privacy
          </Link>
          <a href="mailto:support@join-loop.com" className={LINK}>
            support@join-loop.com
          </a>
        </nav>
      </div>
    </footer>
  );
}
