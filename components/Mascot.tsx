/**
 * Гандрас — аист-талисман Claudelingo (национальная птица Литвы).
 * Настроения: idle — покачивается, happy — машет крылом,
 * cheer — прыгает и машет (экраны успеха).
 */
type Props = {
  mood?: "idle" | "happy" | "cheer";
  size?: number;
  className?: string;
};

export default function Mascot({ mood = "idle", size = 120, className = "" }: Props) {
  const moodClass =
    mood === "cheer" ? "mascot-cheer" : mood === "happy" ? "mascot-happy" : "mascot-idle";
  return (
    <svg
      viewBox="0 0 150 150"
      width={size}
      height={size}
      className={`${moodClass} ${className}`}
      aria-hidden
    >
      {/* лапы */}
      <g stroke="#DFA31F" strokeWidth="5" strokeLinecap="round" fill="none">
        <path d="M62 112 L60 136 M60 136 L51 142 M60 136 L67 142" />
        <path d="M86 112 L88 136 M88 136 L79 142 M88 136 L95 142" />
      </g>
      {/* хвост */}
      <path d="M40 92 Q28 102 33 114 Q46 110 50 98 Z" fill="#1E2A32" />
      {/* тело */}
      <ellipse cx="74" cy="84" rx="38" ry="33" fill="#FFFFFF" stroke="#1E2A32" strokeWidth="3.5" />
      {/* голова */}
      <circle cx="97" cy="38" r="22" fill="#FFFFFF" stroke="#1E2A32" strokeWidth="3.5" />
      {/* шея: белая перемычка прячет стык */}
      <circle cx="86" cy="58" r="14" fill="#FFFFFF" />
      {/* крыло */}
      <path
        className="mascot-wing"
        d="M46 86 Q60 66 90 74 Q86 96 66 101 Q52 103 46 86 Z"
        fill="#1E2A32"
      />
      {/* клюв */}
      {mood === "cheer" ? (
        <g fill="#DFA31F">
          <path d="M117 32 L144 26 L118 40 Z" />
          <path d="M117 42 L142 48 L118 48 Z" />
        </g>
      ) : (
        <path d="M117 36 L146 45 L117 47 Z" fill="#DFA31F" />
      )}
      {/* глаз */}
      <circle cx="102" cy="33" r="3.6" fill="#1E2A32" />
      <circle cx="103.2" cy="31.8" r="1.2" fill="#FFFFFF" />
      {/* щёчка */}
      <circle cx="108" cy="44" r="4" fill="#DFA31F" opacity="0.35" />
    </svg>
  );
}
