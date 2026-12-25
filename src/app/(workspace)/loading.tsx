export default function WorkspaceLoading() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="space-y-2">
        <div className="h-3.5 w-32 rounded bg-subtle" />
        <div className="h-7 w-56 rounded bg-subtle sm:w-64" />
        <div className="h-4 w-80 max-w-full rounded bg-subtle/80" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-24 rounded-lg border border-border-default bg-surface p-4"
          >
            <div className="h-3 w-20 rounded bg-subtle" />
            <div className="mt-3 h-7 w-14 rounded bg-subtle" />
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-lg border border-border-default bg-surface p-4 sm:p-5">
        <div className="h-4 w-44 rounded bg-subtle" />
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="h-12 w-full rounded bg-canvas" />
        ))}
      </div>
    </div>
  );
}
