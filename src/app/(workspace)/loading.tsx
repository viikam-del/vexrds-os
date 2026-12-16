export default function WorkspaceLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-3.5 w-32 rounded bg-subtle" />
        <div className="h-7 w-64 rounded bg-subtle" />
        <div className="h-4 w-96 max-w-full rounded bg-subtle/80" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-24 rounded-lg border border-border-default bg-surface p-4"
          >
            <div className="h-3 w-24 rounded bg-subtle" />
            <div className="mt-3 h-7 w-16 rounded bg-subtle" />
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-border-default bg-surface p-5 space-y-3">
        <div className="h-4 w-44 rounded bg-subtle" />
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="h-10 w-full rounded bg-canvas" />
        ))}
      </div>
    </div>
  );
}
