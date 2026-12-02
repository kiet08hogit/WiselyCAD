import { SignIn, useAuth } from '@clerk/react'
import type { ReactNode } from 'react'
import { setClerkTokenReader } from '../projects/api'

export function ClerkGate({ children }: { children: ReactNode }) {
  const { getToken, isLoaded, isSignedIn } = useAuth()
  setClerkTokenReader(() => (isSignedIn ? getToken() : Promise.resolve(null)))

  if (!isLoaded) return <p className="p-6 text-muted">Checking sign-in.</p>
  if (!isSignedIn) {
    return (
      <div className="grid h-full place-items-center bg-canvas">
        <SignIn />
      </div>
    )
  }
  return children
}
