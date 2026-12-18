"use client";

import { useState } from "react";
import { costBars, savings } from "@/lib/hub/compare";
import { usd } from "@/lib/hub/getListed";

// First year / Over 3 years cost bars. Figures come from lib/hub/compare.ts (live plan prices).
export default function CostBars() {
  const [years, setYears] = useState<1 | 3>(1);
  const bars = costBars(years);
  const max = Math.max(...bars.map((b) => b.total));
  return (
    <div>
      <div role="group" aria-label="Time period" className="mv-toggle">
        <button type="button" aria-pressed={years === 1} onClick={() => setYears(1)}>First year</button>
        <button type="button" aria-pressed={years === 3} onClick={() => setYears(3)}>Over 3 years</button>
      </div>
      <div className="mv-bars">
        {bars.map((b) => (
          <div key={b.id} className="mv-bar" data-testid={`mv-bar-${b.id}`}>
            <div className="mv-bar-head"><strong>{b.name}</strong><span>{b.from ? "from " : ""}{usd(b.total)}</span></div>
            <div className="mv-track"><i className={b.mine ? "mine" : ""} style={{ width: `${Math.max(4, (b.total / max) * 100).toFixed(1)}%` }} /></div>
            <small>{b.how}</small>
          </div>
        ))}
      </div>
      <p className="mv-save" data-testid="mv-save">Save at least {usd(savings(years))}{years === 1 ? " in year one" : " over 3 years"} with Hub Page.</p>
      <p className="mv-save-sub">That compares it with the cheapest full website we found, before content changes, plugins or redesigns are paid for.</p>
    </div>
  );
}
