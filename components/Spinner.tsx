type Props = { text: string };

export default function Spinner({ text }: Props) {
  return (
    <div className="flex items-center justify-center gap-3 rounded-2xl bg-surface p-6 shadow-sm">
      <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      <p className="text-sm text-foreground/80">{text}</p>
    </div>
  );
}
