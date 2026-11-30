"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="container" style={{ paddingBlock: 60 }}><h1>Motion is unavailable</h1><p>The activity history could not be loaded.</p><button onClick={reset}>Try again</button></div>;
}
