import NumberFlow from '@number-flow/react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { money } from '#/lib/pay'
import type { Currency } from '#/lib/pay'

/**
 * Shows money leaving a month's salary: the figure counts down from the full salary and the lost part of the bar
 * fills in. `deducted` is settled (approved); `atRisk` is what would also go, if approved or if the request is sent.
 */
export function DeductionMeter({ gross, deducted, atRisk = 0, currency, label, atRiskLabel = 'Waiting for approval', deductedLabel = 'Deducted' }: {
  gross: number; deducted: number; atRisk?: number; currency: Currency; label: string; atRiskLabel?: string; deductedLabel?: string
}) {
  const reduce = useReducedMotion()
  const lost = Math.min(gross, deducted + atRisk)
  const left = Math.round((gross - lost) * 100) / 100
  // Hold the full salary for a moment so the deduction is seen happening.
  const [shown, setShown] = useState(gross)
  useEffect(() => {
    const timer = setTimeout(() => setShown(left), reduce ? 0 : 450)
    return () => clearTimeout(timer)
  }, [left, reduce])
  const share = (value: number) => `${gross > 0 ? Math.min(100, (value / gross) * 100) : 0}%`
  const fill = (value: number) => ({ initial: { width: reduce ? share(value) : '0%' }, animate: { width: share(value) }, transition: { duration: reduce ? 0 : 0.8, delay: reduce ? 0 : 0.45, ease: 'easeOut' as const } })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <div className="relative w-fit">
            <NumberFlow className="text-3xl font-semibold tracking-tight tabular-nums" value={shown} locales={currency === 'INR' ? 'en-IN' : 'en-US'} format={{ style: 'currency', currency, maximumFractionDigits: 2 }} />
            <AnimatePresence>
              {lost > 0 && !reduce && (
                <motion.span key={lost} aria-hidden="true" className="pointer-events-none absolute top-1 left-full ml-2 whitespace-nowrap text-sm font-semibold text-destructive"
                  initial={{ opacity: 0, y: -4 }} animate={{ opacity: [0, 1, 1, 0], y: [-4, 0, 10, 28] }} transition={{ duration: 1.8, delay: 0.45, times: [0, 0.15, 0.6, 1] }}>
                  −{money(lost, currency)}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">of {money(gross, currency)}</p>
      </div>
      <div className="flex h-2.5 justify-end overflow-hidden rounded-full bg-emerald-500/70" role="img" aria-label={`${money(left, currency)} left of ${money(gross, currency)}`}>
        {atRisk > 0 && <motion.span className="bg-amber-500" {...fill(Math.min(atRisk, gross - deducted))} />}
        <motion.span className="bg-destructive" {...fill(deducted)} />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
        <span className="font-medium text-destructive">{deductedLabel}: {money(deducted, currency)}</span>
        {atRisk > 0 && <span className="font-medium text-amber-600 dark:text-amber-400">{atRiskLabel}: {money(atRisk, currency)}</span>}
      </p>
    </div>
  )
}
