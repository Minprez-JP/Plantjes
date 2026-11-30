import { PlantPot, Plus, UserRound } from 'lucide-react'

interface TopBarProps {
  onAddPlant: () => void
  onOpenAccount: () => void
  cloudSignedIn?: boolean
}

export function TopBar({ onAddPlant, onOpenAccount, cloudSignedIn = false }: TopBarProps) {
  const savedLabel = cloudSignedIn ? 'Saved in the cloud' : 'Saved on this device'
  return (
    <header className="topbar">
      <a className="brand" href="#top" aria-label="Plantjes home">
        <span className="brand-mark"><PlantPot size={24} strokeWidth={2} /></span>
        <span>Plantjes<span className="brand-period">.</span></span>
      </a>
      <div className="topbar-right">
        <span className={cloudSignedIn ? 'local-badge is-cloud' : 'local-badge'}>
          <span className="local-dot" />
          <span className="local-badge-text">{savedLabel}</span>
        </span>
        <button
          type="button"
          className="button button-outline topbar-account"
          onClick={onOpenAccount}
          aria-label="Open account"
          title="Account"
        >
          <UserRound size={16} /> <span>Account</span>
        </button>
        <button className="button button-primary top-add" onClick={onAddPlant}>
          <Plus size={17} /> <span>Add plant</span>
        </button>
      </div>
    </header>
  )
}
