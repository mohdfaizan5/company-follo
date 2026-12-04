import { Link } from '@tanstack/react-router'
import { BookOpen, FileText, ListChecks, ScrollText, Shield } from 'lucide-react'
import { EmptyState } from '#/components/empty-state'

const docIcons: Record<string, typeof FileText> = { policy: Shield, sop: ListChecks, guide: BookOpen, general: ScrollText }

/** Every published company doc, readable by any member. */
export function CompanyDocs({ docs }: { docs: { id: string; title: string; kind: string }[] }) {
  if (!docs.length) return <div className="rounded-xl border"><EmptyState icon={FileText} title="No docs yet" description="Published company policies and guides show up here." /></div>
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {docs.map((doc) => {
        const Icon = docIcons[doc.kind] ?? FileText
        return (
          <Link key={doc.id} to="/dashboard/handbook/$documentId" params={{ documentId: doc.id }} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm no-underline transition-colors hover:bg-accent/50">
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium">{doc.title}</span>
          </Link>
        )
      })}
    </div>
  )
}
