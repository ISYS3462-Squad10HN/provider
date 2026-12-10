import { Link } from 'react-router'
import { Card, PageHeader } from '@/shared/ui'

export function CatalogueScreen() {
  return (
    <div>
      <PageHeader title="Branches and rooms" />
      <Card>
        <p>Branches, rooms, images, amenities and the room archive.</p>
        <p className="muted">
          Not built yet. Room form:{' '}
          <Link to="/catalogue/br-osaka/rooms/rm-deluxe-twin/edit">Osaka Namba · Deluxe twin</Link>
        </p>
      </Card>
    </div>
  )
}
