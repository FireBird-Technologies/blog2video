import { VanGoghSkySmall } from "./VanGoghSky";
interface ExploreButtonProps {
  href: string;
  onClick?: () => void;
  className?: string;
}

/** Starry Night pill (painted sky, swirl, stars and moon) that opens Magicreader; sits next to "Sign in" in the navbar. */
const ExploreButton = ({ href, onClick, className = "" }: ExploreButtonProps) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    onClick={onClick}
    className={`group relative inline-flex items-center overflow-hidden font-medium text-[#f6efd6] rounded-lg ring-1 ring-[#f4c430]/35 shadow-[0_4px_14px_-6px_rgba(10,24,69,0.9)] transition hover:-translate-y-px hover:ring-[#f4c430]/70 hover:shadow-[0_6px_18px_-6px_rgba(244,196,48,0.55)] ${className}`}
  >
    <VanGoghSkySmall />
    <span className="relative [text-shadow:0_1px_6px_rgba(5,12,38,0.95)]">Magic</span>
  </a>
);

export default ExploreButton;
