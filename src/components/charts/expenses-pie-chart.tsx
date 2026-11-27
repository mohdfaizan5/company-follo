'use client'

import {
  Cell,
  Label,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'
import { useState } from 'react'
import { Button } from '#/components/ui/button'

export type ExpenseSlice = {
  label: string
  amount: string
  currency: 'INR' | 'USD'
}

const colors = [
  '#818cf8',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#38bdf8',
  '#c084fc',
]

function formatMoney(amount: number, currency: ExpenseSlice['currency']) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function ExpensesPieChart({
  expenses,
  currency,
}: {
  expenses: ExpenseSlice[]
  currency: ExpenseSlice['currency']
}) {
  const [showAll, setShowAll] = useState(false)
  const data = expenses
    .filter((expense) => expense.currency === currency)
    .map((expense) => ({ ...expense, value: Number(expense.amount) }))
    .filter((expense) => Number.isFinite(expense.value) && expense.value > 0)
  const total = data.reduce((sum, expense) => sum + expense.value, 0)

  if (!data.length) {
    return (
      <p className="py-8 text-sm leading-5 text-muted-foreground">
        No expenses recorded this month.
      </p>
    )
  }

  return (
    <div className="grid gap-4">
      <div
        className="h-36 w-full sm:h-40"
        aria-label={`Expense distribution totalling ${formatMoney(total, currency)}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              content={({ active, payload }) => {
                if (!active) return null
                const item = payload[0]
                return (
                  <div className="rounded-lg border bg-popover px-2.5 py-2 text-xs text-foreground shadow-xs/5">
                    <p className="text-muted-foreground">
                      {String(item.name)}
                    </p>
                    <p className="mt-0.5 font-medium tabular-nums">
                      {formatMoney(Number(item.value), currency)}
                    </p>
                  </div>
                )
              }}
            />
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={3}
              stroke="transparent"
            >
              {data.map((expense, index) => (
                <Cell
                  key={expense.label}
                  fill={colors[index % colors.length]}
                />
              ))}
              <Label
                content={({ viewBox }) =>
                  viewBox && 'cx' in viewBox && 'cy' in viewBox ? (
                    <text
                      x={viewBox.cx}
                      y={viewBox.cy}
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      <tspan
                        x={viewBox.cx}
                        y={viewBox.cy}
                        className="fill-foreground text-base font-semibold"
                      >
                        {formatMoney(total, currency)}
                      </tspan>
                      <tspan
                        x={viewBox.cx}
                        y={Number(viewBox.cy) + 18}
                        className="fill-muted-foreground text-xs"
                      >
                        This month
                      </tspan>
                    </text>
                  ) : null
                }
              />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="grid gap-2" aria-label="Expense breakdown">
        {(showAll ? data : data.slice(0, 3)).map((expense, index) => (
          <li key={expense.label} className="flex items-center gap-2 text-sm">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: colors[index % colors.length] }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">{expense.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {formatMoney(expense.value, currency)}
            </span>
          </li>
        ))}
      </ul>
      {data.length > 3 ? (
        <Button
          variant="link"
          size="xs"
          className="w-fit px-0"
          onClick={() => setShowAll((current) => !current)}
        >
          {showAll ? 'Show less' : `Show ${data.length - 3} more`}
        </Button>
      ) : null}
    </div>
  )
}
