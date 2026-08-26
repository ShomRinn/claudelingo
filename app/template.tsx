/**
 * Перемонтируется на каждую навигацию — даёт анимацию входа страницы.
 * flex-1 + flex, чтобы не ломать вертикальную раскладку body → main.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter flex flex-1 flex-col">{children}</div>;
}
