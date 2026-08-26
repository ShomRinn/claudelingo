/** CSS-конфетти для экранов успеха: лёгкое, без библиотек. */
const PIECES = [
  { left: "8%", delay: "0s", color: "#DFA31F" },
  { left: "22%", delay: "0.35s", color: "#3E7C59" },
  { left: "36%", delay: "0.1s", color: "#B4483E" },
  { left: "50%", delay: "0.5s", color: "#DFA31F" },
  { left: "63%", delay: "0.2s", color: "#3E7C59" },
  { left: "76%", delay: "0.65s", color: "#DFA31F" },
  { left: "88%", delay: "0.4s", color: "#B4483E" },
  { left: "95%", delay: "0.05s", color: "#3E7C59" },
];

export default function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-full overflow-hidden" aria-hidden>
      {PIECES.map((piece, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={{
            left: piece.left,
            animationDelay: piece.delay,
            backgroundColor: piece.color,
            transform: i % 2 ? "scale(0.8)" : undefined,
          }}
        />
      ))}
    </div>
  );
}
