/** Логотип: голова гандраса + wordmark Claudelingo. */
type Props = {
  size?: "sm" | "lg";
};

export default function Logo({ size = "sm" }: Props) {
  const mark = size === "lg" ? 44 : 30;
  const text = size === "lg" ? "text-3xl" : "text-xl";
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 60 60" width={mark} height={mark} aria-hidden>
        <circle cx="30" cy="30" r="28" fill="#DFA31F" />
        <circle cx="27" cy="27" r="14" fill="#FFFFFF" stroke="#1E2A32" strokeWidth="2.5" />
        <path d="M39 25 L56 31 L39 32 Z" fill="#1E2A32" />
        <circle cx="30" cy="23.5" r="2.4" fill="#1E2A32" />
        <circle cx="30.8" cy="22.7" r="0.8" fill="#FFFFFF" />
      </svg>
      <span className={`font-heading font-bold ${text} leading-none`}>
        Claude<span className="text-accent-deep">lingo</span>
      </span>
    </span>
  );
}
