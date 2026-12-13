import type { ComponentPropsWithoutRef } from 'react';

interface OfficeProgressProps extends Pick<ComponentPropsWithoutRef<'div'>, 'aria-describedby'> {
  label: string;
  value: number;
  max: number;
  className?: string;
}

export function OfficeProgress({ label, value, max, className = '', ...description }: OfficeProgressProps) {
  const limit = Math.max(1, max);
  const progress = Math.max(0, Math.min(value, limit));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={progress}
      {...description}
      className={`h-2.5 min-w-0 overflow-hidden rounded-full bg-slate-200 ${className}`}
    >
      <div
        aria-hidden="true"
        className="h-full rounded-full bg-office-ink motion-safe:transition-[width]"
        style={{ width: `${(progress / limit) * 100}%` }}
      />
    </div>
  );
}
