import { CalendarDays, Droplets, Leaf } from 'lucide-react'

interface OverviewStripProps {
  plantCount: number
  dueCount: number
  nextWateringLabel: string
  nextFeedingLabel: string
}

export function OverviewStrip({ plantCount, dueCount, nextWateringLabel, nextFeedingLabel }: OverviewStripProps) {
  return (
    <section className="overview" aria-label="Plant care overview">
      <div className="overview-item">
        <span className="overview-icon overview-icon-green"><Leaf size={18} /></span>
        <div><span className="overview-label">IN YOUR CARE</span><strong>{plantCount}<small> plants</small></strong></div>
      </div>
      <div className="overview-item">
        <span className="overview-icon overview-icon-orange"><Droplets size={18} /></span>
        <div><span className="overview-label">READY FOR A DRINK</span><strong>{dueCount}<small> plants</small></strong></div>
      </div>
      <div className="overview-item">
        <span className="overview-icon overview-icon-blue"><Droplets size={18} /></span>
        <div>
          <span className="overview-label">NEXT WATERING</span>
          <strong className="overview-next-value">{nextWateringLabel}</strong>
        </div>
      </div>
      <div className="overview-item">
        <span className="overview-icon overview-icon-gold"><CalendarDays size={18} /></span>
        <div>
          <span className="overview-label">NEXT FEEDING</span>
          <strong className="overview-next-value">{nextFeedingLabel}</strong>
        </div>
      </div>
    </section>
  )
}
