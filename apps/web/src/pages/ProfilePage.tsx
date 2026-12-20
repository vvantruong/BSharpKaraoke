import { Card } from '@/components/ui/card'

export const ProfilePage = ({ user }: { user: { name: string; email: string; role?: string } }) => (
  <Card className="max-w-lg space-y-2">
    <h1 className="text-2xl text-[#e8c484]">Profile</h1>
    <p>Name: {user.name}</p>
    <p>Email: {user.email}</p>
    <p>Role: {user.role || 'user'}</p>
  </Card>
)
