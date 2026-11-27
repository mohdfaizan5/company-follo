'use client'

import { useId, useMemo } from 'react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { motion } from 'motion/react'
import type { ExpenseSlice } from '#/components/charts/expenses-pie-chart'

type MonthlyExpense = ExpenseSlice & { incurred_on: string }
type BarShapeProps = {
  x?: number
  y?: number
  width?: number
  height?: number
  index?: number
  payload?: { value: number; highlight: boolean }
}

function formatMoney(amount: number, currency: ExpenseSlice['currency']) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

function IsometricBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  index = 0,
  payload,
}: BarShapeProps) {
  if (height <= 0) return null
  const bevel = 6
  const fill = payload?.highlight
    ? 'var(--primary)'
    : 'color-mix(in srgb, var(--primary), transparent 20%)'
  const side = payload?.highlight
    ? 'color-mix(in srgb, var(--primary), var(--muted-foreground) 24%)'
    : 'color-mix(in srgb, var(--primary), var(--muted-foreground) 14%)'
  return (
    <motion.g
      initial={{ opacity: 0, scaleY: 0.25 }}
      animate={{ opacity: 1, scaleY: 1 }}
      transition={{ duration: 0.3, delay: index * 0.05, type: 'spring', bounce: 0 }}
      style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
    >
      <polygon
        points={`${x},${y} ${x + width},${y} ${x + width + bevel},${y - bevel} ${x + bevel},${y - bevel}`}
        fill={fill}
        opacity={0.68}
      />
      <polygon
        points={`${x + width},${y} ${x + width + bevel},${y - bevel} ${x + width + bevel},${y + height - bevel} ${x + width},${y + height}`}
        fill={side}
      />
      <rect x={x} y={y} width={width} height={height} fill={fill} />
    </motion.g>
  )
}

export function ExpensesMonthlyBarChart({
  expenses,
  currency,
}: {
  expenses: MonthlyExpense[]
  currency: ExpenseSlice['currency']
}) {
  const id = useId().replaceAll(':', '')
  const data = useMemo(() => {
    const totals = new Map<string, number>()
    for (const expense of expenses) {
      if (expense.currency !== currency) continue
      const amount = Number(expense.amount)
      if (!Number.isFinite(amount) || amount <= 0) continue
      const month = expense.incurred_on.slice(0, 7)
      totals.set(month, (totals.get(month) ?? 0) + amount)
    }
    const now = new Date()
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1),
      )
      const month = date.toISOString().slice(0, 7)
      return {
        month,
        value: totals.get(month) ?? 0,
        label: new Intl.DateTimeFormat('en-IN', {
          month: 'short',
          timeZone: 'UTC',
        }).format(date),
      }
    })
    const highest = Math.max(...months.map((item) => item.value))
    return months.map((item) => ({
      ...item,
      highlight: highest > 0 && item.value === highest,
    }))
  }, [currency, expenses])
  const total = data.reduce((sum, item) => sum + item.value, 0)

  return (
    <div className="grid gap-3 overflow-hidden" aria-label="Six month expense totals">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Spent in the last six months</p>
          <p className="text-base font-semibold tabular-nums">
            {formatMoney(total, currency)}
          </p>
        </div>
        <span className="text-xs text-muted-foreground">Monthly</span>
      </div>
      <div className="h-40 min-w-0 w-full overflow-hidden sm:h-44">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 14, right: 10, left: 0, bottom: 0 }}
            barCategoryGap="26%"
          >
            <XAxis
              axisLine={false}
              dataKey="label"
              tickLine={false}
              tickMargin={8}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            />
            <Tooltip
              cursor={false}
              content={({ active, payload }) => {
                if (!active) return null
                const item = payload[0]
                return (
                  <div className="rounded-lg border bg-popover px-2.5 py-2 text-xs text-foreground shadow-xs/5">
                    <p className="text-muted-foreground">
                      {String(item.payload.label)}
                    </p>
                    <p className="mt-0.5 font-medium tabular-nums">
                      {formatMoney(Number(item.value), currency)}
                    </p>
                  </div>
                )
              }}
            />
            <Bar
              dataKey="value"
              isAnimationActive={false}
              shape={(props: unknown) => (
                <IsometricBar
                  {...(props as BarShapeProps)}
                  key={`${id}-${(props as BarShapeProps).index ?? 0}`}
                />
              )}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
